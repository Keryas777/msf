const assert = require("node:assert/strict");
const identity = require("../../../docs/war-results-identity-engine.js");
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
