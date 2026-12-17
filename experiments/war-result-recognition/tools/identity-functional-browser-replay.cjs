"use strict";
// Private, loopback-only browser replay. Inputs and outputs must remain outside Git.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),crypto=require("node:crypto");
const {chromium,webkit,devices}=require("playwright");
const [manifestPath,images,native,tessdata,output,chosen="both"]=process.argv.slice(2);
if(!output)throw Error("Usage: node script manifest images native tessdata output [chromium|webkit|both]");
const manifest=JSON.parse(fs.readFileSync(manifestPath)),packs=JSON.parse(fs.readFileSync(native));
const pack=packs.find(p=>p.references[0]?.font==="Ultimus-Regular");
if(!pack)throw Error("Missing private regular references");
const docs=path.resolve(__dirname,"../../../docs");
require(path.join(docs,"war-results-identity-localization.js"));
const localization=globalThis.WarResultsIdentityLocalization;
const pkg=name=>path.dirname(require.resolve(name+"/package.json"));
const routes=new Map([
  ["/",["text/html",null]],["/tesseract.js",["text/javascript",path.join(pkg("tesseract.js"),"dist/tesseract.min.js")]],
  ["/worker.js",["text/javascript",path.join(pkg("tesseract.js"),"dist/worker.min.js")]],
  ["/eng.traineddata.gz",["application/octet-stream",tessdata]]
]);
for(const name of fs.readdirSync(pkg("tesseract.js-core")))if(/^tesseract-core(?:-simd)?(?:-lstm)?\.wasm(?:\.js)?$/u.test(name))
  routes.set("/core/"+name,[name.endsWith(".js")?"text/javascript":"application/wasm",path.join(pkg("tesseract.js-core"),name)]);
for(const name of ["war-results-identity-historical-visual.js","war-results-identity-visual-ranking.js","war-results-identity-hypotheses.js"])
  routes.set("/"+name,["text/javascript",path.join(docs,name)]);
const server=http.createServer((req,res)=>{
  const route=routes.get(new URL(req.url,"http://localhost").pathname);
  if(!route){res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type",route[0]);
  if(route[1])fs.createReadStream(route[1]).pipe(res);
  else res.end('<!doctype html><script src="/tesseract.js"></script>'+
    [...routes.keys()].filter(k=>k.startsWith("/war-")).map(k=>'<script src="'+k+'"></script>').join(""));
});
function pss(){
  if(process.platform!=="linux")return null;
  try{
    const children=new Map();
    for(const pid of fs.readdirSync("/proc").filter(x=>/^\d+$/u.test(x))){
      try{const p=/^PPid:\s+(\d+)/mu.exec(fs.readFileSync("/proc/"+pid+"/status","utf8"))?.[1];
        if(p){if(!children.has(p))children.set(p,[]);children.get(p).push(pid);}}catch{}
    }
    const ids=[String(process.pid)];for(const id of ids)ids.push(...(children.get(id)||[]));
    const values=ids.map(id=>{try{return Number(/^Pss:\s+(\d+)/mu.exec(fs.readFileSync("/proc/"+id+"/smaps_rollup","utf8"))?.[1]);}catch{return NaN;}});
    return values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null;
  }catch{return null;}
}
function distance(a,b){a=Array.from(a);b=Array.from(b);let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+Number(a[i]!==b[j])));row=next;}return row[b.length];}
function summarize(rows){
  const total=rows.reduce((n,r)=>n+Array.from(r.expected).length,0),out={};
  for(const method of ["ocr","visual","combined","suggestion"]){
    let errors=0,exact=0,top5=0,covered=0,gained=0,lost=0,changed=0,improved=0,worsened=0,abstentions=0;
    for(const r of rows){
      const order=r.result[method]||[],text=typeof order==="string"?order:order[0]||r.result.baseline;
      const base=distance(r.expected,r.result.baseline),d=distance(r.expected,text);
      errors+=d;exact+=Number(d===0);top5+=Number(Array.isArray(order)&&order.slice(0,5).includes(r.expected));
      covered+=Number(r.result.candidates.includes(r.expected));gained+=Number(base!==0&&d===0);
      lost+=Number(base===0&&d!==0);changed+=Number(text!==r.result.baseline);
      improved+=Number(d<base);worsened+=Number(d>base);
      abstentions+=Number(method==="suggestion"&&text===r.result.baseline);
    }
    out[method]={errors,cer:errors/total,exact,top5:method==="suggestion"?null:top5,covered,gained,lost,changed,improved,worsened,abstentions};
  }
  return out;
}
async function run(){
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port;
  const reports=[];
  try{
    for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
      if(chosen!=="both"&&chosen!==name)continue;
      const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
        {executablePath:process.env.IDENTITY_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
      let timer,peak=0;const before=pss();
      try{
        const context=await browser.newContext({...devices[name==="webkit"?"iPhone 13":"Pixel 5"]});
        const page=await context.newPage();await page.goto(url);
        process.stdout.write(name+" initializing OCR\n");
        await page.evaluate(async()=>{
          const origin=location.origin;
          window.replayWorker=await Promise.race([
            Tesseract.createWorker("eng",1,{workerPath:origin+"/worker.js",corePath:origin+"/core",langPath:origin,
              workerBlobURL:false,cacheMethod:"none",gzip:true}),
            new Promise((_,reject)=>setTimeout(()=>reject(Error("OCR initialization timeout")),45000))
          ]);
        });
        process.stdout.write(name+" OCR ready\n");
        await page.evaluate(pack=>{window.replayPack=pack;},pack);
        let phase="ready";
        const phases={ready:pss()};
        await page.exposeFunction("recordReplayPhase",name=>{
          phase=name;const value=pss();if(value!==null)phases[name]=Math.max(phases[name]||0,value);
        });
        timer=setInterval(()=>{
          const value=pss();if(value!==null){peak=Math.max(peak,value);phases[phase]=Math.max(phases[phase]||0,value);}
        },250);
        const modes={historical:[],fixedAutomatic:[]};
        const capLimit=Number(process.env.IDENTITY_CAPTURE_LIMIT||manifest.captures.length);
        const rounds=Number(process.env.IDENTITY_ROUNDS||1);
        if(!Number.isInteger(capLimit)||capLimit<1||!Number.isInteger(rounds)||rounds<1||rounds>10)
          throw Error("Invalid replay bounds");
        for(let round=0;round<rounds;round++)for(const cap of manifest.captures.slice(0,capLimit)){
          process.stdout.write(name+" processing capture\n");
          const bytes=fs.readFileSync(path.join(images,cap.file));
          if(crypto.createHash("sha256").update(bytes).digest("hex")!==cap.sha256)throw Error("Source hash mismatch");
          const encoded=bytes.toString("base64");
          for(let index=0;index<cap.rows.length;index++){
            const row=cap.rows[index], [x0,y0,x1,y1]=row.rect;
            const historical=[x0,Math.max(0,y0-8),Math.min(cap.width,x1+80),Math.min(cap.height,y1+8)];
            // Fixed proportional witness for this historical four-row layout only.
            // No annotation coordinates are used for automatic localization.
            const fixed=localization.rankingWitness(cap.width,cap.height,index);
            if(!fixed)throw Error("Unsupported ranking layout");
            const automatic=[fixed.x,fixed.y,fixed.x+fixed.width,fixed.y+fixed.height];
            for(const [mode,rect] of [["historical",historical],["fixedAutomatic",automatic]]){
              const result=await page.evaluate(async({encoded,rect})=>{
                await window.recordReplayPhase("decode");
                const pack=window.replayPack;
                const start=performance.now(),bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
                const bitmap=await createImageBitmap(new Blob([bytes]));
                const [x0,y0,x1,y1]=rect,w=x1-x0,h=y1-y0;
                const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
                const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,x0,y0,w,h,0,0,w,h);bitmap.close();
                const pixels=ctx.getImageData(0,0,w,h),reads=[];
                let firstMs=null;
                await window.recordReplayPhase("ocr");
                for(const [psm,gray,variant] of [[11,false,"baseline_rgb_primary"],[7,false,"baseline_rgb_psm7"],[11,true,"gray_2x"]]){
                  const c=document.createElement("canvas");c.width=w*2;c.height=h*2;
                  const cx=c.getContext("2d",{willReadFrequently:true});cx.imageSmoothingQuality="high";cx.drawImage(canvas,0,0,c.width,c.height);
                  if(gray){const data=cx.getImageData(0,0,c.width,c.height);
                    for(let i=0;i<data.data.length;i+=4){const g=.299*data.data[i]+.587*data.data[i+1]+.114*data.data[i+2];
                      data.data[i]=data.data[i+1]=data.data[i+2]=Math.max(0,Math.min(255,Math.round((g-127.5)*1.7+127.5)));}
                    cx.putImageData(data,0,0);}
                  await window.replayWorker.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:"1",tessedit_char_whitelist:""});
                  const result=await window.replayWorker.recognize(c);c.width=c.height=1;
                  reads.push({text:String(result.data.text||"").replace(/\s+/gu," ").trim(),variant,confidence:result.data.confidence});
                  if(firstMs===null)firstMs=performance.now()-start;
                  if(psm===7&&reads[0].text&&reads[0].text===reads[1].text&&reads[1].confidence>=55)break;
                }
                const ocrMs=performance.now()-start;
                await window.recordReplayPhase("visual");
                const visualStart=performance.now();
                const texts=[...new Set(reads.map(r=>r.text).filter(t=>t&&Array.from(t).length<=48))];
                const base=Array.from(texts[0]||""),edits=[];
                for(const t of texts.slice(1)){const other=Array.from(t);if(other.length===base.length)
                  other.forEach((c,i)=>{if(c!==base[i]&&edits.length<256)edits.push({start:i,end:i+1,replacement:c,priority:1});});}
                if(base.length&&edits.length)texts.push(...WarResultsIdentityHypotheses.propose(base.join(""),edits,12).candidates.map(c=>c.text));
                const candidates=[...new Set(texts)],obs=WarResultsIdentityHistoricalVisual.foreground(pixels);
                const scores=await WarResultsIdentityHistoricalVisual.rankAsync(obs,candidates.slice(0,16),[pack]);
                const fusion=WarResultsIdentityVisualRanking.fuse(scores,reads,reads[0].text);
                const truncated=candidates.length>16;
                const visualMs=performance.now()-visualStart;
                canvas.width=canvas.height=1;
                await window.recordReplayPhase("released");
                return {baseline:reads[0].text,reads,candidates,ocr:fusion.ocr,visual:fusion.visual,combined:fusion.combined,
                  suggestion:truncated?reads[0].text:fusion.suggestions.combinedGate,firstMs,ocrMs,visualMs,totalMs:performance.now()-start,truncated};
              },{encoded,rect});
              modes[mode].push({rank:row.rank,expected:row.visualLabel,result});
            }
          }
        }
        clearInterval(timer);timer=null;
        await page.evaluate(async()=>{await window.replayWorker.terminate();window.replayWorker=null;window.replayPack=null;});
        const after=pss();
        reports.push({browser:name,profile:name==="webkit"?"iPhone 13 emulated":"Pixel 5 emulated",
          pssKiB:{before,peak,after,phases},summary:Object.fromEntries(Object.entries(modes).map(([k,v])=>[k,summarize(v)])),modes});
      }finally{if(timer)clearInterval(timer);await browser.close();}
      // Preserve each completed browser before starting the next one.
      fs.writeFileSync(output,JSON.stringify({kind:"private-functional-browser-replay-v1",reports},null,2),{mode:0o600});
      process.stdout.write(name+" completed\n");
    }
  }finally{server.close();}
}
run().catch(e=>{process.stderr.write(e.stack+"\n");process.exitCode=1;});
