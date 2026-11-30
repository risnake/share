#!/usr/bin/env bun
// share — ephemeral file links on the deployment in ../config.ts ($SHARE_URL overrides)
//   share <file> [-t 1h]   upload, print direct link (copied to clipboard)
//   share plan [file.html] [-t 1h]  upload HTML to view in browser (stdin if no file)
//   share receive [-t 1h] [-o dir]  print an upload link; files sent to it download here
//   share ls               list live files
//   share rm <url|key>...  delete files
import { renderUnicodeCompact } from "uqr";
import { DOMAIN } from "../config.ts";

const BASE = process.env.SHARE_URL ?? `https://${DOMAIN}`;
const PART = 50 * 1024 * 1024; // < 100 MB Worker request limit
const SINGLE_MAX = 90 * 1024 * 1024;
const CONCURRENCY = 6;

const die = (msg: string): never => {
	console.error(`share: ${msg}`);
	process.exit(1);
};

const mac = process.platform === "darwin";

function token() {
	if (process.env.SHARE_TOKEN) return process.env.SHARE_TOKEN;
	const cmd = mac
		? ["security", "find-generic-password", "-s", "download-share", "-w"]
		: ["secret-tool", "lookup", "service", "download-share"];
	const r = Bun.which(cmd[0]) ? Bun.spawnSync(cmd) : undefined;
	const t = r?.success ? r.stdout.toString().trim() : "";
	return t || die(`no token (${mac ? "keychain" : "secret-service"} item 'download-share' or $SHARE_TOKEN)`);
}
const auth = { authorization: `Bearer ${token()}` };

async function call<T>(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<T> {
	const res = await fetch(BASE + path, { method, body, headers: { ...auth, ...headers } });
	if (!res.ok) die(`${method} ${path.split("?")[0]} -> ${res.status} ${await res.text()}`);
	return res.json() as Promise<T>;
}

function parseTtl(s: string) {
	const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(s) ?? die(`bad ttl '${s}' (e.g. 30m, 1h, 2d)`);
	return Math.round(Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400, "": 3600 }[m[2] as "s"]);
}

const human = (n: number) => {
	const u = ["B", "KB", "MB", "GB", "TB"];
	const i = n ? Math.min(Math.floor(Math.log(n) / Math.log(1024)), 4) : 0;
	return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
};

type FileInfo = { key: string; url: string; size: number; expires: string };

async function upload(file: Blob, name: string, ttl: number, inline = false) {
	const q = `name=${encodeURIComponent(name)}&ttl=${ttl}${inline ? "&inline=1" : ""}`;
	const headers = { "x-content-type": file.type };

	if (file.size <= SINGLE_MAX) return call<FileInfo>("PUT", `/api/upload?${q}`, file, headers);

	const { key, uploadId } = await call<{ key: string; uploadId: string }>("POST", `/api/upload?${q}`, undefined, headers);
	const mp = `key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`;
	const total = Math.ceil(file.size / PART);
	const parts: { partNumber: number; etag: string }[] = [];
	let next = 0, done = 0;
	const worker = async () => {
		while (next < total) {
			const i = next++;
			const blob = file.slice(i * PART, Math.min((i + 1) * PART, file.size));
			parts[i] = await call("PUT", `/api/upload/part?${mp}&n=${i + 1}`, blob);
			process.stderr.write(`\r${++done}/${total} parts (${Math.round((done / total) * 100)}%)`);
		}
	};
	try {
		await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, worker));
	} catch (e) {
		await fetch(`${BASE}/api/upload/abort?${mp}`, { method: "POST", headers: auth });
		throw e;
	}
	process.stderr.write("\n");
	return call<FileInfo>("POST", `/api/upload/complete?${mp}`, JSON.stringify({ parts }));
}

function copy(text: string) {
	const clip = (mac ? [["pbcopy"]] : [["wl-copy"], ["xclip", "-selection", "clipboard"]]).find((c) => Bun.which(c[0]));
	return !!clip && Bun.spawnSync(clip, { stdin: new Blob([text]) }).success;
}

/** Pull -t / -o style flags out of args. */
function flag(args: string[], name: string) {
	const i = args.indexOf(name);
	return i < 0 ? undefined : (args.splice(i, 2)[1] ?? die(`${name} needs a value`));
}

/** First free path for `name` in `dir`: "a.txt", "a (1).txt", ... */
async function freePath(dir: string, name: string) {
	const dot = name.lastIndexOf(".");
	const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
	for (let i = 0; ; i++) {
		const p = `${dir}/${i ? `${stem} (${i})${ext}` : name}`;
		if (!(await Bun.file(p).exists())) return p;
	}
}

/** Open an inbox, show its link, and download each file sent to it until Ctrl-C or expiry. */
async function receive(args: string[]) {
	const ttl = parseTtl(flag(args, "-t") ?? "1h");
	const dir = (flag(args, "-o") ?? ".").replace(/\/+$/, "") || "/";
	if (args.length) die(`unexpected argument '${args[0]}'`);
	if (!(await Bun.file(dir).stat().catch(() => null))?.isDirectory()) die(`not a directory: ${dir}`);

	const inbox = await call<{ id: string; url: string; expires: string }>("POST", `/api/inbox?ttl=${ttl}`);
	const close = () => fetch(`${BASE}/api/inbox?id=${inbox.id}`, { method: "DELETE", headers: auth }).catch(() => {});
	console.log(inbox.url);
	// The QR prints even without a TTY, so an agent's captured output still carries it.
	console.error(renderUnicodeCompact(inbox.url, { border: 1 }));
	if (process.stdout.isTTY) {
		const until = new Date(inbox.expires).toLocaleTimeString();
		console.error(`open until ${until}${copy(inbox.url) ? " (copied)" : ""}; saving to ${dir}. Ctrl-C closes the link.`);
	}
	process.on("SIGINT", async () => {
		await close();
		process.exit(0);
	});

	const seen = new Set<string>();
	const prefix = encodeURIComponent(`${inbox.id}.`);
	while (Date.now() < Date.parse(inbox.expires)) {
		const [incoming, files] = await Promise.all([
			call<{ name: string; size: number }[]>("POST", `/api/inbox/incoming?id=${inbox.id}`).catch(() => []),
			call<FileInfo[]>("GET", `/api/files?prefix=${prefix}`).catch(() => [] as FileInfo[]),
		]);
		for (const f of incoming) console.error(`incoming ${f.name} (${human(f.size)})`);
		for (const f of files.filter((f) => !seen.has(f.key))) {
			seen.add(f.key);
			const res = await fetch(f.url);
			if (!res.ok) {
				console.error(`share: failed to fetch ${f.url} (${res.status})`);
				continue;
			}
			const path = await freePath(dir, f.key.split("/")[1]);
			await Bun.write(path, res);
			await call("DELETE", `/api/files?key=${encodeURIComponent(f.key)}`);
			console.log(`received ${path} (${human(f.size)})`);
		}
		await Bun.sleep(2000);
	}
	await close();
	console.error("link expired");
}

const keyOf = (s: string) => {
	if (!s.startsWith("http")) return s;
	const [id, name] = new URL(s).pathname.slice(1).split("/");
	return `${id}/${decodeURIComponent(name)}`;
};

const [cmd, ...rest] = Bun.argv.slice(2);
switch (cmd) {
	case undefined:
	case "-h":
	case "--help":
		console.log(
			"usage: share <file> [-t 30m|1h|2d]  |  share plan [file.html] [-t ...]  |  share receive [-t ...] [-o dir]  |  share ls  |  share rm <url|key>...",
		);
		break;
	case "receive":
		await receive(rest);
		break;
	case "ls": {
		const files = await call<FileInfo[]>("GET", "/api/files");
		for (const f of files) {
			const mins = Math.round((Date.parse(f.expires) - Date.now()) / 60000);
			console.log(`${f.url}\t${human(f.size)}\t${mins}m left`);
		}
		if (!files.length) console.error("no files");
		break;
	}
	case "rm":
		if (!rest.length) die("rm needs a url or key");
		for (const s of rest) await call("DELETE", `/api/files?key=${encodeURIComponent(keyOf(s))}`);
		break;
	default: {
		const plan = cmd === "plan";
		const args = plan ? rest : [cmd, ...rest];
		const t = flag(args, "-t");
		const ttl = t ? parseTtl(t) : 3600;
		if (args.length > 1 || (!plan && !args.length)) die("one file at a time (zip folders first)");
		let file: Blob, name: string;
		if (plan && !args.length) {
			file = new Blob([await Bun.stdin.bytes()], { type: "text/html;charset=utf-8" });
			name = "plan.html";
		} else {
			const f = Bun.file(args[0]);
			if (!(await f.exists())) die(`no such file: ${args[0]}`);
			file = plan ? new Blob([f], { type: "text/html;charset=utf-8" }) : f;
			name = args[0].split("/").pop()!;
		}
		if (!file.size) die("empty input");
		const f = await upload(file, name, ttl, plan);
		console.log(f.url);
		if (process.stdout.isTTY) {
			const copied = copy(f.url);
			console.error(`${human(f.size)}, expires ${new Date(f.expires).toLocaleTimeString()}${copied ? " (copied)" : ""}`);
		}
	}
}
