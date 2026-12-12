// Replay stored V3 evidence without exposing labels to the arbitration function.
"use strict";
const fs=require('node:fs');
require('../../../docs/war-results-identity-engine.js');
const {arbitrateNameEvidence}=globalThis.WarResultsIdentityEngine;
const {distance}=require('./benchmark_identity_names.cjs');
function evidence(h){
  if(!h)return null;
  return {preferredHypothesis:{text:h.hypothesis,complete:h.complete,unknownGlyphs:h.unknownGlyphs,visualScore:h.visualScore,pathId:h.pathId,glyphs:h.glyphs},
    preferredProfile:h.preferredProfile,ranked:h.ranked.map(({text,...p})=>({...p,hypothesis:{text}})),hypotheses:h.hypotheses,diagnostics:h.diagnostics};
}
function run(report,split='development'){
  if(!['development','reserved-for-later-validation'].includes(split))throw Error('Invalid benchmark split');
  const source=report.kind==='identity-v3-real-qualification'?report.v3:report;
  if(report.labelsUnicodeVerified!==false||!Array.isArray(source?.rows))throw Error('Expected private V3 evidence report');
  const selected=source.rows.filter(r=>r.split===split);
  if(!selected.length||selected.some(r=>r.error||!r.hybrid))throw Error('Missing or failed benchmark rows');
  const rows=selected.map(r=>{
    const v=evidence(r.hybrid),fallback=arbitrateNameEvidence(r.reads,v),contextual=arbitrateNameEvidence(r.reads,v,{policy:'contextual'});
    const sensitivity=split==='development'?Object.fromEntries([25,30,35,40,45,50,60].map(c=>[c,arbitrateNameEvidence(r.reads,v,{policy:'contextual',weakConfidence:c}).preferredHypothesis?.text??''])):null;
    const texts={ocr11:r.reads.find(x=>x.psm===11).text,ocr7:r.reads.find(x=>x.psm===7).text,v3:r.hybrid.displayText,fallback:fallback.preferredHypothesis?.text??'',contextual:contextual.preferredHypothesis?.text??''};
    const errors=Object.fromEntries(Object.entries(texts).map(([k,t])=>[k,distance(r.label,t)]));
    return {rank:r.rank,label:r.label,texts,errors,fallback,contextual,sensitivity};
  });
  const n=rows.reduce((s,r)=>s+Array.from(r.label).length,0);
  const modes=['ocr11','ocr7','v3','fallback','contextual'];
  const summary=Object.fromEntries(modes.map(mode=>{const errors=rows.reduce((s,r)=>s+r.errors[mode],0);return [mode,{errors,cer:errors/n,exact:rows.filter(r=>r.texts[mode]===r.label).length}]}));
  const sensitivity=split==='development'?Object.fromEntries([25,30,35,40,45,50,60].map(c=>{const errors=rows.reduce((s,r)=>s+distance(r.label,r.sensitivity[c]),0);return [c,{errors,cer:errors/n}]})):null;
  const comparison=Object.fromEntries(['fallback','contextual'].map(m=>[m,Object.fromEntries(['ocr11','v3','fallback'].map(b=>[b,{better:rows.filter(r=>r.errors[m]<r.errors[b]).length,equal:rows.filter(r=>r.errors[m]===r.errors[b]).length,worse:rows.filter(r=>r.errors[m]>r.errors[b]).length}]))]));
  return {schemaVersion:1,kind:'identity-v4-arbitration-replay',sourceEngineBlob:report.engineBlob??null,labelsUnicodeVerified:false,split,reservedEvaluated:split==='development'?0:rows.length,names:rows.length,referenceScalars:n,summary,sensitivity,comparison,accepted:rows.filter(r=>r.fallback.text!==null||r.contextual.text!==null).length,rows};
}
module.exports={run,evidence};
if(require.main===module){const p=process.argv[2];if(!p)throw Error('Usage: node benchmark_identity_arbitration.cjs /private/report.json [development|reserved-for-later-validation]');console.log(JSON.stringify(run(JSON.parse(fs.readFileSync(p,'utf8')),process.argv[3]),null,2));}
