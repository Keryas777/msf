import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";

const html=await readFile("docs/home.html","utf8");
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(m=>m[1]).find(s=>s.includes("async function refreshRosterDate"));
assert.ok(script,"freshness script exists");
const freshnessStyles=[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)]
  .map(match=>match[1]).find(css=>css.includes(".homeFreshnessDetail[open]"));
assert.ok(freshnessStyles,"freshness layout styles exist");
assert.doesNotMatch(html,/<details\b[^>]*class="homeFreshnessDetail"/,
  "admin detail panel is not shipped in the static page markup");
assert.doesNotMatch(html,/<p\b[^>]*id="homeCollectionDetail"/,
  "admin detail content is not shipped in the static page markup");

const browser=await ({chromium,webkit}[process.env.BROWSER||"chromium"]).launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH&&(!process.env.BROWSER||process.env.BROWSER==="chromium")?
    {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{});

async function activateSummary(summary){
  if(process.env.BROWSER==="webkit") await summary.evaluate(element=>element.click());
  else await summary.tap();
}

async function createScenario({role,previewMode=false}){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("https://collection.test/**",route=>route.fulfill({
    body:"<!doctype html>",contentType:"text/html"
  }));
  await page.goto("https://collection.test/");
  await page.setContent('<section class="homeRosterUpdate"><div class="homeFreshnessIndicators"><div id="homeRosterUpdatedAt"></div><div id="homeInfosFreshness"></div></div></section>');
  await page.addStyleTag({content:freshnessStyles});
  await page.evaluate(({role,previewMode})=>{
    window.testOffline=false;
    const stamp=new Date().toISOString();
    window.LoSP_AUTH_READY=Promise.resolve({ok:true,role,previewMode});
    window.fetch=async url=>{
      if(window.testOffline)throw Error("offline");
      const value=String(url);
      const data=value.includes("member-data-freshness")?{version:1,alliances:{
        zeus:{rostersCapturedAt:stamp,infosCapturedAt:stamp}}}:
        value.includes("alliances.json")?[{key:"zeus",name:"Zeus",group:"losp"}]:
        {version:1,status:"ok",alliances:[
          {name:"Zeus",status:"connected",collectable:true},
          {name:"Pending",status:"awaiting-connection",collectable:false}
        ]};
      return {ok:true,json:async()=>data};
    };
  },{role,previewMode});
  await page.addScriptTag({content:script});
  await page.waitForFunction(()=>document.querySelector("#homeRosterUpdatedAt")?.textContent.includes("1/1"));
  return {page,errors};
}

try{
  const owner=await createScenario({role:"admin"});
  const detail=owner.page.locator(".homeFreshnessDetail");
  assert.equal(await detail.count(),1,"authenticated administrator gets the detail control");
  await owner.page.waitForFunction(()=>document.querySelector("#homeCollectionDetail")?.textContent.includes("1 en attente"));
  assert.match(await owner.page.locator("#homeCollectionDetail").textContent(),/1 en attente/);
  const summary=owner.page.locator(".homeFreshnessDetail summary");
  if(process.env.BROWSER==="webkit"){
    const hit=await summary.evaluate(element=>{
      const rect=element.getBoundingClientRect();
      const target=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
      return {rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},
        target:target?{tag:target.tagName,id:target.id,className:String(target.className)}:null};
    });
    console.log("summary hit test:",JSON.stringify(hit));
  }
  await activateSummary(summary);
  assert.equal(await detail.evaluate(element=>element.open),true,"first activation opens details");
  assert.equal(await detail.evaluate(element=>getComputedStyle(element).position),"static",
    "opened details stay in normal document flow");
  const geometry=await owner.page.evaluate(()=>{
    const summary=document.querySelector(".homeFreshnessDetail summary").getBoundingClientRect();
    const text=document.querySelector("#homeCollectionDetail").getBoundingClientRect();
    return {summaryBottom:summary.bottom,textTop:text.top};
  });
  assert.ok(geometry.textTop>=geometry.summaryBottom-1,"detail text follows its summary without overlap");
  await activateSummary(summary);
  assert.equal(await detail.evaluate(element=>element.open),false,"second activation closes details");
  await owner.page.evaluate(()=>window.dispatchEvent(new CustomEvent("losp:auth-ready",{
    detail:{ok:true,role:"member",previewMode:true}
  })));
  assert.equal(await detail.count(),0,"changing the simulated role removes the panel immediately");
  await owner.page.evaluate(()=>{
    window.testOffline=true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await owner.page.waitForFunction(()=>document.querySelector("#homeRosterUpdatedAt")?.textContent.includes("indisponibles"));
  assert.deepEqual(owner.errors,[]);
  await owner.page.close();

  for(const session of [
    {role:"member",previewMode:true},
    {role:"guest",previewMode:true},
    {role:"admin",previewMode:true}
  ]){
    const player=await createScenario(session);
    assert.equal(await player.page.locator(".homeFreshnessDetail").count(),0,
      "players and simulated roles never receive the admin detail panel");
    assert.match(await player.page.locator("#homeRosterUpdatedAt").innerText(),/1\/1/,
      "freshness indicators stay available");
    assert.deepEqual(player.errors,[]);
    await player.page.close();
  }
}finally{
  await browser.close();
}
