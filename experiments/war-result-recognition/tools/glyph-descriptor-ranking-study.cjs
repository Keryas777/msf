'use strict';

// Compare existing engine similarity strategies on supervised screenshot
// masks and held-out native font weights. All labels and row-level output are
// private. This script does not add or alter a recognition strategy.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const [enginePathArg, packsPathArg, supervisedPathArg, outputPathArg] = process.argv.slice(2);
if ([enginePathArg, packsPathArg, supervisedPathArg, outputPathArg].some(value => !value)) {
  throw new Error('Usage: node glyph-descriptor-ranking-study.cjs ENGINE.js PACKS.json SUPERVISED_QUERIES.json OUTPUT.json');
}
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const blobSha = bytes => crypto.createHash('sha1')
  .update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const enginePath = path.resolve(enginePathArg);
const engineBytes = fs.readFileSync(enginePath);
const engineBlob = blobSha(engineBytes);
const expectedEngineBlob = '42ac744cbe1744bb13f7f288dc51cf66e00baee4';
if (engineBlob !== expectedEngineBlob) {
  throw new Error(`Expected engine blob ${expectedEngineBlob}, got ${engineBlob}`);
}
require(enginePath);
const engine = globalThis.WarResultsIdentityEngine;
if (!engine?.createGlyphLibrary) throw new Error('Identity glyph library API is missing');
const packs = readJson(packsPathArg);
const supervised = readJson(supervisedPathArg);
if (!Array.isArray(packs) || !Array.isArray(supervised) || supervised.length !== 82) {
  throw new TypeError('Expected private SDF packs and the exact 82-query supervised corpus');
}
for (const row of supervised) {
  if (typeof row.text !== 'string' || Array.from(row.text).length !== 1 ||
      !Number.isInteger(row.width) || !Number.isInteger(row.height) ||
      !Array.isArray(row.mask) || row.mask.length !== row.width * row.height) {
    throw new TypeError(`Malformed supervised query at rank ${row.rank}`);
  }
}

const strategies = ['baseline', 'soft-aspect', 'tolerant-shape', 'shear-tolerant', 'morphology-soft'];
const parameters = { minScore: 0.90, minMargin: 0.04 };
const summaries = [];
const details = [];
function evaluate(dataset, queries, referencePacks, expectedPresent) {
  for (const strategy of strategies) {
    const library = engine.createGlyphLibrary(referencePacks);
    const started = performance.now();
    const counts = { dataset, strategy, queries: queries.length, referenceCount: library.referenceCount,
      expectedPresent: 0, top1: 0, top5: 0, acceptedCorrect: 0, acceptedWrong: 0,
      abstentions: 0, rankedBelow5: 0 };
    for (const query of queries) {
      const input = { width: query.width, height: query.height, mask: query.mask };
      const result = library.match(input, { strategy, ...parameters });
      const candidates = result.candidates || [];
      const expectedInLibrary = expectedPresent.has(query.text);
      const expectedRank = candidates.findIndex(candidate => candidate.text === query.text);
      counts.expectedPresent += Number(expectedInLibrary);
      counts.top1 += Number(candidates[0]?.text === query.text);
      counts.top5 += Number(candidates.slice(0, 5).some(candidate => candidate.text === query.text));
      counts.rankedBelow5 += Number(expectedRank < 0);
      if (result.text === null) counts.abstentions++;
      else if (result.text === query.text) counts.acceptedCorrect++;
      else counts.acceptedWrong++;
      details.push({ dataset, strategy, queryId: query.id, expected: query.text,
        expectedInLibrary, accepted: result.text, reason: result.reason,
        expectedInTop5: expectedRank >= 0, top5: candidates.slice(0, 5) });
    }
    counts.durationMs = performance.now() - started;
    counts.top1Rate = counts.top1 / counts.queries;
    counts.top5Rate = counts.top5 / counts.queries;
    counts.referenceCoverage = counts.expectedPresent / counts.queries;
    summaries.push(counts);
  }
}

const fullChars = new Set(packs.flatMap(pack => pack.references.map(reference => reference.text)));
const nativePacks = packs.filter(pack => pack.id.startsWith('Ultimus-'));
evaluate('supervised-screenshot-masks-native-only', supervised.map((row, i) => ({
  id: `rank-${row.rank}-index-${row.index ?? i}`, text: row.text,
  width: row.width, height: row.height, mask: Uint8Array.from(row.mask)
})), nativePacks, new Set(nativePacks.flatMap(pack => pack.references.map(reference => reference.text))));
evaluate('supervised-screenshot-masks-all-packs', supervised.map((row, i) => ({
  id: `rank-${row.rank}-index-${row.index ?? i}`, text: row.text,
  width: row.width, height: row.height, mask: Uint8Array.from(row.mask)
})), packs, fullChars);

const styles = ['Ultimus-Regular', 'Ultimus-Medium', 'Ultimus-Bold'];
const atlasByFontAndText = new Map();
for (const pack of nativePacks) for (const reference of pack.references) {
  if (Array.from(reference.text).length === 1) atlasByFontAndText.set(`${reference.font}\0${reference.text}`, reference);
}
const commonCharacters = [...new Set([...atlasByFontAndText.values()].map(reference => reference.text))]
  .filter(text => styles.every(style => atlasByFontAndText.has(`${style}\0${text}`)));
if (!commonCharacters.length) throw new Error('No common single-scalar glyphs across the three Ultimus weights');
for (const heldOutStyle of styles) {
  const referenceStyles = styles.filter(style => style !== heldOutStyle);
  const referencePacks = referenceStyles.map(style => ({ id: `held-out-${style}`,
    references: [...atlasByFontAndText.values()].filter(reference => reference.font === style) }));
  const queries = commonCharacters.map((text, index) => {
    const reference = atlasByFontAndText.get(`${heldOutStyle}\0${text}`);
    return { id: `${heldOutStyle}-${index}`, text, width: reference.width,
      height: reference.height, mask: reference.mask };
  });
  evaluate(`synthetic-known-scalars-heldout-${heldOutStyle}`, queries, referencePacks,
    new Set(referencePacks.flatMap(pack => pack.references.map(reference => reference.text))));
}

const output = { kind: 'private-identity-descriptor-ranking-study-v1',
  labelsUnicodeVerified: { supervisedScreenshotMasks: false, atlasHeldOutWeight: true },
  engineBlob, packSha256: crypto.createHash('sha256').update(fs.readFileSync(packsPathArg)).digest('hex'),
  supervisedQuerySha256: crypto.createHash('sha256').update(fs.readFileSync(supervisedPathArg)).digest('hex'),
  parameters, strategies, commonAtlasScalarCount: commonCharacters.length,
  processPeakRssKiB: process.resourceUsage().maxRSS, summaries, details,
  limitations: [
    'The 82 screenshot masks are rank-specifically supervised and carry provisional visual labels.',
    'Held-out-weight queries and references come from the same native MSF atlas family; this is a controlled synthetic test, not screenshot generalization.',
    'No strategy weight, acceptance threshold, or production engine behavior was modified.',
    'Peak RSS is process-wide across all runs in this study and is not attributable to an individual strategy.',
    'Similarity scores and top-five rank outputs are not calibrated probabilities; output details contain private labels and must remain outside GitHub.'
  ] };
fs.writeFileSync(outputPathArg, JSON.stringify(output));
console.log(JSON.stringify({ kind: output.kind, engineBlob, commonAtlasScalarCount: commonCharacters.length,
  summaries, outputPath: path.resolve(outputPathArg) }));
