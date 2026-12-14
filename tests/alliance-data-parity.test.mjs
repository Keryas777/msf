import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";

const source=await readFile(new URL("../docs/alliance-data.js",import.meta.url),"utf8");
const loader=await readFile(new URL("../docs/roster-loader.js",import.meta.url),"utf8");
const signed="v1."+"R".repeat(60)+"."+"T".repeat(43);
const registry=[
  {key:"zeus",sourceKey:"zeus",name:"Zeus",group:"losp"},
  {key:"marines",sourceKey:"marines",name:"MARINES",group:"marines"},
  {key:"endgame-revolution-red",sourceKey:"endgame-revolution-red",name:"ENDGAME R-évolution",group:"endgame"},
  {key:"endgame-revolution-orange",sourceKey:"endgame-revolution-orange",name:"ENDGAME R-évolution",group:"endgame"}
];
const info=(name,alliance)=>({name,alliance,tcp:500000000,
  war_mvp:30,icon:"https://assets.marvelstrikeforce.com/imgs/icon.png",
  frame:"",rank:"captain",rosterShare:false,stp:22000000,
  latestArena:12,charactersCollected:380});
const roster=(player,alliance,power)=>({player,alliance,
  chars:{blob:{power}},iso:{blob:{isoClass:"raider",isoColor:"purple"}}});
function setup(role,keys,{token=signed,missing=false,publishedGuest=false,
                         publishedDirectory=false,badInfoKeys=[],guestResponse=null}={}){
  const calls=[];
  const byKey=new Map(registry.map(x=>[x.key,x]));
  const window={LoSP_SESSION:{ok:true,role,allowedAlliances:keys},
    LoSP_AUTH_READY:Promise.resolve(),
    LoSPAlliances:{loadAlliances:async()=>registry,
      getKnownAlliances:()=>registry,
      getAllianceKey:value=>{
        const text=String(value||"");
        return byKey.has(text)?text:registry.find(a=>a.name===text)?.key||text;
      },
      getAllianceMeta:value=>byKey.get(value)||
        registry.find(a=>a.name===value)||null},
    LoSPAccess:{isAllianceAllowed:value=>keys.includes(
      byKey.has(value)?value:registry.find(a=>a.name===value)?.key)}
  };
  const fetch=async(url,options)=>{
    calls.push({url,options});
    if(url.startsWith("./data/infos.json"))
      return Response.json([info("Zeus member","Zeus"),info("SECRET","marines")]);
    if(url.startsWith("./data/joueurs.json"))
      return Response.json([{player:"Zeus member",alliance:"Zeus"},
        ...(publishedDirectory?[
          {player:"Public Marine",alliance:"marines"},
          {player:"Public Red",alliance:"endgame-revolution-red"},
          {player:"Public Orange",alliance:"endgame-revolution-orange"}
        ]:[])]);
    if(url.startsWith("./data/rosters_")){
      if(missing)return new Response(null,{status:503});
      const key=String(url).split("rosters_")[1]?.split(".json")[0];
      if(key==="zeus")return Response.json([roster("Zeus member","Zeus",100)]);
      if(!publishedGuest)return new Response(null,{status:404});
      const rosterData={
        marines:[roster("Static Marine","marines",9999)],
        "endgame-revolution-red":[roster("Shared Name","endgame-revolution-red",1234)],
        "endgame-revolution-orange":[roster("Shared Name","endgame-revolution-orange",5678)]
      };
      return Response.json(rosterData[key]||[]);
    }
    if(missing)return new Response(null,{status:503});
    if(guestResponse&&url.includes("/api/secure/")){
      const override=guestResponse(url);
      if(override)return override;
    }
    if(url.includes("/guest-infos"))
      return Response.json({status:"ok",kind:"authorized-guest-infos",
        alliances:keys.filter(x=>x!=="zeus").map(key=>({
          alliance:key,state:"complete",
          players:badInfoKeys.includes(key)?[{
            ...info("Shared Name",key),tcp:"invalid"}]:
            [info("Shared Name",key),info("Not sharing",key)]
        }))});
    if(url.includes("/guest-rosters"))
      return Response.json({status:"ok",kind:"authorized-guest-rosters",
        alliance:new URL(url).searchParams.get("alliance"),
        state:"complete",rosters:[
          roster("Shared Name",new URL(url).searchParams.get("alliance"),200)
        ]});
    throw Error("unexpected request "+url);
  };
  const context={window,localStorage:{getItem:()=>token},fetch,
    document:{},Date,URL,Set,Map,Number,Object,Array,String,RegExp,
    encodeURIComponent,console};
  runInNewContext(loader,context);
  runInNewContext(source,context);
  return {window,calls};
}
const load=(x,options)=>x.window.LoSPAllianceData.load(options);
test("MARINES gets complete Infos, non-sharing membership and authorized rosters",async()=>{
  const x=setup("guest",["marines"]);
  const result=await load(x,{infos:true,joueurs:true,rosters:true});
  assert.equal(result.infos.length,2);
  assert.equal(result.infos[0].stp,22000000);
  assert.equal(result.infos[0].rosterShare,false);
  assert.equal(result.joueurs.length,2);
  assert.equal(result.rosters.length,1);
  assert.equal(result.rosters[0].chars.blob.power,200);
  assert.equal(x.calls.filter(c=>c.url.startsWith("./data/")).length,3);
  assert.ok(x.calls.filter(c=>c.url.includes("/api/secure/"))
    .every(c=>c.options.headers.Authorization==="Bearer "+signed));
  assert.equal(result.warnings.length,0);
});
test("LoSP members keep existing public sources without private calls",async()=>{
  const x=setup("member",["zeus"]);
  const r=await load(x,{infos:true,joueurs:true,rosters:true});
  assert.deepEqual(Array.from(r.infos,p=>p.name),["Zeus member"]);
  assert.deepEqual(Array.from(r.rosters,p=>p.player),["Zeus member"]);
  assert.deepEqual(Array.from(r.joueurs,p=>p.player),["Zeus member"]);
  assert.equal(x.calls.length,3);
  assert.ok(x.calls.every(c=>c.url.startsWith("./data/")));
});
test("admin combines LoSP and distinct same-named ENDGAME groups safely",async()=>{
  const keys=["zeus","endgame-revolution-red","endgame-revolution-orange"];
  const x=setup("admin",keys);
  const r=await load(x,{infos:true,joueurs:true,rosters:true});
  assert.equal(r.infos.length,5);
  assert.equal(r.rosters.length,3);
  assert.equal(r.joueurs.length,5);
  assert.deepEqual(Array.from(r.infos.filter(p=>p.name==="Shared Name"),
    p=>p.alliance),["endgame-revolution-red","endgame-revolution-orange"]);
  assert.ok(x.calls.some(c=>c.url.includes("alliances=approved")));
});
test("legacy unsigned guest session receives no LoSP data and no R2 calls",async()=>{
  const x=setup("guest",["marines"],{token:"legacy-unsigned"});
  const r=await load(x,{infos:true,joueurs:true,rosters:true});
  assert.equal(r.infos.length,0);
  assert.equal(r.joueurs.length,0);
  assert.equal(r.rosters.length,0);
  assert.equal(x.calls.filter(c=>c.url.startsWith("./data/")).length,3);
  assert.equal(x.calls.filter(c=>c.url.includes("/api/secure/")).length,0);
  assert.match(r.warnings.join(" "),/signée nécessaire/);
});
test("guest API failure never falls back to public data or fabricates rosters",async()=>{
  const x=setup("guest",["marines"],{missing:true});
  const r=await load(x,{infos:true,joueurs:true,rosters:true});
  assert.equal(r.infos.length,0);
  assert.equal(r.joueurs.length,0);
  assert.equal(r.rosters.length,0);
  assert.match(r.warnings.join(" "),/HTTP 503/);
});
test("public guest directory is visible under the same authorized scope as LoSP",async()=>{
  const x=setup("guest",["marines"],{publishedDirectory:true});
  const result=await load(x,{joueurs:true,rosters:true});
  assert.deepEqual(Array.from(result.joueurs,p=>p.player),
    ["Public Marine","Shared Name","Not sharing"]);
  assert.equal(result.joueurs.some(p=>p.player==="Public Red"),false);
  assert.equal(result.joueurs.some(p=>p.player==="Zeus member"),false);
  assert.equal(result.joueurs.every(p=>p.alliance==="marines"),true);
});
test("public invited pseudonyms do not grant unsigned users private rosters",async()=>{
  const x=setup("guest",["marines"],{
    token:"legacy-unsigned",publishedDirectory:true});
  const result=await load(x,{joueurs:true,rosters:true});
  assert.deepEqual(Array.from(result.joueurs,p=>p.player),["Public Marine"]);
  assert.equal(result.rosters.length,0);
  assert.equal(x.calls.filter(c=>c.url.includes("/api/secure/")).length,0);
});
test("published GitHub guest rosters take precedence over private R2 projections",async()=>{
  const keys=["zeus","marines","endgame-revolution-red","endgame-revolution-orange"];
  const x=setup("admin",keys,{publishedGuest:true});
  const result=await load(x,{infos:true,joueurs:true,rosters:true});
  const rosters=result.rosters.filter(r=>r.alliance!=="Zeus");
  assert.equal(rosters.length,3);
  assert.equal(rosters.find(r=>r.alliance==="marines").chars.blob.power,9999);
  assert.deepEqual(Array.from(rosters.filter(r=>r.player==="Shared Name"),
    r=>r.chars.blob.power),[1234,5678]);
  assert.equal(x.calls.filter(c=>c.url.includes("/guest-rosters")).length,0,
    "published guests must not trigger redundant signed R2 roster reads");
  assert.equal(result.joueurs.filter(p=>p.player==="Shared Name" &&
    p.alliance.startsWith("endgame-")).length,2);
});
test("alliance pages load shared data before their consuming scripts",async()=>{
  for(const [page,script] of [
    ["index","app"],["iso","iso"],["joueur","joueur"]]){
    const html=await readFile(new URL("../docs/"+page+".html",import.meta.url),"utf8");
    assert.match(html,/roster-loader.js/);
    assert.match(html,/alliance-data.js/);
    assert.ok(html.indexOf("roster-loader.js")<html.indexOf("alliance-data.js"));
    assert.ok(html.indexOf("alliance-data.js")<html.indexOf(script+".js"));
  }
});

test("ISO and player pages scope same-named guest identities by alliance",async()=>{
  const iso=await readFile(new URL("../docs/iso.js",import.meta.url),"utf8");
  const player=await readFile(new URL("../docs/joueur.js",import.meta.url),"utf8");
  assert.match(iso,/const pKey = allianceK \+ ":" \+ normalizeKey\(player\)/);
  assert.match(iso,/ROSTER_ISO_MAP\.set\(pKey, out\)/);
  assert.match(player,/getSelectedInfo\(\) \{\s*return findInfoByPlayerKey\(state\.selectedPlayerKey\)/);
  assert.match(player,/sameAlliance\(i, allianceK\)/);
});

test("one malformed guest Infos receipt does not hide other authorized alliances",async()=>{
  const keys=["zeus","marines","endgame-revolution-red"];
  const x=setup("admin",keys,{badInfoKeys:["marines"]});
  const r=await load(x,{infos:true,joueurs:true});
  assert.deepEqual(Array.from(r.infos,p=>p.alliance),
    ["Zeus","endgame-revolution-red","endgame-revolution-red"]);
  assert.equal(r.infos.some(p=>p.alliance==="marines"),false);
  assert.equal(r.joueurs.some(p=>p.alliance==="marines"),false);
  assert.match(r.warnings.join(" "),/marines : données Infos invalides/);
  assert.equal(r.warnings.some(w=>w.includes("endgame-revolution-red")),false);
});

const infosReply=alliances=>Response.json({status:"ok",kind:"authorized-guest-infos",alliances});
const pendingConflict=()=>Response.json({status:"alliance-not-bound-or-not-approved"},{status:409});
test("admin rankings silently skip unapproved and not-yet-collected guests",async()=>{
  const keys=["zeus","marines","endgame-revolution-red","endgame-revolution-orange"];
  const x=setup("admin",keys,{guestResponse:url=>{
    if(url.includes("/guest-infos"))return infosReply([
      {alliance:"endgame-revolution-red",state:"not-collected",players:[]},
      {alliance:"endgame-revolution-orange",state:"complete",
        players:[info("Collected","endgame-revolution-orange")]}]);
    if(url.endsWith("alliance=marines"))return pendingConflict();
    if(url.endsWith("alliance=endgame-revolution-red"))return Response.json({
      status:"ok",kind:"authorized-guest-rosters",alliance:"endgame-revolution-red",
      state:"not-collected",rosters:[]});
  }});
  const result=await load(x,{joueurs:true,rosters:true});
  assert.equal(result.warnings.length,0);
  assert.deepEqual(Array.from(result.rosters,r=>r.alliance),["Zeus","endgame-revolution-orange"]);
  assert.deepEqual(Array.from(result.infos,p=>p.alliance),["Zeus","endgame-revolution-orange"]);
});
test("guest mixed scope retains approved Infos despite one pending approval",async()=>{
  const keys=["endgame-revolution-red","endgame-revolution-orange"];
  const x=setup("guest",keys,{guestResponse:url=>{
    const query=new URL(url).searchParams.get("alliances");
    if(!query)return;
    if(query.includes(",")||query===keys[0])return pendingConflict();
    return infosReply([{alliance:keys[1],state:"complete",players:[info("Ready",keys[1])]}]);
  }});
  const result=await load(x,{infos:true});
  assert.equal(result.warnings.length,0);
  assert.deepEqual(Array.from(result.infos,p=>p.name),["Ready"]);
});
test("invalid collected Infos and explicit guest omissions remain warnings",async()=>{
  const x=setup("admin",["marines"],{guestResponse:url=>url.includes("/guest-infos")?
    infosReply([{alliance:"marines",state:"invalid-snapshot",players:[]}]):null});
  assert.equal((await load(x,{infos:true})).warnings.length,1);
  const y=setup("guest",["marines"],{guestResponse:url=>url.includes("/guest-infos")?infosReply([]):null});
  assert.match((await load(y,{infos:true})).warnings.join(" "),/aucune réponse Infos/);
});
