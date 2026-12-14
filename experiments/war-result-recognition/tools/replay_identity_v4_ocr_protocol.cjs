// Replay exact archived V4 arbitration while swapping only OCR reads per crop protocol.
// Every input/output path is private; never publish labels, crops or OCR reads.
"use strict";
const crypto=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");

const EXPECTED_V4_ENGINE_BLOB="4ccb9493f70dfadf506aaf4ec3eff28f3bb59f5c";
const EXPECTED_V3_EVIDENCE_BLOB="49d548f42877cf19414d0ac1fa5bc7786d3a3968";
function readJson(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
function blobSha(file){
  const bytes=fs.readFileSync(file);
  return crypto.createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}
function distance(left,right){
  const a=Array.from(left),b=Array.from(right);let prior=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)
    next.push(Math.min(prior[j+1]+1,next[j]+1,prior[j]+Number(a[i]!==b[j])));prior=next;}
  return prior[b.length];
}
function evidence(h){
  if(!h)return null;
  return {preferredHypothesis:{text:h.hypothesis,complete:h.complete,unknownGlyphs:h.unknownGlyphs,
      visualScore:h.visualScore,pathId:h.pathId,glyphs:h.glyphs},preferredProfile:h.preferredProfile,
    ranked:h.ranked.map(({text,...p})=>({...p,hypothesis:{text}})),hypotheses:h.hypotheses,diagnostics:h.diagnostics};
}
function summarize(rows,field){
  let errors=0,exact=0,scalars=0;
  for(const row of rows){const text=row.texts[field]??"";errors+=distance(row.label,text);
    exact+=Number(text===row.label);scalars+=Array.from(row.label).length;}
  return {names:rows.length,errors,referenceScalars:scalars,cer:scalars?errors/scalars:null,exact};
}
function replay(report,reservedReport,ocrReport,enginePath){
  if(report?.kind!=="identity-v3-real-qualification"||report.labelsUnicodeVerified!==false||
     report.engineBlob!==EXPECTED_V3_EVIDENCE_BLOB||!Array.isArray(report.v3?.rows))
    throw new TypeError("Expected the archived private V3 evidence report and provisional labels");
  if(reservedReport?.kind!=="identity-v4-reserved-holdout"||reservedReport.labelsUnicodeVerified!==false||
     reservedReport.previouslyInspected!==true||!Array.isArray(reservedReport.source?.rows))
    throw new TypeError("Expected the previously inspected 12-row private reserve evidence report");
  if(!Array.isArray(ocrReport)||ocrReport.length!==40)throw new TypeError("Expected exactly 40 private crop OCR rows");
  const replayEngineBlob=blobSha(enginePath);
  if(replayEngineBlob!==EXPECTED_V4_ENGINE_BLOB)throw new Error(`Unexpected V4 engine blob: ${replayEngineBlob}`);
  const identity=require(path.resolve(enginePath));
  const byRank=new Map();
  for(const row of ocrReport){
    if(!Number.isInteger(row.rank)||byRank.has(row.rank)||!Array.isArray(row.reads)||row.reads.length!==2||
       ![7,11].every(psm=>row.reads.some(read=>read.psm===psm&&typeof read.text==="string")))
      throw new TypeError("Invalid crop OCR row");
    byRank.set(row.rank,row.reads.map(({psm,text,confidence})=>({psm,text,confidence})));
  }
  const sources=[...report.v3.rows.map(row=>({...row,split:"development"})),
    ...reservedReport.source.rows.map(row=>({...row,split:"reserved-for-later-validation"}))];
  if(sources.length!==40||new Set(sources.map(row=>row.rank)).size!==40)
    throw new TypeError("Expected 28 development and 12 distinct previously inspected rows");
  const rows=sources.map(source=>{
    const reads=byRank.get(source.rank);
    if(!reads)throw new Error(`Missing crop OCR for private rank ${source.rank}`);
    const visual=evidence(source.hybrid);
    const fallback=identity.arbitrateNameEvidence(reads,visual);
    const contextual=identity.arbitrateNameEvidence(reads,visual,{policy:"contextual"});
    const texts={ocr11:reads.find(r=>r.psm===11).text,ocr7:reads.find(r=>r.psm===7).text,
      v3:source.hybrid.displayText,fallback:fallback.preferredHypothesis?.text??"",
      contextual:contextual.preferredHypothesis?.text??""};
    const errors=Object.fromEntries(Object.entries(texts).map(([field,text])=>[field,distance(source.label,text)]));
    return {rank:source.rank,split:source.split,label:source.label,texts,errors,fallback,contextual};
  });
  const methods=["ocr11","ocr7","v3","fallback","contextual"];
  const splits=Object.fromEntries(["development","reserved-for-later-validation"].map(split=>{
    const selected=rows.filter(row=>row.split===split);
    return [split,Object.fromEntries(methods.map(method=>[method,summarize(selected,method)]))];
  }));
  const totals=Object.fromEntries(methods.map(method=>[method,summarize(rows,method)]));
  return {schemaVersion:1,kind:"identity-v4-ocr-protocol-private-replay",
    cropProtocol:ocrReport.every(row=>row.cropProtocol===ocrReport[0].cropProtocol)?
      (ocrReport[0].cropProtocol??"unspecified"):"mixed",
    v4EngineBlob:replayEngineBlob,v3EvidenceEngineBlob:report.engineBlob,
    reservedEvidenceSource:"identity-arbitration-v4-reserved.source; previously inspected, not independent validation",
    labelsUnicodeVerified:false,summary:{...splits,all:totals},rows,
    note:"Only OCR reads changed; the archived V3 visual evidence and provisional visual labels remain fixed."};
}

module.exports={replay,distance};
if(require.main===module){
  const [v3Path,reservedPath,ocrPath,enginePath,outputPath]=process.argv.slice(2);
  if(!v3Path||!reservedPath||!ocrPath||!enginePath||!outputPath)
    throw new Error("Usage: node replay_identity_v4_ocr_protocol.cjs /private/v3.json /private/reserved-v4.json /private/crop-ocr.json /private/v4-engine.js /private/output.json");
  const result=replay(readJson(v3Path),readJson(reservedPath),readJson(ocrPath),enginePath);
  fs.writeFileSync(outputPath,JSON.stringify(result,null,2),{flag:"wx"});
  console.log(JSON.stringify({kind:result.kind,cropProtocol:result.cropProtocol,summary:result.summary,
    v4EngineBlob:result.v4EngineBlob,v3EvidenceEngineBlob:result.v3EvidenceEngineBlob,outputPath}));
}
