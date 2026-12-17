#!/usr/bin/env node
// Experimental, read-only evaluation of morphology alongside the real matcher.
// Usage: node .../evaluate-morphological-discrimination.mjs <isolation.json> <numeric-summary.json> [out.json] [plate.svg]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [isolationPath, summaryPath, outPath, platePath] = process.argv.slice(2);
if (!isolationPath || !summaryPath) throw new Error('Provide the isolation diagnostics and numeric summary JSON paths.');
await import(path.join(root, 'docs/war-results-digit-reader.js'));
await import(path.join(root, 'docs/war-results-numeric-library.js'));
await import(path.join(root, 'docs/war-results-template-matching.js'));
await import(path.join(root, 'docs/war-results-template-matching-morphology.js'));
const numeric = globalThis.WarResultsNumericLibrary;
const matcher = globalThis.WarResultsTemplateMatching;
const morphologyApi = globalThis.WarResultsTemplateMatchingMorphology;
const libraryBytes = fs.readFileSync(path.join(root, 'docs/data/numeric-references/library-v1.json'));
const lib = JSON.parse(libraryBytes.toString('utf8'));
if (crypto.createHash('sha256').update(libraryBytes).digest('hex') !== 'c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af') throw new Error('Permanent library SHA-256 mismatch.');
const descriptorStarted = performance.now();
const refs = lib.references.map((ref) => ({ ...ref, mask: decodeMask(ref.native), sourceCapture: ref.source.captureId,
  features: features(fromMask(decodeMask(ref.native), ref.native.width, ref.native.height)) }));
const referenceDescriptorElapsedMs = performance.now() - descriptorStarted;
const preparedMorphologyReferences = morphologyApi.prepareReferences(lib.references);
const prepared = matcher.prepareReferences(lib.references);
const isolationBytes = fs.readFileSync(isolationPath), summaryBytes = fs.readFileSync(summaryPath);
const isolation = JSON.parse(isolationBytes), summary = JSON.parse(summaryBytes).report;

function sha(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
function decodeMask(native) {
  const mask = new Uint8Array(Buffer.from(native.mask, 'base64'));
  if (mask.length !== native.width * native.height) throw new Error(`Invalid mask ${native.width}x${native.height}`);
  return Uint8Array.from(mask, (value) => value ? 1 : 0);
}
function fromMask(mask, width, height) {
  const rgba = new Uint8Array(mask.length * 4);
  for (let i = 0; i < mask.length; i++) if (mask[i]) rgba.set([0, 0, 0, 255], i * 4);
  return { width, height, rgba, mask: Uint8Array.from(mask, (value) => value ? 255 : 0) };
}
function normalize(bitmap) {
  const n = numeric.normalizeGlyph(bitmap), mask = new Uint8Array(n.width * n.height);
  for (let i = 0; i < mask.length; i++) mask[i] = n.rgba[i * 4 + 3] ? 1 : 0;
  return { width: n.width, height: n.height, mask };
}
function components(mask, width, height, foreground, connectivity = 4) {
  const seen = new Uint8Array(mask.length), dirs = connectivity === 8
    ? [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([x, y]) => x || y)
    : [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const found = [];
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || Boolean(mask[start]) !== foreground) continue;
    const stack = [start]; seen[start] = 1; let area = 0, sx = 0, sy = 0, minX = width, minY = height, maxX = -1, maxY = -1, edge = false;
    while (stack.length) {
      const i = stack.pop(), x = i % width, y = Math.floor(i / width); area++; sx += x; sy += y;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (!x || x === width - 1 || !y || y === height - 1) edge = true;
      for (const [dx, dy] of dirs) { const xx = x + dx, yy = y + dy;
        if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
        const j = yy * width + xx; if (!seen[j] && Boolean(mask[j]) === foreground) { seen[j] = 1; stack.push(j); }
      }
    }
    found.push({ area, cx: sx / area, cy: sy / area, x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, edge });
  }
  return found;
}
function projection(mask, width, height, rows, axis, totalInk) {
  const result = [];
  for (let bin = 0; bin < rows; bin++) {
    const start = Math.floor(bin * (axis === 'row' ? height : width) / rows), end = Math.floor((bin + 1) * (axis === 'row' ? height : width) / rows);
    let sum = 0;
    for (let p = start; p < end; p++) for (let q = 0; q < (axis === 'row' ? width : height); q++)
      sum += mask[axis === 'row' ? p * width + q : q * width + p];
    result.push(sum / Math.max(1, totalInk));
  }
  return result;
}
function alterMask(mask, width, height, operation) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let all = true, any = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy, inside = xx >= 0 && xx < width && yy >= 0 && yy < height, active = inside && mask[yy * width + xx];
      any ||= Boolean(active); all &&= Boolean(active);
    }
    out[y * width + x] = operation === 'dilate' ? Number(any) : Number(all);
  }
  return out;
}
function features(nativeBitmap) {
  const { width, height, mask } = normalize(nativeBitmap), ink = mask.reduce((sum, bit) => sum + bit, 0);
  const hole4 = components(mask, width, height, false, 4).filter((c) => !c.edge).sort((a, b) => a.cy - b.cy);
  const hole8 = components(mask, width, height, false, 8).filter((c) => !c.edge).sort((a, b) => a.cy - b.cy);
  const totalHoleArea = hole4.reduce((sum, c) => sum + c.area, 0), first = hole4[0], second = hole4[1];
  const topology = [hole4.length, hole8.length, totalHoleArea / (width * height), totalHoleArea / Math.max(1, ink + totalHoleArea),
    first ? first.cy / height : 0, second ? second.cy / height : 0, first ? first.area / (width * height) : 0,
    second ? second.area / (width * height) : 0, first ? first.cx / width : 0, second ? second.cx / width : 0];
  const rows = projection(mask, width, height, 8, 'row', ink), columns = projection(mask, width, height, 6, 'col', ink);
  const negativeGrid = Array(16).fill(0);
  for (const c of hole4) for (let y = c.y; y < c.y + c.height; y++) for (let x = c.x; x < c.x + c.width; x++)
    if (!mask[y * width + x]) negativeGrid[Math.min(3, Math.floor(y * 4 / height)) * 4 + Math.min(3, Math.floor(x * 4 / width))]++;
  const negative = negativeGrid.map((v) => v / Math.max(1, totalHoleArea));
  const density = ink / (width * height), lowerInk = mask.reduce((s, bit, i) => s + (bit && Math.floor(i / width) >= height * .6 ? 1 : 0), 0) / Math.max(1, ink);
  return { topology, projections: [...rows, ...columns, lowerInk, density], negative, combined: [...topology, ...negative, ...rows, ...columns, lowerInk, density],
    measurement: { width: nativeBitmap.width, height: nativeBitmap.height, normalizedWidth: width, normalizedHeight: height, foregroundPixels: ink,
      density, lowerInk, holes4: hole4.map((c) => ({ area: c.area, x: +(c.cx / width).toFixed(3), y: +(c.cy / height).toFixed(3),
        width: +(c.width / width).toFixed(3), height: +(c.height / height).toFixed(3) })), holes8: hole8.length } };
}
function classify(query, candidates, featureName) {
  const values = query[featureName], mean = values.map((_, i) => candidates.reduce((s, ref) => s + ref.features[featureName][i], 0) / candidates.length);
  const deviation = values.map((_, i) => Math.max(.02, Math.sqrt(candidates.reduce((s, ref) => s + (ref.features[featureName][i] - mean[i]) ** 2, 0) / candidates.length)));
  const samples = candidates.map((ref) => ({ ref, distance: Math.sqrt(values.reduce((s, v, i) => s + ((v - ref.features[featureName][i]) / deviation[i]) ** 2, 0) / values.length) }));
  const perClass = [...new Set(candidates.map((ref) => String(ref.digit)))].map((digit) => {
    const nearest = samples.filter((x) => String(x.ref.digit) === digit).sort((a, b) => a.distance - b.distance).slice(0, 3);
    return { digit, distance: nearest.reduce((s, x) => s + x.distance, 0) / nearest.length, nearest: nearest.map((x) => x.distance) };
  }).sort((a, b) => a.distance - b.distance);
  return { best: perClass[0], second: perClass[1], margin: perClass[1].distance - perClass[0].distance, classes: perClass };
}
function fieldGlyphs(field) {
  const r = field.ownershipDiagnostics.fieldRaster;
  const image = { width: r.width, height: r.height, data: new Uint8ClampedArray(Buffer.from(r.rgbaBase64, 'base64')) };
  const bounds = field.ownershipDiagnostics.positions.map((position) => position.clippedBounds);
  const reader = numeric.componentReaderForField(field.field, image, 'current');
  const extracted = numeric.extractGlyphsFromBounds(image, field.field.endsWith('Trophies') ? 'trophy' : 'score', bounds, reader);
  return extracted.glyphs.map((glyph) => ({ width: glyph.native.width, height: glyph.native.height, mask: Uint8Array.from(glyph.native.mask, (x) => x ? 1 : 0) }));
}
function visual(native, captureId) {
  return matcher.rank({ mask: native.mask, width: native.width, height: native.height }, prepared,
    { representation: 'native', category: 'score', excludeCaptureIds: [captureId], shiftTolerance: 1 });
}

// Method comparison is grouped by complete source capture: no glyph from the
// held-out capture participates in normalization statistics or class scoring.
const variants = ['topology', 'projections', 'negative', 'combined'];
const cv = [];
const cvStarted = performance.now();
for (const query of refs) {
  const training = refs.filter((ref) => ref.sourceCapture !== query.sourceCapture);
  const ranked = visual({ mask: query.mask, width: query.native.width, height: query.native.height }, query.sourceCapture);
  const morphology = Object.fromEntries(variants.map((name) => [name, classify(query.features, training, name)]));
  cv.push({ truth: String(query.digit), fieldType: query.source.fieldType, captureId: query.sourceCapture, visualBest: ranked.best?.digit,
    visualSecond: ranked.second?.digit, visualGap: ranked.gap, morphology: Object.fromEntries(variants.map((name) => [name, morphology[name]])) });
}
const cvElapsedMs = performance.now() - cvStarted;
const thresholds = [.025, .020, .015, .010, .005];
const cvMetrics = Object.fromEntries(variants.map((variant) => [variant, Object.fromEntries(thresholds.map((threshold) => {
  let baseAccepted = 0, baseCorrect = 0, augmentedAccepted = 0, augmentedCorrect = 0, augmentedErrors = 0, changed = 0, applied = 0;
  for (const item of cv) {
    const visualAccept = item.visualGap >= threshold, augmented = visualAccept ? item.visualBest : item.morphology[variant].best.digit;
    baseAccepted += Number(visualAccept); baseCorrect += Number(visualAccept && item.visualBest === item.truth);
    augmentedAccepted++; augmentedCorrect += Number(augmented === item.truth); augmentedErrors += Number(augmented !== item.truth);
    changed += Number(augmented !== item.visualBest); applied += Number(!visualAccept);
  }
  return [String(threshold), { references: cv.length, baselineAccepted: baseAccepted, baselineAbstentions: cv.length - baseAccepted,
    baselineCorrectAccepted: baseCorrect, baselineAcceptedErrors: 0, augmentedAccepted: augmentedAccepted, augmentedCorrect,
    augmentedAcceptedErrors: augmentedErrors, augmentedAbstentions: 0, morphologyAppliedTo: applied, decisionsChanged: changed }];
}))]));

const targetTruth = new Map([
  ['IMG_2192.png|opponentTrophies|2', '6'],
  ['IMG_2192.png|opponentTrophies|3', '8'],
  ['IMG_2181.png|opponentTrophies|2', '6'],
  ['IMG_2181.png|opponentTrophies|3', '6']
]);
const targetRows = [];
const targetStarted = performance.now();
for (const key of targetTruth.keys()) {
  const [fileName, fieldName, positionText] = key.split('|'), field = isolation.fields.find((item) => item.fileName === fileName && item.field === fieldName);
  if (!field) throw new Error(`Missing target field ${key}`);
  const nativeGlyphs = fieldGlyphs(field), index = Number(positionText) - 1, native = nativeGlyphs[index];
  if (!native) throw new Error(`Missing glyph ${key}; extractor yielded ${nativeGlyphs.length}`);
  if (refs.some((ref) => ref.sourceCapture === field.captureId)) throw new Error(`Target capture leaked into permanent library: ${fileName}`);
  const bitmap = fromMask(native.mask, native.width, native.height), extraction = { width: native.width, height: native.height, mask: native.mask };
  const rank = visual(extraction, field.captureId), f = features(bitmap), morph = Object.fromEntries(variants.map((name) => [name, classify(f, refs, name)]));
  const morphRank = morphologyApi.rank(bitmap, preparedMorphologyReferences, { category: 'mixed', excludeCaptureIds: [field.captureId] });
  const visualDecision = morphologyApi.decide(morphRank, rank, .005);
  const summaryField = summary.fields.find((item) => item.fileName === fileName && item.field === fieldName);
  const exported = summaryField?.configurations?.find((c) => c.representation === 'native' && c.maskStrategy === 'adaptive-v1-4')
    || summaryField?.configurations?.find((c) => c.representation === 'native');
  const original = exported?.glyphResults?.[index];
  const perturbations = ['erode', 'dilate'].map((operation) => {
    const changed = { width: native.width, height: native.height, mask: alterMask(native.mask, native.width, native.height, operation) };
    const changedFeatures = features(fromMask(changed.mask, changed.width, changed.height));
    const changedMorph = classify(changedFeatures, refs, 'combined');
    return { operation, holes4: changedFeatures.measurement.holes4.length, holes8: changedFeatures.measurement.holes8,
      combinedBest: changedMorph.best.digit, combinedDistance: changedMorph.best.distance, combinedMargin: changedMorph.margin };
  });
  targetRows.push({ fileName, field: fieldName, position: index + 1, truthForEvaluationOnly: targetTruth.get(key),
    sourceCaptureId: field.captureId, dimensions: { width: native.width, height: native.height }, nativeForegroundPixels: native.mask.reduce((sum, bit) => sum + bit, 0),
    visual: { best: rank.best?.digit, similarity: rank.best?.similarity, second: rank.second?.digit, secondSimilarity: rank.second?.similarity, gap: rank.gap,
      sourceExportBest: original?.best?.digit ?? original?.proposedDigit, sourceExportSecond: original?.second?.digit ?? original?.secondDigit,
      sourceExportGap: original?.gap, topClasses: (rank.classes || []).filter((item) => ['0', '6', '8', '9'].includes(item.digit)).map((item) => ({ digit: item.digit, similarity: item.similarity })) },
    morphologyDecisionAtTrophyThreshold005: visualDecision, morphology: Object.fromEntries(variants.map((name) => [name,
      { best: morph[name].best.digit, distance: morph[name].best.distance, second: morph[name].second.digit,
        secondDistance: morph[name].second.distance, margin: morph[name].margin, classes: morph[name].classes }])),
    measurements: f.measurement,
    // Same-field neighbors are diagnostics only; their input masks are unchanged.
    perturbations,
    neighborRanks: nativeGlyphs.map((g, i) => i === index ? null : (() => { const r = visual(g, field.captureId), f = features(fromMask(g.mask, g.width, g.height)), m = classify(f, refs, 'combined');
      const neighborDecision = morphologyApi.decide(morphologyApi.rank(fromMask(g.mask, g.width, g.height), preparedMorphologyReferences,
        { category: 'mixed', excludeCaptureIds: [field.captureId] }), r, .005);
      return { position: i + 1, best: r.best?.digit, second: r.second?.digit, gap: r.gap, morphologyBest: m.best.digit,
        morphologyDistance: m.best.distance, morphologyMargin: m.margin, morphologyDecisionAtTrophyThreshold005: neighborDecision }; })())
  });
}
const targetElapsedMs = performance.now() - targetStarted;

const counts = Object.fromEntries(['score', 'trophy'].map((type) => [type, refs.filter((r) => r.source.fieldType === type).length]));
const confusionMatrices = Object.fromEntries(variants.map((variant) => {
  const matrix = Object.fromEntries([..."0123456789"].map((digit) => [digit, Object.fromEntries([..."0123456789"].map((other) => [other, 0]))]));
  for (const item of cv) matrix[item.truth][item.morphology[variant].best.digit]++;
  return [variant, matrix];
}));
const byCapture = Object.fromEntries([...new Set(cv.map((item) => item.captureId))].map((captureId) => [captureId,
  Object.fromEntries(variants.map((variant) => [variant, { correct: cv.filter((item) => item.captureId === captureId && item.morphology[variant].best.digit === item.truth).length,
    total: cv.filter((item) => item.captureId === captureId).length }]))]));
const unlabeledAmbiguities = [];
for (const fieldResult of summary.fields) {
  const field = isolation.fields.find((item) => item.fileName === fieldResult.fileName && item.field === fieldResult.field);
  if (!field || !field.field.endsWith('Trophies')) continue;
  for (const config of fieldResult.configurations || []) {
    if (config.representation !== 'native' || !['adaptive-quality-v1-4', 'adaptive-v1-4', 'current'].includes(config.maskStrategy)) continue;
    for (let i = 0; i < (config.glyphResults || []).length; i++) {
      const glyph = config.glyphResults[i];
      if (!(glyph.gap < .005) || targetTruth.has(`${fieldResult.fileName}|${fieldResult.field}|${i + 1}`)) continue;
      let extracted;
      try { extracted = fieldGlyphs(field)[i]; } catch { continue; }
      if (!extracted) continue;
      const f = features(fromMask(extracted.mask, extracted.width, extracted.height));
      const ranked = Object.fromEntries(variants.map((name) => [name, classify(f, refs, name)]));
      unlabeledAmbiguities.push({ fileName: fieldResult.fileName, field: fieldResult.field, position: i + 1,
        visualBest: glyph.best?.digit ?? glyph.proposedDigit, visualSecond: glyph.second?.digit ?? glyph.secondDigit, visualGap: glyph.gap,
        truth: null, classificationForInvestigationOnly: Object.fromEntries(variants.map((name) => [name, { best: ranked[name].best.digit,
          distance: ranked[name].best.distance, second: ranked[name].second.digit, margin: ranked[name].margin }])),
        reason: 'No independent ground truth available; no V1.5 decision is authorized by this result.' });
    }
  }
}
const gateMetrics = {};
for (const variant of variants) {
  gateMetrics[variant] = {};
  for (const visualThreshold of thresholds) for (const marginThreshold of [.2, .3, .4]) for (const distanceThreshold of [.3, .4, .5]) {
    let accepted = 0, correct = 0, errors = 0, abstentions = 0, applied = 0;
    for (const item of cv) {
      let decision = item.visualBest;
      if (item.visualGap < visualThreshold) {
        const morph = item.morphology[variant];
        const inVisualPair = morph.best.digit === item.visualBest || morph.best.digit === item.visualSecond;
        if (inVisualPair && morph.margin >= marginThreshold && morph.best.distance <= distanceThreshold) { decision = morph.best.digit; applied++; }
        else decision = null;
      }
      if (decision === null) abstentions++;
      else { accepted++; if (decision === item.truth) correct++; else errors++; }
    }
    const key = `${visualThreshold}/${marginThreshold}/${distanceThreshold}`;
    gateMetrics[variant][key] = { visualGapThreshold: visualThreshold, morphMarginMin: marginThreshold, morphDistanceMax: distanceThreshold,
      accepted, correct, acceptedErrors: errors, abstentions, morphologyApplied: applied };
  }
}
const output = { schema: 'msf-war-results-morphology-evaluation', version: '0.1.0', generatedAt: new Date().toISOString(),
  inputs: { isolation: { bytes: isolationBytes.length, sha256: sha(isolationBytes) }, numericSummary: { bytes: summaryBytes.length, sha256: sha(summaryBytes) },
    permanentLibrary: { references: refs.length, byFieldType: counts, bytes: libraryBytes.length, sha256: sha(libraryBytes), expectedSha256: 'c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af' },
    matcherVersion: matcher.version, segmentationVersion: 'repository native component reader; field strategy current',
    comparison: { representation: 'native', visualCorpus: 'score', sourceCaptureExcluded: true, shiftTolerance: 1, aggregation: 'mean of top three per digit', thresholds } },
  methods: { topology: '4/8-connected enclosed-background components, normalized locations and areas',
    projections: '8 horizontal and 6 vertical normalized ink bins plus density and lower ink share',
    negative: '4x4 normalized spatial occupancy of enclosed background pixels',
    combined: 'topology + negative-space grid + ink projections + density' },
  performance: { referenceDescriptorPrecomputeMs: referenceDescriptorElapsedMs, leaveOneCaptureOutElapsedMs: cvElapsedMs,
    targetDescriptorAndClassificationMs: targetElapsedMs,
    note: 'Node.js measurement on the current runner; browser/iPhone timings are not inferred.' },
  leaveOneCaptureOut: { captureCount: new Set(refs.map((r) => r.sourceCapture)).size, total: cv.length,
    accuracy: Object.fromEntries(variants.map((name) => [name, { correct: cv.filter((q) => q.morphology[name].best.digit === q.truth).length, total: cv.length,
      byFieldType: Object.fromEntries(['score', 'trophy'].map((type) => [type, { correct: cv.filter((q) => q.fieldType === type && q.morphology[name].best.digit === q.truth).length,
        total: cv.filter((q) => q.fieldType === type).length }])) }])), thresholdCounterfactuals: cvMetrics,
    gatedThresholdCounterfactuals: gateMetrics, confusionMatrices, byCapture,
    nativeReferenceDimensions: { minWidth: Math.min(...refs.map((r) => r.native.width)), maxWidth: Math.max(...refs.map((r) => r.native.width)),
      minHeight: Math.min(...refs.map((r) => r.native.height)), maxHeight: Math.max(...refs.map((r) => r.native.height)) },
    visualGapDistribution: { min: Math.min(...cv.map((x) => x.visualGap)), belowThresholdCounts: Object.fromEntries(thresholds.map((t) => [String(t), cv.filter((x) => x.visualGap < t).length])) } },
  targetGlyphs: targetRows, unlabeledAmbiguities };

if (outPath) fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n');
if (platePath) fs.writeFileSync(platePath, makePlate(targetRows));
console.log(JSON.stringify({ output: outPath || null, plate: platePath || null, library: output.inputs.permanentLibrary,
  cv: output.leaveOneCaptureOut.accuracy, gaps: output.leaveOneCaptureOut.visualGapDistribution, thresholds: cvMetrics, gated: gateMetrics,
  targets: targetRows.map((x) => ({ file: x.fileName, position: x.position, visual: x.visual, morphology: Object.fromEntries(variants.map((v) => [v, x.morphology[v]])) })) }, null, 2));

function makePlate(rows) {
  const targets = [];
  for (const row of rows) {
    const field = isolation.fields.find((item) => item.fileName === row.fileName && item.field === row.field);
    const native = fieldGlyphs(field)[row.position - 1];
    targets.push({ label: `${row.fileName} · ${row.field} · pos. ${row.position} · vrai chiffre ${row.truthForEvaluationOnly}`,
      mask: native.mask, width: native.width, height: native.height });
  }
  for (const fieldType of ['score', 'trophy']) for (const digit of ['0', '6', '8', '9']) {
    const ref = refs.find((item) => String(item.digit) === digit && item.source.fieldType === fieldType);
    targets.push({ label: `Référence permanente ${fieldType === 'score' ? 'score' : 'trophée'} · ${digit} · ${ref.native.width}×${ref.native.height}`,
      mask: ref.mask, width: ref.native.width, height: ref.native.height });
  }
  const cellW = 265, cellH = 140, cols = 2, rowsCount = Math.ceil(targets.length / cols), width = cellW * cols, height = cellH * rowsCount;
  const body = targets.map((item, index) => {
    const x = (index % cols) * cellW, y = Math.floor(index / cols) * cellH, scale = Math.min(4, 76 / item.width, 88 / item.height), ox = x + 12, oy = y + 34;
    const pixels = [];
    for (let yy = 0; yy < item.height; yy++) {
      let start = -1;
      for (let xx = 0; xx <= item.width; xx++) {
        const active = xx < item.width && item.mask[yy * item.width + xx];
        if (active && start < 0) start = xx;
        if (!active && start >= 0) { pixels.push(`M${(ox + start * scale).toFixed(1)} ${(oy + yy * scale).toFixed(1)}h${((xx - start) * scale).toFixed(1)}v${scale.toFixed(1)}h-${((xx - start) * scale).toFixed(1)}z`); start = -1; }
      }
    }
    const measurements = `${item.width}×${item.height} · ${item.mask.reduce((s, v) => s + v, 0)} px premier plan`;
    return `<g><rect x="${x + 4}" y="${y + 4}" width="${cellW - 8}" height="${cellH - 8}" rx="8" fill="#f1f5f9"/><text x="${x + 12}" y="${y + 22}" font-size="11" font-family="system-ui,sans-serif">${escapeXml(item.label)}</text><path d="${pixels.join('')}" fill="#172554"/><text x="${x + 118}" y="${y + 58}" font-size="11" font-family="system-ui,sans-serif">${measurements}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="12" y="18" font-size="13" font-weight="700" font-family="system-ui,sans-serif">Glyphes MSF natifs — trois cas 6/8 et références permanentes</text>${body}</svg>\n`;
}
function escapeXml(value) { return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]); }
