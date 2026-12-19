const assert = require("node:assert/strict");
require("../../../docs/war-results-identity-engine.js");
const identity = globalThis.WarResultsIdentityEngine;
function image(width, height, fill = [16, 20, 24, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { width, height, data };
}
function paint(img, x, y, rgba) { img.data.set(rgba, (y * img.width + x) * 4); }
const raster = image(12, 8);
for (let y = 2; y < 6; y++) {
  paint(raster, 2, y, [255, 0, 0, 255]);
  paint(raster, 5, y, [0, 0, 255, 255]);
  paint(raster, 8, y, [0, 255, 0, 255]);
}
const prepared = identity.prepareIdentityMask(raster);
assert.equal(prepared.diagnostics.foreground, 12);
assert.deepEqual(prepared.runs, [{ x0: 2, x1: 3 }, { x0: 5, x1: 6 }, { x0: 8, x1: 9 }]);
assert.deepEqual(prepared.diagnostics.background, [16, 20, 24]);
assert.equal(identity.prepareIdentityMask(image(8, 8)).diagnostics.foreground, 0);
assert.ok(identity.prepareIdentityMask(image(8, 8)).diagnostics.warnings.includes("empty-mask"));
paint(raster, 0, 4, [255, 255, 255, 255]);
assert.ok(identity.prepareIdentityMask(raster).diagnostics.warnings.includes("foreground-touches-border"));
const transparent = image(6, 6, [0, 0, 0, 0]);
paint(transparent, 2, 2, [0, 0, 0, 255]);
assert.equal(identity.prepareIdentityMask(transparent).diagnostics.foreground, 1);
assert.throws(() => identity.prepareIdentityMask(raster, { threshold: 0 }));
function ref(text, sourceHash, rows, font = "synthetic") {
  return { text, font, sourceHash, width: rows[0].length, height: rows.length, mask: rows.join("").split("").map(Number) };
}
const a = ref("A", "native-a", ["010", "101", "111", "101"]);
const greek = ref("Α", "empirical-b", ["010", "101", "111", "101"]);
const i = ref("I", "native-i", ["1","1","1","1"]);
const lib = identity.createGlyphLibrary([{ id: "native", references: [a, i] }, { id: "optional", references: [greek] }]);
assert.equal(lib.packCount, 2);
assert.equal(lib.referenceCount, 3);
assert.equal(lib.match(a).reason, "ambiguous-shape");
assert.equal(lib.match(a).text, null);
assert.equal(lib.match(a, { minMargin: 0 }).text, null);
assert.equal(lib.match(a, { excludeSourceHash: "native-a" }).text, "Α");
assert.equal(lib.match(a, { excludeSourceHash: "empirical-b" }).text, "A");
assert.equal(lib.match(a, { excludeSourceHash: "empirical-b" }).uncertain, true);
assert.equal(identity.createGlyphLibrary().match(a).reason, "no-reference");
assert.equal(identity.createGlyphLibrary([{ id: "native", references: [i] }]).match(i, { excludeSourceHash: "native-i" }).reason, "no-reference");
assert.equal(lib.match(i).text, "I");
assert.equal(identity.createGlyphLibrary([{ id: "native", references: [i] }]).match(a).reason, "low-score");
assert.throws(() => identity.createGlyphLibrary([{ id: "x", references: [] }, { id: "x", references: [] }]));
assert.throws(() => identity.createGlyphLibrary([{ id: "bad", references: [{ ...a, mask: [1] }] }]));
assert.throws(() => identity.createGlyphLibrary([{ id: "bad", references: [{ ...a, sourceHash: "" }] }]));
console.log("Identity glyph experiments: OK");

const dotted = image(16, 12);
paint(dotted, 2, 2, [255, 0, 0, 255]);
for (let y = 5; y < 10; y++) paint(dotted, 2, y, [255, 0, 0, 255]);
for (let y = 5; y < 10; y++) paint(dotted, 7, y, [0, 0, 255, 255]);
const dotRef = ref("i", "reference-dot", ["1","0","0","1","1","1","1","1"]);
const dotLibrary = identity.createGlyphLibrary([{id:"native", references:[dotRef,i]}]);
const segmented = identity.analyzeGlyphCandidates(dotted, dotLibrary);
assert.equal(segmented.glyphs.length, 2);
assert.deepEqual(segmented.glyphs[0].bounds, {x0:2,x1:3,y0:2,y1:10});
assert.equal(segmented.glyphs[0].foregroundPixels, 6);
assert.equal(segmented.glyphs[0].match.text, "i");
assert.equal(segmented.glyphs[0].color, "#ff0000");
assert.equal(segmented.glyphs[1].color, "#0000ff");
assert.equal(segmented.uncertain, true);
assert.equal(segmented.glyphs[0].colorSupport, 1);
assert.equal(identity.analyzeGlyphCandidates(dotted,dotLibrary,{maxRuns:1}).glyphs.length,0);
assert.ok(identity.analyzeGlyphCandidates(dotted,dotLibrary,{maxRuns:1}).diagnostics.warnings.includes("too-many-runs"));
const joined = image(18,8);
for(let x=2;x<15;x++) for(let y=2;y<5;y++) paint(joined,x,y,[255,255,255,255]);
assert.ok(identity.analyzeGlyphCandidates(joined,dotLibrary).glyphs[0].warnings.includes("wide-run-possible-joined-glyphs"));
assert.equal(identity.analyzeGlyphCandidates(image(8,8),dotLibrary).glyphs.length,0);
assert.throws(()=>identity.analyzeGlyphCandidates(dotted,null));

 // Ranking is experimental; exact confusables must stay unresolved.
for (const strategy of ["soft-aspect", "tolerant-shape"]) {
  const match = lib.match(a, { strategy });
  assert.equal(match.text, null);
  assert.equal(match.reason, "ambiguous-shape");
  assert.equal(match.candidates[0].score, 1);
  assert.equal(match.typography.uncertain, true);
  assert.equal(match.diagnostics.strategy, strategy);
  assert.equal(match.diagnostics.thresholdsCalibrated, false);
  assert.equal(lib.match(a, { strategy, excludeSourceHash: "native-a" }).text, "Α");
  assert.equal(identity.createGlyphLibrary().match(a, { strategy }).reason, "no-reference");
}
const narrow = ref("X","shape-a",["111","010","010","111"],"narrow");
const wider = ref("X","shape-b",["111111","001100","001100","111111"],"wide");
const styles = identity.createGlyphLibrary([{id:"styles",references:[narrow,wider]}]);
const beforeStyle = styles.match(narrow,{strategy:"baseline"});
const styled = styles.match(narrow,{strategy:"tolerant-shape"});
assert.equal(styled.text, "X");
assert.equal(styled.typography.fontCandidates.length, 2);
assert.equal(styled.typography.fontCandidates[0].font, "narrow");
assert.equal(styled.typography.fontCandidates[0].baselineScore, 1);
assert.deepEqual(styles.match(narrow), beforeStyle);
assert.equal(styles.match(narrow,{strategy:"soft-aspect",excludeSourceHash:"shape-a"}).typography.fontCandidates.length, 1);
assert.throws(()=>lib.match(a,{strategy:"invalid"}));
const altered = identity.createGlyphLibrary([{id:"wide",references:[wider]}]);
assert.ok(altered.match(narrow,{strategy:"soft-aspect"}).candidates[0].score > altered.match(narrow).candidates[0].score);
assert.ok(altered.match(narrow,{strategy:"tolerant-shape"}).candidates[0].score > altered.match(narrow).candidates[0].score);

// A synthetic upright stem with asymmetric horizontal bars; shift rows without resampling.
const upright = ref("F", "upright-f", [
  "111110","110000","110000","111100","110000","110000","110000","110000","110000","110000","110000"
]);
function shiftRows(ref, slope) {
  const extent = Math.round((ref.height - 1) * Math.abs(slope)), width = ref.width + extent;
  const mask = new Uint8Array(width * ref.height);
  for (let y=0;y<ref.height;y++) {
    const shift = Math.sign(slope)*Math.round((ref.height-1-y)*Math.abs(slope))+(slope<0?extent:0);
    for(let x=0;x<ref.width;x++) mask[y*width+x+shift]=ref.mask[y*ref.width+x];
  }
  return {...ref,width,mask};
}
const slantLib = identity.createGlyphLibrary([{id:"upright",references:[upright]}]);
for (const slope of [-0.2,0.2]) {
  const skew = shiftRows(upright,slope);
  const original = Array.from(skew.mask);
  const raw = slantLib.match(skew,{strategy:"tolerant-shape"});
  const corrected = slantLib.match(skew,{strategy:"shear-tolerant"});
  assert.equal(corrected.text,"F");
  assert.equal(corrected.candidates[0].correctionSlope,-slope);
  assert.equal(corrected.candidates[0].correctedScore,1);
  assert.ok(corrected.candidates[0].score>raw.candidates[0].score);
  assert.equal(corrected.typography.slantEvidence.classification,"undetermined");
  assert.equal(corrected.typography.slantEvidence.uncertain,true);
  assert.deepEqual(Array.from(skew.mask),original);
  assert.equal(corrected.candidates[0].uncorrectedScore,raw.candidates[0].score);
}
const uprightRead=slantLib.match(upright,{strategy:"shear-tolerant"});
assert.equal(uprightRead.candidates[0].correctionSlope,0);
assert.equal(uprightRead.candidates[0].score,1);
assert.equal(uprightRead.typography.slantEvidence.gain,0);
assert.deepEqual(uprightRead.diagnostics.shearSlopes,[0,-0.1,0.1,-0.2,0.2]);
const confusable=identity.createGlyphLibrary([{id:"twins",references:[upright,{...upright,text:"Ϝ",sourceHash:"other"}]}]);
const ambiguousSlant=confusable.match(shiftRows(upright,0.2),{strategy:"shear-tolerant",minMargin:0});
assert.equal(ambiguousSlant.text,null);
assert.equal(ambiguousSlant.reason,"ambiguous-shape");
assert.equal(confusable.match(shiftRows(upright,0.2),{strategy:"shear-tolerant",excludeSourceHash:"upright-f"}).text,"Ϝ");
assert.equal(slantLib.match(upright,{strategy:"shear-tolerant",excludeSourceHash:"upright-f"}).reason,"no-reference");
const onePixel=ref(".","point",["1"]);
assert.deepEqual(identity.createGlyphLibrary([{id:"point",references:[onePixel]}]).match(onePixel,{strategy:"shear-tolerant"}).diagnostics.shearSlopes,[0]);
assert.equal(identity.analyzeGlyphCandidates(dotted,dotLibrary,{strategy:"shear-tolerant"}).glyphs[0].match.text,"i");

// Component overlap: two disjoint glyphs occupy some of the same columns.
const overlapRaster=image(16,16);
const firstRef=ref("L","left",["10000","10000","10000","10000","10000","11111"]);
const secondRef=ref("Γ","right",["11111","00001","00001","00001","00001","00001"]);
const pairLib=identity.createGlyphLibrary([{id:"pair",references:[firstRef,secondRef]}]);
function stamp(raster,glyph,ox,oy,color) {
  for(let y=0;y<glyph.height;y++) for(let x=0;x<glyph.width;x++)
    if(glyph.mask[y*glyph.width+x]) paint(raster,x+ox,y+oy,color);
}
stamp(overlapRaster,firstRef,2,4,[255,0,0,255]);
stamp(overlapRaster,secondRef,5,4,[0,0,255,255]);
assert.equal(identity.prepareIdentityMask(overlapRaster).runs.length,1);
const overlapResult=identity.compareGlyphSegmentations(overlapRaster,pairLib,{maxCuts:0});
assert.equal(overlapResult.runs.length,1);
const comp=overlapResult.runs[0].alternatives.find(a=>a.method==="components");
assert.ok(comp);
assert.equal(comp.glyphs.length,2);
assert.deepEqual(comp.glyphs.map(g=>g.match.text),["L","Γ"]);
assert.deepEqual(comp.glyphs.map(g=>g.color),["#ff0000","#0000ff"]);
assert.equal(comp.foregroundPixels,overlapResult.diagnostics.foreground);
assert.equal(comp.glyphs.reduce((s,g)=>s+g.foregroundPixels,0),comp.foregroundPixels);
assert.equal(overlapResult.uncertain,true);
assert.equal(overlapResult.runs[0].uncertain,true);
assert.equal(overlapResult.diagnostics.matchCalls,3);
// A connected pair of square-loop-like glyphs: cuts may be proposed but never confirmed.
const bridgeRaster=image(18,12);
const loop=ref("O","loop",["111","101","101","101","111"]);
const loopLib=identity.createGlyphLibrary([{id:"loops",references:[loop]}]);
stamp(bridgeRaster,loop,2,3,[255,0,0,255]);
stamp(bridgeRaster,loop,6,3,[0,0,255,255]);
paint(bridgeRaster,5,5,[255,0,0,255]);
const bridgeResult=identity.compareGlyphSegmentations(bridgeRaster,loopLib,{maxCuts:4});
assert.equal(bridgeResult.runs.length,1);
assert.ok(bridgeResult.runs[0].alternatives.some(a=>a.method==="vertical-cut"));
assert.ok(bridgeResult.runs[0].alternatives.every(a=>a.foregroundPixels===bridgeResult.diagnostics.foreground));
assert.ok(bridgeResult.diagnostics.matchCalls<=9);
assert.equal(bridgeResult.uncertain,true);
const capped=identity.compareGlyphSegmentations(overlapRaster,pairLib,{maxMatchCalls:1});
assert.equal(capped.diagnostics.matchCalls,1);
assert.ok(capped.diagnostics.warnings.includes("match-budget-exhausted"));
assert.equal(capped.runs[0].preferredMethod,null);
const blank=identity.compareGlyphSegmentations(image(8,8),pairLib);
assert.equal(blank.runs.length,0);
assert.equal(blank.diagnostics.matchCalls,0);
assert.equal(identity.compareGlyphSegmentations(overlapRaster,identity.createGlyphLibrary(),{maxCuts:0}).runs[0].preferredMethod,null);
assert.throws(()=>identity.compareGlyphSegmentations(overlapRaster,pairLib,{maxMatchCalls:129}));
assert.throws(()=>identity.compareGlyphSegmentations(overlapRaster,pairLib,{maxCuts:9}));

const manyRuns=image(18,10);
for(let x=2;x<16;x+=3) for(let y=2;y<8;y++) paint(manyRuns,x,y,[255,255,255,255]);
const rejectedRuns=identity.compareGlyphSegmentations(manyRuns,pairLib,{maxRuns:2});
assert.equal(rejectedRuns.diagnostics.matchCalls,0);
assert.ok(rejectedRuns.diagnostics.warnings.includes("too-many-runs"));
assert.equal(rejectedRuns.runs.length,0);
assert.equal(rejectedRuns.diagnostics.runCount,5);
const budgetAll=identity.compareGlyphSegmentations(manyRuns,pairLib,{maxMatchCalls:2});
assert.equal(budgetAll.diagnostics.matchCalls,2);
assert.equal(budgetAll.runs.length,5);
assert.ok(budgetAll.runs.every(r=>r.preferredMethod===null));
assert.throws(()=>identity.compareGlyphSegmentations(overlapRaster,pairLib,{maxRuns:0}));

// Global shear: two tall, close stems whose horizontal projections overlap.
const lineRef=ref("I","line-stem",Array.from({length:31},()=>"11"));
const lineLibrary=identity.createGlyphLibrary([{id:"line",references:[lineRef]}]);
function lineRaster(slope){
  const raster=image(30,39);
  for(let y=4;y<35;y++)for(let dx=0;dx<2;dx++){
    const shift=Math.sign(slope)*Math.round((38-y)*Math.abs(slope));
    paint(raster,10+shift+dx,y,[255,0,0,255]);
    paint(raster,14+shift+dx,y,[0,0,255,255]);
  }
  return raster;
}
for(const slope of [-0.2,0.2]){
  const raster=lineRaster(slope),before=Array.from(raster.data);
  const result=identity.compareLineShears(raster,lineLibrary);
  assert.equal(result.alternatives[0].glyphs.length,1);
  assert.equal(result.selectedSlope,-slope);
  assert.equal(result.preferredSlope,-slope);
  assert.equal(result.glyphs.length,2);
  assert.deepEqual(result.glyphs.map(g=>g.match.text),["I","I"]);
  assert.deepEqual(result.glyphs.map(g=>g.color),["#ff0000","#0000ff"]);
  assert.equal(result.glyphs.reduce((n,g)=>n+g.foregroundPixels,0),124);
  assert.ok(result.alternatives.every(a=>a.foregroundPixels===124));
  assert.deepEqual(Array.from(raster.data),before);
  assert.equal(result.uncertain,true);
  for(const a of result.alternatives)for(const g of a.glyphs){
    let n=0;
    for(let y=g.bounds.y0;y<g.bounds.y1;y++)for(let x=g.bounds.x0;x<g.bounds.x1;x++){
      const tx=x+a.rowOffsets[y];
      if(tx>=g.correctedBounds.x0&&tx<g.correctedBounds.x1&&identity.prepareIdentityMask(raster).mask[y*raster.width+x])n++;
    }
    assert.equal(n,g.foregroundPixels);
  }
}
const straightLine=identity.compareLineShears(lineRaster(0),lineLibrary);
assert.equal(straightLine.selectedSlope,0);
assert.equal(straightLine.preferredSlope,null);
assert.equal(straightLine.glyphs.length,2);
const limitedLine=identity.compareLineShears(lineRaster(0.2),lineLibrary,{maxMatchCalls:1});
assert.equal(limitedLine.selectedSlope,0);
assert.equal(limitedLine.diagnostics.matchCalls,1);
assert.ok(limitedLine.diagnostics.warnings.includes("incomplete-line-comparison"));
assert.equal(identity.compareLineShears(image(8,8),lineLibrary).glyphs.length,0);
assert.equal(identity.compareLineShears(lineRaster(0.2),identity.createGlyphLibrary()).preferredSlope,null);
assert.throws(()=>identity.compareLineShears(lineRaster(0),lineLibrary,{maxMatchCalls:257}));

// Phase refinement may recover the exact inverse of a rounded line shear.
function phaseLine(slope,phase){
  const raster=image(30,39);
  for(let y=4;y<35;y++)for(let dx=0;dx<2;dx++){
    const shift=Math.sign(slope)*Math.round((38-y)*Math.abs(slope)+phase);
    paint(raster,10+shift+dx,y,[255,0,0,255]);
    paint(raster,13+shift+dx,y,[0,0,255,255]);
  }
  return raster;
}
for(const slope of [-0.2,0.2]) for(const phase of [0.2,0.4,0.6,0.8]){
  const raster=phaseLine(slope,phase),original=Array.from(raster.data);
  const v1=identity.compareLineShears(raster,lineLibrary);
  const v2=identity.compareLineShears(raster,lineLibrary,{refinePhases:true});
  assert.equal(v2.selectedSlope,v1.selectedSlope);
  assert.equal(v2.glyphs.reduce((n,g)=>n+g.foregroundPixels,0),124);
  assert.ok(v2.phaseAlternatives.every(a=>a.foregroundPixels===124));
  assert.deepEqual(Array.from(raster.data),original);
  assert.equal(v2.diagnostics.phaseComplete,true);
}
const phaseStraight=identity.compareLineShears(lineRaster(0),lineLibrary,{refinePhases:true});
assert.equal(phaseStraight.selectedSlope,0);
assert.equal(phaseStraight.selectedPhase,0);
assert.equal(phaseStraight.phaseAlternatives.length,0);
assert.equal(phaseStraight.diagnostics.matchCalls,straightLine.diagnostics.matchCalls);
const phaseBudget=identity.compareLineShears(phaseLine(0.2,0.4),lineLibrary,{refinePhases:true,maxMatchCalls:1});
assert.equal(phaseBudget.selectedSlope,0);
assert.equal(phaseBudget.diagnostics.matchCalls,1);

// Lock the eight repaired geometries, rather than only testing conservation.
for(const slope of [-0.2,0.2]) for(const phase of [0.2,0.4,0.6,0.8]){
  const raster=phaseLine(slope,phase);
  const old=identity.compareLineShears(raster,lineLibrary);
  const refined=identity.compareLineShears(raster,lineLibrary,{refinePhases:true});
  assert.equal(old.glyphs.length,1);
  assert.equal(refined.glyphs.length,2);
  assert.equal(refined.selectedPhase,phase);
  assert.deepEqual(refined.glyphs.map(g=>g.match.text),["I","I"]);
  assert.deepEqual(refined.glyphs.map(g=>g.color),["#ff0000","#0000ff"]);
}
const partialRaster=phaseLine(0.2,0.4);
const partialBaseline=identity.compareLineShears(partialRaster,lineLibrary);
const partialRefinement=identity.compareLineShears(partialRaster,lineLibrary,{refinePhases:true,maxMatchCalls:partialBaseline.diagnostics.matchCalls});
assert.equal(partialRefinement.diagnostics.phaseComplete,false);
assert.equal(partialRefinement.selectedPhase,0);
assert.deepEqual(partialRefinement.glyphs,partialBaseline.glyphs);
assert.ok(partialRefinement.diagnostics.warnings.includes("incomplete-phase-comparison"));
assert.equal(partialRefinement.diagnostics.matchCalls,partialBaseline.diagnostics.matchCalls);

// A low-contrast black glyph on a varying blue background; bright RGB glyphs
// remain detectable, and the original raster is unchanged.
const gradient=image(96,32);
for(let y=0;y<32;y++)for(let x=0;x<96;x++){
  paint(gradient,x,y,[12+Math.floor(x/16),20+Math.floor(y/8),40+Math.floor(x/16)+Math.floor(y/8),255]);
}
for(let y=6;y<23;y++)for(let x=5;x<9;x++)paint(gradient,x,y,[0,0,0,255]);
for(let y=6;y<23;y++)for(let x=18;x<22;x++)paint(gradient,x,y,[255,0,0,255]);
for(let y=6;y<23;y++)for(let x=30;x<34;x++)paint(gradient,x,y,[0,0,255,255]);
const localOptions={maskStrategy:"local-background",confirmBlankMargins:true};
const originalGradient=Array.from(gradient.data);
const localMask=identity.prepareIdentityMask(gradient,localOptions);
assert.equal(identity.prepareIdentityMask(gradient).diagnostics.foreground,136);
assert.equal(localMask.diagnostics.foreground,204);
assert.equal(localMask.diagnostics.threshold,24);
assert.equal(localMask.diagnostics.bottomForeground,0);
assert.equal(localMask.diagnostics.rightForeground,0);
assert.deepEqual(localMask.runs,[{x0:5,x1:9},{x0:18,x1:22},{x0:30,x1:34}]);
assert.deepEqual(Array.from(gradient.data),originalGradient);
assert.equal(identity.analyzeGlyphCandidates(gradient,lineLibrary,localOptions).glyphs.length,3);
assert.equal(identity.compareLineShears(gradient,lineLibrary,localOptions).diagnostics.foreground,204);
assert.throws(()=>identity.prepareIdentityMask(gradient,{maskStrategy:"local-background"}));
assert.throws(()=>identity.prepareIdentityMask(gradient,{...localOptions,localThresholdFloor:1}));
assert.throws(()=>identity.prepareIdentityMask(image(8,8),localOptions));
const emptyLocal=image(96,32,[12,20,40,255]);
assert.equal(identity.prepareIdentityMask(emptyLocal,localOptions).diagnostics.foreground,0);
paint(emptyLocal,85,10,[255,0,0,255]);
assert.ok(identity.prepareIdentityMask(emptyLocal,localOptions).diagnostics.warnings.includes("background-sampling-strip-foreground"));
paint(emptyLocal,85,10,[255,0,0,0]);
assert.throws(()=>identity.prepareIdentityMask(emptyLocal,localOptions));

// A small raised rendering need not correspond to a superscript code point.
const raisedLayout=identity.describeGlyphLayout({y0:4,y1:21},{baseline:33,capHeight:25});
assert.equal(raisedLayout.appearance,"raised-small");
assert.equal(raisedLayout.relativeHeight,0.68);
assert.equal(raisedLayout.baselineLift,0.48);
assert.equal(raisedLayout.unicodeConfirmed,false);
assert.equal(identity.describeGlyphLayout({y0:8,y1:33},{baseline:33,capHeight:25}).appearance,"undetermined");
assert.equal(identity.describeGlyphLayout({y0:20,y1:33},{baseline:33,capHeight:25}).appearance,"undetermined");
assert.throws(()=>identity.describeGlyphLayout({y0:4,y1:21},{baseline:33,capHeight:0}));
const decorA=ref("ᴬ","raised-ref",["010","101","111","101"]);
const specialist=identity.createGlyphLibrary([{id:"specialist",references:[decorA]}]);
const separatedEvidence=identity.compareGlyphCollections(a,[{id:"general",library:lib},{id:"specialist",library:specialist}],{strategy:"tolerant-shape",layout:{bounds:{y0:4,y1:21},anchors:{baseline:33,capHeight:25}}});
assert.equal(separatedEvidence.text,null);
assert.equal(separatedEvidence.reason,"collection-evidence-only");
assert.equal(separatedEvidence.uncertain,true);
assert.equal(separatedEvidence.collections.length,2);
assert.equal(separatedEvidence.collections[1].result.text,"ᴬ");
assert.equal(separatedEvidence.collections[0].result.text,null);
assert.equal(separatedEvidence.layout.appearance,"raised-small");
assert.throws(()=>identity.compareGlyphCollections(a,[]));
assert.throws(()=>identity.compareGlyphCollections(a,[{id:"x",library:lib},{id:"x",library:specialist}]));

const precomposed=identity.describeCompositeSequence("é");
const decomposed=identity.describeCompositeSequence("e\u0301");
assert.equal(precomposed.canonicalKey,decomposed.canonicalKey);
assert.deepEqual(precomposed.codepoints,["U+00E9"]);
assert.deepEqual(decomposed.codepoints,["U+0065","U+0301"]);
assert.deepEqual(decomposed.marks,["\u0301"]);
assert.equal(identity.describeCompositeSequence("o\u0338").composite,true);
assert.equal(identity.describeCompositeSequence("ø").composite,false);
assert.ok(identity.describeCompositeSequence("ᴬ").canonicalKey!=="A");
assert.equal(identity.describeCompositeSequence("AB").supported,false);
const compositeRefs=identity.createGlyphLibrary([{id:"accent",references:[{...a,text:"é"},{...a,text:"e\u0301"}]}]);
const compositeEvidence=identity.compareCompositeGlyph(a,[{id:"accents",library:compositeRefs}]);
assert.equal(compositeEvidence.canonicalGroups.length,1);
assert.equal(compositeEvidence.canonicalGroups[0].observedEncodings.length,2);
assert.equal(compositeEvidence.text,null);
assert.equal(compositeEvidence.exactEncodingConfirmed,false);
const marksRaster=image(30,26);
for(let y=8;y<20;y++)for(let x=5;x<9;x++)paint(marksRaster,x,y,[255,255,255,255]);
for(let y=8;y<20;y++)for(let x=17;x<21;x++)paint(marksRaster,x,y,[255,255,255,255]);
paint(marksRaster,9,4,[255,255,255,255]);paint(marksRaster,10,4,[255,255,255,255]);
paint(marksRaster,18,22,[255,255,255,255]);
const mm=identity.prepareIdentityMask(marksRaster);
const attachments=identity.proposeMarkAttachments(mm,{capHeight:12,baseline:20});
assert.equal(attachments.components.length,4);
assert.equal(attachments.foregroundPixels,99);
assert.equal(attachments.components.reduce((s,c)=>s+c.foregroundPixels,0),99);
assert.equal(new Set(attachments.components.flatMap(c=>c.pixels)).size,99);
assert.equal(attachments.attachments.length,2);
assert.equal(attachments.attachments[0].preferredBaseId,1);
assert.equal(attachments.attachments[1].preferredBaseId,2);
assert.equal(attachments.attachments[1].candidates[0].position,"below");
assert.equal(identity.proposeMarkAttachments(mm,{capHeight:12,baseline:20},{maxComponents:1}).complete,false);
assert.equal(attachments.uncertain,true);
assert.throws(()=>identity.proposeMarkAttachments({...mm,mask:[]},{capHeight:12,baseline:20}));

// Equal attachment evidence must not silently choose a base.
const tiedMarks=image(26,26);
for(let y=8;y<20;y++)for(const start of [7,15])for(let x=start;x<start+3;x++)paint(tiedMarks,x,y,[255,255,255,255]);
paint(tiedMarks,12,4,[255,255,255,255]);
const tied=identity.proposeMarkAttachments(identity.prepareIdentityMask(tiedMarks),{capHeight:12,baseline:20});
assert.equal(tied.attachments.length,1);
assert.equal(tied.attachments[0].candidates.length,2);
assert.equal(tied.attachments[0].preferredBaseId,null);
const crossing=image(24,26);
for(let y=8;y<20;y++)for(let x=10;x<13;x++)paint(crossing,x,y,[255,255,255,255]);
for(let x=6;x<17;x++)paint(crossing,x,13,[255,255,255,255]);
const crossingEvidence=identity.proposeMarkAttachments(identity.prepareIdentityMask(crossing),{capHeight:12,baseline:20});
assert.equal(crossingEvidence.components.length,1);
assert.equal(crossingEvidence.attachments.length,0);
assert.equal(crossingEvidence.foregroundPixels,44);

// A connected overlay is not removed, and ordinary crossbars stay uncertain.
const overlayInput=identity.prepareIdentityMask(crossing);
const overlayBefore=Array.from(overlayInput.mask);
const overlayEvidence=identity.inspectTraversingStrokes(overlayInput,{capHeight:12,baseline:20});
assert.equal(overlayEvidence.foregroundPixels,44);
assert.ok(overlayEvidence.strokeCandidates.some(c=>c.slope===0));
assert.equal(overlayEvidence.overlayConfirmed,false);
assert.deepEqual(Array.from(overlayInput.mask),overlayBefore);
const naturalH=image(24,26);
for(let y=8;y<20;y++)for(const start of [6,16])for(let x=start;x<start+3;x++)paint(naturalH,x,y,[255,255,255,255]);
for(let x=6;x<19;x++)paint(naturalH,x,13,[255,255,255,255]);
const hEvidence=identity.inspectTraversingStrokes(identity.prepareIdentityMask(naturalH),{capHeight:12,baseline:20});
assert.ok(hEvidence.strokeCandidates.some(c=>c.slope===0));
assert.equal(hEvidence.overlayConfirmed,false);
const bareStem=identity.inspectTraversingStrokes(lineRef,{capHeight:31,baseline:31});
assert.equal(bareStem.strokeCandidates.length,0);
const diagonalRaster=image(26,26);
for(let y=7;y<20;y++)for(let x=11;x<14;x++)paint(diagonalRaster,x,y,[255,255,255,255]);
for(let x=6;x<19;x++)paint(diagonalRaster,x,22-x,[255,255,255,255]);
const diagonalEvidence=identity.inspectTraversingStrokes(identity.prepareIdentityMask(diagonalRaster),{capHeight:15,baseline:20});
assert.ok(diagonalEvidence.strokeCandidates.some(c=>c.slope===-1));
assert.equal(diagonalEvidence.overlayConfirmed,false);
assert.throws(()=>identity.inspectTraversingStrokes({...overlayInput,mask:[2]},{capHeight:12,baseline:20}));
assert.throws(()=>identity.inspectTraversingStrokes(overlayInput,{capHeight:12,baseline:20},{maxCandidates:0}));
const completeOverlay=identity.compareTraversingGlyph(a,[{id:"composites",library:compositeRefs}],{capHeight:4,baseline:4});
assert.equal(completeOverlay.text,null);
assert.equal(completeOverlay.overlayConfirmed,false);
assert.equal(completeOverlay.exactEncodingConfirmed,false);
assert.equal(completeOverlay.canonicalGroups.length,1);

const overlayEncodingRefs=identity.createGlyphLibrary([{id:"overlay-encodings",references:[{...a,text:"Ⱥ"},{...a,text:"A\u0338"},{...a,text:"A"}]}]);
const encodings=identity.compareTraversingGlyph(a,[{id:"encodings",library:overlayEncodingRefs}],{capHeight:4,baseline:4});
const variants=encodings.encodingEvidence.flatMap(g=>g.variants);
assert.equal(variants.find(v=>v.text==="Ⱥ").kind,"single-scalar");
assert.equal(variants.find(v=>v.text==="A\u0338").kind,"combining-overlay");
assert.deepEqual(variants.find(v=>v.text==="A\u0338").overlayMarks,["U+0338"]);
assert.equal(variants.find(v=>v.text==="A").kind,"single-scalar");
assert.equal(encodings.text,null);
assert.equal(encodings.overlayConfirmed,false);
assert.throws(()=>identity.inspectTraversingStrokes({width:513,height:3,mask:new Uint8Array(1539)},{capHeight:3,baseline:3}));
assert.throws(()=>identity.inspectTraversingStrokes({width:3,height:257,mask:new Uint8Array(771)},{capHeight:3,baseline:3}));
