"use strict";
// Loopback-only controlled OCR. The temporary directory contains private crops.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),crypto=require("node:crypto");
const zlib=require("node:zlib"),{execFileSync}=require("node:child_process");
const {chromium,webkit}=require("playwright");
const [dir,model,chosen]=process.argv.slice(2);
const jobs=JSON.parse(fs.readFileSync(path.join(dir,"jobs.json")));
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const compressed=fs.readFileSync(model),trained=zlib.gunzipSync(compressed);
fs.writeFileSync(path.join(dir,"eng.traineddata"),trained);
const pkg=n=>path.dirname(require.resolve(n+"/package.json"));
require(path.resolve(__dirname,"../../../docs/war-results-identity-hypotheses.js"));
const generator=globalThis.WarResultsIdentityHypotheses;
const core=pkg("tesseract.js-core"),routes=new Map([
 ["/tesseract.js",path.join(pkg("tesseract.js"),"dist/tesseract.min.js")],
 ["/worker.js",path.join(pkg("tesseract.js"),"dist/worker.min.js")],["/eng.traineddata.gz",model]]);
for(const n of fs.readdirSync(core))if(/^tesseract-core(?:-simd)?(?:-lstm)?\.wasm(?:\.js)?$/u.test(n))routes.set("/core/"+n,path.join(core,n));
let loaded=new Set();
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost").pathname;
 if(url==="/"){res.setHeader("Content-Type","text/html");res.end('<!doctype html><script src="/tesseract.js"></script>');return;}
 const file=routes.get(url);if(!file){res.writeHead(404);res.end();return;}
 if(url.startsWith("/core/"))loaded.add(url);
 res.setHeader("Content-Type",url.endsWith(".js")?"text/javascript":"application/octet-stream");fs.createReadStream(file).pipe(res);
});
function candidates(reads){
 const texts=[...new Set(reads.filter(t=>typeof t==="string"&&t&&Array.from(t).length<=48))];
 const base=Array.from(texts[0]||""),edits=[];
 for(const text of texts.slice(1)){const other=Array.from(text);if(other.length===base.length)
   other.forEach((c,i)=>{if(c!==base[i]&&edits.length<256)edits.push({start:i,end:i+1,replacement:c,priority:1});});}
 if(base.length&&edits.length)texts.push(...generator.propose(base.join(""),edits,12).candidates.map(c=>c.text));
 return [...new Set(texts)];
}
function native(file,installed=false){
 const result={};
 for(const psm of [11,7]){
  const args=[file,"stdout","-l","eng","--oem","1","--psm",String(psm),"--dpi","300","-c","preserve_interword_spaces=1"];
  if(!installed)args.push("--tessdata-dir",dir);
  result[psm]=execFileSync("tesseract",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],
    env:{...process.env,OMP_THREAD_LIMIT:"1"},timeout:30000}).replace(/\s+/gu," ").trim();
 }
 return result;
}
async function run(){
 const versions={};
 for(const n of ["tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js"]){
   const m=await require(path.join(core,n))();const api=new m.TessBaseAPI();versions[n]=api.Version();
 }
 const canonical=new Map();
 for(const j of jobs){
   const f=path.join(dir,j.rank+"-canonical.png");
   canonical.set(j.rank,{shared:native(f),installed:native(f,true)});
 }
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port,reports=[];
 try{
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
  if(chosen!=="both"&&chosen!==name)continue;
  loaded=new Set();
  const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
    {executablePath:process.env.IDENTITY_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
  try{
   const page=await browser.newPage();await page.goto(origin);
   await page.evaluate(async()=>{
    window.worker=await Tesseract.createWorker("eng",1,{workerPath:location.origin+"/worker.js",
      corePath:location.origin+"/core",langPath:location.origin,workerBlobURL:false,cacheMethod:"none",gzip:true});
   });
   const rows=[];
   for(const j of jobs){
    const read=n=>fs.readFileSync(path.join(dir,j.rank+"-"+n+".png")).toString("base64");
    const result=await page.evaluate(async({source,canonical})=>{
     const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
     const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),b=>b.toString(16).padStart(2,"0")).join("");
     const decode=async s=>createImageBitmap(new Blob([bytes(s)],{type:"image/png"}));
     const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
     const bitmap=await decode(canonical);canvas.width=bitmap.width;canvas.height=bitmap.height;ctx.drawImage(bitmap,0,0);bitmap.close();
     const canonicalHash=await sha(ctx.getImageData(0,0,canvas.width,canvas.height).data);
     const src=await decode(source);canvas.width=src.width*2;canvas.height=src.height*2;
     ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(src,0,0,canvas.width,canvas.height);src.close();
     const canvasHash=await sha(ctx.getImageData(0,0,canvas.width,canvas.height).data);
     const canvasBlob=await new Promise(r=>canvas.toBlob(r,"image/png"));
     const canvasBytes=new Uint8Array(await canvasBlob.arrayBuffer());
     let binary="";for(let i=0;i<canvasBytes.length;i+=8192)binary+=String.fromCharCode(...canvasBytes.subarray(i,i+8192));
     const recognize=async(blob,psm)=>{
       await window.worker.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:"1",
         user_defined_dpi:"300",tessedit_char_whitelist:""});
       const r=await window.worker.recognize(blob);
       return String(r.data.text||"").replace(/\s+/gu," ").trim();
     };
     const jsCanonical={},jsCanvas={};
     for(const psm of [11,7]){
       jsCanonical[psm]=await recognize(new Blob([bytes(canonical)],{type:"image/png"}),psm);
       jsCanvas[psm]=await recognize(canvasBlob,psm);
     }
     let gray=null;
     if(!jsCanvas[11]||jsCanvas[11]!==jsCanvas[7]){
       const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
       for(let i=0;i<pixels.data.length;i+=4){
         const g=.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2];
         pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=Math.max(0,Math.min(255,Math.round((g-127.5)*1.7+127.5)));
       }
       ctx.putImageData(pixels,0,0);
       gray=await recognize(await new Promise(r=>canvas.toBlob(r,"image/png")),11);
     }
     canvas.width=canvas.height=1;
     return {canonicalHash,canvasHash,canvasPng:btoa(binary),jsCanonical,jsCanvas,gray};
    },{source:read("source"),canonical:read("canonical")});
    const canvasFile=path.join(dir,j.rank+"-canvas.png");
    fs.writeFileSync(canvasFile,Buffer.from(result.canvasPng,"base64"));delete result.canvasPng;
    const nc=native(canvasFile),n=canonical.get(j.rank);
    const reads=[result.jsCanvas[11],result.jsCanvas[7],result.gray].filter(x=>x!==null);
    rows.push({rank:j.rank,...result,nativeCanonical:n.shared[11],nativeInstalled:n.installed[11],
      nativeCanvas:nc[11],nativeCanonical7:n.shared[7],nativeInstalled7:n.installed[7],nativeCanvas7:nc[7],
      jsCanonical11:result.jsCanonical[11],jsCanonical7:result.jsCanonical[7],
      jsCanvas11:result.jsCanvas[11],jsCanvas7:result.jsCanvas[7],jsProgressive:result.jsCanvas[11]||result.gray||"",
      candidates11:candidates(reads.slice(0,1)),candidates7:candidates(reads.slice(0,2)),
      candidatesProgressive:candidates(reads)});
   }
   // Re-read four fields after the full sequence with the same worker.
   const repeat=await page.evaluate(async files=>{
     const out=[];await window.worker.setParameters({tessedit_pageseg_mode:"11",preserve_interword_spaces:"1",user_defined_dpi:"300"});
     for(const s of files){const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));const r=await window.worker.recognize(new Blob([b],{type:"image/png"}));
       out.push(String(r.data.text||"").replace(/\s+/gu," ").trim());}return out;
   },jobs.slice(0,4).map(j=>fs.readFileSync(path.join(dir,j.rank+"-canonical.png")).toString("base64")));
   const fresh=await browser.newPage();await fresh.goto(origin);
   const freshReads=await fresh.evaluate(async files=>{
     const w=await Tesseract.createWorker("eng",1,{workerPath:location.origin+"/worker.js",corePath:location.origin+"/core",
       langPath:location.origin,workerBlobURL:false,cacheMethod:"none",gzip:true});
     await w.setParameters({tessedit_pageseg_mode:"11",preserve_interword_spaces:"1",user_defined_dpi:"300"});
     const out=[];for(const s of files){const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
       const r=await w.recognize(new Blob([b],{type:"image/png"}));out.push(String(r.data.text||"").replace(/\s+/gu," ").trim());}
     await w.terminate();return out;
   },jobs.slice(0,4).map(j=>fs.readFileSync(path.join(dir,j.rank+"-canonical.png")).toString("base64")));
   await page.evaluate(()=>window.worker.terminate());
   reports.push({name,browserVersion:browser.version(),coreFiles:[...loaded],rows,
     repeatDifferences:repeat.filter((r,i)=>r!==rows[i].jsCanonical11).length,
     freshDifferences:freshReads.filter((r,i)=>r!==rows[i].jsCanonical11).length});
   process.stdout.write(name+" completed\n");
  }finally{await browser.close();}
 }
 }finally{server.close();}
 const report={versions,nativeVersion:execFileSync("tesseract",["--version"],{encoding:"utf8"}).split("\n").slice(0,2),
   model:{gzipSha256:hash(compressed),traineddataSha256:hash(trained),
     installedSha256:hash(fs.readFileSync("/usr/share/tesseract-ocr/5/tessdata/eng.traineddata"))},
   settings:{oem:1,psm:[11,7],dpi:300,preserveInterwordSpaces:true},browsers:reports};
 fs.writeFileSync(path.join(dir,"result.json"),JSON.stringify(report));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
