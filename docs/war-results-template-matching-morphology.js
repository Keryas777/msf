/* Optional morphology diagnostics for the experimental Template Matching lab. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsTemplateMatchingMorphology = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const VERSION = "1.5.0-experimental";
  const DECISION_LIMITS = Object.freeze({ minimumMargin: .4, maximumDistance: .4 });
  const cache = new WeakMap();

  function bytes(value) {
    if (typeof value !== "string") return value;
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(value, "base64"));
    const raw = atob(value), out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function normalize(mask, width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || mask.length !== width * height)
      throw new TypeError("Masque morphologique invalide.");
    const rgba = new Uint8Array(mask.length * 4), binary = new Uint8Array(mask.length);
    for (let i = 0; i < mask.length; i++) if (mask[i]) { rgba[i * 4 + 3] = 255; binary[i] = 1; }
    const library = globalThis.WarResultsNumericLibrary;
    if (library?.normalizeGlyph) {
      const fitted = library.normalizeGlyph({ width, height, rgba, mask: binary });
      return { width: fitted.width, height: fitted.height,
        mask: Uint8Array.from({ length: fitted.width * fitted.height }, (_, i) => fitted.rgba[i * 4 + 3] ? 1 : 0) };
    }
    // Node unit tests can exercise descriptors without loading the DOM library.
    return { width, height, mask: binary };
  }
  function components(mask, width, height, foreground, connectivity) {
    const visited = new Uint8Array(mask.length), dirs = connectivity === 8
      ? [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([x, y]) => x || y)
      : [[0, -1], [1, 0], [0, 1], [-1, 0]], result = [];
    for (let start = 0; start < mask.length; start++) {
      if (visited[start] || Boolean(mask[start]) !== foreground) continue;
      const stack = [start]; visited[start] = 1;
      let area = 0, sx = 0, sy = 0, minX = width, minY = height, maxX = -1, maxY = -1, edge = false;
      while (stack.length) {
        const index = stack.pop(), x = index % width, y = Math.floor(index / width); area++; sx += x; sy += y;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        if (!x || x === width - 1 || !y || y === height - 1) edge = true;
        for (const [dx, dy] of dirs) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
          const next = yy * width + xx;
          if (!visited[next] && Boolean(mask[next]) === foreground) { visited[next] = 1; stack.push(next); }
        }
      }
      result.push({ area, cx: sx / area, cy: sy / area, x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, edge });
    }
    return result;
  }
  function profile(mask, width, height, count, axis, ink) {
    const values = [];
    for (let bin = 0; bin < count; bin++) {
      const total = axis === "row" ? height : width, from = Math.floor(bin * total / count), to = Math.floor((bin + 1) * total / count);
      let occupied = 0;
      for (let p = from; p < to; p++) for (let q = 0; q < (axis === "row" ? width : height); q++)
        occupied += mask[axis === "row" ? p * width + q : q * width + p];
      values.push(occupied / Math.max(1, ink));
    }
    return values;
  }
  function describe(input) {
    const width = input.width, height = input.height, source = bytes(input.mask);
    const normalized = normalize(source, width, height), mask = normalized.mask, w = normalized.width, h = normalized.height;
    const ink = mask.reduce((sum, bit) => sum + bit, 0);
    if (!ink) throw new TypeError("Le masque morphologique est vide.");
    const holes4 = components(mask, w, h, false, 4).filter((part) => !part.edge).sort((a, b) => a.cy - b.cy);
    const holes8 = components(mask, w, h, false, 8).filter((part) => !part.edge).sort((a, b) => a.cy - b.cy);
    const holeArea = holes4.reduce((sum, part) => sum + part.area, 0), first = holes4[0], second = holes4[1];
    const topology = [holes4.length, holes8.length, holeArea / (w * h), holeArea / Math.max(1, ink + holeArea),
      first ? first.cy / h : 0, second ? second.cy / h : 0, first ? first.area / (w * h) : 0,
      second ? second.area / (w * h) : 0, first ? first.cx / w : 0, second ? second.cx / w : 0];
    const rows = profile(mask, w, h, 8, "row", ink), columns = profile(mask, w, h, 6, "column", ink);
    const negative = new Array(16).fill(0);
    for (const part of holes4) for (let y = part.y; y < part.y + part.height; y++) for (let x = part.x; x < part.x + part.width; x++)
      if (!mask[y * w + x]) negative[Math.min(3, Math.floor(y * 4 / h)) * 4 + Math.min(3, Math.floor(x * 4 / w))]++;
    for (let i = 0; i < negative.length; i++) negative[i] /= Math.max(1, holeArea);
    const density = ink / (w * h), lowerInk = mask.reduce((sum, bit, i) => sum + (bit && Math.floor(i / w) >= h * .6 ? 1 : 0), 0) / ink;
    return { topology, negative, projections: [...rows, ...columns, lowerInk, density],
      combined: [...topology, ...negative, ...rows, ...columns, lowerInk, density],
      measurements: { normalizedWidth: w, normalizedHeight: h, foregroundPixels: ink, density, lowerInk,
        enclosedBackground4Connected: holes4.map((part) => ({ area: part.area, centerX: part.cx / w, centerY: part.cy / h,
          width: part.width / w, height: part.height / h })), enclosedBackground8ConnectedCount: holes8.length } };
  }
  function prepareReferences(references) {
    if (!Array.isArray(references)) throw new TypeError("Références morphologiques invalides.");
    return references.map((reference) => {
      if (reference && cache.has(reference)) return cache.get(reference);
      const descriptor = { id: reference.id, digit: String(reference.digit), captureId: reference.source?.captureId,
        fieldType: reference.source?.fieldType, features: describe({ ...reference.native,
          mask: reference.native?.mask || reference.native?.rgba }) };
      if (reference && typeof reference === "object") cache.set(reference, descriptor);
      return descriptor;
    });
  }
  function rank(glyph, preparedReferences, options = {}) {
    const excluded = new Set(options.excludeCaptureIds || []), category = options.category || "mixed";
    const references = preparedReferences.filter((ref) => !excluded.has(ref.captureId) &&
      (category === "mixed" || ref.fieldType === category));
    if (!references.length) return { best: null, second: null, classes: [], referenceCount: 0, excludedCaptureIds: [...excluded] };
    const started = (typeof performance !== "undefined" ? performance.now() : Date.now());
    const query = options.descriptor || describe(glyph), values = query.combined, mean = values.map((_, i) => references.reduce((s, ref) => s + ref.features.combined[i], 0) / references.length);
    const spread = values.map((_, i) => Math.max(.02, Math.sqrt(references.reduce((s, ref) => s + (ref.features.combined[i] - mean[i]) ** 2, 0) / references.length)));
    const perReference = references.map((ref) => ({ ref, distance: Math.sqrt(values.reduce((sum, value, i) => sum + ((value - ref.features.combined[i]) / spread[i]) ** 2, 0) / values.length) }));
    const classes = [...new Set(references.map((ref) => ref.digit))].map((digit) => {
      const nearest = perReference.filter((sample) => sample.ref.digit === digit).sort((a, b) => a.distance - b.distance).slice(0, 3);
      return { digit, distance: nearest.reduce((sum, sample) => sum + sample.distance, 0) / nearest.length,
        references: nearest.map((sample) => ({ id: sample.ref.id, captureId: sample.ref.captureId, fieldType: sample.ref.fieldType, distance: sample.distance })) };
    }).sort((a, b) => a.distance - b.distance);
    return { version: VERSION, method: "combined-z-standardized-top-three-mean-euclidean", scoreMeaning: "morphological distance; lower is closer; not a probability",
      best: classes[0] || null, second: classes[1] || null, margin: classes[1] && classes[0] ? classes[1].distance - classes[0].distance : null,
      classes, measurements: query.measurements, descriptors: { topology: query.topology, negativeSpaceGrid4x4: query.negative,
        inkProjectionRows8Columns6: query.projections }, referenceCount: references.length, excludedCaptureIds: [...excluded],
      elapsedMs: (typeof performance !== "undefined" ? performance.now() : Date.now()) - started };
  }
  function decide(morphology, visual, threshold, limits = DECISION_LIMITS) {
    const visualGap = Number(visual?.gap), visualBest = visual?.best?.digit ?? null, visualSecond = visual?.second?.digit ?? null;
    const base = { requestedStrategy: "template-matching+morphology-v1.5-experimental", visualDigit: visualBest,
      proposedDigit: visualGap >= threshold ? visualBest : null, reason: null, intervened: false, visualGapThreshold: threshold };
    if (visualGap > 0 && visualGap >= threshold) return { ...base, reason: "visual-separation-sufficient" };
    if (visualGap <= 0) return { ...base, proposedDigit: null, reason: "visual-tie-remains-unresolved" };
    if (!morphology?.best || !morphology?.second) return { ...base, reason: "morphology-insufficient-reference-classes" };
    if (![visualBest, visualSecond].includes(morphology.best.digit)) return { ...base, reason: "morphology-winner-outside-visual-top-two" };
    if (morphology.margin < limits.minimumMargin) return { ...base, reason: "morphology-margin-insufficient" };
    if (morphology.best.distance > limits.maximumDistance) return { ...base, reason: "morphology-distance-too-high" };
    return { ...base, proposedDigit: morphology.best.digit, reason: "morphology-resolves-ambiguous-visual-pair", intervened: true };
  }
  function applyThreshold(glyph, threshold, limits = DECISION_LIMITS) {
    if (!glyph?.morphology?.rank) return null;
    const decision = decide(glyph.morphology.rank, glyph.visualRank || glyph, threshold, limits);
    glyph.morphology.finalDecision = decision;
    return decision;
  }
  return { version: VERSION, DECISION_LIMITS, describe, prepareReferences, rank, decide, applyThreshold };
});
