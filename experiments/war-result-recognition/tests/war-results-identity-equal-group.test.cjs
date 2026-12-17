"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { rankWithTies, rankGroup, summarize } = require("../tools/identity-equal-group-ranking.cjs");

test("equal-group ranks preserve tied evidence and do not invent candidates", () => {
  const ranks = rankWithTies(["A", "B", "C"], c => c === "C" ? 0 : 1);
  assert.equal(ranks.get("A"), 1.5);
  assert.equal(ranks.get("B"), 1.5);
  const result = rankGroup(["A", "B"], c => c === "A" ? 2 : 0, c => c === "B" ? 3 : 0);
  assert.deepEqual(result.ocr, ["A", "B"]);
  assert.deepEqual(result.visual, ["B", "A"]);
  assert.deepEqual(new Set(result.combined), new Set(["A", "B"]));
});

test("uniform control includes uncovered positions in its denominator", () => {
  const rows = [
    { size: 2, present: true, expected: "A", ocr: ["A"], visual: ["B"], combined: ["A"] },
    { size: 0, present: false, expected: "C", ocr: [], visual: [], combined: [] }
  ];
  const result = summarize(rows);
  assert.equal(result.covered, 1);
  assert.equal(result.absent, 1);
  assert.equal(result.uniformExpectedTop1, 0.5);
  assert.equal(result.uniformExpectedTop5, 1);
  assert.equal(result.medianSize, 1);
});
