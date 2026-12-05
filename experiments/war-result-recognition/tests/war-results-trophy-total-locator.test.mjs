import assert from 'node:assert/strict';
import { test } from 'node:test';
await import('../../../docs/war-results-numeric-locator-experiment.js');
await import('../../../docs/war-results-trophy-locator-experiment.js');
const numericLocator = globalThis.WarResultsNumericLocatorExperiment;
const trophyLocator = globalThis.WarResultsTrophyLocatorExperiment;

globalThis.WarResultsNumericLocatorExperiment = numericLocator;

function fixture({ scale = 1, total = '2811', variation = '69', sign = '-', icon = true } = {}) {
  const width = 1400 * scale, height = 600 * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) { const p = i * 4; data[p] = 15; data[p + 1] = 18; data[p + 2] = 28; data[p + 3] = 255; }
  const paint = (x, y, w, h, color = [174, 174, 230]) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const p = (yy * width + xx) * 4; data[p] = color[0]; data[p + 1] = color[1]; data[p + 2] = color[2]; data[p + 3] = 255;
    }
  };
  const s = scale, rowY = 250 * s, glyphH = 28 * s, glyphW = 14 * s, gap = 4 * s;
  const digitRows = {
    0: ['11111','10001','10001','10001','10001','10001','11111'], 1: ['00100','01100','00100','00100','00100','00100','01110'],
    2: ['11110','00001','00001','01110','10000','10000','11111'], 3: ['11110','00001','00001','01110','00001','00001','11110'],
    4: ['10010','10010','10010','11111','00010','00010','00010'], 5: ['11111','10000','10000','11110','00001','00001','11110'],
    6: ['01111','10000','10000','11110','10001','10001','01110'], 7: ['11111','00001','00010','00100','01000','01000','01000'],
    8: ['01110','10001','10001','01110','10001','10001','01110'], 9: ['01110','10001','10001','01111','00001','00001','11110']
  };
  let x = 910 * s;
  if (icon) paint(x - 48 * s, rowY - 5 * s, 38 * s, 38 * s, [175, 175, 235]);
  const totalStart = x;
  for (const digit of total) {
    const rows = digitRows[digit], cellW = Math.floor(glyphW / 5), cellH = Math.floor(glyphH / 7);
    for (let y = 0; y < rows.length; y++) for (let col = 0; col < rows[y].length; col++)
      if (rows[y][col] === '1') paint(x + col * cellW, rowY + y * cellH, cellW, cellH);
    x += glyphW + gap;
  }
  const totalEnd = x - gap;
  // Brackets and +/- sign can have the same hue as the total; structural gap must separate them.
  x += 7 * s;
  const variationStart = x;
  paint(x, rowY - 2 * s, 2 * s, glyphH + 4 * s); x += 6 * s;
  if (sign === '+') { paint(x, rowY + 12 * s, 7 * s, 2 * s); paint(x + 2 * s, rowY + 9 * s, 2 * s, 8 * s); }
  else paint(x + 2 * s, rowY + 12 * s, 7 * s, 2 * s);
  x += 12 * s;
  for (let i = 0; i < variation.length; i++) {
    paint(x, rowY + 3 * s, 9 * s, glyphH - 6 * s);
    x += 16 * s;
  }
  paint(x, rowY - 2 * s, 2 * s, glyphH + 4 * s);
  const rowHint = { x: totalStart - 4 * s, y: rowY - 3 * s, width: totalEnd - totalStart + 8 * s, height: glyphH + 6 * s };
  return { image: { width, height, data }, rowHint, expected: { x: totalStart, xEnd: totalEnd, variationStart },
    iconAnchor: { x: 862 * s, y: 245 * s, width: 38 * s, height: 38 * s } };
}

test('icon-anchored total selects the first numeric group and rejects same-color variation brackets', () => {
  for (const sign of ['+', '-']) for (const variation of ['69', '105']) for (const scale of [1, 1.5]) {
    const item = fixture({ sign, variation, scale });
    const result = trophyLocator.locateTrophyTotalByIcon(item.image, 'right', { rowHint: item.rowHint, coarseRect: item.rowHint, iconAnchor: item.iconAnchor });
    assert.equal(result.reason, null, `${sign}${variation} at ${scale}x: ${result.reason}`);
    assert.equal(result.segmentation.bounds.length, 4);
    assert.ok(result.rect.x <= item.expected.x, 'crop retains the first total digit');
    assert.ok(result.rect.x + result.rect.width >= item.expected.xEnd, 'crop retains the last total digit');
    assert.ok(result.rect.x + result.rect.width < item.expected.variationStart, 'crop excludes brackets and the variation');
    assert.equal(result.icon.source, 'selected-color-localizer-candidate');
  }
});

test('icon-anchored total accepts variable total lengths without assuming four digits', () => {
  for (const total of ['731', '123456']) {
    const item = fixture({ total });
    const result = trophyLocator.locateTrophyTotalByIcon(item.image, 'right', { rowHint: item.rowHint, coarseRect: item.rowHint });
    assert.equal(result.reason, null, `${total}: ${result.reason}`);
    assert.equal(result.segmentation.bounds.length, total.length);
  }
});

test('icon geometry can anchor automatically at the reference scale', () => {
  const item = fixture();
  const result = trophyLocator.locateTrophyTotalByIcon(item.image, 'right', { rowHint: item.rowHint, coarseRect: item.rowHint });
  assert.equal(result.reason, null);
  assert.equal(result.icon.source, 'row-aligned-component-geometry');
});

test('a broad proportional row hint is narrowed from image components before character-height checks', () => {
  const item = fixture(), rowHint = { ...item.rowHint, y: 120, height: 260 };
  const result = trophyLocator.locateTrophyTotalByIcon(item.image, 'right', { rowHint, iconAnchor: item.iconAnchor });
  assert.equal(result.reason, null);
  assert.equal(result.segmentation.bounds.length, 4);
  assert.ok(result.rect.x + result.rect.width < item.expected.variationStart);
});

test('missing trophy icon abstains rather than choosing an unanchored numeric group', () => {
  const item = fixture({ icon: false });
  const result = trophyLocator.locateTrophyTotalByIcon(item.image, 'right', { rowHint: item.rowHint, coarseRect: item.rowHint });
  assert.equal(result.rect, null);
  assert.equal(result.reason, 'trophy-icon-not-found');
});

test('reference locator API and defaults remain unchanged', () => {
  assert.equal(trophyLocator.version, '0.7.0-experimental');
  assert.equal(trophyLocator.defaults.glyphCount, 4);
  assert.equal(typeof trophyLocator.locateWithVerticalRecovery, 'function');
});
