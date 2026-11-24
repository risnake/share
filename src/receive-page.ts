/** Public upload page for a `share receive` inbox. Self-contained; talks to /r/<id>/upload*. */
export function receivePage(id: string, expires: number) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Send files</title>
<style>
:root{color-scheme:light dark;--bg:#f6f5f2;--fg:#1b1b1a;--mute:#76746f;--line:#dcd9d2;--card:#fff;--acc:#2f6b4f;--bad:#b3412f}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--fg:#ecebe7;--mute:#8f8d87;--line:#2e2d2a;--card:#1c1c1a;--acc:#6fbf95;--bad:#e0806e}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:15px/1.45 ui-sans-serif,system-ui,-apple-system,sans-serif;padding:24px}
main{width:100%;max-width:440px}
h1{font-size:20px;font-weight:600;margin:0 0 4px;letter-spacing:-.01em}
p.sub{margin:0 0 20px;color:var(--mute);font-size:13px}
label.drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:180px;border:1.5px dashed var(--line);border-radius:14px;background:var(--card);cursor:pointer;transition:border-color .15s,background .15s;text-align:center;padding:16px}
label.drop:hover,label.drop.over{border-color:var(--acc)}
label.drop b{font-weight:600}
label.drop span{color:var(--mute);font-size:13px}
input{display:none}
ul{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:8px}
li{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:13px}
li .row{display:flex;justify-content:space-between;gap:12px}
li .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
li .st{color:var(--mute);font-variant-numeric:tabular-nums;white-space:nowrap}
li.ok .st{color:var(--acc)}
li.err .st{color:var(--bad)}
.bar{height:3px;background:var(--line);border-radius:2px;margin-top:8px;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:var(--acc);transition:width .2s}
li.ok .bar,li.err .bar{display:none}
.closed{color:var(--bad)}
</style>
</head>
<body>
<main>
<h1>Send files</h1>
<p class="sub" id="sub">They go straight to the computer that made this link.</p>
<label class="drop" id="drop"><b>Choose files</b><span>or drop them here</span><input type="file" id="pick" multiple></label>
<ul id="list"></ul>
</main>
<script>
const ID=${JSON.stringify(id)},EXPIRES=${expires},PART=50*1024*1024,SINGLE_MAX=90*1024*1024,CONC=4;
const base="/r/"+encodeURIComponent(ID)+"/upload";
const $=s=>document.querySelector(s);
const human=n=>{const u=["B","KB","MB","GB","TB"];const i=n?Math.min(Math.floor(Math.log(n)/Math.log(1024)),4):0;return (n/1024**i).toFixed(i?1:0)+" "+u[i]};
function tick(){const m=Math.round((EXPIRES-Date.now())/60000);$("#sub").textContent=m>0?"They go straight to the computer that made this link. Open for "+(m>=60?Math.round(m/60)+"h":m+"m")+".":"This link has expired.";if(m<=0)$("#sub").className="sub closed"}
tick();setInterval(tick,30000);
function xhr(method,url,body,onProgress,type){return new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open(method,url);if(type)x.setRequestHeader("x-content-type",type);x.upload.onprogress=e=>onProgress&&onProgress(e.loaded);x.onload=()=>{let j;try{j=JSON.parse(x.responseText)}catch{j={}}x.status<300?res(j):rej(new Error(j.error||("HTTP "+x.status)))};x.onerror=()=>rej(new Error("network error"));x.send(body)})}
async function send(file){
  const li=document.createElement("li");
  li.innerHTML='<div class="row"><span class="name"></span><span class="st">waiting</span></div><div class="bar"><i></i></div>';
  li.querySelector(".name").textContent=file.name;$("#list").prepend(li);
  const st=li.querySelector(".st"),bar=li.querySelector(".bar i");
  const show=n=>{const p=file.size?Math.min(100,Math.round(n/file.size*100)):100;bar.style.width=p+"%";st.textContent=p+"% of "+human(file.size)};
  const q="?name="+encodeURIComponent(file.name);const type=file.type||"application/octet-stream";
  fetch("/r/"+encodeURIComponent(ID)+"/announce"+q+"&size="+file.size,{method:"POST"}).catch(()=>{});
  try{
    if(file.size<=SINGLE_MAX){await xhr("PUT",base+q,file,show,type)}
    else{
      const {key,uploadId}=await xhr("POST",base+q,null,null,type);
      const mp="?key="+encodeURIComponent(key)+"&uploadId="+encodeURIComponent(uploadId);
      const total=Math.ceil(file.size/PART),loaded=new Array(total).fill(0),parts=[];let next=0;
      const worker=async()=>{while(next<total){const i=next++;parts[i]=await xhr("PUT",base+"/part"+mp+"&n="+(i+1),file.slice(i*PART,Math.min((i+1)*PART,file.size)),n=>{loaded[i]=n;show(loaded.reduce((a,b)=>a+b,0))})}};
      try{await Promise.all(Array.from({length:Math.min(CONC,total)},worker))}
      catch(e){fetch(base+"/abort"+mp,{method:"POST"});throw e}
      await xhr("POST",base+"/complete"+mp,JSON.stringify({parts}));
    }
    li.className="ok";st.textContent="sent · "+human(file.size);
  }catch(e){li.className="err";st.textContent=e.message}
}
let chain=Promise.resolve();
const queue=files=>{for(const f of files)chain=chain.then(()=>send(f))};
$("#pick").onchange=e=>{queue(e.target.files);e.target.value=""};
const drop=$("#drop");
["dragenter","dragover"].forEach(t=>addEventListener(t,e=>{e.preventDefault();drop.classList.add("over")}));
["dragleave","drop"].forEach(t=>addEventListener(t,e=>{e.preventDefault();drop.classList.remove("over")}));
addEventListener("drop",e=>queue(e.dataTransfer.files));
</script>
</body>
</html>`;
}

export function closedPage(message: string) {
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link closed</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;font:15px system-ui,sans-serif;color:#888}</style></head>
<body><p>${message}</p></body></html>`;
}
