// Private native glyph benchmark. No images or reference pack are published.
const fs = require("node:fs");
const { performance } = require("node:perf_hooks");
require("../../../docs/war-results-identity-engine.js");
const { createGlyphLibrary } = globalThis.WarResultsIdentityEngine;
const path = process.argv[2];
if (!path) throw new Error("Usage: node benchmark_identity_pack.cjs /private/pack.json [baseline|soft-aspect|tolerant-shape|shear-tolerant] [--shear]");
const strategy = process.argv[3] || "baseline";
if (!["baseline", "soft-aspect", "tolerant-shape", "shear-tolerant"].includes(strategy)) throw new Error("Unknown strategy");
const shearExperiment = process.argv[4] === "--shear";
if (process.argv[4] && !shearExperiment) throw new Error("Unknown benchmark option");
const packs = JSON.parse(fs.readFileSync(path, "utf8"));
// Controlled distortion of the original glyph, NOT a new independent source.
// A rightward shear of 0.2 is about 11.3 degrees; it is not a measured MSF style.
function shearReference(ref, slope = 0.2) {
  let left = ref.width, right = 0, top = ref.height, bottom = 0;
  for (let y = 0; y < ref.height; y++) for (let x = 0; x < ref.width; x++) {
    if (!ref.mask[y * ref.width + x]) continue;
    left = Math.min(left, x); right = Math.max(right, x+1);
    top = Math.min(top, y); bottom = Math.max(bottom, y+1);
  }
  const height = bottom - top, w = right - left;
  if (height < 1 || w < 1) throw new Error("Empty glyph");
  const extent = Math.round((height-1)*Math.abs(slope));
  const width = w + extent;
  const mask = new Uint8Array(width*height);
  for (let y = 0; y < height; y++) {
    const shift = Math.sign(slope)*Math.round((height-1-y)*Math.abs(slope)) + (slope < 0 ? extent : 0);
    for (let x = 0; x < w; x++) mask[y*width+x+shift] = ref.mask[(y+top)*ref.width+x+left];
  }
  return { ...ref, width, height, mask };
}
function evaluate(library, references) {
  const result = { total: 0, correct: 0, ambiguous: 0, wrong: 0, low: 0, top1: 0, top5: 0, otherAbstentions: 0 };
  const started = performance.now();
  for (const ref of references) {
    const m = library.match(ref, { strategy });
    result.total++;
    if (m.text === ref.text) result.correct++;
    else if (m.text !== null) result.wrong++;
    else if (m.reason === "ambiguous-shape") result.ambiguous++;
    else if (m.reason === "low-score") result.low++;
    else result.otherAbstentions++;
    if (m.candidates[0]?.text === ref.text) result.top1++;
    if (m.candidates.some(c => c.text === ref.text)) result.top5++;
  }
  return { ...result, durationMs: Math.round(performance.now() - started) };
}
const all = createGlyphLibrary(packs);
console.log(JSON.stringify({
  strategy,
  thresholds: { minScore: 0.90, minMargin: 0.04, calibrated: false },
  referenceCount: all.referenceCount,
  selfCheckOnly: evaluate(all, packs.flatMap(p => p.references)),
  ...(shearExperiment ? {
    syntheticShearSameSource: [0.2, -0.2, 0.15].map(slope => ({
      slope, ...evaluate(all, packs.flatMap(p => p.references).map(ref => shearReference(ref, slope)))
    })),
    syntheticShearHeldOutPack: packs.map(p => ({
      id: p.id, slope: 0.2,
      ...evaluate(createGlyphLibrary(packs.filter(q => q !== p)), p.references.map(ref => shearReference(ref, 0.2)))
    }))
  } : {}),
  heldOutPack: packs.map(p => ({
    id: p.id,
    ...evaluate(createGlyphLibrary(packs.filter(q => q !== p)), p.references)
  }))
}, null, 2));
