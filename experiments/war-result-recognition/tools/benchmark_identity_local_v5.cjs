// Private V5 real-crop replay. Inputs/outputs stay outside the repository.
"use strict";
const fs=require("node:fs");
const path=require("node:path");
require("../../../docs/war-results-identity-engine.js");
const identity=globalThis.WarResultsIdentityEngine;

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
function summary(rows,field){
  let errors=0,scalars=0,exact=0,empty=0;
  for(const row of rows){
    const value=row.metrics[field].text??"";
    errors+=distance(row.label,value);
    scalars+=Array.from(row.label).length;
    exact+=Number(value===row.label);
    empty+=Number(!value);
  }
  return {names:rows.length,errors,referenceScalars:scalars,cer:scalars?errors/scalars:null,exact,empty};
}
function summarizeVisualEvidence(visual){
  return (visual.profiles??[]).map(profile=>{
    const result=profile.result??{},hypotheses=result.hypotheses??[];
    const selected=result.preferredHypothesis??result.visualBest??null;
    const glyphs=selected?.glyphs??[],diagnostics=result.segmentationDiagnostics??{};
    const partition=diagnostics.partition??{},shear=diagnostics.shear??{},targeted=diagnostics.targeted??{};
    const methodCounts={};
    for(const method of selected?.methods??[])methodCounts[method]=(methodCounts[method]??0)+1;
    return {id:profile.id,foregroundPixels:profile.maskDiagnostics?.foreground??null,
      maskMethod:profile.maskDiagnostics?.method??null,maskWarnings:profile.maskDiagnostics?.warnings??[],
      hypothesisCount:hypotheses.length,completeHypothesisCount:hypotheses.filter(h=>h.complete===true).length,
      selected:selected?{complete:selected.complete===true,unknownGlyphs:selected.unknownGlyphs??null,
        glyphCount:glyphs.length,visualScore:selected.visualScore??null,pathId:selected.pathId??null,
        multiScalarGlyphs:glyphs.filter(g=>typeof g.text==="string"&&Array.from(g.text).length>1).length,
        combiningMarkGlyphs:glyphs.filter(g=>typeof g.text==="string"&&/\p{M}/u.test(g.text.normalize("NFD"))).length,
        glyphsWithColor:glyphs.filter(g=>g.color!==null&&g.color!==undefined).length,
        glyphsWithColorSupport:glyphs.filter(g=>g.colorSupport!==null&&g.colorSupport!==undefined).length,methodCounts}:null,
      segmentation:{pathCount:result.diagnostics?.pathCount??null,beamPruned:result.diagnostics?.beamPruned??null,
        searchBudgetExhausted:result.diagnostics?.budgetExhausted??null,
        partitionRuns:partition.runCount??null,partitionMatchCalls:partition.matchCalls??null,
        partitionBudgetExhausted:(partition.warnings??[]).includes("match-budget-exhausted"),
        partitionWarnings:partition.warnings??[],
        shearSlopesEvaluated:shear.slopes?.length??null,shearPhaseGridSize:shear.phaseGrid?.length??0,
        shearMatchCalls:shear.matchCalls??null,shearComplete:shear.complete??null,
        shearWarnings:shear.warnings??[],targetedGroups:targeted.groups?.length??null,
        targetedBudgetExhausted:targeted.budgetExhausted??null,targetedSkippedGroups:targeted.skippedGroups??null,
        targetedExtraShearSlopeRuns:targeted.extendedShear?.slopes?.length??0,
        targetedWarnings:targeted.extendedShear?.warnings??[]}};
  });
}
function summarizeSplit(rows){
  const baselines=Object.fromEntries(["psm11","psm7"].map(f=>[f,summary(rows,f)]));
  const currentRunArbitration={fallback:summary(rows,"v4Fallback"),contextual:summary(rows,"v4Contextual"),
    scope:"Current engine arbitration over visual evidence generated on these crops; this is not the archived historical V4 replay."};
  const referenceScalars=rows.reduce((n,r)=>n+Array.from(r.label).length,0);
  const candidateOracle=(key,errorKey,exactKey)=>{
    const errors=rows.reduce((n,r)=>n+r.metrics.v5[errorKey],0);
    const exact=rows.filter(r=>r.metrics.v5[exactKey]).length;
    return {names:rows.length,errors,referenceScalars,cer:referenceScalars?errors/referenceScalars:null,
      exact,exactCandidateRate:rows.length?exact/rows.length:null,
      interpretation:"Unranked candidate-set ceiling; not a deployable top-1 result."};
  };
  const sourceCounts=rows.reduce((acc,r)=>{
    for(const [source,count] of Object.entries(r.metrics.v5.candidateSources))acc[source]=(acc[source]??0)+count;
    return acc;
  },{});
  const coverage=rows.flatMap(r=>r.metrics.v5.readCoverage).filter(v=>v!==null);
  const times=rows.map(r=>r.metrics.v5.localDurationMs).sort((a,b)=>a-b);
  const percentile=(xs,p)=>xs.length?xs[Math.min(xs.length-1,Math.ceil(p*xs.length)-1)]:null;
  return {baselines,currentRunArbitration,
    v5CandidateSetOracle:candidateOracle("all","minimumCandidateErrors","exactCandidatePresent"),
    v5LocalReconstructionOracle:candidateOracle("local","minimumLocalCandidateErrors","localExactCandidatePresent"),
    v5:{rowsWithSpatialBoxes:rows.filter(r=>r.metrics.v5.readCoverage.length).length,
      readsWithUncoveredInk:rows.reduce((n,r)=>n+r.metrics.v5.readCoverage.filter(v=>v!==null&&v<1).length,0),
      meanInkCoverage:coverage.length?coverage.reduce((a,b)=>a+b,0)/coverage.length:null,
      candidateCount:rows.reduce((n,r)=>n+r.metrics.v5.candidateCount,0),
      localCandidateCount:rows.reduce((n,r)=>n+r.metrics.v5.localCandidateCount,0),
      candidateSources:sourceCounts,
      structurallyCompleteCandidates:rows.reduce((n,r)=>n+r.metrics.v5.completeCandidates,0),
      structurallyCompleteLocalCandidates:rows.reduce((n,r)=>n+r.metrics.v5.completeLocalCandidates,0),
      spatiallyCoveredOcrReads:rows.reduce((n,r)=>n+r.metrics.v5.spatiallyCoveredOcrReads,0),
      medianLocalDurationMs:percentile(times,0.5),p95LocalDurationMs:percentile(times,0.95),
      rankedTop1:null,rankedTop5:null,rankedTopN:null,
      rankingStatus:"unavailable-no-calibrated-ranking",
      topN:null,topNReason:"V5 preserves alternatives without a calibrated ranking."},
    visualStructure:rows.reduce((summary,row)=>{
      for(const profile of row.metrics.visual.profiles){
        const out=summary[profile.id]??={rows:0,foregroundPixels:0,hypotheses:0,completeHypotheses:0,
          selectedComplete:0,selectedUnknownGlyphs:0,selectedGlyphs:0,multiScalarGlyphs:0,
          combiningMarkGlyphs:0,glyphsWithColor:0,glyphsWithColorSupport:0,
          beamPrunedRows:0,searchBudgetExhaustedRows:0,partitionRuns:0,shearSlopesEvaluated:0,
          partitionMatchCalls:0,partitionBudgetExhaustedRows:0,shearMatchCalls:0,
          shearIncompleteRows:0,shearPhaseGridSize:0,
          targetedGroups:0,targetedExtraShearSlopeRuns:0};
        out.rows++;out.foregroundPixels+=profile.foregroundPixels??0;
        out.hypotheses+=profile.hypothesisCount;out.completeHypotheses+=profile.completeHypothesisCount;
        out.beamPrunedRows+=Number(profile.segmentation.beamPruned===true);
        out.searchBudgetExhaustedRows+=Number(profile.segmentation.searchBudgetExhausted===true);
        out.partitionRuns+=profile.segmentation.partitionRuns??0;
        out.partitionMatchCalls+=profile.segmentation.partitionMatchCalls??0;
        out.partitionBudgetExhaustedRows+=Number(profile.segmentation.partitionBudgetExhausted===true);
        out.shearSlopesEvaluated+=profile.segmentation.shearSlopesEvaluated??0;
        out.shearPhaseGridSize+=profile.segmentation.shearPhaseGridSize??0;
        out.shearMatchCalls+=profile.segmentation.shearMatchCalls??0;
        out.shearIncompleteRows+=Number(profile.segmentation.shearComplete===false);
        out.targetedGroups+=profile.segmentation.targetedGroups??0;
        out.targetedExtraShearSlopeRuns+=profile.segmentation.targetedExtraShearSlopeRuns??0;
        if(profile.selected){out.selectedComplete+=Number(profile.selected.complete);
          out.selectedUnknownGlyphs+=profile.selected.unknownGlyphs??0;out.selectedGlyphs+=profile.selected.glyphCount;
          out.multiScalarGlyphs+=profile.selected.multiScalarGlyphs;
          out.combiningMarkGlyphs+=profile.selected.combiningMarkGlyphs;
          out.glyphsWithColor+=profile.selected.glyphsWithColor;
          out.glyphsWithColorSupport+=profile.selected.glyphsWithColorSupport;}
      }
      return summary;
    },{}),
    notes:["Labels are provisional visual transcriptions, not Unicode certificates.",
      "The recognition functions receive pixels, OCR reads and boxes only; labels are used after recognition for metrics.",
      "OCR boxes may be word or symbol boxes; coverage is mask-dependent geometric evidence, not a probability.",
      "V5 candidates preserve source, bounds, color evidence, Unicode uncertainty and segmentation path."]};
}
function run(crops,annotations,config,load){
  const runStarted=performance.now();
  if(!Array.isArray(crops)||!Array.isArray(annotations)||!Array.isArray(config.collections)||
     !config.collections.length||config.collections.length>8)throw new TypeError("Invalid V5 benchmark inputs");
  const cropMap=new Map();
  for(const c of crops){
    if(!Number.isInteger(c.rank)||cropMap.has(c.rank)||!Number.isInteger(c.width)||!Number.isInteger(c.height)||
       c.width<3||c.height<3||!Array.isArray(c.rgba)||c.rgba.length!==c.width*c.height*4||
       !c.rgba.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw new Error("Invalid private crop");
    cropMap.set(c.rank,c);
  }
  const libraries=config.collections.map(c=>({id:c.id,library:identity.createGlyphLibrary(load(c.path))}));
  const analyze=config.multiMask===true?identity.analyzeNameMaskHypotheses:identity.analyzeNameCandidates;
  const rows=[],seen=new Set();
  for(const row of annotations){
    if(!cropMap.has(row.rank)||seen.has(row.rank)||typeof row.label!=="string"||!row.label||
       !Array.isArray(row.reads)||row.reads.length!==2||
       ![7,11].every(psm=>row.reads.some(r=>r.psm===psm&&typeof r.text==="string")))
      throw new Error("Invalid private annotation");
    seen.add(row.rank);
    const crop=cropMap.get(row.rank);
    const input={width:crop.width,height:crop.height,data:Uint8ClampedArray.from(crop.rgba)};
    const t0=performance.now();
    const visual=analyze(input,libraries,[],config.options??{});
    const visualDurationMs=performance.now()-t0;
    const t1=performance.now();
    const local=identity.reconstructLocalNameEvidence(input,row.reads,visual,{
      ...(config.localOptions??{}),scaleX:config.boxScaleX??1,scaleY:config.boxScaleY??1
    });
    const localDurationMs=performance.now()-t1;
    const psm11=row.reads.find(r=>r.psm===11),psm7=row.reads.find(r=>r.psm===7);
    const fallback=identity.arbitrateNameMaskResult(row.reads,visual,{policy:"fallback"});
    const contextual=identity.arbitrateNameMaskResult(row.reads,visual,{policy:"contextual"});
    const v5Candidates=local.candidates.filter(c=>typeof c.text==="string");
    const candidateDistances=v5Candidates.map(c=>distance(row.label,c.text));
    const localCandidates=local.reads.flatMap(r=>r.localCandidates).filter(c=>typeof c.text==="string");
    const localCandidateDistances=localCandidates.map(c=>distance(row.label,c.text));
    const candidateSources=v5Candidates.reduce((acc,c)=>{acc[c.source]=(acc[c.source]??0)+1;return acc;},{});
    const readCoverage=local.reads.map(r=>r.coverage.geometryAvailable?r.coverage.inkCoverage:null);
    const compactCandidates=local.candidates.map(c=>({text:c.text,displayText:c.displayText,complete:c.complete,
      assemblyComplete:c.assemblyComplete??false,spatiallyCovered:c.spatiallyCovered??null,
      source:c.source??null,ranked:c.ranked,searchExhaustive:c.searchExhaustive??null,
      alternativesTruncated:c.alternativesTruncated??null,
      ocrPsm:c.ocrPsm,visualPathId:c.visualPathId,visualScore:c.visualScore,
      ocrCoverage:c.ocrCoverage,ocrIgnoredInkPixels:c.ocrIgnoredInkPixels,
      segments:c.segments.map(s=>({text:s.text,source:s.source,separatorBefore:s.separatorBefore,
        separatorSource:s.separatorSource,bounds:s.bounds,ocrText:s.ocrText,
        psm:s.choice.psm??null,ocrTokenConfidence:s.choice.ocrTokenConfidence??s.choice.confidence??null,
        confidenceLevel:s.choice.confidenceLevel??null,alignmentMethod:s.choice.alignmentMethod??null,
        visualGlyphIndices:s.choice.visualGlyphIndices??null,
        color:s.choice.color??null,colorSupport:s.choice.colorSupport??null,
        glyphEvidence:s.choice.glyphEvidence??null,unicodeIdentity:s.choice.unicodeIdentity??"unconfirmed"}))}));
    const metrics={
      psm11:{text:psm11.text,confidence:psm11.confidence??null},
      psm7:{text:psm7.text,confidence:psm7.confidence??null},
      v4Fallback:{text:fallback.preferredHypothesis?.text??"",reason:fallback.preferredHypothesis?.reason??null},
      v4Contextual:{text:contextual.preferredHypothesis?.text??"",reason:contextual.preferredHypothesis?.reason??null},
      v5:{candidateCount:v5Candidates.length,exactCandidatePresent:v5Candidates.some(c=>c.text===row.label),
        minimumCandidateErrors:candidateDistances.length?Math.min(...candidateDistances):Array.from(row.label).length,
        localCandidateCount:localCandidates.length,localExactCandidatePresent:localCandidates.some(c=>c.text===row.label),
        minimumLocalCandidateErrors:localCandidateDistances.length?Math.min(...localCandidateDistances):Array.from(row.label).length,
        candidateSources,completeCandidates:v5Candidates.filter(c=>c.complete).length,
        completeLocalCandidates:localCandidates.filter(c=>c.assemblyComplete===true||c.complete).length,readCoverage,
        spatiallyCoveredOcrReads:local.reads.filter(r=>r.standaloneRead?.spatiallyCovered).length,
        localDurationMs,visualDurationMs,coverageStatus:local.reads.map(r=>r.coverage.coverageStatus),
        budgetExhausted:local.diagnostics.combinationBudgetExhausted},
      visual:{profiles:summarizeVisualEvidence(visual)}};
    rows.push({rank:row.rank,split:row.split??"unspecified",label:row.label,
      cropProtocol:crop.cropProtocol??"unspecified",cropRect:Array.isArray(crop.cropRect)?crop.cropRect.slice():null,metrics,
      v5:{method:local.method,uncertain:local.uncertain,exactEncodingConfirmed:local.exactEncodingConfirmed,
        candidates:compactCandidates,reads:local.reads.map(r=>({psm:r.psm,reason:r.reason,
          coverage:{inkCoverage:r.coverage.inkCoverage,totalInkPixels:r.coverage.totalInkPixels,
            coveredInkPixels:r.coverage.coveredInkPixels,ignoredInkPixels:r.coverage.ignoredInkPixels,
            ignoredRegions:r.coverage.ignoredRegions,coverageStatus:r.coverage.coverageStatus,
            wordBoxes:r.coverage.wordBoxes,symbolBoxes:r.coverage.symbolBoxes}})),
        diagnostics:local.diagnostics}});
  }
  if(seen.size!==cropMap.size)throw new Error("Every crop must have exactly one annotation");
  const splits=[...new Set(rows.map(r=>r.split))];
  return {schemaVersion:2,kind:"identity-local-v5-private-replay",labelsUnicodeVerified:false,
    execution:{nodeVersion:process.version,maxRSSKiB:process.resourceUsage().maxRSS,
      wallDurationMs:performance.now()-runStarted},
    sourceConfiguration:{multiMask:config.multiMask===true,options:config.options??{},boxScaleX:config.boxScaleX??1,
      boxScaleY:config.boxScaleY??1,localOptions:config.localOptions??{}},
    summary:Object.fromEntries(splits.map(split=>[split,summarizeSplit(rows.filter(r=>r.split===split))])),
    rows,limitations:["V5 alternatives are intentionally not ranked or accepted; array order is not a top-1/top-5 rank.",
      "The candidate-set oracle is an offline ceiling and uses visual labels only after recognition.",
      "Spatial completeness depends on the selected foreground mask and OCR box quality.",
      "Spatially covered means all detected mask pixels fall inside boxes; it does not certify that the OCR string includes every character. Structural assembly is not recognition correctness.",
      "This local CLI run is not a browser, Safari iOS, Android or PWA qualification."]};
}
module.exports={distance,run};
if(require.main===module){
  const [cropPath,readPath,configPath,outputPath]=process.argv.slice(2);
  if(!cropPath||!readPath||!configPath||!outputPath)
    throw new Error("Usage: node benchmark_identity_local_v5.cjs /private/crops.json /private/reads.json /private/config.json /private/report.json");
  const load=p=>JSON.parse(fs.readFileSync(p,"utf8"));
  const report=run(load(cropPath),load(readPath),load(configPath),p=>load(path.resolve(path.dirname(configPath),p)));
  fs.writeFileSync(outputPath,JSON.stringify(report,null,2),{flag:"wx"});
  console.log(JSON.stringify({kind:report.kind,summary:report.summary,outputPath}));
}
