"use strict";
// Private replay of real browser OCR candidates on fixed development crops.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const [jobsPath,nativePath,outlinePath,out]=process.argv.slice(2);
const jobs=JSON.parse(fs.readFileSync(jobsPath)),native=JSON.parse(fs.readFileSync(nativePath))
  .filter(p=>p.references[0]?.font?.startsWith("Ultimus-")).slice(0,3);
const packs=[...native,JSON.parse(fs.readFileSync(outlinePath))[0]];
if(native.length!==3||!packs[3])throw Error("Expected three native and one supplemental face");
const docs=path.resolve(__dirname,"../../../docs");
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html");res.end("<!doctype html><title>Local replay</title>");});
async function run(){
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 try{
  for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
   const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
     {executablePath:process.env.IDENTITY_CHROMIUM_PATH}:{});
   try{
    const page=await browser.newPage();await page.goto("http://127.0.0.1:"+server.address().port);
    for(const f of ["war-results-identity-historical-visual.js","war-results-identity-multifont.js","war-results-identity-visual-ranking.js"])
      await page.addScriptTag({path:path.join(docs,f)});
    await page.evaluate(p=>{window.localPacks=p;},packs);
    const rows=[];
    for(const job of jobs){
      const ocr=job.ocr[name];
      const result=await page.evaluate(async({png,texts,reads,baseline})=>{
       const blob=await fetch("data:image/png;base64,"+png).then(r=>r.blob());
       const im=await createImageBitmap(blob),canvas=document.createElement("canvas");
       canvas.width=im.width;canvas.height=im.height;
       const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(im,0,0);im.close();
       const v=WarResultsIdentityHistoricalVisual,m=WarResultsIdentityMultifont,f=WarResultsIdentityVisualRanking;
       const obs=v.foreground(ctx.getImageData(0,0,canvas.width,canvas.height));
       canvas.width=canvas.height=1;
       const methods={};
       for(const [key,p] of [["single",localPacks.slice(0,1)],["progressive",localPacks]]){
        const start=performance.now(),rank=await m.rank(obs,texts.slice(0,16),p,{nativeCount:key==="single"?1:3});
        const fusion=f.fuse(rank.ranked,reads,baseline);
        methods[key]={ranked:rank.ranked,diagnostics:rank.diagnostics,fusion,ms:Math.round(performance.now()-start),
          truncated:texts.length>16};
       }
       return methods;
      },{png:job.png,texts:ocr.candidates,reads:ocr.reads,baseline:ocr.baseline});
      rows.push({rank:job.rank,...result});
    }
    fs.writeFileSync(out+"-"+name+".json",JSON.stringify({browser:browser.version(),rows}),{mode:0o600,flag:"wx"});
    process.stdout.write(name+" completed\n");
   }finally{await browser.close();}
  }
 }finally{server.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
