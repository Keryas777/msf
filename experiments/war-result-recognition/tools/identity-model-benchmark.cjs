"use strict";
// Loopback-only benchmark. Model and image bytes remain in the private temp directory.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const [dir,v5,v7]=process.argv.slice(2),jobs=JSON.parse(fs.readFileSync(path.join(dir,"jobs.json")));
const docs=path.resolve(__dirname,"../../../docs");
require(path.join(docs,"war-results-identity-hypotheses.js"));
const generator=globalThis.WarResultsIdentityHypotheses;
const packages={v5,v7},routes=new Map(),requests={};
for(const [v,base] of Object.entries(packages)){
 const modules=path.join(base,"node_modules");
 routes.set("/"+v+"/tesseract.js",path.join(modules,"tesseract.js/dist/tesseract.min.js"));
 routes.set("/"+v+"/worker.js",path.join(modules,"tesseract.js/dist/worker.min.js"));
 const core=path.join(modules,"tesseract.js-core");
 for(const n of fs.readdirSync(core))if(/^tesseract-core.*\.wasm\.js$/u.test(n))routes.set("/"+v+"/core/"+n,path.join(core,n));
}
for(const model of ["fast","shared"])routes.set("/models/"+model+"/eng.traineddata.gz",path.join(dir,model+".gz"));
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost").pathname;
 res.setHeader("Cache-Control","no-store");requests[url]=(requests[url]||0)+1;
 if(/^\/(v5|v7)$/u.test(url)){res.setHeader("Content-Type","text/html");res.end('<!doctype html><script src="'+url+'/tesseract.js"></script>');return;}
 const file=routes.get(url);
 if(!file){res.writeHead(404);res.end();return;}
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
function pss(){
 if(process.platform!=="linux")return null;
 try{
  const parent=new Map();
  for(const p of fs.readdirSync("/proc").filter(x=>/^\d+$/u.test(x))){
   try{const id=/^PPid:\s+(\d+)/mu.exec(fs.readFileSync("/proc/"+p+"/status","utf8"))?.[1];
    if(id){if(!parent.has(id))parent.set(id,[]);parent.get(id).push(p);}}catch{}
  }
  const ids=[String(process.pid)];for(const id of ids)ids.push(...(parent.get(id)||[]));
  let sum=0;for(const id of ids){try{const n=/^Pss:\s+(\d+)/mu.exec(fs.readFileSync("/proc/"+id+"/smaps_rollup","utf8"))?.[1];if(n)sum+=Number(n);}catch{}}
  return sum;
 }catch{return null;}
}
async function run(){
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port,reports=[];
 try{
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
  const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
    {executablePath:process.env.IDENTITY_CHROMIUM_PATH}:{});
  const rows=jobs.map(j=>({rank:j.rank,reads:{},candidates:{}})),configs=[],cache=[],pixelChecks={equal:0,total:0,
    canvasEqual:0,preparationMs:0},memory={before:pss(),peak:0,after:0};
  const timer=setInterval(()=>{memory.peak=Math.max(memory.peak,pss()||0);},1000);
  try{
   const context=await browser.newContext(),page=await context.newPage();
   for(const [version,model,preps] of [["v5","fast",["canvas","explicit"]],["v5","shared",["canvas","explicit"]],
     ["v7","fast",["explicit"]],["v7","shared",["explicit"]]]){
    await page.goto(origin+"/"+version);
    await page.addScriptTag({path:path.join(docs,"war-results-identity-pixels.js")});
    const lang="/models/"+model,cachePath="identity-"+version+"-"+model;
    const before=requests[lang+"/eng.traineddata.gz"]||0;
    const resource={before:pss(),peak:0,after:0};
    const sample=()=>{resource.peak=Math.max(resource.peak,pss()||0);};
    const monitor=setInterval(sample,250);monitor.unref();sample();
    const start=performance.now();
    const init=()=>page.evaluate(async({version,lang,cachePath})=>{
      const t=performance.now();
      window.worker=await Tesseract.createWorker("eng",1,{workerPath:location.origin+"/"+version+"/worker.js",
        corePath:location.origin+"/"+version+"/core",langPath:location.origin+lang,cachePath,
        workerBlobURL:false,cacheMethod:"write",gzip:true});
      return Math.round(performance.now()-t);
    },{version,lang,cachePath});
    const cold=await init();await page.evaluate(()=>worker.terminate());
    const middle=requests[lang+"/eng.traineddata.gz"]||0;
    const warm=await init(),after=requests[lang+"/eng.traineddata.gz"]||0;
    cache.push({version,model,coldMs:cold,warmMs:warm,coldRequests:middle-before,warmRequests:after-middle});
    for(const prep of preps){
     const id=[version,model,prep].join("-");
     let recognitionMs=0,preparationMs=0;
     for(let i=0;i<jobs.length;i++){
      const result=await page.evaluate(async({job,prep})=>{
       const reads={},stats={};
       for(const variant of ["primary","asymmetric"]){
        const t=performance.now(),s=job[variant].png;
        const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        const bm=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
        const src=document.createElement("canvas");src.width=bm.width;src.height=bm.height;
        const ctx=src.getContext("2d",{willReadFrequently:true});ctx.drawImage(bm,0,0);bm.close();
        const canvas=document.createElement("canvas");canvas.width=src.width*2;canvas.height=src.height*2;
        const out=canvas.getContext("2d",{willReadFrequently:true});
        if(prep==="explicit"){
          const enlarged=WarResultsIdentityPixels.resize2(ctx.getImageData(0,0,src.width,src.height));
          out.putImageData(new ImageData(enlarged.data,enlarged.width,enlarged.height),0,0);
        }else{out.imageSmoothingEnabled=true;out.imageSmoothingQuality="high";out.drawImage(src,0,0,canvas.width,canvas.height);}
        const pixels=out.getImageData(0,0,canvas.width,canvas.height).data;
        const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels)),x=>x.toString(16).padStart(2,"0")).join("");
        const blob=await new Promise(r=>canvas.toBlob(r,"image/png"));
        stats[variant]={hash:sha,prepMs:performance.now()-t};
        const rt=performance.now();
        await worker.setParameters({tessedit_pageseg_mode:variant==="primary"?"11":"7",
          preserve_interword_spaces:"1",user_defined_dpi:"300",tessedit_char_whitelist:""});
        const r=await worker.recognize(blob);reads[variant]=String(r.data.text||"").replace(/\s+/gu," ").trim();
        stats[variant].ocrMs=performance.now()-rt;
        canvas.width=canvas.height=src.width=src.height=1;
       }
       return {reads,stats};
      },{job:jobs[i],prep});
      for(const variant of ["primary","asymmetric"]){
       const key=id+"-"+variant;rows[i].reads[key]=result.reads[variant];
       recognitionMs+=result.stats[variant].ocrMs;preparationMs+=result.stats[variant].prepMs;
       pixelChecks.total++;
       if(result.stats[variant].hash===jobs[i][variant].sha256)pixelChecks.equal++;
       if(prep==="canvas"&&result.stats[variant].hash===jobs[i][variant].sha256)pixelChecks.canvasEqual++;
      }
      rows[i].candidates[id]=candidates([result.reads.primary,result.reads.asymmetric]);
     }
     configs.push({id,recognitionMs:Math.round(recognitionMs),preparationMs:Math.round(preparationMs)});
     if(prep===preps[0]){recognitionMs=0;preparationMs=0;}
    }
    await page.evaluate(()=>worker.terminate());
    sample();resource.after=pss();clearInterval(monitor);
    cache[cache.length-1].processTreePssKiB=resource;
   }
   await context.close();memory.after=pss();
   reports.push({name,version:browser.version(),rows,configs,cache,pixelChecks,memory});
   process.stdout.write(name+" completed\n");
  }finally{clearInterval(timer);await browser.close();}
 }
 }finally{server.close();}
 fs.writeFileSync(path.join(dir,"result.json"),JSON.stringify(reports));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
