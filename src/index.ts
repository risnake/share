import { env } from "cloudflare:workers";
import { homePage } from "./home-page.ts";
import { closedPage, receivePage } from "./receive-page.ts";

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

const randomId = () =>
	btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
		.replaceAll("+", "-")
		.replaceAll("/", "_");

// Inboxes (`share receive`): marker object at `inbox/<id>`; files sent to it get keys `<id>.<rand>/<name>`
// ("." is outside the base64url alphabet, so the prefix is unambiguous). The page announces each send at
// `inbox/<id>/incoming/<rand>` so the CLI can show it before the upload finishes.
const INBOX = "inbox/";
const isInboxMarker = (key: string) => key.startsWith(INBOX);

async function openInbox(id: string) {
	if (!/^[\w-]{12}$/.test(id)) return null;
	const o = await env.BUCKET.head(INBOX + id);
	return o && !isExpired(o) ? o : null;
}

function newKey(name: string, prefix = "") {
	const id = prefix + randomId();
	const safe = name.replace(/[\/\\\x00-\x1f]/g, "_").slice(0, 200) || "file";
	return `${id}/${safe}`;
}

function publicUrl(req: Request, key: string) {
	const [id, name] = key.split("/");
	return `${new URL(req.url).origin}/${id}/${encodeURIComponent(name)}`;
}

const clampTtl = (v: string | null) => Math.min(Math.max(Number(v) || DEFAULT_TTL, 60), MAX_TTL);

/** Metadata for a new upload, from query params. `inbox` sets the key prefix and expiry for received files. */
function uploadOptions(req: Request, url: URL, inbox?: { id: string; expires: number }) {
	const name = url.searchParams.get("name");
	if (!name) return null;
	const expires = inbox ? inbox.expires + 3600_000 : Date.now() + clampTtl(url.searchParams.get("ttl")) * 1000;
	const key = newKey(name, inbox ? `${inbox.id}.` : "");
	const fileName = key.split("/")[1];
	const disposition = url.searchParams.get("inline") ? "inline" : "attachment";
	return {
		key,
		options: {
			httpMetadata: {
				contentType: req.headers.get("x-content-type") || "application/octet-stream",
				contentDisposition: `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
			},
			customMetadata: { expires: String(expires) },
		},
	};
}

const describe = (req: Request, o: R2Object) => ({
	key: o.key,
	url: publicUrl(req, o.key),
	size: o.size,
	expires: new Date(expiresAt(o)).toISOString(),
});

/** Upload routes, shared by the owner API (/api/upload*) and inbox pages (/r/<id>/upload*). `sub` is the path after "upload". */
async function uploads(req: Request, url: URL, sub: string, inbox?: { id: string; expires: number }) {
	const key = url.searchParams.get("key") ?? "";
	const uploadId = url.searchParams.get("uploadId") ?? "";
	if (sub && inbox && !key.startsWith(`${inbox.id}.`)) return err(403, "forbidden");

	switch (`${req.method} ${sub}`) {
		// Single-request upload (small files).
		case "PUT ": {
			const u = uploadOptions(req, url, inbox);
			if (!u) return err(400, "missing name");
			const obj = await env.BUCKET.put(u.key, req.body, u.options);
			return json(describe(req, obj));
		}
		// Multipart upload: start -> parts (parallel) -> complete.
		case "POST ": {
			const u = uploadOptions(req, url, inbox);
			if (!u) return err(400, "missing name");
			const mpu = await env.BUCKET.createMultipartUpload(u.key, u.options);
			return json({ key: mpu.key, uploadId: mpu.uploadId });
		}
		case "PUT /part": {
			const n = Number(url.searchParams.get("n"));
			if (!req.body) return err(400, "empty part");
			const part = await env.BUCKET.resumeMultipartUpload(key, uploadId).uploadPart(n, req.body);
			return json(part);
		}
		case "POST /complete": {
			const { parts } = await req.json<{ parts: R2UploadedPart[] }>();
			const obj = await env.BUCKET.resumeMultipartUpload(key, uploadId).complete(parts);
			return json(describe(req, obj));
		}
		case "POST /abort": {
			await env.BUCKET.resumeMultipartUpload(key, uploadId).abort();
			return json({ ok: true });
		}
		default:
			return err(404, "not found");
	}
}

async function api(req: Request, url: URL): Promise<Response> {
	if (!authorized(req)) return err(401, "unauthorized");
	if (url.pathname === "/api/upload" || url.pathname.startsWith("/api/upload/"))
		return uploads(req, url, url.pathname.slice("/api/upload".length));
	const key = url.searchParams.get("key") ?? "";

	switch (`${req.method} ${url.pathname}`) {
		case "POST /api/inbox": {
			const id = randomId();
			const expires = Date.now() + clampTtl(url.searchParams.get("ttl")) * 1000;
			await env.BUCKET.put(INBOX + id, "", { customMetadata: { expires: String(expires) } });
			return json({ id, url: `${url.origin}/r/${id}`, expires: new Date(expires).toISOString() });
		}
		case "DELETE /api/inbox": {
			const id = url.searchParams.get("id") ?? "";
			const pending = await env.BUCKET.list({ prefix: `${INBOX}${id}/` });
			await env.BUCKET.delete([INBOX + id, ...pending.objects.map((o) => o.key)]);
			return json({ ok: true });
		}
		// Sends announced since the last call (consumed on read).
		case "POST /api/inbox/incoming": {
			const page = await env.BUCKET.list({
				prefix: `${INBOX}${url.searchParams.get("id") ?? ""}/incoming/`,
				include: ["customMetadata"],
			});
			const objs = page.objects.sort((a, b) => a.uploaded.getTime() - b.uploaded.getTime());
			if (objs.length) await env.BUCKET.delete(objs.map((o) => o.key));
			return json(objs.map((o) => ({ name: o.customMetadata?.name ?? "", size: Number(o.customMetadata?.size) || 0 })));
		}
		case "GET /api/files": {
			const prefix = url.searchParams.get("prefix") ?? undefined;
			const files = [];
			let cursor: string | undefined;
			do {
				const page = await env.BUCKET.list({ prefix, cursor, include: ["customMetadata"] });
				const live = page.objects.filter((o) => !isExpired(o) && !isInboxMarker(o.key));
				files.push(...live.map((o) => describe(req, o)));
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
	if (parts.length !== 2 || `${parts[0]}/` === INBOX) return new Response("Not found", { status: 404 });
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

/** Public side of an inbox: GET /r/<id> serves the upload page, /r/<id>/upload* accepts files. */
async function receive(req: Request, url: URL): Promise<Response> {
	const m = /^\/r\/([\w-]+)(?:(\/upload|\/announce)(\/part|\/complete|\/abort)?)?$/.exec(url.pathname);
	if (!m) return new Response("Not found", { status: 404 });
	const [, id, action, sub = ""] = m;
	const isPage = !action;
	const marker = await openInbox(id);
	const html = (body: string, status = 200) =>
		new Response(body, { status, headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });

	if (isPage) {
		if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
		return marker ? html(receivePage(id, expiresAt(marker))) : html(closedPage("This link has expired or been closed."), 410);
	}
	if (!marker) return err(410, "link expired or closed");
	if (action === "/announce") {
		if (req.method !== "POST" || sub) return err(404, "not found");
		const name = (url.searchParams.get("name") ?? "").slice(0, 200);
		const size = String(Number(url.searchParams.get("size")) || 0);
		const customMetadata = { expires: String(expiresAt(marker)), name, size };
		await env.BUCKET.put(`${INBOX}${id}/incoming/${randomId()}`, "", { customMetadata });
		return json({ ok: true });
	}
	return uploads(req, url, sub, { id, expires: expiresAt(marker) });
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
		if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
			return new Response(req.method === "HEAD" ? null : homePage(), {
				headers: { "content-type": "text/html;charset=utf-8", "cache-control": "public, max-age=300" },
			});
		}
		if (url.pathname.startsWith("/api/")) return api(req, url);
		if (url.pathname.startsWith("/r/")) return receive(req, url);
		if (req.method === "GET" || req.method === "HEAD") return download(req, url, ctx);
		return new Response("Method not allowed", { status: 405 });
	},
	async scheduled(_controller, _env, ctx) {
		ctx.waitUntil(sweep());
	},
} satisfies ExportedHandler;
