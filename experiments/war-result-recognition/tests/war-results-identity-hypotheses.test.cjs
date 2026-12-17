"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

test("bounded experimental proposals preserve Unicode scalars and evidence", async () => {
  await import("../../../docs/war-results-identity-hypotheses.js");
  const { propose } = globalThis.WarResultsIdentityHypotheses;
  const edits = [
    { start: 1, end: 2, replacement: "Α", priority: 8, source: "visual" },
    { start: 1, end: 2, replacement: "Α", priority: 9, source: "visual-higher" },
    { start: 1, end: 1, replacement: " ", priority: 7, source: "gap" },
    { start: -1, end: 3, replacement: "x", priority: 50, source: "invalid" }
  ];
  const result = propose("A😀e\u0301", edits, 1);
  assert.deepEqual(result, { candidates: [{ text: "AΑe\u0301", score: 9,
    edit: edits[1], unicodeIdentity: "unconfirmed" }], considered: 2, truncated: true });
  assert.throws(() => propose("A", edits, 33));
});

test("insertion, deletion and equal-score ordering remain deterministic", async () => {
  await import("../../../docs/war-results-identity-hypotheses.js");
  const { propose } = globalThis.WarResultsIdentityHypotheses;
  const result = propose("AB ", [
    { start: 3, end: 3, replacement: "C", priority: 1 },
    { start: 2, end: 3, replacement: "", priority: 1 }
  ], 2);
  assert.deepEqual(result.candidates.map(item => item.text), ["AB C", "AB"]);
});
