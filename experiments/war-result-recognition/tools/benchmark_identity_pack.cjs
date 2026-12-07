// Private native glyph benchmark. No images or reference pack are published.
const fs = require("node:fs");
const { performance } = require("node:perf_hooks");
const { createGlyphLibrary } = require("../../../docs/war-results-identity-engine.js");
const path = process.argv[2];
if (!path) throw new Error("Usage: node benchmark_identity_pack.cjs /private/pack.json [baseline|soft-aspect|tolerant-shape]");
const strategy = process.argv[3] || "baseline";
if (!["baseline", "soft-aspect", "tolerant-shape"].includes(strategy)) throw new Error("Unknown strategy");
const packs = JSON.parse(fs.readFileSync(path, "utf8"));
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
  heldOutPack: packs.map(p => ({
    id: p.id,
    ...evaluate(createGlyphLibrary(packs.filter(q => q !== p)), p.references)
  }))
}, null, 2));
