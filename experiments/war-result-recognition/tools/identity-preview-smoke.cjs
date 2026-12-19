"use strict";
// Local synthetic smoke test for a prepared preview directory. Requires Playwright.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright");
const root=path.resolve(process.argv[2]),model=process.argv[3],header=fs.readFileSync(path.join(root,"_headers"),"utf8").match(/Content-Security-Policy: (.+)/)[1];
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".wasm":"application/wasm",".gz":"application/octet-stream"};
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,"http://localhost").pathname;if(name==="/")name="/index.html";
 const file=path.resolve(root,"."+name);
 if(!file.startsWith(root+"/")||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader("Content-Security-Policy",header);res.setHeader("Content-Type",types[path.extname(file)]||"text/plain");fs.createReadStream(file).pipe(res);
});
(async()=>{await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
try{for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
 const b=await type.launch(name==="chromium"&&process.env.IDENTITY_CHROMIUM_PATH?{executablePath:process.env.IDENTITY_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
 const page=await b.newPage(),external=[],errors=[];
 page.on("request",r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith("blob:")&&!r.url().startsWith("data:"))external.push(r.url().split("/")[2]);});
 page.on("pageerror",e=>errors.push(e.message));
 try{await page.goto(origin);if(model)await page.locator("#identityOcrModelInput").setInputFiles(model);
 const result=await page.evaluate(async(useModel)=>{
  const canvas=document.createElement("canvas");canvas.width=450;canvas.height=90;
  const c=canvas.getContext("2d");c.fillStyle="white";c.fillRect(0,0,450,90);c.fillStyle="black";c.font="bold 44px Arial";c.fillText("VISION TEST",15,60);
  const blob=await new Promise(r=>canvas.toBlob(r));const file=new File([blob],"synthetic.png",{type:"image/png"});
  const rect={x:0,y:0,width:450,height:90};
  if(useModel){
    const trial=await WarResultsVisionEngine.createIdentityOcrTrial(document.querySelector("#identityOcrModelInput").files[0]);
    try {const result=await WarResultsVisionEngine.analyzeIdentityTrial(file,"localAlliance",rect,trial);return {value:result.value};}
    finally {await trial.release();}
  }
  const result=await WarResultsVisionEngine.analyzeField(file,"localAlliance",rect);
  return {value:result.value};
 },Boolean(model));if(result.value!=="VISION TEST"||external.length||errors.length)
  throw Error("Preview smoke failed: "+JSON.stringify({name,result,external,errors}));
  console.log(name+" local OCR and network checks passed");}finally{await b.close();}
}}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
