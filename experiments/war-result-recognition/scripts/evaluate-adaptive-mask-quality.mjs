#!/usr/bin/env node
// Replays the repository's real numeric extractor and matcher against exported
// RGBA8 crop rasters. Truth is read only after extraction/ranking, for scoring.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const [diagnosticsPath, summaryPath, evaluationPath = "-"] = process.argv.slice(2);
if (!diagnosticsPath || !summaryPath) {
  console.error("Usage: node experiments/war-result-recognition/scripts/evaluate-adaptive-mask-quality.mjs <isolation-diagnostics.json> <numeric-summary.json> [evaluation-truth.json]");
  process.exit(2);
}
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const digest = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
await import(path.join(root, "docs/war-results-numeric-library.js"));
await import(path.join(root, "docs/war-results-score-locator-experiment.js"));
await import(path.join(root, "docs/war-results-template-matching.js"));
const numeric = globalThis.WarResultsNumericLibrary;
const matcher = globalThis.WarResultsTemplateMatching;
const diagnostics = readJson(diagnosticsPath);
const numericSummary = readJson(summaryPath).report;
const evaluation = evaluationPath === "-" ? null : readJson(evaluationPath);
const permanentLibraryPath = path.join(root, "docs/data/numeric-references/library-v1.json");
const library = readJson(permanentLibraryPath);
const references = matcher.prepareReferences(library.references);
const thresholds = [0.025, 0.020, 0.015, 0.010, 0.005];
const strategies = ["current", "green-otsu", "adaptive", "adaptive-quality"];
const summaryByKey = new Map(numericSummary.fields.map((field) => [`${field.captureId}:${field.field}`, field]));
const truthByKey = new Map();
for (const field of evaluation?.fields || []) if (field.truth) truthByKey.set(`${field.captureId}:${field.field}`, field);
for (const reference of library.references) {
  const source = reference.source || {};
  if (!source.captureId || !source.field || !source.confirmedValue || source.fieldType !== "score") continue;
  const key = `${source.captureId}:${source.field}`;
  const prior = truthByKey.get(key);
  if (prior?.truth && prior.truth !== source.confirmedValue) throw new Error(`Conflicting evaluation truth for ${source.fileName || source.captureId}:${source.field}.`);
  if (!prior?.truth) truthByKey.set(key, { captureId: source.captureId, field: source.field, truth: source.confirmedValue });
}
const scoreFields = diagnostics.fields.filter((field) => /^(local|opponent)Score$/.test(field.field));
const percentile = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
};
const cv = (values) => {
  if (!values.length) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (!mean) return null;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) / mean;
};
function pixelCount(mask) { let total = 0; for (const value of mask) total += value ? 1 : 0; return total; }
function maskDelta(current, alternative) {
  let added = 0, removed = 0;
  for (let i = 0; i < current.length; i++) {
    if (!current[i] && alternative[i]) added++;
    else if (current[i] && !alternative[i]) removed++;
  }
  return { added, removed, addedFractionOfCurrent: current.length ? added / Math.max(1, pixelCount(current)) : null,
    removedFractionOfCurrent: current.length ? removed / Math.max(1, pixelCount(current)) : null };
}
function quality(extraction, mask, width, height) {
  const diagnostics = extraction.ownershipDiagnostics || {};
  const components = diagnostics.components || [];
  const positions = diagnostics.positions || [];
  const perPositionAreas = positions.map((position) => (position.componentIds || []).reduce((sum, id) =>
    sum + (components.find((item) => item.componentId === id)?.foregroundPixelCount || 0), 0));
  const mainComponentAreas = positions.map((position) => {
    const areas = (position.componentIds || []).map((id) => components.find((item) => item.componentId === id)?.foregroundPixelCount || 0);
    return Math.max(0, ...areas);
  });
  const allAssigned = perPositionAreas.reduce((sum, area) => sum + area, 0);
  const largestSum = mainComponentAreas.reduce((sum, area) => sum + area, 0);
  const glyphs = extraction.glyphs || [];
  const heights = glyphs.filter((glyph) => glyph.native).map((glyph) => glyph.native.height);
  const widths = glyphs.filter((glyph) => glyph.native).map((glyph) => glyph.native.width);
  const centersY = glyphs.filter((glyph) => glyph.native).map((glyph) => glyph.pixelBounds
    ? glyph.pixelBounds.y + glyph.pixelBounds.height / 2
    : glyph.bounds.y + glyph.bounds.height / 2);
  return { componentCount: extraction.componentCount ?? components.length, assignedComponentCount: extraction.assignedComponentCount ?? 0,
    unassignedComponentCount: extraction.unassignedComponentCount ?? 0,
    validGlyphCount: glyphs.filter((glyph) => glyph.native && !["ambiguous", "empty"].includes(glyph.integrity?.status)).length,
    mainComponentPixelFraction: allAssigned ? largestSum / allAssigned : null,
    secondaryFragmentPixelFraction: allAssigned ? (allAssigned - largestSum) / allAssigned : null,
    heightCoefficientOfVariation: cv(heights), widthCoefficientOfVariation: cv(widths),
    centerlineCoefficientOfVariation: cv(centersY), foregroundDensity: width * height ? pixelCount(mask) / (width * height) : null };
}
function aggregate(records, strategy, threshold) {
  const selected = records.filter((row) => row.strategy === strategy);
  let expected = 0, bestCorrect = 0, bestIncorrect = 0, acceptedCorrect = 0, acceptedErrors = 0, abstentions = 0, exactFields = 0;
  for (const row of selected) {
    const decision = row.decisions[String(threshold)];
    const truth = row.truth;
    expected += truth.length;
    let output = "";
    for (let i = 0; i < truth.length; i++) {
      const result = row.ranks[i];
      if (!result) { abstentions++; output += "?"; continue; }
      const correctBest = String(result.best?.digit ?? "") === truth[i];
      if (correctBest) bestCorrect++; else bestIncorrect++;
      const accepted = result.gap != null && result.best && result.second && result.gap >= threshold;
      if (!accepted) { abstentions++; output += "?"; continue; }
      if (correctBest) acceptedCorrect++; else acceptedErrors++;
      output += String(result.best.digit);
    }
    if (output === truth) exactFields++;
  }
  return { expectedPositions: expected, bestCandidatesCorrect: bestCorrect, bestCandidatesIncorrect: bestIncorrect,
    correctlyAccepted: acceptedCorrect, acceptedErrors, abstentions, exactFields, fields: selected.length };
}
const records = [];
let extractionMs = 0, comparisonMs = 0;
for (const [fieldIndex, field] of scoreFields.entries()) {
  const raster = field.ownershipDiagnostics?.fieldRaster;
  if (!raster?.rgbaBase64 || raster.pixelFormat !== "RGBA8") throw new Error(`Missing RGBA8 field raster at index ${fieldIndex + 1}.`);
  const data = new Uint8ClampedArray(Buffer.from(raster.rgbaBase64, "base64"));
  if (data.length !== raster.width * raster.height * 4) throw new Error(`Invalid RGBA byte count at index ${fieldIndex + 1}.`);
  const imageData = { width: raster.width, height: raster.height, data };
  const bounds = field.ownershipDiagnostics.positions.map((position) => position.sourceBounds);
  const reader = numeric.componentReaderForField(field.field, imageData, "current");
  const originalMask = reader.foreground(imageData, "score");
  const alternate = numeric.otsuGreenMask(imageData);
  const delta = alternate.valid ? maskDelta(originalMask, alternate.mask) : null;
  const truthEntry = truthByKey.get(`${field.captureId}:${field.field}`);
  const summaryField = summaryByKey.get(`${field.captureId}:${field.field}`);
  if (!truthEntry?.truth || !summaryField) throw new Error(`Evaluation truth or report row missing at index ${fieldIndex + 1}.`);
  for (const strategy of strategies) {
    const extractionStart = performance.now();
    const extraction = numeric.extractGlyphsFromBoundsWithStrategy(imageData, "score", bounds, reader,
      { strategy, includeOwnershipDiagnostics: true });
    const elapsedExtractionMs = performance.now() - extractionStart;
    extractionMs += elapsedExtractionMs;
    const selectedMask = ["adaptive-green-otsu", "adaptive-quality-green-otsu"].includes(extraction.strategy) || strategy === "green-otsu" ? alternate.mask : originalMask;
    const q = quality(extraction, selectedMask, raster.width, raster.height);
    const ranks = [];
    const compareStart = performance.now();
    for (const glyph of extraction.glyphs || []) {
      if (!glyph.native) { ranks.push(null); continue; }
      ranks.push(matcher.rank({ mask: glyph.native.mask, width: glyph.native.width, height: glyph.native.height }, references,
        { representation: "native", category: "score", excludeCaptureIds: [field.captureId], shiftTolerance: 1, abstentionGap: 0 }));
    }
    const elapsedComparisonMs = performance.now() - compareStart;
    comparisonMs += elapsedComparisonMs;
    const decisions = Object.fromEntries(thresholds.map((threshold) => [String(threshold), ranks.map((rank) =>
      rank?.best && rank.second && rank.gap != null && rank.gap >= threshold ? String(rank.best.digit) : "?").join("")]));
    records.push({ fieldIndex: fieldIndex + 1, strategy, truth: truthEntry.truth, decisions, ranks, quality: q,
    componentCountPerGlyph: q.componentsPerGlyph,
      glyphPixels: (extraction.glyphs || []).map((glyph) => glyph.native ? pixelCount(glyph.native.mask) : 0),
      usedMaskStrategy: extraction.strategy, selectionDiagnostics: extraction.strategyDiagnostics || {},
      maskDelta: delta,
      extractionMs: elapsedExtractionMs, comparisonMs: elapsedComparisonMs, totalMs: elapsedExtractionMs + elapsedComparisonMs,
      priorRun: (summaryField.configurations || []).find((item) => item.maskStrategy === strategy)?.reconstructed ?? null });
  }
}
const strategyTotals = Object.fromEntries(strategies.map((strategy) => [strategy, thresholds.map((threshold) =>
  ({ threshold, ...aggregate(records, strategy, threshold) }))]));
const timingByStrategy = Object.fromEntries(strategies.map((strategy) => {
  const rows = records.filter((row) => row.strategy === strategy);
  const extraction = rows.reduce((sum, row) => sum + row.extractionMs, 0);
  const comparison = rows.reduce((sum, row) => sum + row.comparisonMs, 0);
  return [strategy, { fields: rows.length, extractionTotal: extraction, comparisonTotal: comparison,
    total: extraction + comparison, meanTotalPerField: rows.length ? (extraction + comparison) / rows.length : null }];
}));
const currentFields = records.filter((row) => row.strategy === "current");
const otsuFields = records.filter((row) => row.strategy === "green-otsu");
const adaptiveFields = records.filter((row) => row.strategy === "adaptive");
const changedMasks = currentFields.filter((row) => {
  const other = otsuFields.find((item) => item.fieldIndex === row.fieldIndex);
  return row.quality.componentCount !== other.quality.componentCount || row.quality.validGlyphCount !== other.quality.validGlyphCount;
}).map((row) => row.fieldIndex);
const changedBestCandidates = currentFields.filter((row) => {
  const other = otsuFields.find((item) => item.fieldIndex === row.fieldIndex);
  return row.ranks.some((rank, index) => String(rank?.best?.digit ?? "") !== String(other.ranks[index]?.best?.digit ?? ""));
}).map((row) => row.fieldIndex);
const target = records.find((row) => row.strategy === "current" && row.truth === "312607");
const compactTarget = target ? Object.fromEntries(strategies.map((strategy) => {
  const row = records.find((item) => item.strategy === strategy && item.truth === "312607");
  return [strategy, { usedMaskStrategy: row.usedMaskStrategy, quality: row.quality,
    glyphs: row.ranks.map((rank, index) => ({ position: index + 1, truth: row.truth[index],
      best: rank?.best?.digit ?? null, second: rank?.second?.digit ?? null,
      bestSimilarity: rank?.best?.similarity ?? null, secondSimilarity: rank?.second?.similarity ?? null,
      gap: rank?.gap ?? null, decisions: Object.fromEntries(thresholds.map((threshold) => [String(threshold), row.decisions[String(threshold)][index]])) })),
    pixelCounts: row.glyphPixels, componentCounts: row.componentCountPerGlyph,
    selectionDiagnostics: row.selectionDiagnostics }];
})) : null;
const stripped = records.map((row) => ({ fieldIndex: row.fieldIndex, strategy: row.strategy, truth: row.truth,
  decisions: row.decisions, usedMaskStrategy: row.usedMaskStrategy, selectionDiagnostics: row.selectionDiagnostics, quality: row.quality,
  componentCountPerGlyph: row.componentCountPerGlyph, glyphPixels: row.glyphPixels, maskDelta: row.maskDelta,
  extractionMs: row.extractionMs, comparisonMs: row.comparisonMs,
  rankings: row.ranks.map((rank) => rank ? { best: rank.best ? { digit: rank.best.digit, similarity: rank.best.similarity } : null,
    second: rank.second ? { digit: rank.second.digit, similarity: rank.second.similarity } : null, gap: rank.gap } : null) }));
const output = { schema: "msf-adaptive-mask-quality-evaluation", schemaVersion: 1,
  generatedAt: new Date().toISOString(), scope: `${scoreFields.length} score crops from ${new Set(scoreFields.map((field) => field.captureId)).size} captures; scores only; native representation; permanent library; source capture excluded; truths used only after extraction and matching`,
  versions: { numericLibraryEngine: numeric.schemaVersion, templateMatching: matcher.version,
    permanentLibraryManifestSha256: library.manifestSha256, permanentLibraryFileSha256: digest(permanentLibraryPath),
    diagnosticsSha256: digest(diagnosticsPath), numericSummarySha256: digest(summaryPath),
    ...(evaluationPath !== "-" ? { evaluationTruthSha256: digest(evaluationPath) } : {}) },
  references: { count: library.references.length, selectedByDigit: library.references.reduce((counts, ref) => (counts[ref.digit] = (counts[ref.digit] || 0) + 1, counts), {}) },
  method: { strategies, thresholds, shiftTolerancePixels: 1, classAggregation: "mean-of-top-three-per-class", compare: "native, score corpus, exclude source capture" },
  counts: { scoreFields: scoreFields.length, expectedDigits: scoreFields.reduce((sum, field) => sum + (truthByKey.get(`${field.captureId}:${field.field}`)?.truth.length || 0), 0),
    masksWithDifferentComponentCount: changedMasks.length, fieldsWithDifferentBestCandidates: changedBestCandidates.length,
    maskComponentCountChangedFieldIndices: changedMasks, bestCandidateChangedFieldIndices: changedBestCandidates,
    currentComponentsByField: currentFields.map((row) => row.quality.componentCount), otsuComponentsByField: otsuFields.map((row) => row.quality.componentCount),
    oldAdaptiveSelections: adaptiveFields.filter((row) => row.usedMaskStrategy === "adaptive-green-otsu").map((row) => row.fieldIndex),
    qualitativeAdaptiveSelections: records.filter((row) => row.strategy === "adaptive-quality" && row.usedMaskStrategy === "adaptive-quality-green-otsu").map((row) => row.fieldIndex) },
  totalsByStrategyAndThreshold: strategyTotals,
  timingMs: { extractionTotal: extractionMs, comparisonTotal: comparisonMs, total: extractionMs + comparisonMs,
    extractionMeanPerFieldStrategy: extractionMs / records.length, comparisonMeanPerFieldStrategy: comparisonMs / records.length },
  timingByStrategy,
  target312607: compactTarget ? { currentVsOtsu: compactTarget, note: "Only an evaluation label; not available to the mask-selection functions." } : null,
  fieldResults: stripped.filter((row) => changedMasks.includes(row.fieldIndex) || row.fieldIndex === target?.fieldIndex) };
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
