"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process"),path=require("node:path");
let visual,geometry;
test.before(async()=>{
  await import("../../../docs/war-results-identity-visual-ranking.js");
  await import("../../../docs/war-results-identity-localization.js");
  visual=globalThis.WarResultsIdentityVisualRanking;
  geometry=globalThis.WarResultsIdentityLocalization;
});
function ref(text,mask){return {text,width:3,height:3,mask,metrics:[3,3,0,3,4,1]};}
const refs=[ref("A",[0,1,0,1,0,1,1,1,1]),ref("B",[1,1,0,1,1,1,1,1,0])];
test("bounded rendering and alignment agree with the Python reference",()=>{
  const mask=[0,1,0,0,1,1,0,1,0,0,1,1,0,1,1,1,1,1];
  const fixtures=["A","AB","A B","A?"].map(text=>({text,references:refs,width:6,height:3,mask}));
  const py=spawnSync("python3",[path.resolve(__dirname,"../tools/identity-visual-ranking-reference.py")],
    {input:JSON.stringify(fixtures),encoding:"utf8"});
  assert.equal(py.status,0,py.stderr);
  const expected=JSON.parse(py.stdout);
  fixtures.forEach((f,i)=>{
    const observed=visual.tight(f.mask,f.width,f.height);
    const rendered=visual.render(f.text,new Map(refs.map(r=>[r.text,r])));
    assert.deepEqual(visual.compare(observed,rendered),expected[i]);
  });
});
test("ranking preserves provenance, missing glyphs and review-only status",()=>{
  const font=new Map(refs.map(r=>[r.text,r])),a=visual.render("A",font);
  const result=visual.rank(a,["A","B","A?"],[{id:"fixture",references:refs}],["A"]);
  assert.equal(result.ranked[0].text,"A");
  assert.equal(result.ranked[0].font,"fixture");
  assert.equal(result.ranked.find(r=>r.text==="A?").missing,1);
  assert.equal(result.automaticCorrection,false);
  assert.equal(visual.rank(a,["A"],[],["A"]).suggestion,null);
});
test("geometry keeps a broad fallback when no crest is detected",()=>{
  const image={width:200,height:100,data:new Uint8Array(200*100*4)};
  const base={x:20,y:10,width:70,height:15};
  assert.deepEqual(geometry.war(image,"local",base).selected,base);
  assert.deepEqual(geometry.ranking(image,base).selected,base);
});
test("historical fusion counts distinct families and requires support for a change",()=>{
  const scores=[{text:"A",full:.4},{text:"B",full:.8},{text:"C",full:.4}];
  const reads=[{text:"A",variant:"baseline_rgb_2x_bicubic"},
    {text:"B",variant:"green_2x_bicubic"},{text:"B",variant:"gray_2x_bicubic"}];
  const result=visual.fuse(scores,reads,"A");
  assert.equal(result.combined[0],"B");
  assert.equal(result.suggestions.combinedGate,"B");
  assert.equal(visual.fuse(scores,reads.slice(0,2),"A").suggestions.combinedGate,"A");
  assert.equal(result.automaticCorrection,false);
});
