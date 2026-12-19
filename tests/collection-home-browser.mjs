import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const html=await readFile("docs/home.html","utf8");
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(m=>m[1]).find(s=>s.includes("async function refreshRosterDate"));
assert.ok(script);
const browser=await ({chromium,webkit}[process.env.BROWSER||"chromium"]).launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH&&(!process.env.BROWSER||process.env.BROWSER==="chromium")?
    {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://collection.test/**",route=>route.fulfill({body:"<!doctype html>",contentType:"text/html"}));
 await page.goto("https://collection.test/");
 await page.setContent('<div id="homeRosterUpdatedAt"></div><div id="homeInfosFreshness"></div><p id="homeCollectionDetail"></p>');
 await page.evaluate(()=>{
   window.testOffline=false;
   const stamp=new Date().toISOString();
   window.fetch=async url=>{
     if(window.testOffline)throw Error("offline");
     const s=String(url);
     const data=s.includes("member-data-freshness")?{version:1,alliances:{
       zeus:{rostersCapturedAt:stamp,infosCapturedAt:stamp}}}:
       s.includes("alliances.json")?[{key:"zeus",name:"Zeus",group:"losp"}]:
       {version:1,status:"ok",alliances:[{name:"Zeus",status:"connected",collectable:true},
         {name:"Pending",status:"awaiting-connection",collectable:false}]};
     return {ok:true,json:async()=>data};
   };
 });
 await page.addScriptTag({content:script});
 await page.waitForFunction(()=>document.querySelector("#homeRosterUpdatedAt")?.textContent.includes("1/1"));
 assert.match(await page.locator("#homeCollectionDetail").innerText(),/1 en attente/);
 await page.evaluate(()=>{window.testOffline=true;document.dispatchEvent(new Event("visibilitychange"));});
 await page.waitForFunction(()=>document.querySelector("#homeRosterUpdatedAt")?.textContent.includes("indisponibles"));
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
