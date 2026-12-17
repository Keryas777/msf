import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const diagnosticsPath = path.resolve(process.argv[2] || path.join(repoRoot, '../msf-template-matching-isolation-diagnostics.json'));
const outputPath = process.argv[3] ? path.resolve(process.argv[3]) : null;
const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const expectedLibrarySha256 = 'c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af';
await import(pathToFileURL(path.join(repoRoot, 'docs/war-results-digit-reader.js')));
await import(pathToFileURL(path.join(repoRoot, 'docs/war-results-score-locator-experiment.js')));
await import(pathToFileURL(path.join(repoRoot, 'docs/war-results-numeric-library.js')));
await import(pathToFileURL(path.join(repoRoot, 'docs/war-results-template-matching.js')));
const api = globalThis.WarResultsNumericLibrary, matcher = globalThis.WarResultsTemplateMatching;
const inputBytes = fs.readFileSync(diagnosticsPath), source = JSON.parse(inputBytes);
const libraryBytes = fs.readFileSync(path.join(repoRoot, 'docs/data/numeric-references/library-v1.json'));
const librarySha256 = digest(libraryBytes), library = JSON.parse(libraryBytes.toString('utf8'));
if (library.references.length !== 88 || librarySha256 !== expectedLibrarySha256)
  throw new Error(`Permanent library mismatch: ${library.references.length} refs, sha256=${librarySha256}`);
const refs = matcher.prepareReferences(library.references);
const truth = [
  { captureId: '8261da4c5270c96734bb246b6d89bf4c449c56aca2b2562e21cbaa2c51fbce7e', alliance: 'Poseidon', scores: ['192659', '243891'] },
  { captureId: 'd06e803afee6351bfd4c8531fdae2dea324fa8c06f494b431823a70cdb16fad6', alliance: 'Dionysos', scores: ['298541', '262474'] },
  { captureId: 'f962023c0bcf5d8d0101422ba9356054814af54ae401a2a6b92f9c54a04a7ae8', alliance: 'Zeus', scores: ['492308', '360551'] },
  { captureId: 'd25e91e73fb4ead5e122b03bef3b65ae79defa4894635bba12468b5c51735f15', alliance: 'Athena', scores: ['322248', '349953'] },
  { captureId: '1eab960f5acc13a4d45d2afd15a6120277036030bbdc7fb564495ee5a3db5a4b', alliance: 'Kronos', scores: ['318721', '373906'] }
];
const thresholds = [0.025, 0.020, 0.015, 0.010, 0.005];
const fields = [], timings = {};
for (const field of source.fields) {
  if (!field.field.endsWith('Score')) continue;
  const expectedCapture = truth.find((item) => field.captureId === item.captureId);
  if (!expectedCapture) throw new Error(`No truth mapping for ${field.fileName}`);
  const expected = expectedCapture.scores[field.field === 'localScore' ? 0 : 1];
  const d = field.ownershipDiagnostics, raster = d.fieldRaster, rgba = Buffer.from(raster.rgbaBase64, 'base64');
  if (rgba.length !== raster.width * raster.height * 4) throw new Error(`Invalid RGBA raster in ${field.field}`);
  const imageData = { width: raster.width, height: raster.height, data: new Uint8ClampedArray(rgba) };
  const bounds = d.positions.map((position) => position.clippedBounds), reader = api.componentReaderForField(field.field, imageData);
  const fieldResult = { alliance: expectedCapture.alliance, captureId: field.captureId, field: field.field, expected, strategies: [] };
  for (const strategy of ['current', 'green-otsu', 'adaptive']) {
    const extractionStarted = performance.now();
    const extracted = api.extractGlyphsFromBoundsWithStrategy(imageData, 'score', bounds, reader, { strategy });
    const extractionMs = performance.now() - extractionStarted, matchStarted = performance.now();
    const glyphs = [];
    for (let index = 0; index < 6; index++) {
      const glyph = extracted.glyphs?.[index];
      if (!glyph?.native) {
        glyphs.push({ position: index + 1, expectedDigit: expected[index], isolated: false,
          reason: glyph?.integrity?.reason || 'missing-native-mask', bestDigit: null, secondDigit: null, gap: null, classes: [] });
        continue;
      }
      const ranked = matcher.rank({ mask: glyph.native.mask, width: glyph.native.width, height: glyph.native.height }, refs, {
        representation: 'native', category: 'score', excludeCaptureIds: [field.captureId], shiftTolerance: 1
      });
      glyphs.push({ position: index + 1, expectedDigit: expected[index], isolated: true,
        bestDigit: ranked.best?.digit ?? null, secondDigit: ranked.second?.digit ?? null,
        bestSimilarity: ranked.best?.similarity ?? null, secondSimilarity: ranked.second?.similarity ?? null,
        gap: ranked.gap ?? null, classes: ranked.classes.map(({ digit, similarity, availableReferences }) => ({ digit, similarity, availableReferences })) });
    }
    const matchingMs = performance.now() - matchStarted;
    timings[strategy] ??= { extractionMs: [], matchingMs: [] };
    timings[strategy].extractionMs.push(extractionMs); timings[strategy].matchingMs.push(matchingMs);
    const thresholdResults = thresholds.map((threshold) => {
      let accepted = 0, acceptedCorrect = 0, acceptedErrors = 0, abstentions = 0;
      const reconstructed = glyphs.map((glyph) => {
        if (!glyph.isolated || !glyph.bestDigit || !Number.isFinite(glyph.gap) || glyph.gap <= 0 || glyph.gap < threshold) { abstentions++; return '?'; }
        accepted++; if (glyph.bestDigit === glyph.expectedDigit) acceptedCorrect++; else acceptedErrors++;
        return glyph.bestDigit;
      }).join('');
      return { threshold, accepted, acceptedCorrect, acceptedErrors, abstentions, reconstructed, exact: reconstructed === expected };
    });
    fieldsResultPush(fieldResult, { strategy, usedStrategy: extracted.strategy, isolatedGlyphs: glyphs.filter((glyph) => glyph.isolated).length,
      bestCandidatesCorrect: glyphs.filter((glyph) => glyph.isolated && glyph.bestDigit === glyph.expectedDigit).length,
      extractionMs: +extractionMs.toFixed(2), matchingMs: +matchingMs.toFixed(2), thresholdResults, glyphs });
  }
  fields.push(fieldResult);
}
function fieldsResultPush(field, strategy) { field.strategies.push(strategy); }
function median(values) { const sorted = [...values].sort((a,b)=>a-b); return +sorted[Math.floor(sorted.length/2)].toFixed(2); }
const summary = [];
for (const strategy of ['current', 'green-otsu', 'adaptive']) for (const threshold of thresholds) {
  const group = fields.flatMap((field) => field.strategies.filter((item) => item.strategy === strategy).map((item) => ({ field, item,
    decision: item.thresholdResults.find((result) => result.threshold === threshold) })));
  summary.push({ strategy, threshold, positions: group.length * 6,
    isolatedGlyphs: group.reduce((n, row) => n + row.item.isolatedGlyphs, 0),
    bestCandidatesCorrect: group.reduce((n, row) => n + row.item.bestCandidatesCorrect, 0),
    accepted: group.reduce((n, row) => n + row.decision.accepted, 0),
    acceptedCorrect: group.reduce((n, row) => n + row.decision.acceptedCorrect, 0),
    acceptedErrors: group.reduce((n, row) => n + row.decision.acceptedErrors, 0),
    abstentions: group.reduce((n, row) => n + row.decision.abstentions, 0),
    exactScores: group.filter((row) => row.decision.exact).length,
    medianExtractionMs: median(timings[strategy].extractionMs), medianMatchingMs: median(timings[strategy].matchingMs) });
}
const expectedChecks = [
  ['current', 0.015, 'isolatedGlyphs', 54], ['current', 0.015, 'bestCandidatesCorrect', 54],
  ['green-otsu', 0.015, 'isolatedGlyphs', 60], ['green-otsu', 0.015, 'bestCandidatesCorrect', 60], ['green-otsu', 0.015, 'accepted', 60], ['green-otsu', 0.015, 'exactScores', 10],
  ['adaptive', 0.015, 'isolatedGlyphs', 60], ['adaptive', 0.015, 'bestCandidatesCorrect', 60], ['adaptive', 0.015, 'accepted', 60], ['adaptive', 0.015, 'exactScores', 10]
];
for (const [strategy, threshold, key, expectedValue] of expectedChecks) {
  const actual = summary.find((row) => row.strategy === strategy && row.threshold === threshold)?.[key];
  if (actual !== expectedValue) throw new Error(`Evaluation regression: ${strategy} @ ${threshold} ${key}=${actual}, expected ${expectedValue}`);
}
if (summary.some((row) => row.acceptedErrors !== 0)) throw new Error('Accepted recognition errors detected.');
const result = { schema: 'msf-template-matching-v1-2-real-score-evaluation', schemaVersion: 1,
  engine: { version: matcher.version, sha256: digest(fs.readFileSync(path.join(repoRoot, 'docs/war-results-template-matching.js'))) },
  maskEngine: { sha256: digest(fs.readFileSync(path.join(repoRoot, 'docs/war-results-numeric-library.js'))) },
  library: { version: library.schemaVersion, referenceCount: library.references.length, sha256: librarySha256 },
  corpus: { sha256: digest(inputBytes), bytes: inputBytes.length, scoreFields: fields.length,
    captureSourceExclusion: true, representation: 'native', referenceCorpus: 'scores', truthUsedForEvaluationOnly: true },
  thresholds, summary, fields };
const json = JSON.stringify(result) + '\n';
if (outputPath) fs.writeFileSync(outputPath, json); else process.stdout.write(json);
