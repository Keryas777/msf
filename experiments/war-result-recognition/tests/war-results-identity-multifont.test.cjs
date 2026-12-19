"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
const docs=path.resolve(__dirname,"../../../docs");
require(path.join(docs,"war-results-identity-historical-visual.js"));
require(path.join(docs,"war-results-identity-multifont.js"));
const visual=globalThis.WarResultsIdentityHistoricalVisual,multi=globalThis.WarResultsIdentityMultifont;
const glyph={text:"A",width:3,height:3,metrics:[3,3,0,3,3],mask:[1,1,1,1,0,1,1,0,1]};
const obs=visual.render("AA",new Map([["A",glyph]]));
test("progressive font ranking bounds work and avoids unnecessary faces",async()=>{
 const packs=[{id:"first",references:[glyph]},{id:"second",references:[glyph]},
   {id:"extra",references:[glyph]}];
 const r=await multi.rank(obs,["AA"],packs,{nativeCount:2});
 assert.deepEqual(r.diagnostics.fontCalls,[1,0,0]);assert.equal(r.automaticCorrection,false);
 const all=await multi.rank(obs,["AA"],packs,{nativeCount:2,policy:"all-fonts"});
 assert.deepEqual(all.diagnostics.fontCalls,[1,1,1]);
 await assert.rejects(multi.rank(obs,Array(17).fill("A"),packs,{nativeCount:2}),RangeError);
});
test("complementary face is used for an unexplained code point",async()=>{
 const extra={...glyph,text:"B"};
 const r=await multi.rank(obs,["AB"],[{id:"first",references:[glyph]},
   {id:"extra",references:[glyph,extra]}],{nativeCount:1});
 assert.deepEqual(r.diagnostics.fontCalls,[1,1]);assert.equal(r.ranked[0].missing,0);
});
