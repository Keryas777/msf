// Private synthetic line benchmark. Never save raster or reference packs in Git.
"use strict";
require("../../../docs/war-results-identity-engine.js");
const identity = globalThis.WarResultsIdentityEngine;
const PALETTE = [[245,245,245],[255,0,0],[0,0,255],[0,255,0],[235,190,40]];
function renderWord(pack, text, options={}) {
  const scale=options.scale??1, tracking=options.tracking??0, slope=options.slope??0;
  if (![scale,tracking,slope].every(Number.isFinite)||scale<0.25||scale>2||Math.abs(tracking)>30||Math.abs(slope)>0.3)
    throw new RangeError("Invalid synthetic geometry");
  const byText=new Map(pack.references.map(r=>[r.text,r]));
  const chars=Array.from(text);
  if(!chars.length||chars.length>40)throw new RangeError("Invalid word length");
  const palette=options.palette??[PALETTE[0]];
  if(!Array.isArray(palette)||!palette.length||!palette.every(c=>Array.isArray(c)&&c.length===3&&c.every(v=>Number.isInteger(v)&&v>=0&&v<=255)))
    throw new TypeError("Invalid synthetic palette");
  const glyphs=[]; let pen=0;
  const spaceAdvance=options.spaceAdvance??12;
  if(!Number.isFinite(spaceAdvance)||spaceAdvance<0||spaceAdvance>100)throw new RangeError("Invalid space advance");
  for(const char of chars){
    if(char===" "){pen+=spaceAdvance+tracking;continue;}
    const r=byText.get(char);
    if(!r)throw new Error("Missing reference: "+char);
    const m=r.metrics;
    if(!Array.isArray(m)||m.length<5||!m.slice(0,5).every(Number.isFinite)||m[0]<=0||m[1]<=0||m[4]<=0)
      throw new Error("Missing native metrics: "+char);
    if(!Number.isInteger(r.width)||!Number.isInteger(r.height)||r.width<1||r.height<1||!r.mask||r.mask.length!==r.width*r.height)
      throw new Error("Invalid native raster");
    const w=Math.max(1,Math.round(m[0]*scale)),h=Math.max(1,Math.round(m[1]*scale));
    if(w*h>65536)throw new RangeError("Oversize synthetic glyph");
    const left=Math.round((pen+m[2])*scale),top=-Math.round(m[3]*scale);
    const points=[];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const sy=Math.min(r.height-1,Math.floor((y+0.5)*r.height/h));
      const sx=Math.min(r.width-1,Math.floor((x+0.5)*r.width/w));
      if(r.mask[sy*r.width+sx])points.push([left+x+Math.round(-(top+y)*slope),top+y]);
    }
    if(!points.length)throw new Error("Glyph lost at selected scale: "+char);
    glyphs.push({text:char,color:palette[glyphs.length%palette.length],points});
    pen+=m[4]+tracking;
  }
  if(!glyphs.length)throw new Error("No visible glyph");
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const g of glyphs)for(const [x,y] of g.points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  const pad=4,width=right-left+1+2*pad,height=bottom-top+1+2*pad;
  if(width>1400||height>520)throw new RangeError("Oversize synthetic line");
  const data=new Uint8ClampedArray(width*height*4),owner=new Int32Array(width*height).fill(-1);
  for(let i=0;i<data.length;i+=4)data.set([16,20,24,255],i);
  let collisions=0;
  for(let k=0;k<glyphs.length;k++)for(const [x,y] of glyphs[k].points){
    const p=(y-top+pad)*width+x-left+pad;
    if(owner[p]>=0&&owner[p]!==k)collisions++;
    owner[p]=k;data.set([...glyphs[k].color,255],p*4);
  }
  const truth=glyphs.map(g=>({text:g.text,color:"#"+g.color.map(v=>v.toString(16).padStart(2,"0")).join(""),
    sourcePixels:g.points.length,visiblePixels:0,bounds:null}));
  for(let p=0;p<owner.length;p++){
    const k=owner[p];if(k<0)continue;
    const g=truth[k],x=p%width,y=Math.floor(p/width);g.visiblePixels++;
    if(!g.bounds)g.bounds={x0:x,x1:x+1,y0:y,y1:y+1};
    else{g.bounds.x0=Math.min(g.bounds.x0,x);g.bounds.x1=Math.max(g.bounds.x1,x+1);g.bounds.y0=Math.min(g.bounds.y0,y);g.bounds.y1=Math.max(g.bounds.y1,y+1);}
  }
  return {imageData:{width,height,data},truth,collisions,visibleText:truth.map(g=>g.text).join(""),spaces:chars.filter(c=>c===" ").length};
}
function iou(a,b){
  if(!a||!b)return 0;
  const intersection=Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
  const area=r=>(r.x1-r.x0)*(r.y1-r.y0);
  return intersection/(area(a)+area(b)-intersection);
}
function measure(glyphs,truth){
  const countCorrect=glyphs.length===truth.length;
  const proposals=glyphs.map(g=>g.match?.text??null);
  const out={countCorrect,expectedCount:truth.length,actualCount:glyphs.length,visibleSequenceExact:false,
    top1SequenceExact:false,top5SequenceCovered:false,alignedGlyphs:0,correctGlyphs:0,correctColors:0,meanBoundsIoU:null,
    abstentions:proposals.filter(x=>x===null).length,proposals};
  if(!countCorrect)return out;
  out.alignedGlyphs=truth.length;
  out.visibleSequenceExact=proposals.every((p,i)=>p===truth[i].text);
  out.top1SequenceExact=glyphs.every((g,i)=>g.match?.candidates?.[0]?.text===truth[i].text);
  out.top5SequenceCovered=glyphs.every((g,i)=>g.match?.candidates?.some(c=>c.text===truth[i].text));
  out.correctGlyphs=proposals.filter((p,i)=>p===truth[i].text).length;
  out.correctColors=glyphs.filter((g,i)=>g.color===truth[i].color).length;
  out.meanBoundsIoU=truth.reduce((s,t,i)=>s+iou(glyphs[i].bounds,t.bounds),0)/truth.length;
  return out;
}
function evaluateWord(pack,library,text,geometry={},matcher={}){
  const rendered=renderWord(pack,text,geometry);
  const before=identity.analyzeGlyphCandidates(rendered.imageData,library,matcher);
  const compared=identity.compareGlyphSegmentations(rendered.imageData,library,matcher);
  const lineShear=identity.compareLineShears(rendered.imageData,library,{...matcher,maxMatchCalls:96});
  const phaseShear=identity.compareLineShears(rendered.imageData,library,{...matcher,maxMatchCalls:96,refinePhases:true});
  const selected=[],methods={};let unresolved=0;
  for(const run of compared.runs){
    const preferred=run.alternatives.find(a=>a.method===run.preferredMethod&&(a.cutX??null)===(run.preferredCutX??null));
    const choice=preferred??run.alternatives.find(a=>a.method==="unsplit");
    if(!preferred&&run.alternatives.length>1)unresolved++;
    if(choice){selected.push(...choice.glyphs);methods[choice.method]=(methods[choice.method]??0)+1;}
  }
  return {text,pack:pack.id,libraryReferenceCount:library.referenceCount,geometry:{scale:geometry.scale??1,tracking:geometry.tracking??0,slope:geometry.slope??0,multicolor:(geometry.palette?.length??1)>1},
    spaces:rendered.spaces,collisions:rendered.collisions,expectedPixels:rendered.truth.reduce((s,g)=>s+g.visiblePixels,0),
    projection:measure(before.glyphs,rendered.truth),partition:measure(selected,rendered.truth),
    lineShear:measure(lineShear.glyphs,rendered.truth),lineShearSlope:lineShear.selectedSlope,lineShearPreferred:lineShear.preferredSlope,
    lineShearComplete:lineShear.diagnostics.complete,lineShearCalls:lineShear.diagnostics.matchCalls,
    lineShearPixelsPreserved:lineShear.alternatives.filter(a=>a.glyphs).every(a=>a.foregroundPixels===rendered.truth.reduce((s,g)=>s+g.visiblePixels,0)),
    phaseShear:measure(phaseShear.glyphs,rendered.truth),phaseShearSlope:phaseShear.selectedSlope,phaseShearPhase:phaseShear.selectedPhase,
    phaseShearComplete:phaseShear.diagnostics.complete&&phaseShear.diagnostics.phaseComplete,phaseShearCalls:phaseShear.diagnostics.matchCalls,
    phaseShearPixelsPreserved:[...phaseShear.alternatives,...phaseShear.phaseAlternatives].filter(a=>a.glyphs).every(a=>a.foregroundPixels===rendered.truth.reduce((s,g)=>s+g.visiblePixels,0)),
    unresolvedRuns:unresolved,methods,matchCalls:compared.diagnostics.matchCalls,
    foregroundPixels:compared.diagnostics.foreground,warnings:compared.diagnostics.warnings};
}
function summarize(results,key){
  const sum=f=>results.reduce((s,r)=>s+f(r[key]),0);
  const aligned=sum(r=>r.alignedGlyphs);
  return {lines:results.length,countCorrect:sum(r=>Number(r.countCorrect)),visibleSequenceExact:sum(r=>Number(r.visibleSequenceExact)),
    top1SequenceExact:sum(r=>Number(r.top1SequenceExact)),top5SequenceCovered:sum(r=>Number(r.top5SequenceCovered)),
    expectedGlyphs:sum(r=>r.expectedCount),alignedGlyphs:aligned,correctGlyphs:sum(r=>r.correctGlyphs),
    correctColors:sum(r=>r.correctColors),meanBoundsIoU:aligned?sum(r=>(r.meanBoundsIoU??0)*r.alignedGlyphs)/aligned:null};
}
function runBenchmark(packs,options={}){
  const names=["LoSP","Nova","Écho","IIO","OO","WIM","AΩ-7","iïé","Lo SP","éL"];
  const geometries=[
    {scale:1,tracking:0,slope:0},
    {scale:1,tracking:0,slope:0,palette:PALETTE},
    {scale:0.5,tracking:0,slope:0},
    {scale:1,tracking:-3,slope:0},
    {scale:1,tracking:-7,slope:0,palette:PALETTE},
    {scale:1,tracking:-3,slope:0.2,palette:PALETTE}
  ];
  const strategy=options.strategy??"tolerant-shape",heldOut=options.heldOut??false;
  const results=[],skipped=[];
  const shared=heldOut?null:identity.createGlyphLibrary(packs);
  for(const pack of packs){
    const library=shared??identity.createGlyphLibrary(packs.filter(p=>p!==pack));
    if(!library.referenceCount)throw new Error("No held-out references");
    const available=new Set(pack.references.map(r=>r.text));
    for(const text of names){
      if(Array.from(text).some(c=>c!==" "&&!available.has(c))){skipped.push({pack:pack.id,text,reason:"missing-native-character"});continue;}
      for(const geometry of geometries)results.push(evaluateWord(pack,library,text,geometry,{strategy,maxMatchCalls:48,maxCuts:4}));
    }
  }
  return {strategy,heldOut,referenceCount:packs.reduce((n,p)=>n+p.references.length,0),
    results,skipped,summary:{projection:summarize(results,"projection"),partition:summarize(results,"partition"),lineShear:summarize(results,"lineShear"),phaseShear:summarize(results,"phaseShear")},
    limitations:["Synthetic SDF silhouettes; not TextMesh Pro rendering","Spaces not recognized or included in sequence score","Index-aligned glyph and color metrics only when counts agree","Same-build sources even with held-out weight"]};
}
module.exports={renderWord,measure,evaluateWord,summarize,runBenchmark};
if(require.main===module){
  const fs=require("node:fs"),path=process.argv[2],strategy=process.argv[3]??"tolerant-shape",mode=process.argv[4]??"same-source";
  const pilot=process.argv[5]==="--pilot";
  if(!path||!["same-source","held-out"].includes(mode)||(process.argv[5]&&!pilot))throw new Error("Usage: node benchmark_identity_words.cjs /private/pack.json [strategy] [same-source|held-out] [--pilot]");
  const allPacks=JSON.parse(fs.readFileSync(path,"utf8"));
  const chars=new Set(Array.from("LoSPéIO"));
  const packs=pilot?allPacks.map(p=>({...p,references:p.references.filter(r=>chars.has(r.text))})):allPacks;
  const start=Date.now(),report=runBenchmark(packs,{strategy,heldOut:mode==="held-out"});
  console.log(JSON.stringify({...report,pilot,durationMs:Date.now()-start},null,2));
}
