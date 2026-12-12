"use strict";
const assert=require("node:assert/strict");
const {distance,summarize,run}=require("../tools/benchmark_identity_local_v5_consensus.cjs");
assert.equal(distance("AΩ","AА"),1,"code points are compared exactly; Greek/Cyrillic lookalikes are not normalized");
const rows=[
 {label:"ALPHA",metrics:{psm11:{text:"ALPHA"},psm7:{text:"ALPHA"},v4Fallback:{text:"ALPHA"}}},
 {label:"BETA",metrics:{psm11:{text:"BETA"},psm7:{text:"BETA "},v4Fallback:{text:"BETA"}}},
 {label:"GAMMA",metrics:{psm11:{text:"GAMMA"},psm7:{text:"GAMMA"},v4Fallback:{text:"GAMMA"}}}
];
const result=summarize(rows);
assert.equal(result.eligibleNames,2);
assert.equal(result.abstainedNames,1);
assert.equal(result.eligibleExactNames,2);
assert.equal(result.eligibleIncorrectNames,0);
assert.equal(result.eligibilityRate,2/3);
const report=run({kind:"identity-local-v5-private-replay",labelsUnicodeVerified:false,rows});
assert.equal(report.splits.undefined.eligibleNames,2);
assert.match(report.sourceIndependence,/correlated/);
assert.throws(()=>run({kind:"identity-local-v5-private-replay",labelsUnicodeVerified:true,rows}));
console.log("Identity V5 strict agreement screen tests: OK");
