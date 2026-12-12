// Private supervised traversing-stroke benchmark. Never publish masks or packs.
"use strict";
const fs=require("node:fs");
require("../../../docs/war-results-identity-engine.js");
const {inspectTraversingStrokes,compareTraversingGlyph,createGlyphLibrary} = globalThis.WarResultsIdentityEngine;
function evaluate(q,collections=[],skipMatch=false){
  if(typeof q.caseId!=="string"||!q.attachmentAnchors)throw new TypeError("Missing case metadata");
  const original=Array.from(q.mask);
  const geometry=inspectTraversingStrokes(q,q.attachmentAnchors);
  const recognition=collections.length&&!skipMatch?compareTraversingGlyph(q,collections,q.attachmentAnchors,{strategy:"tolerant-shape"}):null;
  if(original.length!==q.mask.length||original.some((v,i)=>v!==q.mask[i])||geometry.foregroundPixels!==original.reduce((s,v)=>s+v,0))
    throw new Error("Source mask changed");
  return {caseId:q.caseId,rank:q.rank,geometry,recognition,sourceUnchanged:true};
}
module.exports={evaluate};
if(require.main===module){
  const [queryPath,packPath,...skip]=process.argv.slice(2);
  if(!queryPath)throw new Error("Usage: node benchmark_identity_traversing.cjs /private/queries.json [/private/packs.json [caseIdsToSkip...]]");
  const queries=JSON.parse(fs.readFileSync(queryPath,"utf8"));
  const collections=packPath?[{id:"restricted-outline",library:createGlyphLibrary(JSON.parse(fs.readFileSync(packPath,"utf8")))}]:[];
  console.log(JSON.stringify({referenceCount:collections[0]?.library.referenceCount??0,
    rows:queries.map(q=>evaluate(q,collections,skip.includes(q.caseId)))},null,2));
}
