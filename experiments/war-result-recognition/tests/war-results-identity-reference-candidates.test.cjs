"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  alignedObservedCharacters,
  expandObservedCharacters,
  charactersForObservedEvidence,
  charactersNearestByAspect,
  intersectSets,
  unionSets
} = require("../tools/identity-reference-candidate-groups.cjs");

test("OCR alternatives align without consulting the visual label", () => {
  assert.deepEqual(alignedObservedCharacters("CAT", "C4T", 1), {
    characters: ["4"], alignmentAmbiguous: false
  });
  const deleted = alignedObservedCharacters("CAT", "CA", 2);
  assert.equal(deleted.alignmentAmbiguous, true);
  assert.deepEqual(deleted.characters, []);
});

test("homoglyph expansion widens candidates without rewriting Unicode", () => {
  const expanded = expandObservedCharacters(new Set(["A"]));
  assert.ok(expanded.has("A"));
  assert.ok(expanded.has("Α"));
  assert.ok(expanded.has("А"));
  assert.notEqual("A", "Α");
});

test("observed evidence includes accented references as separate candidates", () => {
  const refs = new Map([["A", [{}]], ["Á", [{}]], ["á", [{}]], ["А", [{}]], ["B", [{}]]]);
  const selected = charactersForObservedEvidence(new Set(["A"]), refs);
  assert.deepEqual([...selected].sort(), ["A", "Á", "á"]);
  assert.ok(!selected.has("B"));
  assert.ok(!selected.has("А"));
});

test("morphology shortlist uses observed aspect only and honors its fixed budget", () => {
  const refs = new Map([
    ["A", [{ width: 10, height: 10 }]],
    ["B", [{ width: 20, height: 10 }]],
    ["C", [{ width: 1, height: 10 }]]
  ]);
  assert.deepEqual([...charactersNearestByAspect({ width: 10, height: 10 }, refs, 2)], ["A", "B"]);
});

test("set operations retain candidates while supporting progressive widening", () => {
  const a = new Set(["A", "B"]), b = new Set(["B", "C"]);
  assert.deepEqual([...intersectSets(a, b)], ["B"]);
  assert.deepEqual([...unionSets(a, b)].sort(), ["A", "B", "C"]);
});
