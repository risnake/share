import { encode } from "uqr";

const REPO_URL = "https://github.com/risnake/download";
/** The demo shows a visitor's own deployment, not this one. Its QR encodes the repo, since the demo domain is not ours. */
const DEMO_ORIGIN = "https://share.yourdomain.com";

const esc = (s: string) =>
	s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Row-merged rects for a bitmap given as strings of 0/1. */
function bitmapPath(rows: string[]) {
	let d = "";
	rows.forEach((row, y) => {
		for (let x = 0; x < row.length; x++) {
			if (row[x] !== "1") continue;
			let w = 1;
			while (row[x + w] === "1") w++;
			d += `M${x} ${y}h${w}v1h-${w}z`;
			x += w - 1;
		}
	});
	return d;
}

/** The Claude Code mascot as its terminal quadrant-block pixels (9 cells x 3 rows). */
const MASCOT = bitmapPath([
	"000111111111111000",
	"000110111111011000",
	"011111111111111110",
	"000111111111111000",
	"000010100001010000",
]);

function qrSymbol(text: string) {
	const { data, size } = encode(text, { border: 1 });
	const d = bitmapPath(data.map((row) => row.map((on) => (on ? "1" : "0")).join("")));
	return `<symbol id="qr" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="#e4e4e4"/><path d="${d}" fill="#161616"/></symbol>`;
}

/** Landing page at GET /: a looping Claude Code session that uses `share`. Self-contained. */
export function homePage(repoUrl = REPO_URL) {
	const base = DEMO_ORIGIN;
	const host = new URL(base).host;
	const planUrl = `${base}/k9x2mP4qR8nT/plan.html`;
	const inboxUrl = `${base}/r/m4Q9xK2pL7vR`;
	const cfg = JSON.stringify({ origin: base }).replaceAll("<", "\\u003c");

	return String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>share: expiring file links from your terminal</title>
<meta name="description" content="Expiring file links for you and your coding agents. A small CLI and a Cloudflare Worker you host yourself.">
<meta name="theme-color" content="#292929">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%23181818'/%3E%3Cpath d='M4 4.5 7.5 8 4 11.5M9 11.5h3.5' fill='none' stroke='%23e4e4e4' stroke-width='1.6'/%3E%3C/svg%3E">
<style>
:root{--ground:#292929;--bg:#161616;--fg:#e4e4e4;--hi:#fff;--dim:#8f8f8f;--rule:#6b6b6b;--band:#353535;--claude:#d77757;--cmd:#b1b9f9;--ok:#4eba65;color-scheme:dark}
*{box-sizing:border-box;margin:0}
[hidden]{display:none!important}
html,body{background:var(--ground)}
body{color:var(--fg);font:400 clamp(12.5px,.35vw + 11.5px,15.5px)/1.5 ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-variant-ligatures:none;font-variant-emoji:text;-webkit-text-size-adjust:100%}
:focus-visible{outline:2px solid var(--hi);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.page{position:relative;height:100dvh;min-height:32em;overflow:hidden;display:flex;flex-direction:column;justify-content:center;padding:1.5em clamp(10px,4vw,4em) 3em}
.top,.deck{width:100%;max-width:104ch;margin-inline:auto}

.top{flex:none;display:flex;gap:3ch;align-items:flex-start;justify-content:space-between;padding:0 1ch 1.5em}
.what{color:#a3a3a3}
.what strong{color:var(--cmd);font-weight:700;margin-right:1ch}
.gh{flex:none;background:var(--fg);color:var(--bg);font-weight:700;text-decoration:none;padding-inline:1.5ch}
.gh:hover{background:var(--hi)}

.deck{position:relative;flex:0 1 46em;min-height:0}
.pane{height:100%;display:flex;flex-direction:column;overflow:hidden;border-radius:10px;background:var(--bg);box-shadow:0 0 0 1px rgba(255,255,255,.08),0 2px 6px rgba(0,0,0,.3),0 28px 70px -10px rgba(0,0,0,.6)}
.bar{flex:none;position:relative;display:flex;align-items:center;justify-content:center;height:2.5em;background:#1f1f1f;border-bottom:1px solid #0c0c0c;color:var(--dim)}
.dots{position:absolute;left:1.5ch;display:flex;gap:.9ch}
.dots i{width:.8em;height:.8em;border-radius:50%;background:#3d3d3d}
.screen{flex:1;min-height:0;overflow:hidden;margin-top:1.25em}
.screen.rolled{-webkit-mask-image:linear-gradient(transparent,#000 3em);mask-image:linear-gradient(transparent,#000 3em)}
.col{padding:0 2ch 1.5em}

.banner{display:flex;gap:2ch}
.banner svg{flex:none;width:9ch;height:4.5em;fill:var(--claude)}
.banner b{color:var(--hi)}
.banner span{color:var(--dim)}

.blk{margin-top:1.5em}
.row,.out,.you,.spin,.prompt{display:flex}
.g{flex:0 0 2ch}
.t{flex:1;min-width:0;overflow-wrap:anywhere}
.t b{color:var(--hi)}
.dim{color:var(--dim)}
.t .cmd{color:var(--cmd);font-weight:700}
.g.run{color:var(--dim);animation:blink 1s steps(1) infinite}
.g.ok{color:var(--ok)}
.out{padding-left:2ch}
.el{flex:0 0 3ch;position:relative}
.el::before{content:"";position:absolute;left:.4ch;top:.3em;width:.9ch;height:.55em;border:solid var(--dim);border-width:0 0 1px 1px}
.you{background:var(--band);color:var(--hi);margin-inline:-1ch;padding-inline:1ch}
.you .g{color:var(--dim)}
.url.hit{color:var(--hi);text-decoration:underline;text-underline-offset:.2em}
.qr{display:block;width:26ch;height:26ch;margin-block:.75em;shape-rendering:crispEdges}

.spin{color:var(--claude)}
.spin .hint{color:var(--dim);margin-left:1ch}
.prompt{margin-top:2.25em;padding-block:.75em;border-block:1px solid var(--rule)}
.prompt .g{color:var(--dim)}
.cur{display:inline-block;width:1ch;height:1.25em;margin-bottom:-.25em;background:var(--fg)}
.mode{all:unset;display:block;margin-top:.75em;padding-left:2ch;color:var(--dim);cursor:pointer}
.mode:hover{color:var(--fg)}
.mode:focus-visible{outline:2px solid var(--hi);outline-offset:3px}
@keyframes blink{50%{opacity:.25}}
.halt .g.run{animation-play-state:paused}

.stage{position:absolute;inset:0;pointer-events:none}

.browser{position:absolute;right:-2ch;top:9.5em;width:min(400px,calc(100% - 2ch));overflow:hidden;border-radius:10px;background:#fff;color:#1d1d1f;box-shadow:0 0 0 1px rgba(255,255,255,.1),0 28px 80px rgba(0,0,0,.7);opacity:0;transform:scale(.94);transform-origin:15% 45%;transition:opacity .18s ease-out,transform .26s cubic-bezier(.2,.9,.3,1)}
.browser.on{opacity:1;transform:none}
.bbar,.doc{font:13.5px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.bbar{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#ededed;border-bottom:1px solid #dadada;color:#8a8a8a}
.bnav{font-size:17px;line-height:1;letter-spacing:6px}
.baddr{flex:1;min-width:0;padding:3px 10px;border-radius:6px;background:#fff;color:#3c3c3c;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.doc{padding:20px 22px 22px}
.doc h2{font-size:19px;line-height:1.25;font-weight:650;letter-spacing:-.015em}
.doc p{margin-top:8px;color:#55555a}
.doc ol{margin-top:16px;padding-left:1.4em}
.doc li{padding-left:.2em}
.doc li+li{margin-top:5px}
.doc figure{margin-top:16px}
.doc figcaption{margin-top:6px;color:#77777c;font-size:12px}
.parts{display:flex;gap:3px;height:30px}
.parts span{flex:50;display:grid;place-items:center;border-radius:4px;background:#e4e4e8;color:#77777c;font-size:12px;font-weight:600}
.parts span:last-child{flex:36}
.parts .ok{background:#1f8a5b;color:#fff}
.parts .again{background:repeating-linear-gradient(135deg,#f0b429 0 6px,#f6c95c 6px 12px);color:#4a3500}
.cmp{display:grid;grid-template-columns:74px 1fr 52px;align-items:center;gap:8px;font-size:12px;color:#55555a}
.cmp+.cmp{margin-top:5px}
.cmp i{display:block;height:10px;border-radius:3px;background:#b4b4bb}
.cmp i.ok{background:#1f8a5b}
.cmp b{font-weight:600;color:#1d1d1f;text-align:right;font-variant-numeric:tabular-nums}

.phone{--s:1;position:absolute;right:-1.5ch;bottom:-3.5em;width:244px;height:500px;padding:9px;border-radius:38px;background:#0a0a0a;box-shadow:0 0 0 1px #555,0 30px 90px rgba(0,0,0,.75);transform-origin:100% 100%;opacity:0;transform:translateY(70%) rotate(7deg) scale(var(--s));transition:transform .75s cubic-bezier(.2,.9,.25,1),opacity .3s}
.phone.on{opacity:1;transform:rotate(-3deg) scale(var(--s))}
.pscreen{font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;position:relative;height:100%;overflow:hidden;border-radius:29px;background:#000}
.cam,.web{position:absolute;inset:0}
.cam{display:flex;flex-direction:column;align-items:center;padding-top:74px;color:#fff}
.seen{position:relative;padding:10px 12px 12px;background:#161616;transform:rotate(-2deg)}
.seen p{font:6px/1.6 ui-monospace,Menlo,monospace;color:#bdbdbd;white-space:nowrap}
.seen .qr{width:132px;height:132px;margin:4px 0 0}
.brk{position:absolute;left:12px;bottom:12px;width:132px;height:132px;opacity:0;transform:scale(1.25);transition:opacity .2s,transform .3s cubic-bezier(.2,.9,.3,1)}
.brk i{position:absolute;width:22px;height:22px;border:3px solid #ffd60a}
.brk i:nth-child(1){left:-7px;top:-7px;border-width:3px 0 0 3px;border-radius:6px 0 0}
.brk i:nth-child(2){right:-7px;top:-7px;border-width:3px 3px 0 0;border-radius:0 6px 0 0}
.brk i:nth-child(3){left:-7px;bottom:-7px;border-width:0 0 3px 3px;border-radius:0 0 0 6px}
.brk i:nth-child(4){right:-7px;bottom:-7px;border-width:0 3px 3px 0;border-radius:0 0 6px}
.lock .brk{opacity:1;transform:none}
.chip{margin-top:22px;padding:5px 12px;border-radius:99px;background:#ffd60a;color:#111;font-size:11.5px;font-weight:600;opacity:0;transform:translateY(-6px);transition:opacity .2s,transform .2s}
.tag .chip{opacity:1;transform:none}
.tap .chip{transform:scale(.92);background:#d9b400}
.shutter{position:absolute;bottom:84px;left:50%;width:46px;height:46px;margin-left:-23px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px #000,0 0 0 5px #fff}
.web{padding:44px 16px 0;background:#f6f5f2;color:#1b1b1a;transform:translateY(101%);transition:transform .35s cubic-bezier(.2,.9,.3,1)}
.phone.site .web{transform:none}
.paddr{margin-bottom:22px;padding:5px 8px;border-radius:8px;background:#e9e7e1;color:#5d5b56;font-size:10.5px;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.web h2{font-size:17px;font-weight:600;letter-spacing:-.01em}
.web p{margin:3px 0 16px;color:#76746f;font-size:11.5px}
.drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;height:112px;border:1.5px dashed #dcd9d2;border-radius:13px;background:#fff;transition:border-color .15s,transform .15s}
.drop span{color:#76746f;font-size:11.5px}
.drop.press{border-color:#2f6b4f;transform:scale(.98)}
.pfile{margin-top:12px;padding:9px 11px;border:1px solid #dcd9d2;border-radius:10px;background:#fff;font-size:11.5px;opacity:0;transition:opacity .2s}
.pfile.show{opacity:1}
.prow{display:flex;justify-content:space-between;gap:10px}
.prow b{font-weight:500}
.pst{color:#76746f;font-variant-numeric:tabular-nums;white-space:nowrap}
.pbar{height:3px;margin-top:8px;border-radius:2px;background:#dcd9d2;overflow:hidden}
.pbar i{display:block;width:0;height:100%;background:#2f6b4f;transition:width .25s}
.pfile.ok .pst{color:#2f6b4f}
.pfile.ok .pbar{display:none}

@media (max-width:560px){
	.top{gap:2ch}
	.phone{--s:.82;right:.5ch}
	.browser{right:1ch;top:11em}
}
@media (prefers-reduced-motion:reduce){
	*,*::before,*::after{animation:none!important;transition:none!important}
}
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">${qrSymbol(repoUrl)}</svg>
<div class="page">
	<header class="top">
		<p class="what"><strong>share</strong>Self-hosted file links that expire, for you and your agents.</p>
		<a class="gh" href="${esc(repoUrl)}">GitHub</a>
	</header>

	<main class="deck">
	<div class="pane">
		<div class="bar" aria-hidden="true"><span class="dots"><i></i><i></i><i></i></span>relay — claude</div>
		<div class="screen" id="screen">
		<div class="col">
			<p class="sr">A looping demo of share used from Claude Code. It publishes an HTML plan and returns a link that opens in the browser, uploads a build and returns a link that stops working after 30 minutes, then prints a QR code that a phone scans to send a photo back to the terminal.</p>
			<div aria-hidden="true">
				<div class="banner">
					<svg viewBox="0 0 18 6" preserveAspectRatio="none"><path d="${MASCOT}"/></svg>
					<div><b>Claude Code</b> <span>v2.4.1</span><br><span>Fable 5.2 · Claude Max</span><br><span>~/code/relay</span></div>
				</div>
				<div id="log">
					<div class="blk you"><span class="g">❯</span><span class="t">share the plan for resumable uploads</span></div>
					<div class="blk"><div class="row"><span class="g ok">●</span><span class="t"><b>Bash</b>(<b class="cmd">share</b> plan plan.html)</span></div><div class="out"><span class="el"></span><div class="t">${esc(planUrl)}</div></div></div>
					<div class="blk row"><span class="g">●</span><span class="t">The plan is live for the next hour:<div class="url">${esc(planUrl)}</div></span></div>
				</div>
				<div class="blk spin" id="spin" hidden><span class="g" id="star">✻</span><span id="verb"></span><span class="hint">(esc to interrupt)</span></div>
				<div class="prompt"><span class="g">❯</span><span class="t"><span id="in"></span><span class="cur"></span></span></div>
			</div>
			<button class="mode" id="mode" type="button" hidden></button>
		</div>
		</div>
	</div>

	<div class="stage" aria-hidden="true">
		<div class="browser" id="browser">
			<div class="bbar"><span class="bnav">‹›</span><span class="baddr">${esc(host)}/k9x2mP4qR8nT/plan.html</span></div>
			<div class="doc">
				<h2>Resumable uploads for relay</h2>
				<p>Uploads over 90 MB fail when the connection drops. Split them into 50 MB parts and retry each part on its own.</p>
				<figure>
					<div class="parts"><span class="ok">1</span><span class="ok">2</span><span class="again">3</span><span>4</span></div>
					<figcaption>A 186 MB build in four parts. Part 3 dropped, so only part 3 goes again.</figcaption>
				</figure>
				<figure>
					<div class="cmp"><span>Today</span><div><i style="width:100%"></i></div><b>186 MB</b></div>
					<div class="cmp"><span>With parts</span><div><i class="ok" style="width:27%"></i></div><b>50 MB</b></div>
					<figcaption>Data sent again after one dropped connection.</figcaption>
				</figure>
				<ol>
					<li>Open an upload session and get back an upload ID.</li>
					<li>Send the parts six at a time.</li>
					<li>Retry a failed part up to three times.</li>
					<li>Complete the upload and check the size.</li>
				</ol>
			</div>
		</div>

		<div class="phone" id="phone">
			<div class="pscreen">
				<div class="cam" id="cam">
					<div class="seen">
						<p>${esc(inboxUrl)}</p>
						<svg class="qr"><use href="#qr"/></svg>
						<div class="brk"><i></i><i></i><i></i><i></i></div>
					</div>
					<div class="chip">${esc(host)}</div>
					<div class="shutter"></div>
				</div>
				<div class="web">
					<div class="paddr">${esc(host)}</div>
					<h2>Send files</h2>
					<p>They go straight to the computer that made this link.</p>
					<div class="drop" id="drop"><b>Choose files</b><span>or drop them here</span></div>
					<div class="pfile" id="pfile">
						<div class="prow"><b>whiteboard.jpg</b><span class="pst" id="pst">waiting</span></div>
						<div class="pbar"><i id="pbar"></i></div>
					</div>
				</div>
			</div>
		</div>
	</div>
	</main>
</div>

<script>
(() => {
const C = ${cfg};
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const screen = $("screen"), log = $("log"), spin = $("spin"), star = $("star"), verb = $("verb");
const input = $("in"), mode = $("mode"), browser = $("browser"), phone = $("phone");
const cam = $("cam"), drop = $("drop"), pfile = $("pfile"), pst = $("pst"), pbar = $("pbar");

// A still is a named frame the demo runs to instantly and holds: "rest" for
// reduced motion, the rest for design review via <html data-still>.
const STILLS = ["rest", "plan", "file", "scan", "sent", "done"];
const STOP = {};
let still = root.dataset.still || (matchMedia("(prefers-reduced-motion: reduce)").matches ? "rest" : "");
if (!STILLS.includes(still)) still = "";
let paused = false, run = 0;

function sleep(ms) {
	if (still) return Promise.resolve();
	const mine = run;
	return new Promise((ok, no) => {
		let left = ms, last = performance.now();
		(function tick() {
			if (mine !== run) return no(STOP);
			const now = performance.now();
			if (!paused) left -= now - last;
			last = now;
			if (left <= 0) ok(); else setTimeout(tick, Math.min(Math.max(left, 16), 60));
		})();
	});
}
const hold = (name) => (still === name ? new Promise(() => {}) : Promise.resolve());

const bottom = () => {
	screen.scrollTop = screen.scrollHeight;
	screen.classList.toggle("rolled", screen.scrollTop > 0);
};
function add(cls, html, parent) {
	const d = document.createElement("div");
	d.className = cls;
	d.innerHTML = html;
	(parent || log).appendChild(d);
	bottom();
	return d;
}
const line = (tool, text, cls) => { add(cls || "", "", tool.out).textContent = text; bottom(); };

async function type(text) {
	for (const ch of text) {
		input.textContent += ch;
		bottom();
		await sleep(26 + Math.random() * 46);
	}
	await sleep(420);
}
function submit() {
	add("blk you", '<span class="g">❯</span><span class="t"></span>').lastChild.textContent = input.textContent;
	input.textContent = "";
}
function think(word) { verb.textContent = word + "…"; spin.hidden = false; bottom(); }
function quiet() { spin.hidden = true; }
function tool(name, arg) {
	const d = add("blk", '<div class="row"><span class="g run">●</span><span class="t"><b>' + name + "</b>(" + arg + ')</span></div><div class="out"><span class="el"></span><div class="t"><div class="dim">Running…</div></div></div>');
	return { dot: d.querySelector(".g"), out: d.querySelector(".out .t") };
}
const SHARE = '<b class="cmd">share</b> ';
const finish = (t) => { t.dot.className = "g ok"; };
async function say(text, url) {
	const t = add("blk row", '<span class="g">●</span><span class="t"></span>').lastChild;
	for (const word of text.split(" ")) {
		t.append(word + " ");
		bottom();
		await sleep(38);
	}
	if (!url) return null;
	const u = add("url", "", t);
	u.textContent = url;
	return u;
}

async function plan() {
	const url = C.origin + "/k9x2mP4qR8nT/plan.html";
	await type("share the plan for resumable uploads");
	submit();
	think("Percolating");
	await sleep(1200);
	let t = tool("Write", "plan.html");
	await sleep(850);
	t.out.textContent = "Wrote 184 lines to plan.html";
	finish(t);
	await sleep(350);
	t = tool("Bash", SHARE + "plan plan.html");
	await sleep(1000);
	t.out.textContent = url;
	finish(t);
	await sleep(500);
	quiet();
	const link = await say("The plan is live for the next hour:", url);
	await hold("rest");
	await sleep(1000);
	link.classList.add("hit");
	await sleep(320);
	browser.classList.add("on");
	await hold("plan");
	await sleep(4400);
	browser.classList.remove("on");
	link.classList.remove("hit");
	await sleep(700);
}

async function file() {
	const url = C.origin + "/v7N3qW8bK2pL/relay-4.2.dmg";
	await type("send me the build, make the link last 30 minutes");
	submit();
	think("Schlepping");
	await sleep(1000);
	const t = tool("Bash", SHARE + "dist/relay-4.2.dmg -t 30m");
	const prog = t.out.firstChild;
	for (let i = 1; i <= 4; i++) {
		await sleep(430);
		prog.textContent = i + "/4 parts (" + i * 25 + "%)";
	}
	await sleep(450);
	line(t, url);
	finish(t);
	await sleep(500);
	quiet();
	await say("186.4 MB uploaded. This link stops working in 30 minutes:", url);
	await hold("file");
	await sleep(2800);
}

async function receive() {
	cam.className = "cam";
	phone.className = "phone";
	drop.className = "drop";
	pfile.className = "pfile";
	pbar.style.width = "0";
	pst.textContent = "waiting";

	await type("grab the whiteboard photo off my phone");
	submit();
	think("Conjuring");
	await sleep(1000);
	const t = tool("Bash", SHARE + "receive -o ./assets");
	await sleep(850);
	t.out.textContent = "";
	line(t, C.origin + "/r/m4Q9xK2pL7vR");
	add("", '<svg class="qr"><use href="#qr"/></svg>', t.out);
	await sleep(1000);
	phone.classList.add("on");
	await sleep(1200);
	cam.classList.add("lock");
	await sleep(450);
	cam.classList.add("tag");
	await hold("scan");
	await sleep(950);
	cam.classList.add("tap");
	await sleep(320);
	phone.classList.add("site");
	await sleep(1100);
	drop.classList.add("press");
	await sleep(280);
	drop.classList.remove("press");
	pfile.classList.add("show");
	line(t, "incoming whiteboard.jpg (3.4 MB)", "dim");
	for (const pct of [18, 47, 81, 100]) {
		await sleep(360);
		pbar.style.width = pct + "%";
		pst.textContent = pct + "% of 3.4 MB";
	}
	await sleep(260);
	pfile.classList.add("ok");
	pst.textContent = "sent · 3.4 MB";
	await sleep(600);
	line(t, "received ./assets/whiteboard.jpg (3.4 MB)");
	finish(t);
	await hold("sent");
	await sleep(1700);
	phone.classList.remove("on");
	await sleep(700);
	quiet();
	await say("Got it. The photo is in assets/whiteboard.jpg.");
	await hold("done");
	await sleep(2800);
}

async function loop() {
	run++;
	try {
		for (;;) for (const scene of [plan, file, receive]) {
			log.textContent = "";
			input.textContent = "";
			quiet();
			browser.classList.remove("on");
			phone.classList.remove("on");
			bottom();
			await sleep(900);
			await scene();
			await type("/clear");
		}
	} catch (e) {
		if (e !== STOP) throw e;
	}
}

// The spinner glyph cycles like Claude Code's; U+FE0E keeps it out of emoji.
const STARS = ["·", "✢", "✳", "✶", "✻", "✽", "✻", "✶", "✳", "✢"];
let frame = 0;
setInterval(() => {
	if (paused || still || spin.hidden) return;
	star.textContent = STARS[frame++ % STARS.length] + "︎";
}, 130);

function label() {
	const off = paused || still;
	mode.textContent = off ? "|| demo paused (space to play)" : "▸▸ demo playing (space to pause)";
	root.classList.toggle("halt", !!off);
}
function toggle() {
	if (still) {
		still = "";
		paused = false;
		loop();
	} else paused = !paused;
	label();
}
mode.hidden = false;
mode.addEventListener("click", toggle);
addEventListener("keydown", (e) => {
	if (e.metaKey || e.ctrlKey || e.altKey) return;
	const onControl = e.target instanceof Element && e.target.closest("a,button");
	if (e.key === "Escape" || (e.key === " " && !onControl)) {
		e.preventDefault();
		toggle();
	}
});

label();
loop();
})();
</script>
</body>
</html>`;
}
