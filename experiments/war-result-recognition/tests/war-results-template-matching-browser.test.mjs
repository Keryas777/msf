import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const enabled = process.env.PLAYWRIGHT_WEBKIT === '1';
const { webkit } = enabled ? await import('playwright') : { webkit: null };

function digitRgba(digit) {
  const width = 7, height = 9, rgba = Buffer.alloc(width * height * 4);
  const bits = [...Array(7)].map((_, i) => ((Number(digit) * 17 + i * 13 + (i >> 1)) % 5) < 2);
  for (let i = 0; i < width * height; i++) { const ink = bits[(i * 7 + Math.floor(i / width)) % bits.length]; const p = i * 4; rgba[p] = rgba[p + 1] = rgba[p + 2] = ink ? 0 : 255; rgba[p + 3] = 255; }
  return { width, height, rgba: rgba.toString('base64'), mask: '' };
}

function syntheticLibrary(sourceCaptureId) {
  const references = [];
  for (const captureId of [sourceCaptureId, 'independent-test-capture']) for (const fieldType of ['score', 'trophy']) for (const digit of '0123456789') {
    const native = digitRgba(digit), pixels = Buffer.from(native.rgba, 'base64'), mask = Buffer.alloc(native.width * native.height);
    for (let i = 0; i < mask.length; i++) mask[i] = pixels[i * 4] < 250 ? 1 : 0;
    native.mask = mask.toString('base64');
    references.push({ id: `${captureId}-${fieldType}-${digit}`, digit, native, normalized: { ...native }, sheared: { ...native },
      source: { captureId, fieldType, field: fieldType === 'score' ? 'localScore' : 'localTrophies', side: 'losp', position: Number(digit) },
      metadata: { status: 'manually-validated', synthetic: false } });
  }
  const bytes = Buffer.from(JSON.stringify({ schema: 'msf-numeric-glyph-library', schemaVersion: 1, exportedAt: 'test', references }));
  return { bytes, manifest: { schema: 'msf-numeric-reference-manifest', schemaVersion: 1, libraryVersion: 'test', libraryPath: 'library-v1.json',
    sha256: createHash('sha256').update(bytes).digest('hex'), sizeBytes: bytes.length, referenceCount: references.length } };
}

async function makeCapture(page, variation = 0) {
  const base64 = await page.evaluate((variation) => {
    const canvas = document.createElement('canvas'); canvas.width = 1400; canvas.height = 1900;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#10101a'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const digits = { 0:['111','101','101','101','111'],1:['010','110','010','010','111'],2:['111','001','111','100','111'],3:['111','001','111','001','111'],4:['101','101','111','001','001'],5:['111','100','111','001','111'],6:['111','100','111','101','111'],7:['111','001','011','010','010'],8:['111','101','111','101','111'],9:['111','101','111','001','111'] };
    const write = (value, x, y, color, cellWidth = 2, cellHeight = 3, gap = 5) => { ctx.fillStyle = color; for (const d of String(value)) { const rows = digits[d]; for (let r=0;r<rows.length;r++) for(let c=0;c<3;c++) if(rows[r][c]==='1') ctx.fillRect(x+c*cellWidth,y+r*cellHeight,cellWidth,cellHeight); x+=3*cellWidth+gap; } };
    // The fallback score zone for this image is x=336..602, y=646..798.
    // Paint separated score-colored components inside it so the production score
    // localizer and glyph extractor receive the same kind of pixel evidence as
    // their targeted fixtures, while the image still enters through file input.
    write('3014', 360, 700, 'rgb(244,205,79)', 3, 3, 5);
    write('2789', 952, 532, 'rgb(170,170,230)');
    // A structural trophy marker anchors the total; a same-color bracketed
    // variation follows it so the experimental locator must keep the first group.
    ctx.fillStyle = 'rgb(170,170,230)'; ctx.fillRect(910, 526, 28, 27);
    ctx.fillRect(1003, 530, 2, 20); ctx.fillRect(1011, 539, 7, 2); // bracket and minus sign
    ctx.fillRect(1023, 532, 9, 15); ctx.fillRect(1039, 532, 9, 15);
    ctx.fillRect(1056, 526, 2, 27);
    write('411597',224,1311,'rgb(230,200,120)'); write('257149',952,1311,'rgb(230,200,120)');
    ctx.fillStyle = `rgb(${variation % 251},0,0)`; ctx.fillRect(1300, 1800, 1, 1); // unique hash outside every numeric zone
    return canvas.toDataURL('image/png').split(',')[1];
  }, variation);
  return Buffer.from(base64, 'base64');
}

async function runImportFlow(useFallback, selectedField = 'localScore', trophyLocatorStrategy = 'current', usePermanentLibrary = false, morphologyEnabled = false, faultMode = null, batchCount = 1, usePermanentFixture = false, rejectChangedCaptureSet = false, useReferenceProfile = false) {
  const browser = await webkit.launch({ headless: true });
  const page = await browser.newPage({ acceptDownloads: true });
  const pageErrors = []; page.on('pageerror', error => pageErrors.push(error.message));
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const filePath = path.resolve(root, 'docs', `.${pathname}`);
    if (!filePath.startsWith(path.resolve(root, 'docs') + path.sep)) { res.writeHead(403).end(); return; }
    try { const bytes = await readFile(filePath); res.writeHead(200, { 'content-type': pathname.endsWith('.html') ? 'text/html' : pathname.endsWith('.js') ? 'text/javascript' : pathname.endsWith('.css') ? 'text/css' : pathname.endsWith('.json') ? 'application/json' : 'application/octet-stream' }).end(bytes); }
    catch { res.writeHead(404).end('Not found'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await page.addInitScript((hideArrayBuffer) => {
      window.addEventListener('war-results-capture-batch', event => {
        window.__tmCaptureBatchCount = (window.__tmCaptureBatchCount || 0) + 1;
        const file = event.detail?.[0]?.file;
        window.__tmEventFile = file;
        window.__tmFileProbe = { tag: Object.prototype.toString.call(file), constructor: file?.constructor?.name,
          blobConstructor: typeof Blob, isBlob: file instanceof Blob, size: file?.size, slice: typeof file?.slice,
          arrayBuffer: typeof file?.arrayBuffer };
      });
      if (hideArrayBuffer) {
        Object.defineProperty(File.prototype, 'arrayBuffer', { configurable: true, value: undefined });
        const original = FileReader.prototype.readAsArrayBuffer;
        FileReader.prototype.readAsArrayBuffer = function (...args) { window.__tmFileReaderFallbackReads = (window.__tmFileReaderFallbackReads || 0) + 1; return original.apply(this, args); };
      }
    }, useFallback);
    await page.goto(`http://127.0.0.1:${server.address().port}/war-results-vision.html`);
    const captures = [];
    if (usePermanentFixture) captures.push(...(await makePermanentCorpusCaptures(page)).slice(0, batchCount).map(capture => capture.buffer));
    else for (let i = 0; i < batchCount; i++) captures.push(await makeCapture(page, i));
    const png = captures[0], captureId = createHash('sha256').update(png).digest('hex'), library = syntheticLibrary(captureId);
    let fallbackReads = 0;
    if (!usePermanentLibrary) {
      await page.route('**/data/numeric-references/manifest.json', route => route.fulfill({ json: library.manifest }));
      await page.route('**/data/numeric-references/library-v1.json', route => route.fulfill({ status: 200, contentType: 'application/json', body: library.bytes }));
    }
    await page.locator('#captureInput').setInputFiles(captures.map((buffer, index) => ({ name: `synthetic-war-${index}.png`, mimeType: 'image/png', buffer })));
    const fileProbe = await page.evaluate(() => window.__tmFileProbe);
    assert.equal(fileProbe?.isBlob, true, `imported File should be a browser Blob: ${JSON.stringify(fileProbe)}`);
    await page.evaluate((faultMode) => {
      const widthDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
      const heightDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'height');
      const canvasMetrics = window.__tmCanvasMetrics = { createdCanvasCount: 0, untrackedCanvasCount: 0,
        currentActiveCanvasCount: 0, peakActiveCanvasCount: 0, currentSurfacePixels: 0, peakSurfacePixels: 0,
        releasedCanvasCount: 0 };
      const trackCanvas = canvas => {
        if (!widthDescriptor?.get || !widthDescriptor?.set || !heightDescriptor?.get || !heightDescriptor?.set) {
          canvasMetrics.untrackedCanvasCount++; return;
        }
        let activePixels = 0;
        const measure = () => {
          const width = widthDescriptor.get.call(canvas), height = heightDescriptor.get.call(canvas);
          return width > 1 && height > 1 ? width * height : 0;
        };
        activePixels = measure();
        if (activePixels) {
          canvasMetrics.currentActiveCanvasCount++;
          canvasMetrics.currentSurfacePixels += activePixels;
          canvasMetrics.peakActiveCanvasCount = Math.max(canvasMetrics.peakActiveCanvasCount, canvasMetrics.currentActiveCanvasCount);
          canvasMetrics.peakSurfacePixels = Math.max(canvasMetrics.peakSurfacePixels, canvasMetrics.currentSurfacePixels);
        }
        const update = () => {
          const nextPixels = measure();
          if (!activePixels && nextPixels) canvasMetrics.currentActiveCanvasCount++;
          if (activePixels && !nextPixels) {
            canvasMetrics.currentActiveCanvasCount--;
            canvasMetrics.releasedCanvasCount++;
          }
          canvasMetrics.currentSurfacePixels += nextPixels - activePixels;
          activePixels = nextPixels;
          canvasMetrics.peakActiveCanvasCount = Math.max(canvasMetrics.peakActiveCanvasCount, canvasMetrics.currentActiveCanvasCount);
          canvasMetrics.peakSurfacePixels = Math.max(canvasMetrics.peakSurfacePixels, canvasMetrics.currentSurfacePixels);
        };
        Object.defineProperty(canvas, 'width', { configurable: true, enumerable: true,
          get() { return widthDescriptor.get.call(canvas); }, set(value) { widthDescriptor.set.call(canvas, value); update(); } });
        Object.defineProperty(canvas, 'height', { configurable: true, enumerable: true,
          get() { return heightDescriptor.get.call(canvas); }, set(value) { heightDescriptor.set.call(canvas, value); update(); } });
      };
      const createElement = document.createElement.bind(document);
      document.createElement = (...args) => {
        const element = createElement(...args);
        if (String(args[0]).toLowerCase() === 'canvas') {
          canvasMetrics.createdCanvasCount++;
          trackCanvas(element);
        }
        return element;
      };
      const library = window.WarResultsNumericLibrary, read = library.readFileBytes;
      window.__tmReadBytesProbe = [];
      library.readFileBytes = async function (file, options) {
        window.__tmReadBytesProbe.push({ tag: Object.prototype.toString.call(file), constructor: file?.constructor?.name,
          isBlob: file instanceof Blob, blobConstructor: typeof Blob, size: file?.size, slice: typeof file?.slice,
          arrayBuffer: typeof file?.arrayBuffer });
        return read.call(this, file, options);
      };
      const matcher = window.WarResultsTemplateMatching, rank = matcher.rank;
      window.__tmRankCalls = 0;
      matcher.rank = function (...args) { window.__tmRankCalls++; return rank.apply(this, args); };
      const morphology = window.WarResultsTemplateMatchingMorphology, morphRank = morphology.rank;
      window.__tmMorphologyRankCalls = 0;
      morphology.rank = function (...args) { window.__tmMorphologyRankCalls++; return morphRank.apply(this, args); };
      if (['transient-band-read','persistent-band-read','transient-field-read','persistent-field-read'].includes(faultMode)) {
        const prototype = CanvasRenderingContext2D.prototype, original = prototype.getImageData;
        window.__tmInjectedCanvasFailures = 0;
        const failuresToInject = faultMode.startsWith('persistent-') ? 2 : 1;
        prototype.getImageData = function (...args) {
          const callSite = new Error().stack || '';
          // The trophy locator reads a proportional side band (38% of this
          // 1400px fixture = 532px), not the full-width image canvas.
          const targetCall = faultMode.endsWith('band-read') ? this.canvas.width >= 450 && this.canvas.width <= 650 && this.canvas.height < 500
            : this.canvas.width < 1000 && this.canvas.height < 500;
          if (window.__tmInjectedCanvasFailures < failuresToInject && targetCall) {
            window.__tmInjectedCanvasFailures++;
            throw new DOMException('Injected one-time graphics state failure', 'InvalidStateError');
          }
          return original.apply(this, args);
        };
      }
    }, faultMode);
    if (useReferenceProfile) await page.locator('#runNumericReferenceProfileButton').click();
    else {
      await page.locator('.numeric-advanced-settings').evaluate(element => { element.open = true; });
      await page.locator('#numericFieldsTitle').evaluate(element => { element.closest('details').open = true; });
      const fieldOptions = page.locator('[data-lab-field]');
      for (let i = 0; i < await fieldOptions.count(); i++) await fieldOptions.nth(i).uncheck();
      await page.locator(`[data-lab-field="${selectedField}"]`).check();
      assert.equal(await page.locator('[data-lab-field]:checked').count(), 1, 'one numeric field is selected for the actual comparison');
      await page.locator('#templateMatchingPanel').evaluate(element => { element.open = true; });
      await page.locator('[data-tm-representation="native"]').check();
      await page.locator('[data-tm-representation="sheared"]').check();
      await page.locator('[data-tm-corpus="score"]').check();
      await page.locator('[data-tm-corpus="trophy"]').check();
      await page.locator('#templateMatchingTrophyLocatorStrategy').selectOption(trophyLocatorStrategy);
      assert.equal(await page.locator('#templateMatchingMorphologyV15').isChecked(), false, 'the V1.5 experiment is off by default');
      if (morphologyEnabled) await page.locator('#templateMatchingMorphologyV15').check();
      assert.equal(await page.locator('#templateMatchingExcludeCapture').isChecked(), true);
      assert.equal(await page.locator('#templateMatchingCompareFullCorpus').isChecked(), true);
      await page.getByRole('button', { name: 'Comparer le Template Matching' }).click();
    }
    await page.waitForFunction(() => {
      const el = document.querySelector('#templateMatchingStatus');
      return el?.textContent.includes('Comparaison terminée') || el?.classList.contains('is-error');
    }, null, { timeout: 60000 });
    let statusText = await page.locator('#templateMatchingStatus').innerText();
    if (useReferenceProfile) {
      assert.match(statusText, /Comparaison terminée|Rapport partiel/);
      const report = await page.evaluate(() => window.WarResultsTemplateMatchingUI.getReport());
      assert.equal(report.configurations.profile.id, 'numeric-validation');
      assert.equal(report.configurations.profile.version, '1.5.2');
      assert.deepEqual(report.configurations.fieldThresholds, { localScore: 0.010, opponentScore: 0.010, localTrophies: 0.005, opponentTrophies: 0.005 });
      assert.equal(report.configurations.representations.length, 1);
      assert.equal(report.configurations.representations[0], 'native');
      assert.deepEqual(report.configurations.corpora, ['score']);
      assert.deepEqual(report.configurations.maskStrategies, ['adaptive-quality']);
      assert.equal(report.configurations.trophyLocatorStrategy, 'icon-anchored-total');
      assert.equal(report.fields.length, 4, 'one capture produces all four requested fields');
      assert.equal(report.processingSummary.requestedFields, 4);
      assert.ok(report.fields.every(field => field.configurations.every(config => config.appliedThreshold === (field.field.endsWith('Score') ? 0.010 : 0.005))));
      assert.ok(report.fields.some(field => field.processingStatus === 'technical-error') || report.reportStatus === 'complete',
        'the reference profile preserves and reports any field-local technical failure');
      await page.locator('.numeric-advanced-settings').evaluate(element => { element.open = true; });
      const summaryPromise = page.waitForEvent('download'); await page.locator('#numericReferenceSummaryExportButton').click();
      const summaryDownload = await summaryPromise, summary = JSON.parse(await readFile(await summaryDownload.path(), 'utf8'));
      assert.deepEqual(summary.selectedThresholds, report.configurations.fieldThresholds);
      assert.equal(summary.profile.version, '1.5.2');
      return { referenceProfile: true, fields: report.fields.length, status: report.reportStatus };
    }
    if (faultMode === 'persistent-band-read' || faultMode === 'persistent-field-read') {
      assert.match(statusText, /Rapport partiel/);
      assert.equal(await page.locator('#retryIncompleteTemplateMatchingButton').isVisible(), true);
      const partialDownloadPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingSummaryJsonButton').click();
      const partialDownload = await partialDownloadPromise, partialPath = await partialDownload.path();
      const partial = JSON.parse(await readFile(partialPath, 'utf8'));
      assert.equal(partial.reportStatus, 'partial');
      assert.equal(partial.analysisCompleted, false);
      assert.equal(partial.selectedThreshold, 0.025);
      assert.equal(partial.report.configurations.selectedThreshold, 0.025);
      assert.equal(partial.processingSummary.requestedCaptures, 2);
      assert.equal(partial.processingSummary.processedFields, 1);
      assert.equal(partial.processingSummary.technicalFailures, 1);
      assert.equal(partial.processingSummary.pendingFields, 0);
      assert.ok(partial.report.fields.flatMap(field => field.configurations).some(config =>
        config.glyphResults.every(glyph => glyph.thresholdDecision?.threshold === 0.025)),
      'available glyph decisions in a partial numeric export retain the selected threshold');
      const fullPartialPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
      const fullPartialDownload = await fullPartialPromise, fullPartial = JSON.parse(await readFile(await fullPartialDownload.path(), 'utf8'));
      assert.equal(fullPartial.reportStatus, 'partial');
      assert.equal(fullPartial.processingSummary.technicalFailures, 1);
      assert.equal(fullPartial.fields.filter(field => field.processingStatus === 'technical-error').length, 1);
      const failedField = fullPartial.fields.find(field => field.processingStatus === 'technical-error');
      assert.equal(failedField.error.name, 'InvalidStateError');
      const resourceError = failedField.error.resourceDiagnostics;
      assert.equal(resourceError.step, faultMode === 'persistent-band-read' ? 'trophy-band-getImageData' : 'field-crop-getImageData');
      assert.equal(resourceError.attempts, 2);
      assert.deepEqual({ width: resourceError.captureWidth, height: resourceError.captureHeight }, { width: 1400, height: 1900 });
      assert.ok(resourceError.canvasWidth > 0 && resourceError.canvasHeight > 0, 'canvas dimensions accompany the failed read');
      assert.ok(resourceError.rect && resourceError.rect.width > 0 && resourceError.rect.height > 0,
        'the failed canvas rectangle accompanies the resource error');
      assert.ok(fullPartial.fields.some(field => field.configurations.some(config => config.glyphResults.length > 0)),
        'the full report retains completed rankings beside the technical failure');
      const isolationPartialPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingIsolationJsonButton').click();
      const isolationPartialDownload = await isolationPartialPromise, isolationPartial = JSON.parse(await readFile(await isolationPartialDownload.path(), 'utf8'));
      assert.equal(isolationPartial.schemaVersion, 2);
      assert.equal(isolationPartial.reportStatus, 'partial');
      assert.equal(isolationPartial.processingSummary.technicalFailures, 1);
      assert.ok(isolationPartial.fields.some(field => field.processingStatus === 'technical-error'));
      assert.ok(isolationPartial.fields.some(field => field.ownershipDiagnostics?.fieldRaster?.rgbaBase64),
        'isolation export retains the raster from a field that succeeded');
      if (rejectChangedCaptureSet) {
        const rankCallsBeforeRetry = await page.evaluate(() => window.__tmRankCalls);
        const replacement = await makeCapture(page, 99);
        await page.locator('#captureInput').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: replacement });
        await page.locator('#retryIncompleteTemplateMatchingButton').click();
        await page.waitForFunction(() => document.querySelector('#templateMatchingStatus')?.textContent.includes('ne correspondent pas à la campagne'), null, { timeout: 60000 });
        assert.equal(await page.evaluate(() => window.__tmRankCalls), rankCallsBeforeRetry, 'a changed capture set does not re-run recognition');
        return { retryBlocked: true, exportFields: partial.report.fields.length, technicalFailures: partial.processingSummary.technicalFailures };
      }
      await page.locator('#retryIncompleteTemplateMatchingButton').click();
      await page.waitForFunction(() => document.querySelector('#templateMatchingStatus')?.textContent.includes('Comparaison terminée'), null, { timeout: 60000 });
      statusText = await page.locator('#templateMatchingStatus').innerText();
    }
    const readerProbe = await page.evaluate(() => window.__tmReadBytesProbe);
    assert.match(statusText, /Comparaison terminée/, `comparaison status: ${statusText}; reader probe: ${JSON.stringify(readerProbe)}`);
    await page.locator('#templateMatchingResults').evaluate(element => { element.closest('details').open = true; });
    const fieldResult = page.locator('#templateMatchingResults details.tm-field').first();
    await fieldResult.locator('summary').first().click();
    const configResult = fieldResult.locator('details.tm-config').first();
    if (selectedField.endsWith('Trophies') && await configResult.count() === 0) {
      const diagnosticPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
      const diagnosticDownload = await diagnosticPromise, diagnosticPath = await diagnosticDownload.path();
      const diagnosticReport = JSON.parse(await readFile(diagnosticPath, 'utf8'));
      assert.fail(`experimental trophy localization produced no matcher configuration: ${JSON.stringify(diagnosticReport.fields[0])}`);
    }
    await configResult.locator('summary').first().click();
    const results = await page.locator('#templateMatchingResults').innerText();
    assert.match(results, /capture source exclue/);
    assert.match(results, /bibliothèque complète/);
    assert.match(results, /Position 1:/);
    const truth = page.locator('[data-tm-truth]').first(); await truth.fill('3014');
    assert.equal(await page.locator('#copyTemplateMatchingJsonButton').isEnabled(), true);
    assert.equal(await page.locator('#exportTemplateMatchingJsonButton').isEnabled(), true);
    const downloadPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
    const download = await downloadPromise, filepath = await download.path(); assert.ok(filepath);
    const report = JSON.parse(await readFile(filepath, 'utf8'));
    assert.equal(report.schemaVersion, 2, 'complete diagnostics use the versioned deduplicated-preview format');
    assert.ok(Object.keys(report.previewAssets || {}).length > 0);
    const exportedGlyph = report.fields[0].configurations[0].glyphResults.find(glyph => glyph.glyphPreview?.assetRef);
    assert.ok(exportedGlyph, 'glyph previews point to the shared asset table');
    const previewAsset = report.previewAssets[exportedGlyph.glyphPreview.assetRef];
    assert.equal(Buffer.from(previewAsset.data, 'base64').length, previewAsset.width * previewAsset.height * 4,
      'preview asset bytes still reconstruct the exact RGBA raster');
    if (morphologyEnabled) {
      assert.equal(report.configurations.morphologyVersion, '1.5.0-experimental');
      assert.equal(report.configurations.recognitionStrategy, 'template-matching+morphology-v1.5-experimental');
      assert.ok(report.fields[0].configurations[0].glyphResults[0].morphology.rank.classes.length > 1);
      assert.ok(await page.locator('[data-tm-morph-final]').count() > 0);
    }
    if (selectedField.endsWith('Trophies')) {
      assert.equal(report.configurations.trophyLocatorStrategy, trophyLocatorStrategy);
      assert.equal(report.fields[0].requestedTrophyLocatorStrategy, trophyLocatorStrategy);
      assert.equal(report.fields[0].usedTrophyLocatorStrategy, trophyLocatorStrategy === 'icon-anchored-total' ? 'icon-anchored-total' : 'current');
      if (trophyLocatorStrategy === 'icon-anchored-total') {
        assert.equal(report.fields[0].locatorDiagnostics.segmentation.bounds.length, 4,
          `experimental candidate components: ${JSON.stringify(report.fields[0].locatorDiagnostics)}`);
        assert.deepEqual({ before: report.fields[0].segmentationDiagnostics.groupCountBefore,
          after: report.fields[0].segmentationDiagnostics.groupCountAfter,
          nativeComponents: report.fields[0].segmentationDiagnostics.nativeComponentCount },
        { before: 4, after: 4, nativeComponents: 4 }, 'the original-resolution component check is exported without changing a clean four-glyph field');
        assert.equal(await page.locator('.tm-trophy-glyph-segmentation').count(), 1, 'glyph segmentation diagnostics remain visible in the selected trophy field panel');
        assert.equal(await page.locator('#exportTemplateMatchingIsolationJsonButton').isEnabled(), true);
        const isolationPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingIsolationJsonButton').click();
        const isolationDownload = await isolationPromise, isolationPath = await isolationDownload.path();
        const isolation = JSON.parse(await readFile(isolationPath, 'utf8'));
        assert.equal(isolation.configurations.trophyLocatorStrategy, 'icon-anchored-total');
        assert.equal(isolation.fields[0].requestedTrophyLocatorStrategy, 'icon-anchored-total');
        assert.ok(isolation.fields[0].locatorDiagnostics.candidates.length >= 1);
        assert.equal(isolation.fields[0].segmentationDiagnostics.groupCountAfter, 4, 'targeted isolation export carries glyph segmentation diagnostics');
      }
    } else if (morphologyEnabled) {
      assert.equal(await page.locator('#exportTemplateMatchingIsolationJsonButton').isEnabled(), true);
      const isolationPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingIsolationJsonButton').click();
      const isolationDownload = await isolationPromise, isolationPath = await isolationDownload.path();
      const isolation = JSON.parse(await readFile(isolationPath, 'utf8'));
      assert.equal(isolation.configurations.recognitionStrategy, 'template-matching+morphology-v1.5-experimental');
      assert.equal(isolation.configurations.morphologyVersion, '1.5.0-experimental');
      assert.ok(isolation.fields[0].recognitionDiagnostics[0].glyphs[0].morphology.rank.classes.length > 1);
      assert.equal(isolation.fields[0].ownershipDiagnostics.fieldRaster.rgbaBase64.length > 0, true);
    }
    const rankCallsAfterRecognition = await page.evaluate(() => window.__tmRankCalls);
    assert.ok(rankCallsAfterRecognition > 0);
    const morphologyRankCallsAfterRecognition = await page.evaluate(() => window.__tmMorphologyRankCalls);
    assert.equal(morphologyRankCallsAfterRecognition > 0, morphologyEnabled);
    assert.equal(report.configurations.initialAbstentionGap, 0.025);
    assert.equal(report.configurations.selectedThreshold, 0.025);
    await page.locator('.tm-threshold-results').evaluate(element => {
      for (let parent = element; parent; parent = parent.parentElement) {
        if (parent.tagName?.toLowerCase() === 'details') parent.open = true;
      }
    });
    await page.locator('.tm-threshold-results > summary').click();
    assert.equal(await page.locator('#tmThresholdRows tr').count(), 6);
    assert.match(await page.locator('#tmThresholdConfiguration').inputValue(), /\|(capture|none)$/);
    await page.locator('#templateMatchingThresholdPreset').selectOption('0.005');
    assert.equal(await page.evaluate(() => window.__tmRankCalls), rankCallsAfterRecognition, 'changing threshold must not rerun ranking');
    assert.equal(await page.evaluate(() => window.__tmMorphologyRankCalls), morphologyRankCallsAfterRecognition, 'changing threshold must not rerun morphology ranking');
    if (morphologyEnabled) assert.ok(report.fields[0].configurations[0].glyphResults[0].morphology.rank.classes.length > 1,
      'threshold changes do not discard the cached morphology ranking');
    assert.equal(await page.locator('#exportTemplateMatchingSummaryJsonButton').isEnabled(), true);
    const compactPromise = page.waitForEvent('download'); await page.locator('#exportTemplateMatchingSummaryJsonButton').click();
    const compactFile = await compactPromise, compactPath = await compactFile.path(); assert.ok(compactPath);
    const compact = JSON.parse(await readFile(compactPath, 'utf8'));
    assert.equal(compact.schema, 'msf-template-matching-numeric-summary');
    assert.equal(compact.report.configurations.selectedThreshold, 0.005);
    assert.ok(compact.report.fields[0].configurations[0].glyphResults[0].classes.length > 0);
    if (morphologyEnabled) {
      assert.equal(compact.report.fields[0].configurations[0].glyphResults[0].morphology.version, '1.5.0-experimental');
      assert.ok(compact.report.fields[0].configurations[0].glyphResults[0].morphology.thresholdDecisions['0.005']);
    }
    if (selectedField.endsWith('Trophies') && trophyLocatorStrategy === 'icon-anchored-total') assert.equal(compact.report.fields[0].segmentationDiagnostics.groupCountAfter, 4,
      'compact export retains geometry-only segmentation diagnostics');
    const compactText = JSON.stringify(compact);
    assert.doesNotMatch(compactText, /"(?:glyphPreview|bestPreview|rgba|mask)"\s*:/, 'compact export excludes graphical payloads');
    assert.equal(await page.evaluate(() => window.__tmRankCalls), rankCallsAfterRecognition);
    assert.equal(report.fields.length, batchCount);
    assert.equal(report.fields[0].captureId, captureId);
    for (const [fieldIndex, field] of report.fields.entries()) {
      assert.ok(field.glyphCount > 0, `${field.field} glyph extraction ran`);
      assert.equal(field.processingStatus, 'processed');
      assert.equal(field.configurations.length, 18);
      const mixedExcluded = field.configurations.find(c => c.corpus === 'mixed' && c.exclusion === 'capture');
      const mixedComplete = field.configurations.find(c => c.corpus === 'mixed' && c.exclusion === 'none');
      assert.equal(mixedComplete.referenceSelection.availableReferenceIds.length, usePermanentLibrary ? 88 : 40);
      if (!usePermanentLibrary && fieldIndex === 0) assert.ok(mixedComplete.referenceSelection.availableReferenceIds.some(id => id.startsWith(`${captureId}-`)), 'full corpus contains references from the imported capture');
      assert.equal(mixedExcluded.referenceSelection.excludedReferenceIds.length, usePermanentLibrary ? 0 : fieldIndex === 0 ? 20 : 0, 'all matching source-capture references are excluded');
      assert.ok(mixedExcluded.referenceSelection.availableReferenceIds.length > 0, 'references from the independent capture remain available');
      assert.ok(mixedExcluded.referenceSelection.availableReferenceIds.every(id => !id.startsWith(`${field.captureId}-`)), 'no source-capture reference remains in the excluded corpus');
      const excluded = field.configurations.find(c => c.corpus === 'score' && c.exclusion === 'capture');
      assert.ok(excluded.referenceSelection.excludedCaptureIds.includes(field.captureId));
      assert.equal(excluded.referenceSelection.excludedReferenceIds.length, usePermanentLibrary ? 0 : fieldIndex === 0 ? 10 : 0);
      assert.ok(excluded.glyphResults.length > 0);
    }
    if (useFallback) { fallbackReads = await page.evaluate(() => window.__tmFileReaderFallbackReads || 0); assert.ok(fallbackReads >= 1, 'FileReader fallback was actually invoked'); }
    assert.deepEqual(pageErrors, []);
    const injectedCanvasFailures = await page.evaluate(() => window.__tmInjectedCanvasFailures || 0);
    if (['transient-band-read','persistent-band-read','transient-field-read','persistent-field-read'].includes(faultMode)) {
      assert.equal(injectedCanvasFailures, faultMode.startsWith('transient-') ? 1 : 2);
      assert.equal(report.fields[0].processingStatus, 'processed');
      assert.equal(report.fields[0].processing.recoveredAfterRetry, true);
      assert.equal(report.processingSummary.recoveredFields, 1);
      if (faultMode === 'persistent-band-read' || faultMode === 'persistent-field-read') {
        assert.equal(report.processingSummary.technicalFailures, 0);
        assert.equal(report.fields.length, batchCount, 'targeted retry updates the failed row instead of duplicating it');
        assert.equal(report.fields[0].processing.attempts, 3, 'two failed read attempts plus the field retry are retained');
        assert.equal(report.fields[1].processing.attempts, 1, 'the field that already succeeded is not reprocessed');
        assert.equal(report.processingSummary.processedCaptures, batchCount);
        const retryComparisons = report.fields[0].isolationComparisons || [];
        assert.equal(new Set(retryComparisons.map(item => item.requestedStrategy)).size, retryComparisons.length,
          'retry replaces old field comparisons instead of duplicating them');
        assert.equal(report.diagnostics.filter(item => item.stage === 'field-processing' && item.captureId === report.fields[0].captureId && item.field === report.fields[0].field).length, 0,
          'recovered field no longer retains its stale technical failure diagnostic');
      }
    }
    if (batchCount > 1) {
      if (await configResult.evaluate(element => element.open)) await configResult.locator('summary').first().click();
      if (await fieldResult.evaluate(element => element.open)) await fieldResult.locator('summary').first().click();
    }
    return { fallback: useFallback, captureId, fallbackReads, libraryReferences: report.library.totalReferences,
      injectedCanvasFailures, recoveredFields: report.processingSummary?.recoveredFields || 0,
      glyphs: report.fields.reduce((n, field) => n + field.glyphCount, 0), exportFields: report.fields.length,
      processedCaptures: report.processingSummary?.processedCaptures || 0, elapsedMs: report.elapsedMs,
      performance: report.performance, previewCanvasCount: await page.locator('#templateMatchingResults canvas.tm-reference-preview').count(),
      activePreviewCanvasCount: await page.locator('#templateMatchingResults canvas[data-preview-rendered]').count(),
      previewSurfacePixels: await page.locator('#templateMatchingResults canvas.tm-reference-preview').evaluateAll(canvases => canvases.reduce((sum, canvas) => sum + canvas.width * canvas.height, 0)),
      canvasMetrics: await page.evaluate(() => ({ ...window.__tmCanvasMetrics })) };
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
}

test('WebKit real import-to-export flow works with native arrayBuffer and FileReader fallback', { skip: !enabled }, async () => {
  const normal = await runImportFlow(false);
  const fallback = await runImportFlow(true);
  assert.equal(normal.fallbackReads, 0);
  assert.ok(fallback.fallbackReads > 0);
  assert.equal(normal.captureId, fallback.captureId);
  assert.ok(normal.glyphs > 0 && fallback.glyphs > 0);
});

test('WebKit reference profile runs all four numeric fields and exports the field-specific thresholds', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'localScore', 'current', false, false, null, 1, false, false, true);
  assert.equal(result.referenceProfile, true);
  assert.equal(result.fields, 4);
  assert.ok(['complete', 'partial', 'incomplete'].includes(result.status));
});

test('WebKit retries one transient trophy-band getImageData failure exactly once', { skip: !enabled, timeout: 120000 }, async () => {
  const result = await runImportFlow(false, 'localTrophies', 'current', true, false, 'transient-band-read', 1, true);
  assert.equal(result.injectedCanvasFailures, 1);
  assert.equal(result.recoveredFields, 1);
});
test('WebKit retries one transient field-crop getImageData failure exactly once', { skip: !enabled, timeout: 120000 }, async () => {
  const result = await runImportFlow(false, 'localScore', 'current', false, false, 'transient-field-read');
  assert.equal(result.injectedCanvasFailures, 1);
  assert.equal(result.recoveredFields, 1);
});

test('WebKit isolates a persistent field error, then resumes only that field without duplicating its report row', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'localTrophies', 'current', true, false, 'persistent-band-read', 2, true);
  assert.equal(result.injectedCanvasFailures, 2);
  assert.equal(result.recoveredFields, 1);
});

test('WebKit refuses a targeted retry when the imported capture set changed', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'localTrophies', 'current', true, false, 'persistent-band-read', 2, true, true);
  assert.equal(result.retryBlocked, true);
  assert.equal(result.exportFields, 2);
  assert.equal(result.technicalFailures, 1);
});
test('WebKit isolates and resumes a persistent field-crop getImageData failure', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'localScore', 'current', false, false, 'persistent-field-read', 2);
  assert.equal(result.injectedCanvasFailures, 2);
  assert.equal(result.recoveredFields, 1);
});

test('WebKit sequentially processes 50 full-size captures and keeps per-capture status accounting', { skip: !enabled, timeout: 600000 }, async () => {
  const result = await runImportFlow(false, 'localScore', 'current', false, false, null, 50);
  console.log(`TM_50_CAPTURE_PERFORMANCE ${JSON.stringify({ elapsedMs: result.elapsedMs, fields: result.performance.fields.length,
    captures: result.performance.captures.length, totalProcessingMs: result.performance.totalProcessingMs,
    previewCanvasCount: result.previewCanvasCount, activePreviewCanvasCount: result.activePreviewCanvasCount,
    previewSurfacePixels: result.previewSurfacePixels, canvasMetrics: result.canvasMetrics,
    firstCapture: result.performance.captures[0], lastCapture: result.performance.captures.at(-1) })}`);
  assert.equal(result.exportFields, 50);
  assert.equal(result.processedCaptures, 50);
  assert.equal(result.performance.captures.length, 50);
  assert.ok(result.performance.totalProcessingMs > 0);
  assert.ok(result.canvasMetrics.createdCanvasCount > 0);
  assert.equal(result.canvasMetrics.untrackedCanvasCount, 0, 'test canvas surface dimensions are tracked');
  assert.ok(result.canvasMetrics.peakActiveCanvasCount > 0 && result.canvasMetrics.peakSurfacePixels > 0);
  assert.equal(result.canvasMetrics.currentActiveCanvasCount, 0, 'all analysis canvases are released to 1x1 or discarded after the batch');
  assert.equal(result.canvasMetrics.currentSurfacePixels, 0);
  assert.equal(result.canvasMetrics.releasedCanvasCount, result.canvasMetrics.createdCanvasCount, 'every tracked canvas surface is explicitly released at batch end');
  assert.equal(result.activePreviewCanvasCount, 0, 'collapsed diagnostics retain no active canvas surfaces after the campaign');
  assert.equal(result.previewSurfacePixels, result.previewCanvasCount, 'collapsed preview canvases remain 1x1 placeholders rather than allocating glyph-sized surfaces');
});

test('WebKit optional V1.5 morphology reuses visual extraction and exports threshold-only decisions', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'localScore', 'current', false, true);
  assert.ok(result.glyphs > 0);
});

test('WebKit template-matching UI runs the icon-anchored trophy locator and exports its diagnostics', { skip: !enabled, timeout: 180000 }, async () => {
  const result = await runImportFlow(false, 'opponentTrophies', 'icon-anchored-total', true);
  assert.equal(result.libraryReferences, 88);
  assert.ok(result.glyphs > 0);
});

const fullDigits = {
  0:['111','101','101','101','111'],1:['010','110','010','010','111'],2:['111','001','111','100','111'],
  3:['111','001','111','001','111'],4:['101','101','111','001','001'],5:['111','100','111','001','111'],
  6:['111','100','111','101','111'],7:['111','001','010','010','010'],8:['111','101','111','101','111'],
  9:['111','101','111','001','111']
};

async function makePermanentCorpusCaptures(page) {
  const encodings = await page.evaluate((digits) => {
    const values = [
      { score:'192659', rival:'205371', trophy:'3014', rivalTrophy:'3014' },
      { score:'285741', rival:'192659', trophy:'3014', rivalTrophy:'3014' },
      { score:'143208', rival:'285741', trophy:'3014', rivalTrophy:'3014' },
      { score:'306592', rival:'143208', trophy:'3014', rivalTrophy:'3014' },
      { score:'257149', rival:'306592', trophy:'3014', rivalTrophy:'3014' }
    ];
    const captures = values.map((value, index) => {
      const canvas = document.createElement('canvas'); canvas.width=1400; canvas.height=1900;
      const ctx=canvas.getContext('2d'); ctx.fillStyle=`rgb(${18+index},${25+index},${39+index})`; ctx.fillRect(0,0,canvas.width,canvas.height);
      const write=(text,x,y,color)=>{ctx.fillStyle=color;for(const digit of text){for(let row=0;row<5;row++)for(let col=0;col<3;col++)if(digits[digit][row][col]==='1')ctx.fillRect(x+col*2,y+row*3,2,3);x+=11;}};
      write(value.trophy,224,760,'rgb(170,170,230)'); write(value.rivalTrophy,952,532,'rgb(170,170,230)');
      // Match the production score locator's proportional fallback score row.
      write(value.score,360,700,'rgb(244,205,79)'); write(value.rival,952,700,'rgb(244,205,79)');
      return { data:canvas.toDataURL('image/png').split(',')[1], value };
    });
    return captures;
  }, fullDigits);
  return encodings.map((capture,index)=>({
    name:['IMG_0052_écran.png','IMG_2178_été.png','Guerre_équipe_3.png','Capture_4_élan.png','Résultat_final_5.png'][index],
    mimeType:'image/png', buffer:Buffer.from(capture.data,'base64'), truth:capture.value
  }));
}

test('WebKit permanent-corpus batch preserves encoding diagnostics through all five captures and JSON export', { skip: !enabled, timeout: 600000 }, async () => {
  const browser = await webkit.launch({ headless:true });
  const page = await browser.newPage({ acceptDownloads:true });
  const pageErrors=[]; page.on('pageerror',error=>pageErrors.push(error.message));
  const server=createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://127.0.0.1').pathname, base=path.resolve(root,'docs'), filePath=path.resolve(base,`.${pathname}`);
    if(!filePath.startsWith(base+path.sep)){res.writeHead(403).end();return;}
    try{const bytes=await readFile(filePath);res.writeHead(200,{'content-type':pathname.endsWith('.html')?'text/html':pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.json')?'application/json':'application/octet-stream'}).end(bytes);}
    catch{res.writeHead(404).end('Not found');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await page.addInitScript(()=>{
      window.__tmEncodingCalls=[]; window.__tmEncodingFailure=null; window.__tmForceInvalidAtob=false;
      window.__tmPreviewDecodeCount=0; window.__tmForceInvalidAfterPreviewCount=0;
      const describe=(fn,value,error)=>{
        const text=String(value), allowed=fn==='atob'?/^[A-Za-z0-9+/]*={0,2}$/:null;
        const invalid=[];
        for(let i=0;i<text.length&&invalid.length<12;i++){
          const code=text.charCodeAt(i);
          if((fn==='btoa'&&code>255)||(allowed&&!/[A-Za-z0-9+/=]/.test(text[i]))) invalid.push({index:i,code,character:text[i]});
        }
        const detail={function:fn,inputLength:text.length,invalidCharacters:invalid,prefix:text.slice(0,32),suffix:text.slice(-16),message:error.message,name:error.name,stack:error.stack,callSite:new Error().stack};
        window.__tmEncodingFailure=detail; window.__tmEncodingCalls.push(detail);
      };
      const originalBtoa=window.btoa.bind(window), originalAtob=window.atob.bind(window);
      window.btoa=(value)=>{try{return originalBtoa(value);}catch(error){describe('btoa',value,error);throw error;}};
      window.atob=(value)=>{const inPreview=new Error().stack.includes('renderPreviewCanvases');if(inPreview)window.__tmPreviewDecodeCount++;const fromPreview=window.__tmForceInvalidAtob&&inPreview&&window.__tmPreviewDecodeCount>window.__tmForceInvalidAfterPreviewCount;const input=fromPreview?(window.__tmForceInvalidAtob=false,'undefined'):value;try{return originalAtob(input);}catch(error){describe('atob',input,error);throw error;}};
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/war-results-vision.html`);
    const captures=await makePermanentCorpusCaptures(page);
    await page.locator('#captureInput').setInputFiles(captures.map(({name,mimeType,buffer})=>({name,mimeType,buffer})));
    await page.locator('.numeric-advanced-settings').evaluate(element => { element.open = true; });
    await page.locator('#numericFieldsTitle').evaluate(element => { element.closest('details').open = true; });
    assert.equal(await page.locator('[data-lab-field]:checked').count(),4,'all four numerical fields are selected');
    await page.locator('#templateMatchingPanel').evaluate(element => { element.open = true; });
    await page.locator('[data-tm-representation="native"]').check();
    await page.locator('[data-tm-representation="sheared"]').check();
    await page.locator('[data-tm-corpus="score"]').check();
    await page.locator('[data-tm-corpus="trophy"]').check();
    assert.equal(await page.locator('#templateMatchingExcludeCapture').isChecked(),true);
    assert.equal(await page.locator('#templateMatchingCompareFullCorpus').isChecked(),true);
    await page.getByRole('button',{name:'Comparer le Template Matching'}).click();
    await page.waitForFunction(()=>{
      const status=document.querySelector('#templateMatchingStatus');
      return status?.textContent.includes('Comparaison terminée')||status?.classList.contains('is-error');
    },null,{timeout:540000});
    await page.locator('#templateMatchingResults').evaluate(element => {
      for (let parent = element; parent; parent = parent.parentElement) {
        if (parent.tagName?.toLowerCase() === 'details') parent.open = true;
      }
    });
    const diagnostic=await page.evaluate(()=>({status:document.querySelector('#templateMatchingStatus')?.innerText,
      summary:document.querySelector('#templateMatchingSummary')?.innerText,
      fields:document.querySelectorAll('#templateMatchingResults details.tm-field').length,
      configs:document.querySelectorAll('#templateMatchingResults details.tm-config').length,
      previewCanvases:document.querySelectorAll('#templateMatchingResults canvas.tm-reference-preview').length,
      pendingPreviews:document.querySelectorAll('#templateMatchingResults canvas[data-preview-id]:not([data-preview-rendered]):not([data-preview-failed])').length,
      renderedPreviews:document.querySelectorAll('#templateMatchingResults canvas[data-preview-rendered]').length,
      fieldStates:[...document.querySelectorAll('#templateMatchingResults details.tm-field')].map(field=>({summary:field.querySelector('summary')?.innerText,configurationCount:field.querySelectorAll('details.tm-config').length,error:field.querySelector('.analysis-status')?.innerText||null})),
      copyEnabled:!document.querySelector('#copyTemplateMatchingJsonButton')?.disabled,
      exportEnabled:!document.querySelector('#exportTemplateMatchingJsonButton')?.disabled,
      encodingFailure:window.__tmEncodingFailure,encodingCalls:window.__tmEncodingCalls,pageErrors:window.__tmPageErrors||[]}));
    console.log(`TEMPLATE_MATCHING_ENCODING_DIAGNOSTIC ${JSON.stringify(diagnostic)}`);
    assert.match(diagnostic.status,/Comparaison terminée/,`batch result: ${JSON.stringify(diagnostic)}`);
    assert.equal(diagnostic.fields,20);
    assert.equal(diagnostic.configs,360);
    assert.ok(diagnostic.pendingPreviews>0,'previews remain deferred while their result details are collapsed');
    assert.equal(diagnostic.renderedPreviews,0,'collapsed diagnostic details hold no active preview canvas surfaces');
    assert.equal(diagnostic.copyEnabled,true);
    assert.equal(diagnostic.exportEnabled,true);
    assert.equal(diagnostic.encodingFailure,null,'normal permanent-corpus rendering has no btoa/atob failures');
    assert.deepEqual(diagnostic.encodingCalls,[]);
    for(let i=0;i<captures.length;i++){
      const rows=page.locator('#templateMatchingResults details.tm-field').filter({hasText:captures[i].name});
      assert.equal(await rows.count(),4,`${captures[i].name} has all four numeric fields`);
      for(let f=0;f<4;f++) {
        const row=rows.nth(f);
        if(!await row.evaluate(element=>element.open)) await row.locator('summary').first().click();
        await row.locator('[data-tm-truth]').fill([captures[i].truth.score,captures[i].truth.rival,captures[i].truth.trophy,captures[i].truth.rivalTrophy][f]);
      }
    }
    const downloadPromise=page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
    const download=await downloadPromise, filepath=await download.path(); assert.ok(filepath);
    const report=JSON.parse(await readFile(filepath,'utf8'));
    assert.equal(report.schemaVersion,2);
    assert.ok(Object.keys(report.previewAssets||{}).length>0);
    const firstGlyph=report.fields[0].configurations[0].glyphResults.find(glyph=>glyph.glyphPreview?.assetRef);
    assert.ok(firstGlyph?.glyphPreview.assetRef&&report.previewAssets[firstGlyph.glyphPreview.assetRef]);
    assert.equal(report.library.totalReferences,88,'the permanent 88-glyph corpus was loaded from the local HTTP server');
    assert.equal(report.libraryManifestSha256,'c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af');
    assert.equal(report.fields.length,20);
    assert.ok(report.fields.every(field=>field.configurations.length===18));
    assert.ok(report.fields.every(field=>field.ownershipDiagnostics?.schema==='msf-component-ownership-diagnostics'),
      'each imported field exports once-only ownership diagnostics from its source crop');
    assert.ok(report.fields.flatMap(field=>field.ownershipDiagnostics.components).every(component=>
      component.bounds&&Number.isInteger(component.foregroundPixelCount)&&Array.isArray(component.foregroundRuns)&&
      Array.isArray(component.candidates)&&['assigned','ambiguous-tie','incomplete-overlap','unassigned-no-overlap'].includes(component.outcome)),
      'component diagnostics include crop coordinates, exact foreground runs, candidate ownership scores, and outcome');
    assert.ok(report.fields.flatMap(field=>field.ownershipDiagnostics.components).some(component=>component.outcome==='assigned'));
    assert.deepEqual([...new Set(report.fields.flatMap(field=>field.configurations.map(c=>c.representation)))].sort(),['native','normalized','sheared']);
    assert.deepEqual([...new Set(report.fields.flatMap(field=>field.configurations.map(c=>c.corpus)))].sort(),['mixed','score','trophy']);
    assert.ok(report.fields.every(field=>field.configurations.every(c=>c.glyphResults.length===field.glyphCount)));

    // Keep one imported score field and fault a preview only after the user
    // opens its result details. Preview decoding must not invalidate recognition.
    await page.evaluate(()=>{window.__tmForceInvalidAtob=true;window.__tmForceInvalidAfterPreviewCount=1;window.__tmPreviewDecodeCount=0;});
    await page.locator('#templateMatchingResults').evaluate(element => { element.closest('details').open = true; });
    const scoreField=page.locator('#templateMatchingResults details.tm-field').first();
    if(!await scoreField.evaluate(element=>element.open)) await scoreField.locator('summary').first().click();
    const scoreConfig=scoreField.locator('details.tm-config').first();
    await scoreConfig.locator('summary').first().click();
    await page.waitForFunction(()=>window.__tmEncodingFailure!==null,null,{timeout:30000});
    assert.equal(await page.locator('#copyTemplateMatchingJsonButton').isEnabled(),true);
    assert.equal(await page.locator('#exportTemplateMatchingJsonButton').isEnabled(),true);
    const partialDownloadPromise=page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
    const partialDownload=await partialDownloadPromise, partialPath=await partialDownload.path(); assert.ok(partialPath);
    const partial=JSON.parse(await readFile(partialPath,'utf8'));
    assert.equal(partial.reportStatus,'complete');
    assert.equal(partial.analysisCompleted,true,'a preview-only error does not mark the recognition campaign incomplete');
    assert.ok(partial.fields.length>0&&partial.fields.every(field=>field.configurations.length===18),'diagnostics retain completed field configurations');
    assert.equal(partial.previewFailureCount,1);
    const failure=partial.diagnostics.find(item=>item.stage==='preview-decode');
    assert.equal(failure.stage,'preview-decode');
    assert.equal(failure.functionName,'decodeBase64 → atob');
    assert.ok(failure.capture&&failure.fileName&&failure.field&&failure.representation&&failure.corpus&&failure.exclusion);
    assert.equal(failure.data.type,'base64 string'); assert.ok(failure.data.length>0&&failure.data.width>0&&failure.data.height>0);
    assert.match(failure.error.message,/invalid characters/i);
    assert.match(failure.error.stack,/atob|decodeBase64/);
    const encodingFailure=await page.evaluate(()=>window.__tmEncodingFailure);
    assert.equal(encodingFailure.function,'atob'); assert.equal(encodingFailure.prefix,'undefined');
    assert.match(encodingFailure.callSite,/renderPreviewCanvases/);
    assert.ok(partial.fields.every(field=>field.ownershipDiagnostics?.components),
      'preview failure preserves component ownership diagnostics');
    assert.deepEqual(pageErrors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('WebKit targeted isolation export reconstructs two score fields from the permanent corpus', { skip: !enabled, timeout: 600000 }, async () => {
  const browser = await webkit.launch({ headless:true });
  const page = await browser.newPage({ acceptDownloads:true });
  const pageErrors=[]; page.on('pageerror',error=>pageErrors.push(error.message));
  const server=createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://127.0.0.1').pathname, base=path.resolve(root,'docs'), filePath=path.resolve(base,`.${pathname}`);
    if(!filePath.startsWith(base+path.sep)){res.writeHead(403).end();return;}
    try{const bytes=await readFile(filePath);res.writeHead(200,{'content-type':pathname.endsWith('.html')?'text/html':pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.json')?'application/json':'application/octet-stream'}).end(bytes);}
    catch{res.writeHead(404).end('Not found');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    await page.goto(`http://127.0.0.1:${server.address().port}/war-results-vision.html`);
    const capture=(await makePermanentCorpusCaptures(page))[3];
    await page.locator('#captureInput').setInputFiles({name:'Athéna-diagnostic-technique.png',mimeType:capture.mimeType,buffer:capture.buffer});
    await page.locator('.numeric-advanced-settings').evaluate(element => { element.open = true; });
    await page.locator('#numericFieldsTitle').evaluate(element => { element.closest('details').open = true; });
    await page.locator('[data-lab-field="localTrophies"]').uncheck();
    await page.locator('[data-lab-field="opponentTrophies"]').uncheck();
    assert.equal(await page.locator('[data-lab-field]:checked').count(),2);
    await page.locator('#templateMatchingPanel').evaluate(element => { element.open = true; });
    await page.locator('[data-tm-representation="native"]').check();
    await page.locator('[data-tm-representation="normalized"]').uncheck();
    await page.locator('[data-tm-representation="sheared"]').uncheck();
    await page.locator('[data-tm-corpus="score"]').check();
    await page.locator('[data-tm-corpus="trophy"]').uncheck();
    await page.locator('[data-tm-corpus="mixed"]').uncheck();
    await page.locator('[data-tm-mask-strategy="current"]').check();
    await page.locator('[data-tm-mask-strategy="green-otsu"]').check();
    await page.locator('[data-tm-mask-strategy="adaptive"]').check();
    await page.locator('[data-tm-mask-strategy="adaptive-quality"]').check();
    await page.locator('#templateMatchingCompareFullCorpus').uncheck();
    await page.locator('#templateMatchingOwnershipDiagnostics').check();
    assert.equal(await page.locator('#templateMatchingExcludeCapture').isChecked(),true);
    await page.evaluate(()=>{
      const library=window.WarResultsNumericLibrary, original=library.extractGlyphsFromBoundsWithStrategy;
      window.__ownershipParity=[];
      const signature=result=>JSON.stringify(result.glyphs.map(glyph=>({bounds:glyph.bounds,status:glyph.integrity?.status,reason:glyph.integrity?.reason,
        rgba:glyph.native?Array.from(glyph.native.rgba):null,mask:glyph.native?Array.from(glyph.native.mask):null,
        normalized:glyph.normalized?Array.from(glyph.normalized.rgba):null,sheared:glyph.sheared?Array.from(glyph.sheared.rgba):null})));
      library.extractGlyphsFromBoundsWithStrategy=function(image,category,bounds,reader,options={}){
        const baseline=original.call(this,image,category,bounds,reader,{...options,includeOwnershipDiagnostics:false});
        const measured=original.call(this,image,category,bounds,reader,{...options,includeOwnershipDiagnostics:true});
        window.__ownershipParity.push(signature(baseline)===signature(measured));
        return measured;
      };
    });
    await page.getByRole('button',{name:'Comparer le Template Matching'}).click();
    await page.waitForFunction(()=>document.querySelector('#templateMatchingStatus')?.textContent.includes('Comparaison terminée')||
      document.querySelector('#templateMatchingStatus')?.classList.contains('is-error'),null,{timeout:120000});
    assert.match(await page.locator('#templateMatchingStatus').innerText(),/Comparaison terminée/);
    const parity = await page.evaluate(()=>window.__ownershipParity);
    assert.equal(parity.length,8,'all four strategies are compared with and without diagnostics on both fields');
    assert.ok(parity.every(Boolean),'diagnostic instrumentation leaves score-field glyph masks and derived representations identical');
    assert.equal(await page.locator('#exportTemplateMatchingIsolationJsonButton').isEnabled(),true);
    assert.equal(await page.locator('#exportTemplateMatchingJsonButton').isEnabled(),true,'the existing full JSON export remains enabled');
    const downloadPromise=page.waitForEvent('download'); await page.locator('#exportTemplateMatchingIsolationJsonButton').click();
    const download=await downloadPromise, filepath=await download.path(); assert.ok(filepath);
    const bytes=await readFile(filepath); const report=JSON.parse(bytes.toString('utf8'));
    assert.equal(report.schema,'msf-template-matching-isolation-diagnostics');
    assert.equal(report.analysisCompleted,true);
    assert.equal(report.library.manifestSha256,'c60e6b69b85cd64429f68c07e34e19eeb346c1662f5849a2f5fd71d0866ec8af');
    assert.equal(report.fields.length,2,'the focused export contains only the two selected score fields');
    assert.deepEqual(report.fields.map(field=>field.field),['localScore','opponentScore']);
    for(const field of report.fields){
      assert.deepEqual(field.isolationComparisons.map(item=>item.requestedStrategy),['current','green-otsu','adaptive','adaptive-quality']);
      assert.ok(field.isolationComparisons.every(item=>Number.isFinite(item.elapsedMs)&&item.elapsedMs>=0));
      assert.equal(field.isolationComparisons[0].usedStrategy,'current');
      assert.equal(field.isolationComparisons[1].usedStrategy,'green-otsu');
      assert.ok(field.isolationComparisons[2].usedStrategy==='current'||field.isolationComparisons[2].usedStrategy==='adaptive-green-otsu');
      assert.ok(field.isolationComparisons[3].usedStrategy==='current'||field.isolationComparisons[3].usedStrategy==='adaptive-quality-green-otsu');
      assert.equal(field.isolationComparisons[3].strategyDiagnostics.version,'adaptive-mask-quality-v1');
      assert.ok(field.isolationComparisons[3].strategyDiagnostics.qualitative);
      const diagnostics=field.ownershipDiagnostics;
      assert.equal(diagnostics.sourceImageDimensions.width,1400);
      assert.equal(diagnostics.sourceImageDimensions.height,1900);
      assert.ok(diagnostics.sourceCropRect.width>0&&diagnostics.sourceCropRect.height>0);
      assert.equal(diagnostics.fieldRaster.pixelFormat,'RGBA8');
      assert.equal(diagnostics.fieldRaster.channelOrder,'RGBA');
      const raster=Buffer.from(diagnostics.fieldRaster.rgbaBase64,'base64');
      assert.equal(raster.length,diagnostics.fieldRaster.width*diagnostics.fieldRaster.height*4,'pre-mask RGBA reconstructs the exact crop raster');
      assert.equal(diagnostics.foregroundMask.width,diagnostics.fieldRaster.width);
      assert.equal(diagnostics.foregroundMask.height,diagnostics.fieldRaster.height);
      assert.equal(diagnostics.foregroundMask.encoding,'row-runs-y-x-length');
      assert.equal(diagnostics.positions.length,6);
      assert.ok(diagnostics.positions.every((position,index)=>position.position===index+1&&position.captureBounds&&position.clippedBounds));
      const mask=new Uint8Array(diagnostics.foregroundMask.width*diagnostics.foregroundMask.height);
      for(const [y,x,length] of diagnostics.foregroundMask.runs) for(let dx=0;dx<length;dx++){const at=y*diagnostics.foregroundMask.width+x+dx;assert.equal(mask[at],0,'component mask runs never overlap');mask[at]=1;}
      assert.equal(mask.reduce((sum,value)=>sum+value,0),diagnostics.foregroundMask.foregroundPixelCount);
      assert.equal(diagnostics.components.reduce((sum,component)=>sum+component.foregroundPixelCount,0),diagnostics.foregroundMask.foregroundPixelCount);
      assert.ok(diagnostics.components.every(component=>Array.isArray(component.candidates)&&component.bounds&&component.foregroundRuns));
      assert.ok(diagnostics.positions.some(position=>position.status==='isolated'||position.status==='review'||position.status==='ambiguous'||position.status==='empty'));
      const currentRuns=field.isolationComparisons[0].ownershipDiagnostics.foregroundRuns;
      const alternativeRuns=field.isolationComparisons[1].ownershipDiagnostics.foregroundRuns;
      assert.ok(Array.isArray(currentRuns)&&Array.isArray(alternativeRuns));
    }
    assert.ok(bytes.length<2_000_000,'focused two-field export stays compact and excludes the full recognition report');

    const fullDownloadPromise=page.waitForEvent('download'); await page.locator('#exportTemplateMatchingJsonButton').click();
    const fullDownload=await fullDownloadPromise, fullPath=await fullDownload.path(); assert.ok(fullPath);
    const full=JSON.parse(await readFile(fullPath,'utf8'));
    assert.equal(full.configurations.maskStrategies.length,4);
    assert.equal(full.configurations.adaptiveMaskQualityVersion,'adaptive-mask-quality-v1');
    assert.deepEqual(full.fields[0].configurations.map(config=>config.maskStrategy),['current','green-otsu','adaptive','adaptive-quality']);
    assert.deepEqual(full.fields[0].configurations.map(config=>config.requestedMaskStrategy),['current','green-otsu','adaptive','adaptive-quality']);
    assert.equal(full.fields[0].configurations[0].usedMaskStrategy,'current');
    assert.equal(full.fields[0].configurations[1].usedMaskStrategy,'green-otsu');

    const compactDownloadPromise=page.waitForEvent('download'); await page.locator('#exportTemplateMatchingSummaryJsonButton').click();
    const compactDownload=await compactDownloadPromise, compactPath=await compactDownload.path(); assert.ok(compactPath);
    const compact=JSON.parse(await readFile(compactPath,'utf8'));
    assert.deepEqual(compact.report.configurations.maskStrategies,['current','green-otsu','adaptive','adaptive-quality']);
    assert.deepEqual(compact.report.fields[0].configurations.map(config=>config.maskStrategy),['current','green-otsu','adaptive','adaptive-quality']);
    assert.ok(compact.report.fields[0].configurations.every(config=>config.glyphResults.every(glyph=>Array.isArray(glyph.classes))));
    assert.ok(!compact.report.fields.some(field=>field.ownershipDiagnostics||field.isolationComparisons?.some(item=>item.ownershipDiagnostics)),'compact export omits raw graphical data and attribution runs');
    assert.ok(compact.report.fields[0].isolationComparisons.some(item=>item.requestedStrategy==='adaptive-quality'&&item.strategyDiagnostics.qualitative),'compact export retains quality and strategy selection metrics');
    assert.ok(JSON.stringify(compact).length<1_000_000,'compact evaluation export stays below 1 MB while retaining rankings and provenance');
    assert.deepEqual(pageErrors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
