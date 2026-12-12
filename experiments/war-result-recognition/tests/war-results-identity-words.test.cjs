const assert = require("node:assert/strict");
require("../../../docs/war-results-identity-engine.js");
const identity = globalThis.WarResultsIdentityEngine;
const { renderWord, measure, evaluateWord, summarize, runBenchmark } = require("../tools/benchmark_identity_words.cjs");
function glyph(text,rows,metrics) {
  return {text,font:"synthetic",sourceHash:"fixture",width:rows[0].length,height:rows.length,mask:rows.join("").split("").map(Number),metrics};
}
const pack={id:"synthetic",references:[
  glyph("L",["100","100","111"],[3,3,0,3,4,1]),
  glyph("I",["1","1","1"],[1,3,0,3,2,1]),
  glyph("o",["111","101","111"],[3,3,0,2,5,1])
]};
const library=identity.createGlyphLibrary([pack]);
const plain=renderWord(pack,"LI",{palette:[[255,0,0],[0,0,255]]});
assert.equal(plain.visibleText,"LI");
assert.equal(plain.collisions,0);
assert.deepEqual(plain.truth.map(g=>g.visiblePixels),[5,3]);
assert.deepEqual(plain.truth.map(g=>g.color),["#ff0000","#0000ff"]);
assert.equal(plain.truth[1].bounds.x0-plain.truth[0].bounds.x0,4);
const spaced=renderWord(pack,"L I");
assert.equal(spaced.visibleText,"LI");
assert.equal(spaced.spaces,1);
assert.equal(spaced.truth[1].bounds.x0-spaced.truth[0].bounds.x0,16);
const baseline=renderWord(pack,"Lo");
assert.equal(baseline.truth[1].bounds.y0-baseline.truth[0].bounds.y0,1);
const overlap=renderWord(pack,"II",{tracking:-2,palette:[[255,0,0],[0,0,255]]});
assert.equal(overlap.collisions,3);
assert.deepEqual(overlap.truth.map(g=>g.visiblePixels),[0,3]);
assert.equal(overlap.truth[0].bounds,null);
const measured=evaluateWord(pack,library,"LI",{palette:[[255,0,0],[0,0,255]]},{strategy:"baseline"});
assert.equal(measured.projection.visibleSequenceExact,true);
assert.equal(measured.partition.visibleSequenceExact,true);
assert.equal(measured.partition.correctColors,2);
assert.equal(measured.partition.meanBoundsIoU,1);
assert.equal(measured.expectedPixels,measured.foregroundPixels);
assert.equal(summarize([measured],"partition").correctGlyphs,2);
const missed=measure([],plain.truth);
assert.equal(missed.countCorrect,false);
assert.equal(missed.correctColors,0);
assert.equal(missed.meanBoundsIoU,null);
assert.throws(()=>renderWord(pack,"?"));
assert.throws(()=>renderWord(pack," "));
assert.throws(()=>renderWord(pack,"LI",{scale:0}));
assert.throws(()=>renderWord(pack,"LI",{palette:[]}));
assert.throws(()=>renderWord({id:"bad",references:[{...pack.references[0],metrics:null}]},"L"));
assert.throws(()=>runBenchmark([pack],{heldOut:true}));
console.log("Synthetic word benchmark tests: OK");

assert.equal(measured.lineShear.visibleSequenceExact,true);
assert.equal(measured.lineShearSlope,0);
assert.equal(measured.lineShearPixelsPreserved,true);
assert.equal(measured.lineShearComplete,true);
assert.equal(summarize([measured],"lineShear").correctColors,2);

assert.equal(measured.phaseShear.visibleSequenceExact,true);
assert.equal(measured.phaseShearSlope,0);
assert.equal(measured.phaseShearPhase,0);
assert.equal(measured.phaseShearComplete,true);
assert.equal(measured.phaseShearPixelsPreserved,true);
assert.equal(summarize([measured],"phaseShear").correctColors,2);
