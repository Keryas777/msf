"use strict";

// Known-identity synthetic control. Each query font weight is withheld from
// its library; only the other two Ultimus weights supply native references.
// The transformations are isolated simulations, not claims about runtime UI
// settings. Keep generated packs and JSON outputs private.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const [enginePathArg, queryPathArg, packs96PathArg, packs128PathArg,
  packs160PathArg, outputPathArg] = process.argv.slice(2);
if ([enginePathArg, queryPathArg, packs96PathArg, packs128PathArg,
  packs160PathArg, outputPathArg].some(value => !value)) {
  throw new Error("Usage: node sdf-synthetic-transform-study.cjs ENGINE.js SUPERVISED.json PACKS96.json PACKS128.json PACKS160.json OUTPUT.json");
}
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const engineBytes = fs.readFileSync(enginePathArg);
const engineBlob = crypto.createHash("sha1").update(`blob ${engineBytes.length}\0`)
  .update(engineBytes).digest("hex");
require(path.resolve(enginePathArg));
const engine = globalThis.WarResultsIdentityEngine;
if (!engine?.createGlyphLibrary) throw new Error("Identity engine glyph library API is missing");
const supervised = readJson(queryPathArg);
const packsByThreshold = new Map([[96, readJson(packs96PathArg)], [128, readJson(packs128PathArg)],
  [160, readJson(packs160PathArg)]]);
const styles = ["Ultimus-Regular", "Ultimus-Medium", "Ultimus-Bold"];
const refsByThreshold = new Map();
for (const [threshold, packs] of packsByThreshold) {
  const refs = new Map();
  for (const pack of packs.filter(item => item.id.startsWith("Ultimus-"))) {
    for (const ref of pack.references) refs.set(`${ref.font}\0${ref.text}`, ref);
  }
  refsByThreshold.set(threshold, refs);
}
const selectedCharacters = new Set(supervised.map(row => row.text));
const commonCharacters = [...selectedCharacters].filter(text => styles.every(style =>
  refsByThreshold.get(128).has(`${style}\0${text}`) &&
  refsByThreshold.get(96).has(`${style}\0${text}`) &&
  refsByThreshold.get(160).has(`${style}\0${text}`)));
if (!commonCharacters.length) throw new Error("No common known-identity synthetic characters");

function tight(mask) {
  let x0=mask.width,y0=mask.height,x1=0,y1=0,found=false;
  for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++)if(mask.mask[y*mask.width+x]){
    found=true;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);
  }
  if(!found)return null;
  const width=x1-x0,height=y1-y0,out=new Uint8Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)out[y*width+x]=mask.mask[(y+y0)*mask.width+x+x0];
  return {width,height,mask:out};
}
function morphology(input,dilate){
  const src=tight(input);if(!src)return null;
  const mask=new Uint8Array(src.width*src.height);
  for(let y=0;y<src.height;y++)for(let x=0;x<src.width;x++){
    let value=dilate?0:1;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const xx=x+dx,yy=y+dy,bit=xx<0||yy<0||xx>=src.width||yy>=src.height?0:src.mask[yy*src.width+xx];
      value=dilate?(value|bit):(value&bit);
    }
    mask[y*src.width+x]=value;
  }
  return {width:src.width,height:src.height,mask};
}
function areaDownsample(input,targetHeight=16){
  const src=tight(input);if(!src)return null;
  const scale=targetHeight/src.height,width=Math.max(1,Math.round(src.width*scale));
  const mask=new Uint8Array(width*targetHeight);
  for(let y=0;y<targetHeight;y++)for(let x=0;x<width;x++){
    const x0=x*src.width/width,x1=(x+1)*src.width/width;
    const y0=y*src.height/targetHeight,y1=(y+1)*src.height/targetHeight;
    let ink=0,total=0;
    for(let sy=Math.floor(y0);sy<Math.ceil(y1);sy++)for(let sx=Math.floor(x0);sx<Math.ceil(x1);sx++){
      const overlapX=Math.max(0,Math.min(x1,sx+1)-Math.max(x0,sx));
      const overlapY=Math.max(0,Math.min(y1,sy+1)-Math.max(y0,sy));
      const weight=overlapX*overlapY;total+=weight;
      ink+=weight*src.mask[sy*src.width+sx];
    }
    mask[y*width+x]=ink/total>=0.5?1:0;
  }
  return {width,height:targetHeight,mask};
}
function shear(input,slope){
  const src=tight(input);if(!src)return null;
  const extent=Math.round((src.height-1)*Math.abs(slope));
  if(!extent)return src;
  const width=src.width+extent,mask=new Uint8Array(width*src.height);
  for(let y=0;y<src.height;y++){
    const shift=(slope>0?1:-1)*Math.round((src.height-1-y)*Math.abs(slope))+(slope<0?extent:0);
    for(let x=0;x<src.width;x++)mask[y*width+x+shift]=src.mask[y*src.width+x];
  }
  return {width,height:src.height,mask};
}
const transform = new Map([
  ["sdf-alpha-128", ref => ref],
  ["sdf-alpha-96", ref => refsByThreshold.get(96).get(`${ref.font}\0${ref.text}`)],
  ["sdf-alpha-160", ref => refsByThreshold.get(160).get(`${ref.font}\0${ref.text}`)],
  ["binary-dilate-1px", ref => morphology(ref,true)],
  ["binary-erode-1px", ref => morphology(ref,false)],
  ["area-downsample-to-16px", ref => areaDownsample(ref,16)],
  ["shear-plus-0.10", ref => shear(ref,0.10)],
  ["shear-minus-0.10", ref => shear(ref,-0.10)]
]);
const rows=[];
for(const heldoutStyle of styles){
  const referenceStyles=styles.filter(style=>style!==heldoutStyle);
  const referencePacks=referenceStyles.map(style=>({id:`native-${style}`,
    references:[...refsByThreshold.get(128).values()].filter(ref=>ref.font===style)}));
  const library=engine.createGlyphLibrary(referencePacks);
  const expectedLibraries=new Map();
  for(const text of commonCharacters){
    const refs=referencePacks.flatMap(pack=>pack.references).filter(ref=>ref.text===text);
    expectedLibraries.set(text,engine.createGlyphLibrary([{id:`known-${text.codePointAt(0)}`,references:refs}]));
  }
  for(const [variant,apply] of transform){
    for(const text of commonCharacters){
      const base=refsByThreshold.get(128).get(`${heldoutStyle}\0${text}`);
      const query=apply(base);
      if(!query||!query.mask.some(Boolean))continue;
      const result=library.match(query,{strategy:"tolerant-shape",minScore:0.90,minMargin:0.04});
      const candidates=result.candidates||[];
      const expected=expectedLibraries.get(text).match(query,{strategy:"tolerant-shape",minScore:0,minMargin:0});
      rows.push({heldoutStyle,variant,text,top1:candidates[0]?.text??null,
        top5:candidates.slice(0,5).map(c=>c.text),expectedScore:expected.candidates?.[0]?.score??null,
        topScore:candidates[0]?.score??null,margin:result.margin,accepted:result.text,
        referenceCharacters:library.referenceCount});
    }
  }
}
const summaries=[];
for(const variant of transform.keys()){
  const selected=rows.filter(row=>row.variant===variant);
  const errors=selected.filter(row=>row.top1!==row.text).length;
  const top5=selected.filter(row=>row.top5.includes(row.text)).length;
  const acceptedWrong=selected.filter(row=>row.accepted!==null&&row.accepted!==row.text).length;
  const acceptedCorrect=selected.filter(row=>row.accepted===row.text).length;
  const margins=selected.filter(row=>Number.isFinite(row.margin)).map(row=>row.margin);
  const expectedScores=selected.filter(row=>Number.isFinite(row.expectedScore)).map(row=>row.expectedScore);
  summaries.push({variant,queries:selected.length,top1:selected.length-errors,
    top5,acceptedCorrect,acceptedWrong,abstentions:selected.length-acceptedCorrect-acceptedWrong,
    meanTopMargin:margins.length?margins.reduce((a,b)=>a+b,0)/margins.length:null,
    meanExpectedScore:expectedScores.length?expectedScores.reduce((a,b)=>a+b,0)/expectedScores.length:null});
}
const output={kind:"private-identity-sdf-synthetic-transform-study-v1",labelsKnownFromAtlas:true,
  engineBlob,commonCharacterCount:commonCharacters.length,heldoutStyles:styles,
  references:"For each query style, both other native weights only; query style excluded.",
  parameters:{strategy:"tolerant-shape",minScore:0.90,minMargin:0.04},summaries,rows,
  limitations:["Atlas-derived synthetic controls isolate transformations but do not validate actual game UI material selection or screenshot-to-glyph segmentation.",
    "Binary dilation, erosion, area downsampling, and shear are controlled approximations, not confirmed MSF runtime transformations.",
    "SDF alpha thresholds 96/128/160 are simulated cutoffs; the exact runtime pixel threshold depends on the active shader, UV scale, and screen-space derivatives.",
    "Known Unicode mappings come from the atlas asset and do not resolve visually indistinguishable alliance characters."]};
fs.writeFileSync(outputPathArg,JSON.stringify(output));
console.log(JSON.stringify({kind:output.kind,engineBlob,commonCharacterCount:commonCharacters.length,
  heldoutStyles:styles,summaries,outputPath:path.resolve(outputPathArg)}));
