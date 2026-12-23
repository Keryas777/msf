import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const root = fileURLToPath(new URL("../docs/", import.meta.url));
const ids = ["Hulk","SpiderMan","BladeMighty","RachelColeAlves","SpiderWomanJulia",
  "MsMarvel","AmadeusCho","UltSpiderMan","MoonGirl","NovaSamAlexander"];
const classes = ["striker","raider","striker","raider","skirmisher",
  "skirmisher","skirmisher","striker","striker","raider"];
const teams = [
  {team:"Incroyables Avengers",mode:"Raid",characters:ids.slice(0,5)},
  {team:"Champions",mode:"Raid",characters:ids.slice(5)}
];
const roster = {player:"Example",alliance:"zeus",chars:{},iso:{}};
ids.forEach((id,i)=>{
  roster.chars[id.toLowerCase()]={power:1000,level:110,gear:21,isoMax:15};
  roster.iso[id.toLowerCase()]={isoClass:classes[i],isoColor:i<5?"orange":"purple",isoClassLevel:15};
});
const placeholder = fs.readFileSync(path.join(root,"assets/iso8/ICON_EXTRA_ABILITY_ISO8_ASSASSIN_4.png"));
const swSource=fs.readFileSync(path.join(root,"sw.js"),"utf8");
const coreBlock=swSource.split("const CORE_ASSETS = [")[1].split("];")[0];
const corePaths=new Set([...coreBlock.matchAll(/"\.\/([^"?]*)/g)].map(m=>"/"+m[1]));
const server=http.createServer((req,res)=>{
  const raw=new URL(req.url,"http://localhost").pathname;
  const pathname=raw.replace(/^\/msf(?=\/|$)/,"")||"/";
  const js=body=>{res.setHeader("Content-Type","text/javascript");res.end(body);};
  if(pathname==="/auth-guard.js")return js(
    'document.documentElement.classList.remove("authChecking");window.LoSP_SESSION={ok:true,role:"admin"};window.LoSPAccess={isAllianceAllowed:()=>true};');
  if(pathname==="/alliance-data.js")return js(
    'window.LoSPAllianceData={load:async()=>({infos:[],joueurs:[{player:"Example",alliance:"zeus"}],warnings:[]}),showWarnings:()=>{}};');
  const data=pathname==="/data/teams.json"?teams:
    pathname==="/data/rosters_zeus.json"?[roster]:
    pathname==="/data/msf-characters.json"?ids.map(id=>({id,nameKey:id,nameFr:id,portraitUrl:""})):null;
  if(data){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(data));}
  const file=path.resolve(root,"."+(pathname==="/"?"/joueur.html":pathname));
  if(!file.startsWith(root)){res.writeHead(403);return res.end();}
  if(!fs.existsSync(file)){
    // The isolated fixture substitutes unrelated shell assets during SW installation.
    if(corePaths.has(pathname)){
      res.writeHead(200);return res.end("fixture");
    }
    // Unrelated PWA shell assets are outside this isolated fixture.
    if(["/home.html","/war-choose.html","/install-banner.js",
      "/admin-renseignements-guerre.html","/admin-renseignements-guerre.css",
      "/admin-renseignements-guerre.js","/renseignements-guerre.html",
      "/renseignements-guerre.css","/renseignements-guerre.js","/data/war-intelligence.json",
      "/annuaire-alliances.html","/annuaire-alliances.css","/annuaire-alliances-page.js",
      "/alliance-directory.js","/data/alliance-directory.json","/alliance-ranking-locator.html",
      "/alliance-ranking-locator.css","/alliance-ranking-locator.js","/alliance-ranking-geometry.js",
      "/home.css","/HeaderHome.webp","/Contres.webp","/Battleworld.webp","/Classement.webp",
      "/ISO-8.webp","/HeaderStatGA.webp","/HistoryGA.webp","/ClassementDatas.webp",
      "/DonneesIndividuelles.webp","/icon-192.png","/icon-512.PNG"].includes(pathname)){
      res.writeHead(200);return res.end("fixture");
    }
    console.error("Missing fixture:",pathname);res.writeHead(404);return res.end();
  }
  const type={".js":"text/javascript",".css":"text/css",".json":"application/json",
    ".html":"text/html",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",
    ".webmanifest":"application/manifest+json"}[path.extname(file)]||"application/octet-stream";
  res.setHeader("Content-Type",type);
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/msf/";
try {
  for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
    if(process.env.ISO_BROWSER && process.env.ISO_BROWSER!==name)continue;
    const launch={headless:true};
    if(name==="Chromium"&&process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
      launch.executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    const browser=await engine.launch(launch);
    try {
      for(const width of [320,375,390,430])for(const mode of ["browser","Discord","PWA"]){
        const context=await browser.newContext({viewport:{width,height:850},
          isMobile:true,hasTouch:true,deviceScaleFactor:2,
          ...(mode==="Discord"?{userAgent:"Mozilla/5.0 Discord/1.0"}:{})});
        await context.route("https://assets.marvelstrikeforce.com/**",route=>
          route.fulfill({contentType:"image/png",body:placeholder}));
        const page=await context.newPage(),errors=[];
        page.on("pageerror",error=>errors.push(String(error)));
        await page.goto(base+"joueur.html");
        if(mode==="PWA"){
          await page.evaluate(async()=>Promise.race([
            (async()=>{await navigator.serviceWorker.register("./sw.js");await navigator.serviceWorker.ready;})(),
            new Promise((_,reject)=>setTimeout(()=>reject(Error("Service worker activation timed out")),15000))
          ]));
          await page.reload();
          await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
        }
        await page.locator('[data-mode="Raid"]').click();
        await page.waitForFunction(()=>document.querySelectorAll(".playerCharIso img").length===10);
        await page.waitForFunction(()=>{
          const local=[...document.querySelectorAll(".playerCharIso img")].filter(n=>n.src.includes("/assets/iso8/"));
          return local.length===5&&local.every(n=>n.complete&&n.naturalWidth===128);
        });
        const images=await page.locator(".playerCharIso img").evaluateAll(nodes=>
          nodes.map(n=>({src:n.src,width:n.naturalWidth,alt:n.alt})));
        assert.equal(images.filter(i=>i.src.includes("/assets/iso8/")).length,5);
        assert.equal(images.filter(i=>i.src.includes("_3_")).length,5);
        assert.ok(images.filter(i=>i.src.includes("/assets/iso8/")).every(i=>i.width===128));
        assert.ok(images.every(i=>i.alt.includes("ISO T")));
        assert.deepEqual(errors,[]);
        console.log(name+" "+width+" "+mode+" : 5 T4, 5 T3");
        await context.close();
      }
    } finally {await browser.close();}
  }
} finally {await new Promise(resolve=>server.close(resolve));}
