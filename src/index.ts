import { env } from "cloudflare:workers";

const DEFAULT_TTL = 3600; // seconds
const MAX_TTL = 7 * 24 * 3600;

const json = (data: unknown, status = 200) => Response.json(data, { status });
const err = (status: number, message: string) => json({ error: message }, status);

function authorized(req: Request) {
	const enc = new TextEncoder();
	const got = enc.encode(req.headers.get("authorization") ?? "");
	const want = enc.encode(`Bearer ${env.TOKEN}`);
	return got.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(got, want);
}

const expiresAt = (o: R2Object) => Number(o.customMetadata?.expires ?? 0);
const isExpired = (o: R2Object) => expiresAt(o) <= Date.now();

function newKey(name: string) {
	const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
		.replaceAll("+", "-")
		.replaceAll("/", "_");
	const safe = name.replace(/[\/\\\x00-\x1f]/g, "_").slice(0, 200) || "file";
	return `${id}/${safe}`;
}

function publicUrl(req: Request, key: string) {
	const [id, name] = key.split("/");
	return `${new URL(req.url).origin}/${id}/${encodeURIComponent(name)}`;
}

/** Metadata for a new upload, from query params. */
function uploadOptions(req: Request, url: URL) {
	const name = url.searchParams.get("name");
	if (!name) return null;
	const ttl = Math.min(Math.max(Number(url.searchParams.get("ttl")) || DEFAULT_TTL, 60), MAX_TTL);
	const key = newKey(name);
	const fileName = key.split("/")[1];
	const disposition = url.searchParams.get("inline") ? "inline" : "attachment";
	return {
		key,
		options: {
			httpMetadata: {
				contentType: req.headers.get("x-content-type") || "application/octet-stream",
				contentDisposition: `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
			},
			customMetadata: { expires: String(Date.now() + ttl * 1000) },
		},
	};
}

const describe = (req: Request, o: R2Object) => ({
	key: o.key,
	url: publicUrl(req, o.key),
	size: o.size,
	expires: new Date(expiresAt(o)).toISOString(),
});

async function api(req: Request, url: URL): Promise<Response> {
	if (!authorized(req)) return err(401, "unauthorized");
	const route = `${req.method} ${url.pathname}`;
	const key = url.searchParams.get("key") ?? "";
	const uploadId = url.searchParams.get("uploadId") ?? "";

	switch (route) {
		// Single-request upload (small files).
		case "PUT /api/upload": {
			const u = uploadOptions(req, url);
			if (!u) return err(400, "missing name");
			const obj = await env.BUCKET.put(u.key, req.body, u.options);
			return json(describe(req, obj));
		}
		// Multipart upload: start -> parts (parallel) -> complete.
		case "POST /api/upload": {
			const u = uploadOptions(req, url);
			if (!u) return err(400, "missing name");
			const mpu = await env.BUCKET.createMultipartUpload(u.key, u.options);
			return json({ key: mpu.key, uploadId: mpu.uploadId });
		}
		case "PUT /api/upload/part": {
			const n = Number(url.searchParams.get("n"));
			if (!req.body) return err(400, "empty part");
			const part = await env.BUCKET.resumeMultipartUpload(key, uploadId).uploadPart(n, req.body);
			return json(part);
		}
		case "POST /api/upload/complete": {
			const { parts } = await req.json<{ parts: R2UploadedPart[] }>();
			const obj = await env.BUCKET.resumeMultipartUpload(key, uploadId).complete(parts);
			return json(describe(req, obj));
		}
		case "POST /api/upload/abort": {
			await env.BUCKET.resumeMultipartUpload(key, uploadId).abort();
			return json({ ok: true });
		}
		case "GET /api/files": {
			const files = [];
			let cursor: string | undefined;
			do {
				const page = await env.BUCKET.list({ cursor, include: ["customMetadata"] });
				files.push(...page.objects.filter((o) => !isExpired(o)).map((o) => describe(req, o)));
				cursor = page.truncated ? page.cursor : undefined;
			} while (cursor);
			return json(files);
		}
		case "DELETE /api/files": {
			if (!key) return err(400, "missing key");
			await env.BUCKET.delete(key);
			return json({ ok: true });
		}
		default:
			return err(404, "not found");
	}
}

async function download(req: Request, url: URL, ctx: ExecutionContext): Promise<Response> {
	const parts = url.pathname.slice(1).split("/");
	if (parts.length !== 2) return new Response("Not found", { status: 404 });
	const key = `${parts[0]}/${decodeURIComponent(parts[1])}`;

	const obj =
		req.method === "HEAD"
			? await env.BUCKET.head(key)
			: await env.BUCKET.get(key, { range: req.headers, onlyIf: req.headers });
	if (!obj) return new Response("Not found", { status: 404 });
	if (isExpired(obj)) {
		ctx.waitUntil(env.BUCKET.delete(key));
		return new Response("This link has expired", { status: 410 });
	}

	const headers = new Headers();
	obj.writeHttpMetadata(headers);
	headers.set("etag", obj.httpEtag);
	headers.set("accept-ranges", "bytes");
	headers.set("cache-control", "private, no-store");
	headers.set("x-expires", new Date(expiresAt(obj)).toISOString());
	// Uploaded HTML (e.g. plans) runs scripts but in an opaque origin, isolated from this site.
	headers.set("content-security-policy", "sandbox allow-scripts allow-popups allow-forms allow-modals");
	headers.set("x-content-type-options", "nosniff");

	if (req.method === "HEAD") {
		headers.set("content-length", String(obj.size));
		return new Response(null, { headers });
	}
	if (!("body" in obj)) return new Response(null, { status: 304, headers }); // conditional request matched

	const range = (obj as R2ObjectBody).range as { offset: number; length: number } | undefined;
	if (req.headers.has("range") && range) {
		headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${obj.size}`);
		return new Response((obj as R2ObjectBody).body, { status: 206, headers });
	}
	return new Response((obj as R2ObjectBody).body, { headers });
}

async function sweep() {
	let cursor: string | undefined;
	do {
		const page = await env.BUCKET.list({ cursor, include: ["customMetadata"] });
		const dead = page.objects.filter(isExpired).map((o) => o.key);
		if (dead.length) await env.BUCKET.delete(dead);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
}

export default {
	async fetch(req, _env, ctx) {
		const url = new URL(req.url);
		if (url.pathname.startsWith("/api/")) return api(req, url);
		if (req.method === "GET" || req.method === "HEAD") return download(req, url, ctx);
		return new Response("Method not allowed", { status: 405 });
	},
	async scheduled(_controller, _env, ctx) {
		ctx.waitUntil(sweep());
	},
} satisfies ExportedHandler;
