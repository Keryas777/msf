"use strict";
const assert=require("node:assert/strict");
const identity=require("../../../docs/war-results-identity-engine.js");
function glyph(x,entries,extra={}){
  return {bounds:{x0:x,x1:x+5,y0:2,y1:22},foregroundPixels:20,color:"#ffffff",
    colorSupport:1,match:{text:entries[0]?.[0]??null,candidates:entries.map(([text,score])=>({text,score,font:"fixture",pack:"fixture",sourceHash:"fixture"}))},...extra};
}
function path(id,glyphs,extra={}){
  return {id,expectedPixels:glyphs.reduce((n,g)=>n+g.foregroundPixels,0),stages:[[{method:"fixture",glyphs}]],...extra};
}
const glyphs=[glyph(0,[["L",0.97]]),glyph(6,[["0",0.95],["o",0.91]],{color:"#000000"}),glyph(16,[["S",0.96]]),glyph(22,[["P",0.97]],{color:"#ff0000"})];
const fixture=[path("projection",glyphs)];
const visual=identity.reconstructNameHypotheses(fixture,[],{capHeight:20});
assert.equal(visual.preferredHypothesis.text,"L0 SP");
const hybrid=identity.reconstructNameHypotheses(fixture,["Lo SP"],{capHeight:20});
assert.equal(hybrid.preferredHypothesis.text,"Lo SP");
assert.equal(hybrid.visualBest.text,"L0 SP");
assert.equal(hybrid.text,null);
assert.equal(hybrid.exactEncodingConfirmed,false);
assert.ok(hybrid.hypotheses.some(h=>h.text==="L0 SP"));
assert.equal(hybrid.preferredHypothesis.glyphs[1].color,"#000000");
assert.equal(hybrid.preferredHypothesis.glyphs[3].color,"#ff0000");
assert.equal(hybrid.preferredHypothesis.ocrEvidence[0].rawExact,true);
assert.equal(hybrid.preferredHypothesis.glyphs[2].gapBefore.text," ");
assert.equal(hybrid.preferredHypothesis.glyphs[2].gapBefore.uncertain,true);
const noInvent=identity.reconstructNameHypotheses(fixture,["La SP"],{capHeight:20});
assert.ok(noInvent.hypotheses.every(h=>h.text!=="La SP"));
assert.ok(noInvent.diagnostics.warnings.includes("ocr-disagrees-with-ranked-reading"));
const conflict=identity.reconstructNameHypotheses(fixture,["Lo SP","L0 SP"],{capHeight:20});
assert.ok(conflict.diagnostics.warnings.includes("ocr-reads-disagree"));
assert.equal(conflict.text,null);
const whitespace=identity.reconstructNameHypotheses(fixture,[" Lo  SP\n"],{capHeight:20});
assert.equal(whitespace.preferredHypothesis.ocrEvidence[0].comparisonExact,true);
assert.equal(whitespace.preferredHypothesis.ocrEvidence[0].rawExact,false);
assert.equal(whitespace.ocrReads[0].rawText," Lo  SP\n");

const accent=glyph(0,[["é",0.97],["e\u0301",0.97]]);
const composite=identity.reconstructNameHypotheses([path("composite",[accent])],["e\u0301"]);
assert.equal(composite.preferredHypothesis.text,"e\u0301");
assert.ok(composite.hypotheses.some(h=>h.text==="é"));
assert.equal(composite.preferredHypothesis.glyphs[0].sequence.canonicalKey,"é");
assert.deepEqual(composite.preferredHypothesis.glyphs[0].sequence.codepoints,["U+0065","U+0301"]);
assert.equal(composite.exactEncodingConfirmed,false);
const raised=glyph(0,[["ᴬ",0.94],["A",0.94]],{bounds:{x0:0,x1:5,y0:2,y1:14}});
const raisedResult=identity.reconstructNameHypotheses([path("raised",[raised])],["ᴬ"],{anchors:{baseline:22,capHeight:20}});
assert.equal(raisedResult.preferredHypothesis.text,"ᴬ");
assert.equal(raisedResult.preferredHypothesis.glyphs[0].layout.appearance,"raised-small");
assert.equal(raisedResult.preferredHypothesis.glyphs[0].layout.unicodeConfirmed,false);
const missing=identity.reconstructNameHypotheses([path("missing",[glyph(0,[])])],["X"]);
assert.equal(missing.preferredHypothesis.text,null);
assert.equal(missing.preferredHypothesis.displayText,"�");
assert.equal(missing.preferredHypothesis.unknownGlyphs,1);
assert.ok(missing.diagnostics.warnings.includes("unresolved-glyphs"));

const split=[glyph(0,[["A",0.90]]),glyph(6,[["B",0.90]])];
const unsplit=glyph(0,[["M",0.96]],{foregroundPixels:40,bounds:{x0:0,x1:11,y0:2,y1:22}});
const competing={id:"partition",expectedPixels:40,stages:[[{method:"unsplit",glyphs:[unsplit]},{method:"vertical-cut",glyphs:split,penalty:0.01}]]};
const comp=identity.reconstructNameHypotheses([competing],["AB"],{capHeight:20});
assert.equal(comp.visualBest.text,"M");
assert.equal(comp.preferredHypothesis.text,"AB");
assert.deepEqual(comp.preferredHypothesis.methods,["vertical-cut"]);
assert.equal(comp.preferredHypothesis.foregroundPixels,40);
const both=identity.reconstructNameHypotheses([path("one",split),path("two",split)],["AB"]);
assert.ok(both.preferredHypothesis.alternatePaths.includes("two"));
const limited=identity.reconstructNameHypotheses(fixture,["Lo SP"],{maxExpansions:1});
assert.equal(limited.diagnostics.budgetExhausted,true);
assert.equal(limited.preferredHypothesis,null);
assert.equal(limited.text,null);
const incomplete=identity.reconstructNameHypotheses([path("incomplete",split,{complete:false})],["AB"]);
assert.ok(incomplete.diagnostics.warnings.includes("incomplete-segmentation-comparison"));
assert.equal(incomplete.preferredHypothesis.complete,false);
assert.throws(()=>identity.reconstructNameHypotheses([path("bad",split,{expectedPixels:39})]));
assert.throws(()=>identity.reconstructNameHypotheses([{...competing,expectedPixels:40,stages:[[{glyphs:[unsplit]},{glyphs:[split[0]]}]]}]));
assert.throws(()=>identity.reconstructNameHypotheses(fixture,[],{beamWidth:33}));
assert.equal(identity.reconstructNameHypotheses([],["text"]).preferredHypothesis,null);

function image(width,height,bg=[16,20,24,255]){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4)data.set(bg,i);
  return {width,height,data};
}
function paint(img,x,y,rgb){img.data.set(rgb,(y*img.width+x)*4);}
const img=image(96,32,[12,20,40,255]);
for(let y=8;y<20;y++)for(let x=5;x<9;x++)paint(img,x,y,[0,0,0,255]);
for(let y=8;y<20;y++)for(let x=20;x<24;x++)paint(img,x,y,[255,0,0,255]);
paint(img,9,4,[0,0,0,255]);paint(img,10,4,[0,0,0,255]);
const mask=new Array(6*16).fill(0);
for(let y=4;y<16;y++)for(let x=0;x<4;x++)mask[y*6+x]=1;
mask[4]=mask[5]=1;
const base={font:"fixture",sourceHash:"fixture",width:4,height:12,mask:new Array(48).fill(1),text:"I"};
const accents={font:"fixture",sourceHash:"fixture",width:6,height:16,mask,text:"Í"};
const collections=[{id:"classic",library:identity.createGlyphLibrary([{id:"classic",references:[base]}])},
 {id:"composite",library:identity.createGlyphLibrary([{id:"composite",references:[accents]}])}];
const before=Array.from(img.data);
const pipeline=identity.analyzeNameCandidates(img,collections,["Í I"],{maskStrategy:"local-background",confirmBlankMargins:true,anchors:{baseline:20,capHeight:12}});
assert.equal(pipeline.text,null);
assert.equal(pipeline.segmentationDiagnostics.partition.foreground,98);
assert.equal(pipeline.segmentationDiagnostics.shear.foreground,98);
assert.equal(pipeline.segmentationDiagnostics.attachment.reason,"attachment-hypothesis");
assert.equal(pipeline.segmentationDiagnostics.attachment.matchCalls,2);
assert.ok(pipeline.hypotheses.some(h=>h.glyphs.some(g=>g.text==="Í")));
assert.ok(pipeline.hypotheses.every(h=>h.foregroundPixels===98));
assert.ok(pipeline.hypotheses.some(h=>h.glyphs.some(g=>g.color==="#000000")));
assert.ok(pipeline.hypotheses.some(h=>h.glyphs.some(g=>g.color==="#ff0000")));
assert.ok(pipeline.hypotheses.some(h=>h.glyphs.some(g=>g.collectionEvidence?.length===2)));
assert.deepEqual(Array.from(img.data),before);
assert.throws(()=>identity.analyzeNameCandidates(img,[collections[0],collections[0]],[]));
console.log("Whole-name reconstruction tests: OK");

assert.equal(composite.preferredHypothesis.canonicalName,"é");
assert.ok(both.preferredHypothesis.alternateReadings.some(h=>h.pathId==="two"&&h.glyphs.length===2));
const cellLimited=identity.reconstructNameHypotheses(fixture,["Lo SP"],{maxAlignmentCells:1});
assert.equal(cellLimited.diagnostics.alignmentBudgetExhausted,true);
assert.ok(cellLimited.diagnostics.warnings.includes("ocr-alignment-budget-exhausted"));
assert.equal(cellLimited.text,null);
assert.throws(()=>identity.reconstructNameHypotheses([path("different",split),path("other",[glyphs[0]])]));
const rawRead=identity.reconstructNameHypotheses(fixture,[{text:"Lo SP",confidence:null,psm:7}]);
assert.equal(rawRead.ocrReads[0].confidence,null);
assert.equal(rawRead.ocrReads[0].psm,7);

 // Fixed multicontrast profiles: a weak bridge disappears in the core,
 // but a black letter is not suppressed by an adjacent saturated red letter.
const adaptive=image(96,32,[12,20,40,255]);
for(let y=8;y<20;y++)for(let x=5;x<9;x++)paint(adaptive,x,y,[0,0,0,255]);
for(let y=8;y<20;y++)for(const start of [15,22])for(let x=start;x<start+4;x++)paint(adaptive,x,y,[255,0,0,255]);
for(let x=19;x<22;x++)paint(adaptive,x,13,[60,20,40,255]);
const adaptiveBefore=Array.from(adaptive.data);
const sensitive=identity.prepareIdentityMask(adaptive,{maskStrategy:"local-background",confirmBlankMargins:true});
const core=identity.prepareIdentityMask(adaptive,{maskStrategy:"adaptive-core",confirmBlankMargins:true});
const selective=identity.prepareIdentityMask(adaptive,{threshold:120});
assert.equal(sensitive.diagnostics.foreground,147);
assert.equal(core.diagnostics.foreground,144);
assert.equal(core.diagnostics.darkForeground,48);
assert.equal(core.diagnostics.brightForeground,96);
assert.equal(selective.diagnostics.foreground,96);
assert.equal(sensitive.runs.length,2);
assert.equal(core.runs.length,3);
assert.ok(core.mask.every((v,i)=>!v||sensitive.mask[i]));
assert.deepEqual(Array.from(adaptive.data),adaptiveBefore);
assert.throws(()=>identity.prepareIdentityMask(adaptive,{maskStrategy:"adaptive-core"}));
assert.throws(()=>identity.prepareIdentityMask(adaptive,{maskStrategy:"adaptive-core",confirmBlankMargins:true,coreFraction:0.99}));
assert.throws(()=>identity.prepareIdentityMask(adaptive,{maskStrategy:"adaptive-core",confirmBlankMargins:true,coreRadius:25}));
const evidence=(score,gs)=>({preferredHypothesis:{score,glyphs:gs,complete:true},diagnostics:{warnings:[]}});
const narrow=[glyph(5,[["I",0.9]])], wide=[glyph(5,[["-",0.98]],{bounds:{x0:5,x1:60,y0:2,y1:22}})];
const ranked=identity.rankNameMaskEvidence(core,[{id:"sensitive",prepared:sensitive,result:evidence(0.98,wide)},
 {id:"core",prepared:core,result:evidence(0.90,narrow)},{id:"selective",prepared:selective,result:evidence(0.98,narrow)}],12);
assert.equal(ranked.preferredProfile,"core");
assert.equal(ranked.text,null);
assert.equal(ranked.exactEncodingConfirmed,false);
assert.equal(ranked.ranked.find(p=>p.id==="selective").intersection,96);
assert.equal(ranked.ranked.find(p=>p.id==="selective").coreRetention,2/3);
assert.equal(ranked.ranked.find(p=>p.id==="sensitive").widePenalty,1);
assert.throws(()=>identity.rankNameMaskEvidence(core,[{id:"bad",prepared:{...core,width:95},result:null}],12));
const fullMulti=identity.analyzeNameMaskHypotheses(adaptive,collections,["III"],{confirmBlankMargins:true,anchors:{baseline:20,capHeight:12}});
assert.equal(fullMulti.profiles.length,3);
assert.equal(fullMulti.text,null);
assert.equal(fullMulti.profiles.find(p=>p.id==="core").maskDiagnostics.foreground,144);
assert.equal(fullMulti.profiles.find(p=>p.id==="selective").maskDiagnostics.foreground,96);
assert.ok(fullMulti.profiles.every(p=>p.result.text===null));
assert.deepEqual(Array.from(adaptive.data),adaptiveBefore);
const emptyMulti=identity.analyzeNameMaskHypotheses(image(96,32,[12,20,40,255]),collections,[],{confirmBlankMargins:true});
assert.equal(emptyMulti.preferredHypothesis,null);
assert.equal(emptyMulti.preferredProfile,null);
assert.ok(emptyMulti.diagnostics.warnings.includes("empty-reference-core"));
