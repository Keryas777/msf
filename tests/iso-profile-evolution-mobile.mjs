import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const root = fileURLToPath(new URL("../docs/", import.meta.url));
const alliance = [{ key:"zeus", name:"Zeus", group:"losp", active:true }];
const players = [{ player:"Example", alliance:"zeus" }];
const roster = { player:"Example", alliance:"zeus",
  chars:{ cyclopsmighty:{power:900000,level:110,gear:21,yellowStars:7,redStars:7,diamonds:3,isoMax:18} },
  iso:{ CyclopsMighty:{isoClass:"raider",isoColor:"orange",isoClassLevel:18} } };
const dates = ["2026-11-29","2026-12-06"];
const snapshots = Object.fromEntries(dates.map((date,i)=>[date,{
  player:"Example",alliance:"zeus",
  chars:{bastion:{power:1000,isoMax:i?18:14}},
  iso:{bastion:{isoClass:"raider",isoColor:i?"orange":"purple",isoClassLevel:i?18:14}}
}]));
const png = fs.readFileSync(path.join(root,"assets/iso8/ICON_EXTRA_ABILITY_ISO8_ASSASSIN_4.png"));
const server = http.createServer((req,res)=>{
  const pathname = new URL(req.url,"http://localhost").pathname.replace(/^\/msf(?=\/|$)/,"");
  const js = text=>{res.setHeader("Content-Type","text/javascript");res.end(text);};
  const json = data=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify(data));};
  if(pathname==="/auth-guard.js")return js(
    'window.LoSP_SESSION={ok:true,role:"admin"};window.LoSP_AUTH_READY=Promise.resolve();'+
    'window.LoSPAccess={isAllianceAllowed:()=>true};document.documentElement.classList.remove("authChecking");');
  if(pathname==="/alliances.js")return js(
    'window.LoSPAlliances={getAllianceMeta:()=>null,loadAlliances:async()=>{}};');
  if(pathname==="/alliance-data.js")return js('window.LoSPAllianceData={showWarnings:()=>{}};');
  if(pathname==="/roster-loader.js")return js(
    'window.LoSPRosterLoader={load:async()=>['+JSON.stringify(roster)+'],loadMany:async()=>({rosters:['+
    JSON.stringify(roster)+'],warnings:[]})};');
  if(pathname==="/evolution-history.js")return js(
    'window.LoSPEvolutionHistory={isGuestAlliance:()=>false,loadIndex:async()=>('+JSON.stringify({
      historyIndex:{players:{example:{name:"Example",currentAlliance:"zeus",checkpoints:dates}}},
      warnings:[],guestAlliances:[]
    })+'),player:async(a,p,d)=>('+JSON.stringify(snapshots)+')[d]};');
  const data = {"/data/alliances.json":alliance,"/data/joueurs.json":players,
    "/data/player-aliases.json":{aliases:{}}};
  if(Object.hasOwn(data,pathname))return json(data[pathname]);
  const file=path.resolve(root,"."+pathname);
  if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
    res.writeHead(404);return res.end();
  }
  const type={".js":"text/javascript",".css":"text/css",".html":"text/html",
    ".json":"application/json",".png":"image/png"}[path.extname(file)]||"application/octet-stream";
  res.setHeader("Content-Type",type);
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/msf/";
try{
  for(const [name,engine] of [["Chromium",chromium],["WebKit",webkit]]){
    if(process.env.ISO_BROWSER&&process.env.ISO_BROWSER!==name)continue;
    const options={headless:true};
    if(name==="Chromium"&&process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
      options.executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    const browser=await engine.launch(options);
    try{
      for(const width of [320,375,390,430]){
        const context=await browser.newContext({viewport:{width,height:850},isMobile:true,hasTouch:true});
        await context.route("https://assets.marvelstrikeforce.com/**",route=>
          route.fulfill({contentType:"image/png",body:png}));
        const page=await context.newPage(),errors=[];
        page.on("pageerror",error=>errors.push(String(error)));
        await page.goto(base+"evolution.html");
        await page.locator('#periodSelect').selectOption("custom");
        await page.locator(".evolutionChange").filter({hasText:"ISO"}).first().waitFor();
        const icons=page.locator(".evolutionChange").filter({hasText:"ISO"}).first().locator("img");
        assert.equal(await icons.count(),2);
        assert.match(await icons.nth(0).getAttribute("src"),/_3_/);
        assert.match(await icons.nth(1).getAttribute("src"),/assets\/iso8\//);
        await page.waitForFunction(()=>[...document.querySelectorAll(".evolutionIsoIcon")]
          .every(img=>img.complete&&img.naturalWidth===128));
        const comparison=await page.locator(".evolutionChange").filter({hasText:"ISO"}).first().innerText();
        assert.match(comparison,/Niv\. 4/);assert.match(comparison,/Niv\. 3/);
        assert.doesNotMatch(comparison,/ISO max/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.goto(base+"historique-personnages.html?personnage=CyclopsMighty");
        await page.locator('[data-profile-tab="players"]').click();
        await page.locator(".profileIsoIcon").waitFor();
        assert.match(await page.locator(".profileIsoIcon").getAttribute("src"),/GAMBLER_4/);
        assert.match(await page.locator(".profileIsoBadge").innerText(),/Fantassin.*Niv\. 3/);
        await page.waitForFunction(()=>{const img=document.querySelector(".profileIsoIcon");return img?.complete&&img.naturalWidth===128;});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.locator("#profile-toggle-all").click();
        await page.getByText("Coche au moins une alliance.").waitFor();
        await page.locator("#profile-toggle-all").click();
        await page.locator(".profileIsoIcon").waitFor();
        assert.deepEqual(errors,[]);
        await context.close();
        console.log(name+" "+width+" : Évolution et Codex");
      }
    }finally{await browser.close();}
  }
}finally{await new Promise(resolve=>server.close(resolve));}
