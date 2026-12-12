// Real private name benchmark; labels are never passed to the recognition engine.
"use strict";
const fs=require("node:fs");
const path=require("node:path");
require("../../../docs/war-results-identity-engine.js");
const {createGlyphLibrary,analyzeNameCandidates,analyzeNameMaskHypotheses} = globalThis.WarResultsIdentityEngine;
function distance(a,b){
  const x=Array.from(a),y=Array.from(b);
  let p=Array.from({length:y.length+1},(_,i)=>i);
  for(let i=0;i<x.length;i++){
    const q=[i+1];
    for(let j=0;j<y.length;j++)q.push(Math.min(p[j+1]+1,q[j]+1,p[j]+Number(x[i]!==y[j])));
    p=q;
  }
  return p[y.length];
}
function hypothesisBrief(h){
  return h?{text:h.text,displayText:h.displayText,score:h.score,visualScore:h.visualScore,pathId:h.pathId,
    complete:h.complete,foregroundPixels:h.foregroundPixels,glyphCount:h.glyphs.length}:null;
}
function compactSegmentation(d){
  if(!d?.targeted)return d;
  const {baseline,baselineHypotheses,alternatives,...rest}=d.targeted;
  return {...d,targeted:{...rest,baseline:hypothesisBrief(baseline),
    baselineHypotheses:baselineHypotheses.map(hypothesisBrief),
    alternatives:alternatives.map(a=>({id:a.id,hypothesis:hypothesisBrief(a.hypothesis),
      hypotheses:a.hypotheses.map(hypothesisBrief),diagnostics:a.diagnostics}))}};
}
function brief(out){
  const h=out.preferredHypothesis;
  return {text:out.text,hypothesis:h?.text??null,displayText:h?.displayText??"",glyphCount:h?.glyphs.length??0,
    unknownGlyphs:h?.unknownGlyphs??0,pathId:h?.pathId??null,complete:h?.complete??false,
    score:h?.score??null,visualScore:h?.visualScore??null,foregroundPixels:h?.foregroundPixels??0,
    glyphs:h?.glyphs.map(g=>({text:g.text,color:g.color,colorSupport:g.colorSupport,layout:g.layout?.appearance,bounds:g.bounds,
      correctedBounds:g.correctedBounds,font:g.candidate?.font,collection:g.candidate?.collection,
      score:g.candidate?.score,gapBefore:g.gapBefore.text,codepoints:g.sequence?.codepoints}))??[],
    hypotheses:out.hypotheses.map(h=>({text:h.text,displayText:h.displayText,score:h.score,pathId:h.pathId,complete:h.complete})),
    diagnostics:out.diagnostics,segmentationDiagnostics:compactSegmentation(out.segmentationDiagnostics)};
}
function summarize(rows,mode){
  let exact=0,empty=0,ed=0,n=0,top12=0,abstentions=0,glyphs=0,budgetExhausted=0,failures=0;
  for(const row of rows){
    const isOCR=mode.startsWith("psm");
    const result=isOCR?null:row[mode];
    const value=isOCR?row.reads.find(r=>r.psm===Number(mode.slice(3))).text:result?.displayText??"";
    const proposal=isOCR?value:result?.hypothesis??null;
    exact+=Number(proposal===row.label);
    empty+=Number(!value);
    ed+=distance(row.label,value);n+=Array.from(row.label).length;
    if(!isOCR){
      failures+=Number(!result);
      top12+=Number(result?.hypotheses.some(h=>h.text===row.label)??false);
      abstentions+=Number(result?.text==null);
      glyphs+=result?.glyphCount??0;
      budgetExhausted+=Number(result?.diagnostics.budgetExhausted??false);
    }
  }
  return {names:rows.length,exact,empty,editDistance:ed,referenceScalars:n,cer:n?ed/n:null,
    ...(!mode.startsWith("psm")?{top12,abstentions,glyphs,budgetExhausted,failures}:{})};
}
function run(crops,annotations,config,load){
  if(!Array.isArray(crops)||!Array.isArray(annotations)||!Array.isArray(config.collections)||!config.collections.length)
    throw new TypeError("Invalid benchmark inputs");
  const map=new Map();
  for(const c of crops){
    if(!Number.isInteger(c.rank)||map.has(c.rank)||!Number.isInteger(c.width)||!Number.isInteger(c.height)||
       c.width<1||c.height<1||!Array.isArray(c.rgba)||c.rgba.length!==c.width*c.height*4||
       !c.rgba.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw new Error("Invalid or duplicate crop");
    map.set(c.rank,c);
  }
  const libraries=config.collections.map(c=>({id:c.id,library:createGlyphLibrary(load(c.path))}));
  const options=config.options??{};
  const multiMask=config.multiMask===true;
  const analyze=multiMask?analyzeNameMaskHypotheses:analyzeNameCandidates;
  function compact(out){
    if(!multiMask)return brief(out);
    const selected=out.profiles.find(p=>p.id===out.preferredProfile)?.result;
    return {...brief({...out,hypotheses:selected?.hypotheses??[],segmentationDiagnostics:selected?.segmentationDiagnostics,
      diagnostics:{...out.diagnostics,budgetExhausted:out.profiles.some(p=>p.result.diagnostics.budgetExhausted)}}),
      preferredProfile:out.preferredProfile,
      ranked:out.ranked.map(({id,foregroundPixels,coreRetention,widePenalty,rankScore,hypothesis})=>({id,foregroundPixels,coreRetention,
        widePenalty,rankScore,text:hypothesis?.text??null,displayText:hypothesis?.displayText??"",glyphCount:hypothesis?.glyphs.length??0})),
      maskDiagnostics:out.profiles.map(p=>({id:p.id,...p.maskDiagnostics})),
      ...(options.targetedSegmentation===true?{targetedProfiles:out.profiles.map(p=>({id:p.id,
        targeted:compactSegmentation(p.result.segmentationDiagnostics)?.targeted??null}))}:{})};
  }
  const selected=new Set();
  const report=[];
  for(const row of annotations){
    if(!map.has(row.rank)||selected.has(row.rank)||typeof row.label!=="string"||!row.label||
       typeof row.split!=="string"||!Array.isArray(row.reads)||row.reads.length!==2||
       ![7,11].every(psm=>row.reads.some(r=>r.psm===psm&&typeof r.text==="string")))
      throw new Error("Invalid or duplicate annotation");
    selected.add(row.rank);
    if(config.split&&row.split!==config.split)continue;
    const c=map.get(row.rank),input={width:c.width,height:c.height,data:Uint8ClampedArray.from(c.rgba)};
    const caches=libraries.map(()=>new Map());let misses=0,hits=0;
    const collections=libraries.map((c,i)=>({id:c.id,library:{...c.library,match(q,o){
      // Both recognition passes use the same fixed options. Only OCR input differs.
      const k=q.width+"x"+q.height+":"+Array.from(q.mask).join("");
      if(caches[i].has(k)){hits++;return caches[i].get(k);}
      misses++;const v=c.library.match(q,o);caches[i].set(k,v);return v;
    }}}));
    let visual=null,hybrid=null,visualMs=null,hybridCachedMs=null,error=null;
    try{
      const t=Date.now();visual=compact(analyze(input,collections,[],options));visualMs=Date.now()-t;
      const t2=Date.now();hybrid=compact(analyze(input,collections,row.reads,options));hybridCachedMs=Date.now()-t2;
    }catch(e){error=String(e);}
    report.push({rank:row.rank,split:row.split,label:row.label,reads:row.reads,visual,hybrid,visualMs,hybridCachedMs,misses,hits,error});
  }
  if(selected.size!==map.size)throw new Error("Missing annotations for crops");
  const summary={};
  for(const [split,rows] of [["all",report],...Array.from(new Set(report.map(r=>r.split))).map(s=>[s,report.filter(r=>r.split===s)])]){
    summary[split]=Object.fromEntries(["psm11","psm7","visual","hybrid"].map(m=>[m,summarize(rows,m)]));
  }
  return {schemaVersion:1,options,multiMask,referenceCounts:libraries.map(c=>({id:c.id,count:c.library.referenceCount})),
    labelsUnicodeVerified:false,hybridTimingUsesMatchCache:true,summary,rows:report};
}
module.exports={distance,summarize,run};
if(require.main===module){
  const [cropPath,readPath,configPath]=process.argv.slice(2);
  if(!cropPath||!readPath||!configPath)throw new Error("Usage: node benchmark_identity_names.cjs /private/crops.json /private/reads.json /private/config.json");
  const load=p=>JSON.parse(fs.readFileSync(p,"utf8"));
  console.log(JSON.stringify(run(load(cropPath),load(readPath),load(configPath),p=>load(path.resolve(path.dirname(configPath),p))),null,2));
}
