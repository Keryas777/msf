// Offline, label-after-recognition evaluation of strict source agreement.
// The private input report and all names must stay outside the repository.
"use strict";
const fs=require("node:fs");

function distance(left,right){
  const a=Array.from(left),b=Array.from(right);
  let prior=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){
    const next=[i+1];
    for(let j=0;j<b.length;j++)next.push(Math.min(prior[j+1]+1,next[j]+1,prior[j]+Number(a[i]!==b[j])));
    prior=next;
  }
  return prior[b.length];
}
function summarize(rows){
  if(!Array.isArray(rows)||!rows.length)throw new TypeError("Expected benchmark rows");
  let errors=0,referenceScalars=0,exact=0,incorrectAccepted=0;
  for(const row of rows){
    if(typeof row.label!=="string"||!row.label||!row.metrics||!row.metrics.psm11||
       !row.metrics.psm7||!row.metrics.v4Fallback)throw new TypeError("Invalid benchmark row");
    const values=[row.metrics.psm11.text,row.metrics.psm7.text,row.metrics.v4Fallback.text];
    if(values.some(value=>typeof value!=="string"))throw new TypeError("Missing source text");
    const unanimouslyAgreed=values[0].length>0&&values.every(value=>value===values[0]);
    if(!unanimouslyAgreed)continue;
    const size=Array.from(row.label).length;
    const edit=distance(row.label,values[0]);
    errors+=edit;referenceScalars+=size;exact+=Number(edit===0);incorrectAccepted+=Number(edit!==0);
  }
  const accepted=rows.filter(row=>{
    const values=[row.metrics.psm11.text,row.metrics.psm7.text,row.metrics.v4Fallback.text];
    return values[0].length>0&&values.every(value=>value===values[0]);
  }).length;
  return {names:rows.length,eligibleNames:accepted,abstainedNames:rows.length-accepted,
    eligibilityRate:accepted/rows.length,eligibleReferenceScalars:referenceScalars,eligibleErrors:errors,
    eligibleCer:referenceScalars?errors/referenceScalars:null,eligibleExactNames:exact,eligibleIncorrectNames:incorrectAccepted,
    screeningRule:"strict exact-string agreement: OCR PSM 11 = OCR PSM 7 = V4 fallback",
    productionText:null,scoreCalibration:"none; agreement is a deterministic screen, not a probability",
    unicodeLabelsVerified:false};
}
function run(report){
  if(report?.kind!=="identity-local-v5-private-replay"||report.labelsUnicodeVerified!==false||!Array.isArray(report.rows))
    throw new TypeError("Expected an unverified-label V5 replay report");
  const splits=[...new Set(report.rows.map(row=>row.split))];
  return {kind:"identity-v5-strict-agreement-screen",inputKind:report.kind,
    labelStatus:"visual transcriptions; not Unicode-certified",sourceIndependence:
      "The three sources are correlated: V4 fallback uses OCR and visual evidence; agreement is not independent confirmation.",
    splits:Object.fromEntries(splits.map(split=>[split,summarize(report.rows.filter(row=>row.split===split))])),
    limitations:["Development and reserved names were previously inspected; the reserved split is not an untouched validation set.",
      "The screen only evaluates strict agreement and abstention eligibility; it does not authorize identity output, rank alternatives or estimate confidence.",
      "Character errors against visual transcriptions may include annotation uncertainty.",
      "No top-N metric is reported because V5 candidate emission order is not a calibrated ranking."]};
}
module.exports={distance,summarize,run};
if(require.main===module){
  const [inputPath,outputPath]=process.argv.slice(2);
  if(!inputPath)throw new Error("Usage: node benchmark_identity_local_v5_consensus.cjs /private/v5-replay.json [output.json]");
  const result=run(JSON.parse(fs.readFileSync(inputPath,"utf8")));
  const json=JSON.stringify(result,null,2);
  if(outputPath)fs.writeFileSync(outputPath,json,{flag:"wx"});
  process.stdout.write(json+"\n");
}
