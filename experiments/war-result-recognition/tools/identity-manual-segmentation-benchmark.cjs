'use strict';
const fs=require('node:fs');
const crypto=require('node:crypto');
const enginePath=require.resolve('../../../docs/war-results-identity-engine.js');
const source=fs.readFileSync(enginePath);
const actualEngineBlob=crypto.createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
const expectedEngineBlob='42ac744cbe1744bb13f7f288dc51cf66e00baee4';
if(actualEngineBlob!==expectedEngineBlob)throw Error(`Expected engine blob ${expectedEngineBlob}, got ${actualEngineBlob}`);
if(process.argv.length<8)throw Error('Usage: node identity-manual-segmentation-benchmark.cjs ANNOTATIONS QUERIES CROPS PACK AUTO-MASKS OUTPUT.json');
require('../../../docs/war-results-identity-engine.js');
const engine=globalThis.WarResultsIdentityEngine;
const [annotationsPath,queryPath,cropPath,packPath,autoMaskPath,outPath]=process.argv.slice(2);
const ann=JSON.parse(fs.readFileSync(annotationsPath,'utf8'));
const query=JSON.parse(fs.readFileSync(queryPath,'utf8'));
const crops=new Map(JSON.parse(fs.readFileSync(cropPath,'utf8')).map(r=>[r.rank,r]));
const pack=JSON.parse(fs.readFileSync(packPath,'utf8'));
const autoMasks=JSON.parse(fs.readFileSync(autoMaskPath,'utf8'));
const queryRows=new Map(query.rows.filter(r=>r.protocol==='expanded-history').map(r=>[r.rank,r]));
const maskRows=new Map(autoMasks.rows.map(r=>[r.rank,r]));
const core=pack.filter(p=>p.id.startsWith('Ultimus-'));
const specialized=pack.filter(p=>!p.id.startsWith('Ultimus-'));
const libraries={all:engine.createGlyphLibrary(pack),nativeUltimus:engine.createGlyphLibrary(core),specialized:engine.createGlyphLibrary(specialized)};
const strategies=['tolerant-shape','shear-tolerant'];
function makeProfiles(crop){const image={width:crop.width,height:crop.height,data:Uint8ClampedArray.from(crop.rgba)};return [
 ['sensitive-local-background',engine.prepareIdentityMask(image,{maskStrategy:'local-background',localThresholdFloor:24,confirmBlankMargins:true})],
 ['adaptive-core',engine.prepareIdentityMask(image,{maskStrategy:'adaptive-core',localThresholdFloor:24,confirmBlankMargins:true,coreFraction:.75,coreRadius:7})],
 ['selective-threshold-120',engine.prepareIdentityMask(image,{threshold:120})]];}
function tight(mask,width,height,box){let l=Math.max(0,Math.floor(box.x0)),r=Math.min(width,Math.ceil(box.x1)),t=Math.max(0,Math.floor(box.y0)),b=Math.min(height,Math.ceil(box.y1));let x0=r,y0=b,x1=0,y1=0,fg=0;for(let y=t;y<b;y++)for(let x=l;x<r;x++)if(mask[y*width+x]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);fg++;}if(!fg)return null;const m=new Uint8Array((x1-x0)*(y1-y0));for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)m[(y-y0)*(x1-x0)+x-x0]=mask[y*width+x];return {width:x1-x0,height:y1-y0,mask:m,foreground:fg,bounds:[x0,y0,x1,y1]};}
function decode(tight){if(!tight)return null;const mask=new Uint8Array(tight.width*tight.height);for(let y=0;y<tight.height;y++)for(let x=0;x<tight.width;x++)mask[y*tight.width+x]=tight.rows[y][x]==='1'?1:0;return {width:tight.width,height:tight.height,mask};}
function rank(lib,q,strategy){const m=lib.match(q,{strategy,minScore:.90,minMargin:.04});return {reason:m.reason,text:m.text,top1:m.candidates[0]??null,top5:m.candidates,diagnostics:m.diagnostics};}
const started=performance.now(),rows=[];
for(const rec of ann.records){const crop=crops.get(rec.rank),qrow=queryRows.get(rec.rank);if(!crop||!qrow)throw Error('Missing rank '+rec.rank);const profiles=makeProfiles(crop);const automaticTargets=new Map(qrow.targetPositions.map(t=>[t.index,t]));const autoMaskRow=maskRows.get(rec.rank);const glyphResults=[];
 for(const boundary of rec.boundaries){const box={x0:boundary.x0,x1:boundary.x1,y0:boundary.y0,y1:boundary.y1};const perProfile={};for(const [profileId,prepared] of profiles){const q=tight(prepared.mask,crop.width,crop.height,box);const byStrategy={};for(const strategy of strategies){const byLibrary={};for(const [libraryId,lib] of Object.entries(libraries)){if(!q){byLibrary[libraryId]={status:'empty'};continue;}byLibrary[libraryId]={...rank(lib,q,strategy),foregroundPixels:q.foreground,width:q.width,height:q.height};}byStrategy[strategy]=byLibrary;}perProfile[profileId]={query:q?{bounds:q.bounds,width:q.width,height:q.height,foregroundPixels:q.foreground}:null,maskWarnings:prepared.diagnostics.warnings??[],byStrategy};}
  let automatic=null;if(boundary.targetIndex!==undefined){const t=automaticTargets.get(boundary.targetIndex);if(t){const saved=autoMaskRow.targets.find(x=>x.index===boundary.targetIndex);automatic={bbox:t.bbox,observed:t.observed,profiles:{}};for(const profileId of ['sensitive-local-background','adaptive-core','selective-threshold-120']){const mask=saved?.masks?.[profileId];const aq=decode(mask?.tight);const byStrategy={};for(const strategy of strategies){const byLibrary={};for(const [libraryId,lib] of Object.entries(libraries)){byLibrary[libraryId]=aq?{...rank(lib,aq,strategy),foregroundPixels:mask.foreground,width:aq.width,height:aq.height}:{status:'empty'};}byStrategy[strategy]=byLibrary;}automatic.profiles[profileId]={tight:mask?.tight?{x0:mask.tight.x0,y0:mask.tight.y0,x1:mask.tight.x1,y1:mask.tight.y1,width:mask.tight.width,height:mask.tight.height}:null,foregroundPixels:mask?.foreground??null,byStrategy};}}}
  glyphResults.push({targetIndex:boundary.targetIndex??null,automaticObserved:rec.automaticObserved??null,glyph:boundary.glyph,manualBox:[boundary.x0,boundary.y0,boundary.x1,boundary.y1],annotationNote:boundary.note??null,automatic,profiles:perProfile});}
 rows.push({rank:rec.rank,kind:rec.kind,label:rec.visualLabel,annotationConfidence:rec.annotationConfidence,glyphs:glyphResults});}
const elapsed=performance.now()-started;const summary={manualGlyphs:rows.reduce((n,r)=>n+r.glyphs.length,0),packs:Object.fromEntries(Object.entries(libraries).map(([k,v])=>[k,v.referenceCount])),profiles:['sensitive-local-background','adaptive-core','selective-threshold-120'],strategies,elapsedMs:elapsed,maxRSSKiB:process.resourceUsage().maxRSS,method:'Exact JavaScript engine blob 42ac744cbe1744bb13f7f288dc51cf66e00baee4; full line mask then manually annotated crop-local boundaries; deskew arm uses the engine shear-tolerant strategy with built-in slopes and penalty; thresholds .90/.04'};
const report={kind:'private-manual-segmentation-benchmark-v2',unicodeVerified:false,summary,rows,limitations:ann.limitations};
fs.writeFileSync(outPath,JSON.stringify(report));console.log(JSON.stringify({summary,outPath}));
