import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

await import('../../../docs/war-results-digit-reader.js');
await import('../../../docs/war-results-numeric-library.js');
await import('../../../docs/war-results-trophy-locator-experiment.js');
await import('../../../docs/war-results-template-matching.js');

const diagnosticsPath = process.env.MSF_TM_ISOLATION_DIAGNOSTICS_JSON;
const summaryPath = process.env.MSF_TM_NUMERIC_SUMMARY_JSON;
const enabled = Boolean(diagnosticsPath && summaryPath);

test('real iPhone trophy crops retain all prior results and segment the 2715 regression', { skip: !enabled, timeout: 120000 }, () => {
  // The original campaign exports stay outside the repository. Set both env vars
  // to the supplied JSON files to run this exact-crop integration regression.
  const diagnostics = JSON.parse(fs.readFileSync(diagnosticsPath, 'utf8'));
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8')).report;
  const numeric = globalThis.WarResultsNumericLibrary;
  const locator = globalThis.WarResultsTrophyLocatorExperiment;
  const matcher = globalThis.WarResultsTemplateMatching;
  const library = JSON.parse(fs.readFileSync(new URL('../../../docs/data/numeric-references/library-v1.json', import.meta.url), 'utf8'));
  assert.equal(library.references.length, 88);
  const references = matcher.prepareReferences(library.references);
  const thresholds = [0.025, 0.020, 0.015, 0.010, 0.005];
  const fields = diagnostics.fields.filter((field) => field.field.endsWith('Trophies'));
  assert.equal(fields.length, 36, 'the real campaign contains all 36 trophy fields');
  let changedFields = 0, targetResult = null, kronosResult = null;

  for (const field of fields) {
    const stored = summary.fields.find((item) => item.captureId === field.captureId && item.field === field.field);
    const isAthenaTarget = field.fileName === 'Screenshot_20261204_202354_MARVEL_Strike_Force.png' && field.field === 'opponentTrophies';
    const raster = field.ownershipDiagnostics?.fieldRaster;
    assert.ok(stored && raster?.rgbaBase64, `${field.fileName} ${field.field} includes a source crop raster`);
    const image = { width: raster.width, height: raster.height, data: new Uint8ClampedArray(Buffer.from(raster.rgbaBase64, 'base64')) };
    const crop = field.cropRect;
    const sourceBounds = field.locatorDiagnostics?.segmentation?.bounds || [];
    const groups = sourceBounds.map((bounds) => ({ ...bounds, x: bounds.x - crop.x, y: bounds.y - crop.y }));
    const reader = numeric.componentReaderForField(field.field, image);
    const nativeComponents = numeric.componentLabels(reader.foreground(image, 'trophy'), image.width, image.height).boxes;
    const refined = locator.refineGlyphGroupsFromNativeComponents(groups, nativeComponents);
    const extracted = numeric.extractGlyphsFromBoundsWithStrategy(image, 'trophy', refined.groups, reader, { strategy: 'current' });
    assert.equal(extracted.reason, null, `${field.fileName} ${field.field} remains extractable`);
    const assignedIds = extracted.glyphs.flatMap((glyph) => glyph.integrity?.componentIds || []);
    assert.equal(new Set(assignedIds).size, assignedIds.length, `${field.fileName} ${field.field} never assigns a component twice`);
    if (isAthenaTarget) {
      assert.equal(assignedIds.length, nativeComponents.length, 'the corrected Athena field assigns every native component once');
      assert.equal(extracted.unassignedComponentCount, 0, 'the corrected Athena field has no unassigned components');
      const foregroundPixelCount = reader.foreground(image, 'trophy').reduce((sum, pixel) => sum + Number(Boolean(pixel)), 0);
      const isolatedPixelCount = extracted.glyphs.reduce((sum, glyph) => sum + glyph.native.mask.reduce((count, pixel) => count + Number(Boolean(pixel)), 0), 0);
      assert.equal(isolatedPixelCount, foregroundPixelCount, 'the corrected Athena field conserves every foreground pixel exactly once');
    }

    const rankings = extracted.glyphs.map((glyph) => {
      assert.ok(glyph.native, `${field.fileName} ${field.field} has a native mask for each selected glyph`);
      return matcher.rank({ width: glyph.native.width, height: glyph.native.height, mask: glyph.native.mask }, references, {
        representation: 'native', category: 'score', excludeCaptureIds: [field.captureId], shiftTolerance: 1, abstentionGap: 0
      });
    });
    const thresholdResults = Object.fromEntries(thresholds.map((threshold) => [threshold.toFixed(3), rankings.map((ranked) =>
      ranked.best && ranked.second && ranked.missingClasses.length === 0 && ranked.gap >= threshold ? ranked.best.digit : null
    ).map((digit) => digit ?? '?').join('')]));
    const capture = `${field.fileName} ${field.field}`;
    if (isAthenaTarget) {
      targetResult = { storedGroups: groups.length, components: nativeComponents.length, refinedGroups: refined.groups.length,
        thresholdResults, diagnostics: refined.diagnostics };
      assert.deepEqual(thresholds.map((threshold) => thresholdResults[threshold.toFixed(3)]), Array(5).fill('2715'),
        'the two full-height 7 and 1 components produce the correct four-digit score at each requested threshold');
      assert.equal(refined.diagnostics.groups.filter((item) => item.separated).length, 1);
    } else {
      const baseline = stored.configurations.find((config) => config.representation === 'native' && config.corpus === 'score' &&
        config.exclusion === 'capture' && config.maskStrategy === 'current');
      assert.ok(baseline, `${capture} has a comparable reference configuration`);
      assert.equal(rankings.length, baseline.glyphResults.length, `${capture} preserves the original number of glyph rankings`);
      for (let index = 0; index < rankings.length; index++) {
        assert.deepEqual(rankings[index].classes.map(({ digit, similarity }) => ({ digit, similarity })),
          baseline.glyphResults[index].classes.map(({ digit, similarity }) => ({ digit, similarity })),
          `${capture} glyph ${index + 1} preserves every ranked class and similarity`);
        assert.equal(rankings[index].gap, baseline.glyphResults[index].gap, `${capture} glyph ${index + 1} preserves its class gap`);
      }
      assert.equal(thresholdResults['0.005'], baseline.reconstructed, `${capture} is unchanged at threshold 0.005`);
    }
    if (field.fileName === 'Screenshot_2026-12-04-20-02-57-182_com.foxnextgames.m3.png' && field.field === 'opponentTrophies') {
      kronosResult = thresholdResults['0.005'];
      assert.equal(kronosResult, '2811', 'the V1.3 icon-anchored total correction remains intact');
    }
    if (refined.diagnostics.changed) changedFields++;
  }

  assert.equal(changedFields, 1, 'only the target field requires native-component splitting');
  assert.ok(targetResult);
  assert.equal(kronosResult, '2811');
});
