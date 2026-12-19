"use strict";
// Loopback-only targeted OCR control. Inputs and outputs are private.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const [rootArg,jobsPath,out]=process.argv.slice(2),root=path.resolve(rootArg);
const jobs=JSON.parse(fs.readFileSync(jobsPath));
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
    const page=await browser.newPage();await page.goto(origin);
    await page.evaluate(async()=>{window.trial=await WarResultsVisionEngine.loadIdentityCandidate();});
    const rows=[];
    for(const job of jobs){
     const result=await page.evaluate(async({primary,asymmetric})=>{
      const bitmap=async png=>createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"}));
      const a=await bitmap(primary),b=await bitmap(asymmetric);
      const rect=im=>({x:0,y:0,width:im.width,height:im.height});
      try{
       const p=await trial.read(a,rect(a),11),s=await trial.read(a,rect(a),7),t=await trial.read(b,rect(b),7);
       const clean=x=>String(x.data.text||"").replace(/\s+/gu," ").trim().normalize("NFC");
       const triggered=!clean(p)||p.data.confidence<35;
       const chosen=WarResultsIdentityEngine.arbitrateReads(p,triggered?s:null,"opponent");
       return {primary:{text:clean(p),confidence:p.data.confidence},same7:{text:clean(s),confidence:s.data.confidence},
        asymmetric7:{text:clean(t),confidence:t.data.confidence},triggered,chosen:chosen.text,
        conflict:chosen.conflict,alternatives:chosen.alternatives};
      }finally{a.close();b.close();}
     },job);
     rows.push({rank:job.rank,...result});
    }
    await page.evaluate(()=>trial.release());
    reports.push({name,rows});
   }finally{await browser.close();}
  }
  fs.writeFileSync(out,JSON.stringify(reports),{mode:0o600,flag:"wx"});
 }finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
