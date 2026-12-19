"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
require(path.resolve(__dirname,"../../../docs/war-results-identity-historical-visual.js"));
const visual=globalThis.WarResultsIdentityHistoricalVisual;
const glyph={text:"A",width:3,height:3,metrics:[3,3,0,3,3],mask:[1,1,1,1,0,1,1,0,1]};
test("distance transform measures Euclidean distance",()=>{
  assert.deepEqual([...visual.distances(Uint8Array.from([1,0,0,0,0,0,0,0,0]),3,3)],
    [0,1,2,1,Math.sqrt(2),Math.sqrt(5),2,Math.sqrt(5),Math.sqrt(8)]);
});
test("render and compare are deterministic and bounded",async()=>{
  const pack={id:"synthetic",references:[glyph]},rendered=visual.render("AA",new Map([["A",glyph]]));
  assert.equal(rendered.missing,0);
  assert.equal(visual.render("A?",new Map([["A",glyph]])).missing,1);
  const a=visual.rank(rendered,["AA","A?"],[pack]);
  assert.deepEqual(await visual.rankAsync(rendered,["AA","A?"],[pack]),a);
  assert.equal(a[0].text,"AA");
  await assert.rejects(visual.rankAsync(rendered,Array(17).fill("A"),[pack]),RangeError);
});
test("foreground rejects invalid data and handles blank images",()=>{
  assert.throws(()=>visual.foreground({width:4,height:4,data:[]}),TypeError);
  assert.equal(visual.foreground({width:4,height:4,data:new Uint8Array(64)}),null);
});
test("fixed ranking witness is bounded to the known layout",()=>{
  require(path.resolve(__dirname,"../../../docs/war-results-identity-localization.js"));
  const loc=globalThis.WarResultsIdentityLocalization;
  assert.deepEqual(loc.rankingWitness(1536,710,0),{x:710,y:250,width:510,height:58});
  assert.equal(loc.rankingWitness(100,300,0),null);
  assert.equal(loc.rankingWitness(1536,710,4),null);
});
test("independent qualification lock matches the frozen sources",()=>{
  const fs=require("node:fs"),crypto=require("node:crypto");
  const root=path.resolve(__dirname,"../../..");
  const lock=JSON.parse(fs.readFileSync(path.join(root,"docs/war-results-identity-qualification-lock-v4.json"),"utf8"));
  for(const [file,expected] of Object.entries(lock.sha256)){
    const actual=crypto.createHash("sha256").update(fs.readFileSync(path.join(root,file))).digest("hex");
    assert.equal(actual,expected,file+" changed since the qualification lock");
  }
  assert.equal(lock.parameters.automaticCorrection,false);
});
