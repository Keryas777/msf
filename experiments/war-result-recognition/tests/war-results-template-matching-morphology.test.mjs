import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await import('../../../docs/war-results-numeric-library.js');
await import('../../../docs/war-results-template-matching.js');
await import('../../../docs/war-results-template-matching-morphology.js');
const api = globalThis.WarResultsTemplateMatchingMorphology;
const matcher = globalThis.WarResultsTemplateMatching;
const library = JSON.parse(await readFile(path.join(root, 'docs/data/numeric-references/library-v1.json'), 'utf8'));
const prepared = api.prepareReferences(library.references);

function binaryMask(native) {
  return Uint8Array.from(Buffer.from(native.mask, 'base64'), (value) => value ? 1 : 0);
}
function visualRank(ref, preparedVisual) {
  return matcher.rank({ mask: binaryMask(ref.native), width: ref.native.width, height: ref.native.height }, preparedVisual,
    { representation: 'native', category: 'score', excludeCaptureIds: [ref.source.captureId], shiftTolerance: 1 });
}

function maskFixture(width, height, paint) {
  const mask = new Uint8Array(width * height), set = (x, y, value = 1) => {
    if (x >= 0 && x < width && y >= 0 && y < height) mask[y * width + x] = value;
  };
  paint(set);
  return { width, height, mask };
}
function ring(set, left, top, right, bottom, thickness = 1) {
  for (let t = 0; t < thickness; t++) {
    for (let x = left + t; x <= right - t; x++) { set(x, top + t); set(x, bottom - t); }
    for (let y = top + t; y <= bottom - t; y++) { set(left + t, y); set(right - t, y); }
  }
}

test('descriptors expose topology, negative space, density and ink projections for MSF references', () => {
  for (const digit of ['0', '6', '8', '9']) {
    const ref = library.references.find((item) => String(item.digit) === digit && item.source.fieldType === 'score');
    const descriptor = api.describe({ ...ref.native, mask: binaryMask(ref.native) });
    assert.ok(descriptor.topology.length >= 8);
    assert.equal(descriptor.negative.length, 16);
    assert.equal(descriptor.projections.length, 16);
    assert.ok(descriptor.measurements.foregroundPixels > 0);
  }
});

test('real-mask morphology reports 6-like, 8-like, 9-like and 0-like cavities without categorical rules', () => {
  const six = maskFixture(13, 19, (set) => { ring(set, 3, 5, 9, 15, 2); for (let y = 1; y <= 7; y++) set(7, y); });
  const eight = maskFixture(13, 19, (set) => { ring(set, 3, 1, 9, 9, 2); ring(set, 3, 10, 9, 18, 2); });
  const nine = maskFixture(13, 19, (set) => { ring(set, 3, 1, 9, 9, 2); for (let y = 7; y < 19; y++) set(7, y); });
  const zero = maskFixture(13, 19, (set) => ring(set, 3, 1, 9, 18, 2));
  assert.equal(api.describe(six).measurements.enclosedBackground4Connected.length, 1);
  assert.equal(api.describe(eight).measurements.enclosedBackground4Connected.length, 2);
  assert.equal(api.describe(nine).measurements.enclosedBackground4Connected.length, 1);
  assert.equal(api.describe(zero).measurements.enclosedBackground4Connected.length, 1);
  for (const fixture of [six, eight, nine, zero]) assert.ok(api.describe(fixture).combined.every(Number.isFinite));
});

test('one-pixel cavity opening/closing, tiny noise and fragmented low-resolution silhouettes stay measurable', () => {
  const closed = maskFixture(13, 19, (set) => ring(set, 3, 2, 9, 16, 2));
  const opened = { ...closed, mask: closed.mask.slice() };
  opened.mask[9 * opened.width + 3] = 0; opened.mask[9 * opened.width + 4] = 0;
  const noisy = { ...closed, mask: closed.mask.slice() }; noisy.mask[0] = 1;
  const fragmented = maskFixture(7, 9, (set) => { ring(set, 1, 1, 5, 7); set(0, 4); set(6, 4); });
  assert.equal(api.describe(closed).measurements.enclosedBackground4Connected.length, 1);
  assert.equal(api.describe(opened).measurements.enclosedBackground4Connected.length, 0);
  assert.notDeepEqual(api.describe(noisy).combined, api.describe(closed).combined);
  assert.ok(api.describe(fragmented).measurements.foregroundPixels > 0);
  assert.ok(api.describe(fragmented).combined.every(Number.isFinite));
});

test('scale, slant and stroke-weight variants produce finite descriptors without mutating input masks', () => {
  const source = maskFixture(9, 13, (set) => ring(set, 2, 1, 6, 11));
  const original = source.mask.slice(), doubled = maskFixture(18, 26, (set) => {
    for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) if (source.mask[y * 9 + x])
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) set(x * 2 + dx, y * 2 + dy);
  });
  const slanted = maskFixture(12, 13, (set) => {
    for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) if (source.mask[y * 9 + x]) set(x + Math.floor(y / 5), y);
  });
  const heavier = maskFixture(9, 13, (set) => ring(set, 1, 0, 7, 12, 2));
  for (const variant of [source, doubled, slanted, heavier]) assert.ok(api.describe(variant).combined.every(Number.isFinite));
  assert.deepEqual(source.mask, original);
});

test('capture-excluded morphology cross-validation remains correct for all 88 permanent glyphs', () => {
  const visualRefs = matcher.prepareReferences(library.references);
  const result = { score: { total: 0, correct: 0 }, trophy: { total: 0, correct: 0 }, byGap: new Map() };
  for (const ref of library.references) {
    const heldOut = api.rank({ ...ref.native, mask: binaryMask(ref.native) }, prepared,
      { category: 'mixed', excludeCaptureIds: [ref.source.captureId] });
    const truth = String(ref.digit), fieldType = ref.source.fieldType;
    result[fieldType].total++;
    if (heldOut.best?.digit === truth) result[fieldType].correct++;
    const visual = visualRank(ref, visualRefs);
    const threshold = .015, final = api.decide(heldOut, visual, threshold);
    if (!result.byGap.has('summary')) result.byGap.set('summary', { correct: 0, errors: 0, abstentions: 0, interventions: 0 });
    const totals = result.byGap.get('summary');
    if (final.proposedDigit == null) totals.abstentions++;
    else if (final.proposedDigit === truth) totals.correct++;
    else totals.errors++;
    if (final.intervened) totals.interventions++;
  }
  assert.deepEqual(result.score, { total: 48, correct: 48 });
  assert.deepEqual(result.trophy, { total: 40, correct: 40 });
  assert.deepEqual(result.byGap.get('summary'), { correct: 88, errors: 0, abstentions: 0, interventions: 3 });
});

test('the morphology gate can correct a visual 8/6 inversion only within the visual top two', () => {
  const morphology = { best: { digit: '6', distance: .19 }, second: { digit: '0', distance: .72 }, margin: .53 };
  const invertedVisual = { best: { digit: '8' }, second: { digit: '6' }, gap: .00012 };
  assert.deepEqual(api.decide(morphology, invertedVisual, .005), {
    requestedStrategy: 'template-matching+morphology-v1.5-experimental', visualDigit: '8', proposedDigit: '6',
    reason: 'morphology-resolves-ambiguous-visual-pair', intervened: true, visualGapThreshold: .005
  });
  const unrelatedWinner = api.decide({ ...morphology, best: { digit: '4', distance: .1 } },
    { best: { digit: '0' }, second: { digit: '8' }, gap: .001 }, .005);
  assert.equal(unrelatedWinner.proposedDigit, null);
  assert.equal(unrelatedWinner.reason, 'morphology-winner-outside-visual-top-two');
});

test('a visually separated class is immutable and weak morphology preserves abstention', () => {
  const visual = { best: { digit: '8' }, second: { digit: '6' }, gap: .05 };
  const strongOpposition = { best: { digit: '6', distance: .1 }, second: { digit: '8', distance: .8 }, margin: .7 };
  assert.equal(api.decide(strongOpposition, visual, .01).proposedDigit, '8');
  const ambiguous = { ...visual, gap: .001 };
  assert.equal(api.decide({ best: { digit: '6', distance: .3 }, second: { digit: '8', distance: .5 }, margin: .2 }, ambiguous, .005).proposedDigit, null);
  assert.equal(api.decide({ best: { digit: '6', distance: .6 }, second: { digit: '8', distance: .9 }, margin: .3 }, ambiguous, .005).proposedDigit, null);
  assert.equal(api.decide(strongOpposition, { ...ambiguous, gap: 0 }, 0).proposedDigit, null);
});

test('threshold changes reuse the stored morphology rank and only recalculate the decision', () => {
  const glyph = { best: { digit: '8' }, second: { digit: '6' }, gap: .003,
    morphology: { rank: { best: { digit: '6', distance: .19 }, second: { digit: '0', distance: .72 }, margin: .53 } } };
  const cached = structuredClone(glyph.morphology.rank);
  api.applyThreshold(glyph, .005);
  assert.equal(glyph.morphology.finalDecision.proposedDigit, '6');
  api.applyThreshold(glyph, .001);
  assert.equal(glyph.morphology.finalDecision.proposedDigit, '8');
  assert.deepEqual(glyph.morphology.rank, cached);
});

test('the investigation JSON keeps the real anomalies, abstains on an unlabeled visual pair and records the adjacent 8', async () => {
  const report = JSON.parse(await readFile(path.join(root, 'experiments/war-result-recognition/reports/template-matching-v1-5-morphology-results.json'), 'utf8'));
  assert.deepEqual(report.targetGlyphs.map((item) => item.visual.best), ['6', '8', '6', '8']);
  assert.deepEqual(report.targetGlyphs.map((item) => item.morphology.combined.best), ['6', '8', '6', '6']);
  assert.deepEqual(report.targetGlyphs.map((item) => item.morphologyDecisionAtTrophyThreshold005.proposedDigit), ['6', '8', '6', '6']);
  assert.deepEqual(report.targetGlyphs.map((item) => item.morphologyDecisionAtTrophyThreshold005.intervened), [true, false, true, true]);
  assert.equal(report.targetGlyphs[0].neighborRanks[2].best, '8');
  assert.equal(report.targetGlyphs[0].neighborRanks[2].morphologyBest, '8');
  assert.equal(report.unlabeledAmbiguities.length, 1);
  assert.equal(report.unlabeledAmbiguities[0].truth, null);
  assert.equal(report.unlabeledAmbiguities[0].classificationForInvestigationOnly.combined.best, '4');
});
