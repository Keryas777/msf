"use strict";
const assert=require("node:assert/strict");
require("../../../docs/war-results-identity-engine.js");
const identity=globalThis.WarResultsIdentityEngine;
function image(width,height,bg=[12,20,40,255]){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4)data.set(bg,i);
  return {width,height,data};
}
function rect(img,x0,y0,x1,y1,color){
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)img.data.set(color,(y*img.width+x)*4);
}
function visualGlyph(text,x0,x1,color,space=""){
  const bounds={x0,x1,y0:5,y1:24};
  return {text,bounds,correctedBounds:null,foregroundPixels:(x1-x0)*19,color,colorSupport:0.98,
    gapBefore:{text:space,uncertain:space===" ",gap:space?8:0},
    candidate:{text,score:0.91,collection:"fixture",font:"fixture"},
    collectionEvidence:[{id:"fixture",result:{candidates:[{text,score:0.91,font:"fixture"}]}}]};
}
const img=image(108,32);
rect(img,5,8,16,22,[245,245,250,255]);
rect(img,32,8,56,22,[255,50,45,255]);
rect(img,72,8,96,22,[40,150,240,255]);
const h={pathId:"visual-path-1",text:"SIGMA INFAMOUSLY STRANGE",displayText:"SIGMA INFAMOUSLY STRANGE",
  complete:true,unknownGlyphs:0,visualScore:0.91,glyphs:[
    visualGlyph("SIGMA",4,18,"#f5f5fa"),
    visualGlyph("INFAMOUSLY",30,58,"#ff322d"," "),
    visualGlyph("STRANGE",70,98,"#2896f0"," ")
  ]};
const visual={preferredHypothesis:h,visualBest:h,hypotheses:[h],diagnostics:{budgetExhausted:false}};
const reads=[
  {psm:11,text:"iM",confidence:92,wordBoxes:[{text:"iM",confidence:92,bbox:{x0:4,y0:5,x1:18,y1:24}}]},
  {psm:7,text:"SIGMA",confidence:61,wordBoxes:[{text:"SIGMA",confidence:61,bbox:{x0:4,y0:5,x1:18,y1:24}}]}
];
const coverage=identity.analyzeOcrSpatialCoverage(img,[reads[0]]);
assert.equal(coverage.reads[0].coverageStatus,"uncovered-ink");
assert.ok(coverage.reads[0].inkCoverage>0&&coverage.reads[0].inkCoverage<0.5,
  "a high-confidence partial read exposes substantial unboxed text ink");
assert.ok(coverage.reads[0].ignoredRegions.length>=2);
const result=identity.reconstructLocalNameEvidence(img,reads,visual);
assert.equal(result.text,null);
assert.equal(result.exactEncodingConfirmed,false);
assert.equal(result.method,"local-ocr-visual-evidence-v1");
assert.equal(result.reads.length,2,"PSM sources remain separate");
const psm11=result.reads.find(r=>r.psm===11);
const psm7=result.reads.find(r=>r.psm===7);
assert.equal(psm11.coverage.inkCoverage,coverage.reads[0].inkCoverage);
assert.ok(psm11.candidates.some(c=>c.text==="iM INFAMOUSLY STRANGE"),
  "the OCR fragment can be combined with visual evidence from uncovered regions");
assert.ok(psm11.candidates.some(c=>c.text==="SIGMA INFAMOUSLY STRANGE"),
  "the competing visual hypothesis remains available for the same local region");
assert.ok(psm7.candidates.some(c=>c.text==="SIGMA INFAMOUSLY STRANGE"));
for(const c of result.candidates){
  assert.equal(c.uncertain,true);
  assert.equal(c.exactEncodingConfirmed,false);
  assert.equal(c.ranked,false,"local candidates are not silently ranked");
  assert.ok(c.segments.every(s=>s.choice.source!=="ocr-word"||s.choice.psm===c.ocrPsm));
}
const ocrAssembled=psm11.candidates.find(c=>c.text==="iM INFAMOUSLY STRANGE");
assert.equal(ocrAssembled.complete,true,"the visual evidence accounts for ink outside the OCR box");
assert.equal(ocrAssembled.segments[0].choice.source,"ocr-word");
assert.equal(ocrAssembled.segments[0].choice.confidence,92);
const assembled=psm11.candidates.find(c=>c.text==="SIGMA INFAMOUSLY STRANGE");
assert.equal(assembled.segments[0].choice.source,"visual-glyph-run");
assert.equal(assembled.segments[0].choice.glyphEvidence[0].source,"selected-visual-hypothesis");
assert.equal(assembled.segments[0].choice.glyphEvidence[0].score,0.91,
  "selected visual text retains the matching template score as evidence, without turning it into confidence");
assert.equal(assembled.segments[0].choice.glyphEvidence[0].collection,"fixture");
assert.equal(assembled.segments[0].choice.glyphEvidence[0].font,"fixture");
assert.equal(assembled.segments[0].choice.glyphEvidence[0].color,"#f5f5fa");
assert.equal(assembled.segments[1].choice.color,"#ff322d");
assert.equal(assembled.segments[2].choice.color,"#2896f0");
assert.ok(assembled.segments.every(s=>s.choice.unicodeIdentity==="unconfirmed"));

const scaled=image(30,20);
rect(scaled,2,3,9,10,[250,250,250,255]);
const scaledCoverage=identity.analyzeOcrSpatialCoverage(scaled,[{
  psm:11,text:"X",wordBoxes:[{text:"X",bbox:{x0:1,y0:1.5,x1:4.5,y1:5}}]
}],{scaleX:2,scaleY:2});
assert.equal(scaledCoverage.reads[0].inkCoverage,1,"OCR boxes map back to the original color-crop coordinates");
assert.equal(scaledCoverage.reads[0].coverageStatus,"all-detected-ink-boxed");

const noGeometry=identity.reconstructLocalNameEvidence(img,[{psm:11,text:"SIGMA",confidence:99}],visual);
assert.equal(noGeometry.reads[0].localCandidates.length,0,"text confidence without boxes does not claim a local reconstruction");
assert.equal(noGeometry.candidates.filter(c=>c.source==="standalone-ocr-read").length,1,
  "the original OCR string is retained as a separate unranked source");
const noGeometryOcr=noGeometry.candidates.find(c=>c.source==="standalone-ocr-read");
assert.equal(noGeometryOcr.text,"SIGMA");
assert.equal(noGeometryOcr.complete,false);
assert.ok(noGeometry.candidates.some(c=>c.source==="standalone-visual-hypothesis"),
  "the full visual path remains independently available without OCR geometry");
assert.equal(noGeometry.reads[0].reason,"ocr-box-geometry-unavailable");
assert.equal(noGeometry.reads[0].coverage.inkCoverage,null);
const broadPartial=identity.reconstructLocalNameEvidence(img,[{psm:11,text:"SIGMA",confidence:99,
  wordBoxes:[{text:"SIGMA",confidence:99,bbox:{x0:0,y0:0,x1:108,y1:32}}]}],visual);
const broadPartialRead=broadPartial.reads[0].standaloneRead;
assert.equal(broadPartialRead.spatiallyCovered,true,"a broad box can geometrically cover every ink pixel");
assert.equal(broadPartialRead.complete,false,
  "box coverage never certifies that a partial OCR string contains the whole name");
const bounded=identity.reconstructLocalNameEvidence(img,reads,visual,{localMaxCombinations:1});
const boundedPsm11=bounded.reads.find(r=>r.psm===11);
const boundedAssembly=boundedPsm11.localCandidates.find(c=>c.text==="iM INFAMOUSLY STRANGE");
assert.equal(boundedAssembly.segments.length,3,"a full line remains assembled after the alternative beam is pruned");
assert.equal(boundedAssembly.complete,true);
assert.equal(boundedAssembly.alternativesTruncated,true);
assert.equal(boundedAssembly.searchExhaustive,false);
assert.equal(bounded.diagnostics.combinationBudgetExhausted,true);

const alignedImage=image(108,32);
rect(alignedImage,5,8,15,22,[245,245,250,255]);
rect(alignedImage,43,8,53,22,[245,245,250,255]);
rect(alignedImage,81,8,91,22,[245,245,250,255]);
const alignedGlyphs=[visualGlyph("A",4,16,"#f5f5fa"),visualGlyph("B",42,54,"#f5f5fa"),visualGlyph("C",80,92,"#f5f5fa")];
alignedGlyphs[0].candidate={text:"А",score:0.87,collection:"fixture-cyrillic",font:"fixture"};
const alignedHypothesis={...h,text:"ABC",displayText:"ABC",glyphs:alignedGlyphs};
const alignedVisual={preferredHypothesis:alignedHypothesis,visualBest:alignedHypothesis,
  hypotheses:[alignedHypothesis],diagnostics:{budgetExhausted:false}};
const aligned=identity.reconstructLocalNameEvidence(alignedImage,[{psm:11,text:"ABC",confidence:88,
  wordBoxes:[{text:"ABC",confidence:88,bbox:{x0:2,y0:4,x1:100,y1:26}}]}],alignedVisual);
const alignedPsm=aligned.reads[0];
assert.ok(alignedPsm.localCandidates.some(c=>c.text==="ABC"&&
  c.segments.every(s=>s.choice.source==="ocr-word-character-projection")),
  "an equal-count OCR word is projected onto its visual glyph regions with explicit provenance");
const alignedText=alignedPsm.localCandidates.find(c=>c.text==="ABC");
assert.equal(alignedText.segments[0].choice.ocrTokenConfidence,88,
  "word confidence remains labeled as word-level evidence instead of character confidence");
assert.equal(alignedText.segments[0].choice.confidenceLevel,"word");
assert.ok(alignedPsm.localCandidates.some(c=>c.text==="АBC"&&
  c.segments[0].choice.source==="visual-glyph-candidate"&&
  c.segments.slice(1).every(s=>s.choice.source==="ocr-word-character-projection")),
  "a single visual character can replace one OCR grapheme while the remaining OCR evidence is retained");
assert.equal(alignedPsm.localCandidates.find(c=>c.text==="АBC").segments[0].provenance.alignmentMethod,
  "equal-word-grapheme-and-visual-glyph-count");
assert.ok(alignedPsm.localCandidates.every(c=>c.searchExhaustive===true),
  "the local candidate records whether the bounded search actually exhausted its alternatives");
const symbolAligned=identity.reconstructLocalNameEvidence(alignedImage,[{psm:11,text:"ABC",confidence:88,
  wordBoxes:[{text:"ABC",confidence:88,bbox:{x0:2,y0:4,x1:100,y1:26}}],
  symbolBoxes:[
    {text:"A",confidence:90,bbox:{x0:4,y0:5,x1:16,y1:24}},
    {text:"B",confidence:89,bbox:{x0:42,y0:5,x1:54,y1:24}},
    {text:"C",confidence:88,bbox:{x0:80,y0:5,x1:92,y1:24}}
  ]}],alignedVisual);
assert.ok(symbolAligned.reads[0].localCandidates.some(c=>c.text==="ABC"&&
  c.segments.every(s=>s.choice.source==="ocr-symbol"&&s.provenance.alignmentMethod==="tesseract-symbol-box"&&
    s.choice.confidenceLevel==="symbol")),
  "available character boxes are preferred over coarser word boxes");

const unicodeVisual={...visual,preferredHypothesis:{...h,glyphs:[
  visualGlyph("А",4,18,"#ffffff"),visualGlyph("Ω",30,58,"#ffffff"," ")
],text:"А Ω"}};
const unicodeRead=[{psm:11,text:"A",confidence:95,wordBoxes:[{text:"A",bbox:{x0:4,y0:5,x1:18,y1:24}}]}];
const unicodeImage=image(62,32);
rect(unicodeImage,5,8,16,22,[245,245,250,255]);
rect(unicodeImage,32,8,56,22,[245,245,250,255]);
const unicode=identity.reconstructLocalNameEvidence(unicodeImage,unicodeRead,unicodeVisual);
assert.ok(unicode.candidates.some(c=>c.text==="А Ω"),"visual Greek/Cyrillic characters are not transliterated");
assert.ok(unicode.candidates.some(c=>c.text==="A Ω"),"the OCR hypothesis remains available with its own provenance");
assert.ok(unicode.candidates.every(c=>c.exactEncodingConfirmed===false));
const rtl=identity.reconstructLocalNameEvidence(unicodeImage,[{psm:11,text:"אב",confidence:90,
  wordBoxes:[{text:"אב",confidence:90,bbox:{x0:3,y0:4,x1:60,y1:26}}]}],unicodeVisual);
assert.ok(rtl.reads[0].localCandidates.every(c=>
  c.segments.every(s=>s.choice.source!=="ocr-word-character-projection")),
  "right-to-left text is not assigned to visual glyphs using left-to-right order");

assert.throws(()=>identity.analyzeOcrSpatialCoverage(img,reads,{scaleX:0}));
assert.throws(()=>identity.reconstructLocalNameEvidence(img,reads,visual,{localMaxCombinations:65}));
assert.throws(()=>identity.reconstructLocalNameEvidence(img,reads,visual,{localMinGlyphOverlap:1.5}));
assert.throws(()=>identity.analyzeOcrSpatialCoverage(img,Array(5).fill(reads[0])));
console.log("Local OCR reconstruction V5 tests: OK");
