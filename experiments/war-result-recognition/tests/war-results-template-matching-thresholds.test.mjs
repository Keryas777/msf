import assert from 'node:assert/strict';
import { test } from 'node:test';
await import('../../../docs/war-results-template-matching-thresholds.js');
const thresholds = globalThis.WarResultsTemplateMatchingThresholds;

const rankedGlyph = ({ best = '1', second = '7', gap = 0.02, ambiguity = 'insufficient-class-separation' } = {}) => ({
  best: { digit: best, similarity: 0.91 }, second: { digit: second, similarity: 0.91 - gap }, gap,
  classes: [{ digit: best, similarity: 0.91 }, { digit: second, similarity: 0.91 - gap }],
  proposedDigit: ambiguity ? null : best, ambiguity
});

test('threshold decisions reuse cached ranking and only release class-separation abstentions', () => {
  const ambiguous = rankedGlyph();
  ambiguous.initialProposedDigit = null; ambiguous.initialAmbiguity = 'insufficient-class-separation';
  assert.equal(thresholds.decide(ambiguous, 0.025).proposedDigit, null);
  assert.equal(thresholds.decide(ambiguous, 0.020).proposedDigit, '1');
  assert.equal(thresholds.decide(ambiguous, 0).proposedDigit, '1');
  assert.equal(ambiguous.classes[0].digit, '1', 'ranking remains unchanged');
});

test('zero threshold keeps exact ties unresolved and never resolves missing classes', () => {
  const tied = rankedGlyph({ gap: 0 }); tied.initialProposedDigit = null; tied.initialAmbiguity = 'insufficient-class-separation';
  assert.deepEqual(thresholds.decide(tied, 0), { proposedDigit: null, reason: 'insufficient-class-separation' });
  const missing = { ...rankedGlyph({ gap: 0.2 }), missingClasses: ['4'], initialProposedDigit: null, initialAmbiguity: 'missing-class-references' };
  assert.equal(thresholds.decide(missing, 0).reason, 'missing-class-references');
  const singleClass = { ...rankedGlyph({ gap: 0.2 }), classes: [{ digit: '1', similarity: 0.9 }], initialProposedDigit: '1', initialAmbiguity: null };
  assert.equal(thresholds.decide(singleClass, 0).proposedDigit, null, 'a lone class cannot become a recognition at zero threshold');
});

test('isolation and technical abstentions stay blocked at every threshold', () => {
  for (const reason of ['component-ownership-not-unique', 'invalid-glyph-mask', 'no-foreground-components-matched-to-localizer-group', 'decode-error']) {
    const glyph = { ...rankedGlyph({ gap: 0.5 }), initialProposedDigit: null, initialAmbiguity: reason };
    assert.deepEqual(thresholds.decide(glyph, 0), { proposedDigit: null, reason });
  }
});

test('thresholds recalculate accepted decisions in both directions without reranking', () => {
  const glyph = rankedGlyph({ gap: 0.04, ambiguity: null });
  const report = { schema: 'msf-template-matching-report', schemaVersion: 1, configurations: {}, fields: [{ truth: '1', configurations: [{
    representation: 'native', corpus: 'score', exclusion: 'capture', glyphResults: [glyph]
  }] }] };
  thresholds.applyThreshold(report, 0.025);
  assert.equal(glyph.proposedDigit, '1');
  const classesBefore = structuredClone(glyph.classes);
  thresholds.applyThreshold(report, 0.05);
  assert.equal(glyph.proposedDigit, null);
  assert.equal(glyph.ambiguity, 'insufficient-class-separation');
  thresholds.applyThreshold(report, 0.005);
  assert.equal(glyph.proposedDigit, '1');
  assert.deepEqual(glyph.classes, classesBefore);
  assert.deepEqual(report.fields[0].configurations[0].glyphResults[0].classes, classesBefore);
});

test('per-field thresholds are applied to existing rankings and exported on each configuration', () => {
  const scoreGlyph = rankedGlyph({ gap: 0.008 });
  const trophyGlyph = rankedGlyph({ best: '6', second: '8', gap: 0.008 });
  const report = { configurations: {}, fields: [
    { field: 'localScore', truth: '1', configurations: [{ glyphResults: [scoreGlyph] }] },
    { field: 'opponentTrophies', truth: '6', configurations: [{ glyphResults: [trophyGlyph] }] }
  ] };
  const rankingsBefore = structuredClone([scoreGlyph.classes, trophyGlyph.classes]);
  thresholds.applyThreshold(report, { localScore: 0.010, opponentTrophies: 0.005 });
  assert.equal(scoreGlyph.proposedDigit, null, 'the score keeps its abstention at 0.010');
  assert.equal(trophyGlyph.proposedDigit, '6', 'the trophy is accepted at 0.005');
  assert.equal(report.fields[0].configurations[0].appliedThreshold, 0.010);
  assert.equal(report.fields[1].configurations[0].appliedThreshold, 0.005);
  assert.deepEqual([scoreGlyph.classes, trophyGlyph.classes], rankingsBefore, 'rankings remain unchanged');
  assert.deepEqual(report.thresholdAnalysis.selectedThresholds, { localScore: 0.010, opponentTrophies: 0.005 });
});

test('threshold synthesis reports accepted errors, abstentions, provenance, precision and coverage', () => {
  const accepted = rankedGlyph({ best: '2', gap: 0.04, ambiguity: null });
  const abstained = { ...rankedGlyph({ best: '2' }), initialProposedDigit: null, initialAmbiguity: 'insufficient-class-separation' };
  const isolated = { ...rankedGlyph({ gap: 0.7 }), initialProposedDigit: null, initialAmbiguity: 'component-ownership-not-unique' };
  const emptyGroup = { ...rankedGlyph({ gap: 0.7 }), initialProposedDigit: null, initialAmbiguity: 'no-foreground-components-matched-to-localizer-group' };
  const config = { representation: 'native', corpus: 'score', exclusion: 'capture', glyphResults: [accepted, abstained, isolated, emptyGroup] };
  const summary = thresholds.evaluateConfiguration(config, '1234', 0.005);
  assert.equal(summary.positionsExpected, 4);
  assert.equal(summary.glyphsExploitable, 2);
  assert.equal(summary.bestCandidatesCorrect, 1);
  assert.equal(summary.accepted, 2);
  assert.equal(summary.acceptedErrors, 1);
  assert.equal(summary.thresholdAbstentions, 0);
  assert.equal(summary.isolationAbstentions, 2);
  assert.equal(summary.precisionAmongAccepted, 0.5);
  assert.equal(summary.coverage, 2 / 4);
  const grouped = thresholds.summarize({ fields: [{ truth: '123', configurations: [config] }] }, 0.005);
  assert.equal(grouped[0].exclusion, 'capture');
  assert.equal(grouped[0].acceptedErrors, 1);
});

test('threshold summaries keep independently selected mask strategies apart', () => {
  const config = strategy => ({ maskStrategy: strategy, representation: 'native', corpus: 'score', exclusion: 'capture', glyphResults: [
    { best: { digit: '1' }, gap: 0.04, classes: [{ digit: '1', similarity: 0.9 }, { digit: '7', similarity: 0.86 }] }
  ] });
  const summary = thresholds.summarize({ fields: [{ truth: '1', configurations: [config('current'), config('green-otsu'), config('adaptive')] }] }, 0.025);
  assert.deepEqual(summary.map(row => row.maskStrategy), ['current', 'green-otsu', 'adaptive']);
  assert.equal(new Set(summary.map(row => `${row.maskStrategy}|${row.representation}|${row.corpus}|${row.exclusion}`)).size, 3);
});

test('compact JSON keeps classes and provenance while removing graphical payloads', () => {
  const report = { fields: [{ configurations: [{ referenceSelection: { availableReferenceIds: ['a'] }, glyphResults: [{
    classes: [{ digit: '3', similarity: 0.9 }], glyphPreview: 'AAAA', bestPreview: { rgba: 'BBBB' },
    bestReference: { id: 'a', captureId: 'capture-a' }, ambiguity: null
  }] }] }] };
  const compact = thresholds.compactReport(report);
  const glyph = compact.fields[0].configurations[0].glyphResults[0];
  assert.deepEqual(glyph.classes, report.fields[0].configurations[0].glyphResults[0].classes);
  assert.equal(glyph.bestReference.captureId, 'capture-a');
  assert.deepEqual(compact.fields[0].configurations[0].referenceSelection.availableReferenceIds, ['a']);
  assert.equal('glyphPreview' in glyph, false);
  assert.equal('bestPreview' in glyph, false);
  const component = { foregroundRuns: [[2, 4, 1]], foregroundRgbaBase64: 'AQIDBA==', fieldRaster: { rgbaBase64: 'AA==' } };
  const compactDiagnostics = thresholds.compactReport({ fields: [{ ownershipDiagnostics: { components: [component] } }] });
  assert.equal('ownershipDiagnostics' in compactDiagnostics.fields[0], false,
    'compact numeric exports omit optional graphics and component-raster diagnostics');
  const compactStrategies = thresholds.compactReport({ configurations: { maskStrategies: ['current', 'green-otsu', 'adaptive', 'adaptive-quality'] }, fields: [{ configurations: [{
    maskStrategy: 'adaptive', usedMaskStrategy: 'adaptive-green-otsu', referenceSelection: { excludedCaptureIds: ['source'] }, glyphResults: [{ classes: [{ digit: '8', similarity: .91 }], gap: .03 }]
  }], isolationComparisons: [{ requestedStrategy: 'adaptive-quality', usedStrategy: 'adaptive-quality-green-otsu', strategyDiagnostics: { version: 'adaptive-mask-quality-v1', qualitative: { reason: 'lower-fragmentation-with-bounded-pixel-change' }, ownershipDiagnostics: component }, ownershipDiagnostics: component }] }] });
  assert.deepEqual(compactStrategies.configurations.maskStrategies, ['current', 'green-otsu', 'adaptive', 'adaptive-quality']);
  assert.equal(compactStrategies.fields[0].configurations[0].maskStrategy, 'adaptive');
  assert.equal(compactStrategies.fields[0].configurations[0].usedMaskStrategy, 'adaptive-green-otsu');
  assert.equal(compactStrategies.fields[0].isolationComparisons[0].strategyDiagnostics.qualitative.reason, 'lower-fragmentation-with-bounded-pixel-change');
  assert.equal('ownershipDiagnostics' in compactStrategies.fields[0].isolationComparisons[0], false);
  assert.equal('isolationComparisons' in compactStrategies.fields[0], true);
  assert.equal(compactStrategies.fields[0].configurations[0].glyphResults[0].classes[0].digit, '8');
  assert.doesNotThrow(() => JSON.stringify(compactStrategies));
});
