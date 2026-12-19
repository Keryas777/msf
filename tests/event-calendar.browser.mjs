import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";

const root=fileURLToPath(new URL("../docs/",import.meta.url));
const fixture=JSON.parse(await readFile(new URL("./fixtures/event-calendar-20261219.json",import.meta.url)));
const stamp=fixture.comparisonAt;
const snapshot={schemaVersion:1,status:"ok",source:"verified-daily-game-events",updatedAt:stamp,
  total:fixture.events.length,count:fixture.events.length,pages:2,locale:"fr",localizationStatus:"verified",
  events:fixture.events,eventEligibility:{version:1,source:"scopely-player-events",scope:"player-events",
    status:"complete",observedAt:stamp,catalogUpdatedAt:stamp,eligibleEventIds:fixture.eligibleEventIds}};
let missing=false;
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".webp":"image/webp"};
const server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  if(path==="/data/evenements-snapshot.json"){
    res.writeHead(200,{"content-type":"application/json"});
    res.end(JSON.stringify(missing?{...snapshot,eventEligibility:undefined}:snapshot));return;
  }
  if(path==="/auth-guard.js"){
    res.writeHead(200,{"content-type":"text/javascript"});
    res.end("document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.remove('authChecking'));");return;
  }
  const file=resolve(root,"."+path);
  if(!file.startsWith(resolve(root)+sep)){res.writeHead(403);res.end();return;}
  try{const bytes=await readFile(file);res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"});res.end(bytes);}
  catch{res.writeHead(404);res.end();}
});
await new Promise(done=>server.listen(0,"127.0.0.1",done));
const engine=process.env.BROWSER==="webkit"?webkit:chromium;
let browser;
try{
  browser=await engine.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});
  await context.addInitScript(ms=>{Date.now=()=>ms;},Date.parse(stamp));
  const page=await context.newPage(),errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:"+server.address().port+"/evenements.html");
  await page.waitForFunction(()=>document.querySelector("#stat-objectives")?.textContent==="80");
  assert.equal(await page.locator("#stat-current").textContent(),"14");
  await page.locator("#tab-current").click();
  assert.deepEqual(await page.locator(".ev-calendar-group-count").allTextContents(),["7","2","5"]);
  missing=true;
  await page.reload();
  await page.waitForFunction(()=>document.querySelector("#events-objectives")?.textContent.includes("indisponible"));
  assert.equal(await page.locator("#stat-objectives").textContent(),"—");
  assert.deepEqual(errors,[]);
  console.log((process.env.BROWSER||"chromium")+" classic mobile calendar passed");
}finally{
  await browser?.close();
  await new Promise(done=>server.close(done));
}
