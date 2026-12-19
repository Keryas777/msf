"use strict";
// Local-only replay of the actual Identity candidate on fixed development crops.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const [rootArg,jobsPath,nativePath,outlinePath,out]=process.argv.slice(2);
const root=path.resolve(rootArg),jobs=JSON.parse(fs.readFileSync(jobsPath));
const native=JSON.parse(fs.readFileSync(nativePath)).filter(p=>p.references[0]?.font?.startsWith("Ultimus-")).slice(0,3);
const packs=[...native,JSON.parse(fs.readFileSync(outlinePath))[0]];
if(native.length!==3||!packs[3])throw Error("Missing local references");
const csp=fs.readFileSync(path.join(root,"_headers"),"utf8").match(/Content-Security-Policy: (.+)/)[1];
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".wasm":"application/wasm"};
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,"http://localhost").pathname;if(name==="/")name="/index.html";
 const file=path.resolve(root,"."+name);
 if(req.method!=="GET"||!file.startsWith(root+"/")||!fs.existsSync(file)||!fs.statSync(file).isFile()){
  res.writeHead(404);res.end();return;
 }
 res.setHeader("Content-Security-Policy",csp);
 res.setHeader("Content-Type",types[path.extname(file)]||"application/octet-stream");
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port,reports=[];
 try{
  for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
   const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
     {executablePath:process.env.IDENTITY_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
   try{
    const page=await browser.newPage(),violations=[];
    page.on("request",r=>{if(r.method()!=="GET"||(!r.url().startsWith(origin+"/")&&!/^(blob|data):/.test(r.url())))violations.push(r.method());});
    await page.goto(origin);
    await page.evaluate(async p=>{window.candidatePacks=p;window.candidateTrial=await WarResultsVisionEngine.loadIdentityCandidate();},packs);
    const rows=[];
    for(const job of jobs){
     const result=await page.evaluate(async({png})=>{
      const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
      const file=new File([bytes],"crop.png",{type:"image/png"});
      const im=await createImageBitmap(file),rect={x:0,y:0,width:im.width,height:im.height};im.close();
      const start=performance.now(),before=candidateTrial.readCount;
      const proposal=await WarResultsVisionEngine.analyzeIdentityTrial(file,"opponentAlliance",rect,candidateTrial);
      const firstMs=performance.now()-start;
      const modes={};
      for(const [name,faces] of [["single",candidatePacks.slice(0,1)],["progressive",candidatePacks]]){
       const t=performance.now();
       const ranked=await WarResultsVisionEngine.rankIdentityExperiment(file,rect,proposal,faces,candidateTrial);
       modes[name]={combined:ranked.fusion.combined,visual:ranked.fusion.visual,ocr:ranked.fusion.ocr,
         suggestion:ranked.suggestion,truncated:ranked.truncated,candidateCount:ranked.candidateCount,
         ms:Math.round(performance.now()-t)};
      }
      return {baseline:proposal.value,firstMs:Math.round(firstMs),reads:candidateTrial.readCount-before,modes};
     },job);
     rows.push({rank:job.rank,...result});
    }
    await page.evaluate(async()=>{await candidateTrial.release();window.candidateTrial=null;window.candidatePacks=null;});
    if(violations.length)throw Error("Unexpected network requests");
    reports.push({name,version:browser.version(),rows});
    fs.writeFileSync(out,JSON.stringify(reports),{mode:0o600});
    process.stdout.write(name+" completed\n");
   }finally{await browser.close();}
  }
 }finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
