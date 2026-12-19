"use strict";
// Loopback-only UI qualification. Pass a prepared preview and a private development capture.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const root=path.resolve(process.argv[2]),capture=path.resolve(process.argv[3]);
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
  const origin="http://127.0.0.1:"+server.address().port,results=[];
  try {
    for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
      const browser=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?
        {executablePath:process.env.IDENTITY_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
      const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
      const violations=[],errors=[];
      page.on("request",r=>{if(r.method()!=="GET"||(!r.url().startsWith(origin+"/")&&!/^(blob|data):/.test(r.url())))
        violations.push(r.method()+" "+r.url().split("/")[0]);});
      page.on("pageerror",e=>errors.push(e.message));
      try {
        await page.goto(origin);
        await page.locator("#captureInput").setInputFiles(capture);
        if(process.argv[4]){
          await page.locator("#identityPackInput").evaluate(el=>{
            for(let p=el;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
          });
          await page.locator("#identityPackInput").setInputFiles(path.resolve(process.argv[4]));
          await page.locator("#identityPackSelect").selectOption("progressive");
          await page.waitForFunction(()=>!document.querySelector("#runIdentityCandidate").disabled);
        }
        await page.locator("#runIdentityCandidate").click();
        await page.waitForFunction(()=>document.querySelector("#exportIdentityCandidate").disabled===false,{},{timeout:120000});
        const data=JSON.parse(await page.locator("#identityExperimentResults").textContent());
        if(data.length!==2||data.some(x=>x.error)||!await page.locator("#identityCropEditor").isVisible())
          throw Error("Candidate UI failed: "+JSON.stringify(data.map(x=>({error:x.error}))));
        const review=page.locator("#identityQuickProposals details").first();
        if(!await review.count())throw Error("Missing field review");
        await review.locator("summary").click();
        const reviewText=await review.textContent();
        for(const label of ["OCR initial PSM 11","Autres lectures OCR","Meilleure hypothèse combinée","Suggestion prudente","Transcription humaine"])
          if(!reviewText.includes(label))throw Error("Missing review label "+label);
        await page.locator("#identityCropEditor").evaluate(el=>{
          for(let p=el;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
        });
        await page.waitForFunction(()=>document.querySelector("#identityCropSource").naturalWidth>0);
        await page.locator("#identityCropX").evaluate(el=>{el.value=String(Number(el.value)+1);el.dispatchEvent(new Event("input",{bubbles:true}));});
        await page.locator("#identityCropRead").click();
        await page.waitForFunction(()=>document.querySelector("#identityCropStatus").textContent.includes("Zone relue"),{},{timeout:120000});
        await page.locator("#identityCropText").fill("A😀B");
        await page.locator("#identityCropPoint").evaluate(el=>el.closest("details").open=true);
        await page.locator("#identityCropPoint").selectOption("1");
        await page.locator("#identityCropReplacement").fill("é");
        await page.locator("#identityCropReplace").evaluate(el=>el.click());
        if(await page.locator("#identityCropText").inputValue()!=="AéB")throw Error("Unicode edit failed");
        await page.locator("#identityCropAccept").click();
        const downloadPromise=page.waitForEvent("download");
        await page.locator("#exportIdentityCandidate").evaluate(el=>el.click());
        const download=await downloadPromise;
        const payload=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
        if(!payload.results[0].ocr.diagnostics.ocrEvidence?.length||payload.diagnostics.ocrReads<2||payload.diagnostics.manualOcrReads<1||
          !payload.results[0].reviewProvenance||(process.argv[4]&&payload.diagnostics.candidates<1)||violations.length||errors.length)
          throw Error("Diagnostics or network check failed "+JSON.stringify({violations,errors}));
        results.push({browser:name,fields:data.length,diagnostics:payload.diagnostics,
          manualReview:true,externalRequests:violations.length,pageErrors:errors.length});
      }finally{await browser.close();}
    }
    console.log(JSON.stringify(results));
  }finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
