import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium, webkit, devices } from "playwright";

const root = fileURLToPath(new URL("../docs/", import.meta.url));
const teams = [
  {team:"Incroyables Avengers",mode:"Raid",characters:["Hulk","SpiderMan","BladeMighty","RachelColeAlves","SpiderWomanJulia"]},
  {team:"Champions",mode:"Raid",characters:["MsMarvel","AmadeusCho","UltSpiderMan","MoonGirl","NovaSamAlexander"]}
];
const ids = teams.flatMap(t=>t.characters);
const classes = ["striker","raider","striker","raider","skirmisher",
  "skirmisher","skirmisher","striker","striker","raider"];
const roster = {player:"Example",alliance:"zeus",chars:{},iso:{}};
ids.forEach((id,i)=>{
  const key=id.toLowerCase();
  roster.chars[key]={power:1000,level:110,gear:21,isoMax:i<5?15:14};
  roster.iso[key]={isoClass:classes[i],isoColor:i<5?"orange":"purple"};
});
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  const js=body=>{res.setHeader("Content-Type","text/javascript");res.end(body);};
  if(pathname==="/auth-guard.js")return js(
    'document.documentElement.classList.remove("authChecking");window.LoSP_SESSION={ok:true,role:"admin"};window.LoSPAccess={isAllianceAllowed:()=>true};');
  if(pathname==="/alliance-data.js")return js(
    'window.LoSPAllianceData={load:async()=>({infos:[],joueurs:[{player:"Example",alliance:"zeus"}],warnings:[]}),showWarnings:()=>{}}');
  const data = pathname==="/data/teams.json"?teams:
    pathname==="/data/rosters_zeus.json"?[roster]:
    pathname==="/data/msf-characters.json"?ids.map(id=>({id,nameKey:id,nameFr:id,portraitUrl:""})):null;
  if(data){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(data));}
  const file=path.resolve(root,"."+(pathname==="/"?"/joueur.html":pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
  const type={".js":"text/javascript",".css":"text/css",".json":"application/json",
    ".html":"text/html",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",
    ".webmanifest":"application/manifest+json"}[path.extname(file)]||"application/octet-stream";
  res.setHeader("Content-Type",type);
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
try {
  for(const [name,engine,device,extra] of [
    ["iOS WebKit",webkit,"iPhone 13",{}],
    ["Android Chromium",chromium,"Pixel 5",{}],
    ["Discord viewport",chromium,"iPhone 13",{userAgent:"Mozilla/5.0 Discord/1.0"}],
    ["PWA",chromium,"Pixel 5",{}]
  ]){
    const {defaultBrowserType,...options}=devices[device];
    const browser=await engine.launch({headless:true});
    try {
      const context=await browser.newContext({...options,...extra});
      const page=await context.newPage();
      const errors=[];
      page.on("pageerror",error=>errors.push(String(error)));
      await page.goto(base+"/joueur.html");
      if(name==="PWA"){
        await page.evaluate(async()=>{
          await navigator.serviceWorker.register("./sw.js");
          await navigator.serviceWorker.ready;
        });
        await page.reload();
        await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      }
      await page.locator('[data-mode="Raid"]').click();
      await page.waitForSelector(".playerCharIso img.isoTierArtwork--orange");
      assert.equal(await page.locator(".playerCharIso img.isoTierArtwork--orange").count(),5,name);
      assert.equal(await page.locator(".playerCharIso img:not(.isoTierArtwork--orange)").count(),5,name);
      assert.deepEqual(await page.locator(".playerCharIso img.isoTierArtwork--orange")
        .evaluateAll(images=>images.map(img=>[img.dataset.isoArtwork,getComputedStyle(img).filter.includes("hue-rotate")])),
        Array.from({length:5},()=>["provisional-recolor",true]),name);
      assert.deepEqual(errors,[],name);
      console.log(name+": 5 T4, 5 T3");
      await context.close();
    } finally { await browser.close(); }
  }
} finally { await new Promise(resolve=>server.close(resolve)); }
