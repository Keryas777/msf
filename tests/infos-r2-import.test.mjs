import {test} from "node:test";
import assert from "node:assert/strict";
import {infoCampaign,validateInfoSnapshot,assertNoAmbiguousPlayers,
  completeInfoCohort,currentPlayerDirectory,publishedInfosAlliances}
  from "../scripts/lib/infos-r2-import.mjs";

const fp="a".repeat(64);
const campaign="2026-10-31-am";
const now=Date.parse("2026-10-31T05:00:00Z");
const row={name:"Edge",alliance:"LoSP Dionysos",tcp:200000000,war_mvp:4,
  icon:"https://assets.marvelstrikeforce.com/icon.png",
  frame:"https://assets.marvelstrikeforce.com/frame.png",
  rank:"captain",rosterShare:false,charactersCollected:360,
  level:{completedTier:110},latestArena:25,blitzWins:256,
  wwPoints:0,aid:42,qualifications:{type:"casual"}};
const receipt=()=>({version:1,kind:"alliance-infos-campaign",
  campaign,allianceFingerprint:fp,allianceName:"LoSP Dionysos",
  capturedAt:"2026-10-31T03:15:00Z",
  expiresAt:"2026-11-07T03:15:00Z",rows:[row]});

test("AM and PM campaigns reject invalid combinations",()=>{
  assert.equal(infoCampaign("2026-10-31","am"),campaign);
  assert.equal(infoCampaign("2026-10-31","pm"),"2026-10-31-pm");
  assert.throws(()=>infoCampaign("2026-10-32","am"));
});
test("full member card enrichment preserves the historical six-field contract",()=>{
  const result=validateInfoSnapshot(receipt(),fp,campaign,"Dionysos",now);
  assert.equal(result.length,1);
  assert.deepEqual(result[0],{...row,alliance:"Dionysos"});
  assert.equal(result[0].rosterShare,false); // Never exclude non-shared members.
});
test("missing optional profile statistics are not invented as zero",()=>{
  const r=receipt();r.rows=[{name:"Eki",alliance:"LoSP Dionysos",
    tcp:100,war_mvp:0,icon:"",frame:"",profileStatus:"unavailable"}];
  const result=validateInfoSnapshot(r,fp,campaign,"Dionysos",now);
  assert.equal(result[0].latestArena,undefined);
  assert.equal(result[0].war_mvp,0);
});
test("rejects stale, mismatched or duplicate campaign members",()=>{
  const r=receipt();r.rows.push({...row});
  assert.throws(()=>validateInfoSnapshot(r,fp,campaign,"Dionysos",now),/duplicate/);
  const expired=receipt();expired.expiresAt="2026-10-31T03:20:00Z";
  assert.throws(()=>validateInfoSnapshot(expired,fp,campaign,"Dionysos",now),/Expired/);
  const outOfWindow=receipt();outOfWindow.capturedAt="2026-10-31T04:05:00Z";
  assert.throws(()=>validateInfoSnapshot(outOfWindow,fp,campaign,"Dionysos",now),
    /Out-of-window infos capturedAt for 2026-10-31-am/);
  const future=receipt();future.capturedAt="2026-10-31T03:30:00Z";
  assert.throws(()=>validateInfoSnapshot(future,fp,campaign,"Dionysos",
    Date.parse("2026-10-31T03:20:00Z")),
    /Future infos capturedAt/);
  const missing=receipt();missing.capturedAt="invalid";
  assert.throws(()=>validateInfoSnapshot(missing,fp,campaign,"Dionysos",now),
    /Invalid infos capturedAt/);
  assert.throws(()=>validateInfoSnapshot(receipt(),"b".repeat(64),campaign,"Dionysos",now));
});
test("fail closed on a transfer into one newly published alliance",()=>{
  assert.throws(()=>assertNoAmbiguousPlayers(new Map([
    ["kronos",[{name:"Edge"}]],["dionysos",[{name:"Edge"}]]
  ])),/Ambiguous membership/);
  assert.doesNotThrow(()=>assertNoAmbiguousPlayers(new Map([
    ["kronos",[{name:"Eki"}]],["dionysos",[{name:"Edge"}]]
  ])));
});

test("an incomplete collection cannot publish or remove anyone",()=>{
  const rows=new Map([["zeus",[{name:"Stay",alliance:"Zeus"}]],
    ["kronos",[{name:"Edge",alliance:"Kronos"}]]]);
  const result=currentPlayerDirectory(rows,["zeus","kronos","dionysos"]);
  assert.equal(result.status,"incomplete");
  assert.deepEqual(result.missing,["dionysos"]);
  assert.equal(result.players,undefined);
});

test("complete authoritative lists apply arrival, departure, and transfer together",()=>{
  const current=new Map([
    ["zeus",[{name:"Alex",alliance:"Zeus"}]],
    ["kronos",[{name:"Edge",alliance:"Kronos"}]],
    ["dionysos",[{name:"Predator",alliance:"Dionysos"},
      {name:"NewMember",alliance:"Dionysos"}]]
  ]);
  const expected=["zeus","kronos","dionysos"];
  assert.equal(completeInfoCohort(current,expected).status,"complete");
  const result=currentPlayerDirectory(current,expected);
  assert.equal(result.status,"complete");
  assert.deepEqual(result.players,[
    {player:"Alex",alliance:"Zeus"},
    {player:"Edge",alliance:"Kronos"},
    {player:"Predator",alliance:"Dionysos"},
    {player:"NewMember",alliance:"Dionysos"}
  ]);
  assert.equal(result.players.filter(row=>row.player==="Edge").length,1);
  assert.equal(result.players.some(row=>row.player==="Departed"),false);
});

test("a same-campaign duplicate membership blocks the whole cohort without names",()=>{
  assert.throws(()=>completeInfoCohort(new Map([
    ["zeus",[{name:"Transfer",alliance:"Zeus"}]],
    ["kronos",[{name:"Transfer",alliance:"Kronos"}]]
  ]),["zeus","kronos"]),error=>{
    assert.match(error.message,/Ambiguous membership/);
    assert.doesNotMatch(error.message,/Transfer/i);
    return true;
  });
});

test("CLI accepts --write and reaches private configuration validation",async()=>{
  const {spawnSync}=await import("node:child_process");
  const {fileURLToPath}=await import("node:url");
  const script=fileURLToPath(new URL("../scripts/pull-infos-r2.mjs",import.meta.url));
  const env={...process.env,LOSP_R2_ALLIANCE_MAP_JSON:"",
    INPUT_DAY:"2026-11-01",INPUT_PERIOD:"am"};
  const run=spawnSync(process.execPath,[script,"--write"],{
    env,encoding:"utf8",timeout:15000
  });
  assert.equal(run.status,1);
  assert.match(run.stderr,/Invalid private alliance mapping JSON/);
  assert.doesNotMatch(run.stderr,/Only --write is supported/);
  const invalid=spawnSync(process.execPath,[script,"--unknown"],{
    env,encoding:"utf8",timeout:15000
  });
  assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/Only --write is supported/);
});

test("legacy Infos publisher ignores registered guests without their own source files",()=>{
  const registered=[
    {key:"zeus",group:"losp"},{key:"hades",group:"losp"},
    {key:"marines",group:"marines"},
    {key:"endgame-revolution-red",group:"endgame-revolution"},
    {key:"endgame-revolution-orange",group:"endgame-revolution"},
    {key:"retired",group:"losp",active:false}
  ];
  assert.deepEqual(publishedInfosAlliances(registered).map(a=>a.key),
    ["zeus","hades"]);
  assert.throws(()=>publishedInfosAlliances([{key:"marines",group:"marines"}]),
    /No valid published/);
  assert.throws(()=>publishedInfosAlliances(null),/Invalid Infos/);
});
