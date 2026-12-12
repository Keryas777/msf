// Private real composite-region benchmark. No pixel masks are written to report.
"use strict";
const fs=require("node:fs");
require("../../../docs/war-results-identity-engine.js");
const {proposeMarkAttachments} = globalThis.WarResultsIdentityEngine;
function evaluate(q){
  if(typeof q.caseId!=="string"||!q.attachmentAnchors)throw new TypeError("Missing composite case metadata");
  const result=proposeMarkAttachments(q,q.attachmentAnchors);
  const owners=new Set();
  for(const component of result.components)for(const p of component.pixels){
    if(owners.has(p))throw new Error("Duplicate pixel ownership");
    owners.add(p);
  }
  return {caseId:q.caseId,rank:q.rank,foregroundPixels:result.foregroundPixels,
    conserved:result.complete&&owners.size===result.foregroundPixels,
    complete:result.complete,components:result.components.map(({pixels,...c})=>c),
    attachments:result.attachments,uncertain:true};
}
module.exports={evaluate};
if(require.main===module){
  if(!process.argv[2])throw new Error("Usage: node benchmark_identity_composites.cjs /private/queries.json");
  const queries=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
  console.log(JSON.stringify(queries.map(evaluate),null,2));
}
