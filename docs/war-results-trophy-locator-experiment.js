/* Trophy ROI refinement for local MSF war-result images.
 * The normal analysis uses adaptive vertical recovery at 18%; the edge-safe
 * and icon-aware combinations are opt-in variants in the local comparator.
 * It uses proportional side search bands and color components only, never
 * alliance labels or expected values.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsTrophyLocatorExperiment = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULTS = Object.freeze({
    leftBand: [0.08, 0.46],
    rightBand: [0.54, 0.92],
    glyphCount: 4,
    paddingByGlyphHeight: 0.18,
    minimumPaddingPixels: 2,
    minBandWidth: 24,
    minBandHeight: 12
  });

  function clampRect(rect, width, height) {
    const x0 = Math.max(0, Math.min(width, Math.floor(rect.x)));
    const y0 = Math.max(0, Math.min(height, Math.floor(rect.y)));
    const x1 = Math.max(x0, Math.min(width, Math.ceil(rect.x + rect.width)));
    const y1 = Math.max(y0, Math.min(height, Math.ceil(rect.y + rect.height)));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  function proportionalBand(width, height, verticalRect, side, options = {}) {
    const cfg = { ...DEFAULTS, ...options };
    const fractions = side === "left" ? cfg.leftBand : side === "right" ? cfg.rightBand : null;
    if (!fractions || !Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return null;
    if (!verticalRect || ![verticalRect.x, verticalRect.y, verticalRect.width, verticalRect.height].every(Number.isFinite) || verticalRect.height <= 0) return null;
    const band = clampRect({
      x: width * fractions[0], y: verticalRect.y,
      width: width * (fractions[1] - fractions[0]), height: verticalRect.height
    }, width, height);
    return band.width >= cfg.minBandWidth && band.height >= cfg.minBandHeight ? band : null;
  }

  function cropImageData(source, rect) {
    const { width, height, data } = source || {};
    if (!width || !height || !data || data.length < width * height * 4) return null;
    const safe = clampRect(rect, width, height);
    if (!safe.width || !safe.height) return null;
    const out = new Uint8ClampedArray(safe.width * safe.height * 4);
    for (let y = 0; y < safe.height; y++) {
      const from = ((safe.y + y) * width + safe.x) * 4;
      out.set(data.subarray(from, from + safe.width * 4), y * safe.width * 4);
    }
    return { width: safe.width, height: safe.height, data: out, rect: safe };
  }

  function translateBoundsToSource(bounds, origin) {
    if (!Array.isArray(bounds) || !origin || !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return [];
    return bounds.filter((box) => box && [box.x, box.y, box.width, box.height].every(Number.isFinite))
      .map((box) => ({ x: origin.x + box.x, y: origin.y + box.y, width: box.width, height: box.height }));
  }

  function boundsFromSegments(segments, offsetX, offsetY, imageWidth, imageHeight, paddingRatio, minimumPaddingPixels = 2) {
    if (!Array.isArray(segments) || !segments.length) return null;
    const minX = Math.min(...segments.map((b) => b.x));
    const minY = Math.min(...segments.map((b) => b.y));
    const maxX = Math.max(...segments.map((b) => b.x + b.width));
    const maxY = Math.max(...segments.map((b) => b.y + b.height));
    const glyphHeight = segments.map((b) => b.height).sort((a, b) => a - b)[Math.floor(segments.length / 2)];
    const pad = Math.max(minimumPaddingPixels, Math.ceil(glyphHeight * paddingRatio));
    return clampRect({
      x: offsetX + minX - pad, y: offsetY + minY - pad,
      width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad
    }, imageWidth, imageHeight);
  }

  function locateBand(bandImageData, bandRect, imageWidth, imageHeight, reader, options = {}) {
    const cfg = { ...DEFAULTS, ...options };
    if (!reader || typeof reader.segment !== "function") return { rect: null, reason: "segmenter-unavailable" };
    if (!bandImageData?.width || !bandImageData?.height || !bandRect || !Number.isFinite(bandRect.x) || !Number.isFinite(bandRect.y)) return { rect: null, reason: "invalid-search-band" };
    const segmented = reader.segment(bandImageData, "trophy", cfg.glyphCount, { iconAware: cfg.iconAware === true });
    if (segmented.reason || segmented.bounds?.length !== cfg.glyphCount) {
      return { rect: null, bandRect, reason: segmented.reason || "glyph-count-mismatch", segmented };
    }
    const excludedLeadingComponents = segmented.excludedLeadingComponents || [];
    const iconRejection = {
      requested: cfg.iconAware === true,
      applied: cfg.iconAware === true && excludedLeadingComponents.length > 0,
      excludedComponentCount: cfg.iconAware === true ? excludedLeadingComponents.length : 0,
      reason: cfg.iconAware !== true ? "disabled" : excludedLeadingComponents.length ? "leading-component-penalty-selected-four-glyph-run" : "no-leading-component-excluded"
    };
    let rect = boundsFromSegments(segmented.bounds, bandRect.x, bandRect.y, imageWidth, imageHeight, cfg.paddingByGlyphHeight, cfg.minimumPaddingPixels);
    if (rect && cfg.iconAware === true && segmented.excludedLeadingComponents?.length) {
      const first = segmented.bounds[0], previous = segmented.excludedLeadingComponents.at(-1);
      const glyphHeight = segmented.bounds.map((box) => box.height).sort((a, b) => a - b)[Math.floor(segmented.bounds.length / 2)];
      const desiredPadding = Math.max(cfg.minimumPaddingPixels, Math.ceil(glyphHeight * cfg.paddingByGlyphHeight));
      const availableGap = Math.max(0, first.x - (previous.x + previous.width));
      const leftPadding = Math.min(desiredPadding, availableGap);
      const safeX = Math.max(0, Math.floor(bandRect.x + first.x - leftPadding));
      const originalRight = rect.x + rect.width;
      rect = { ...rect, x: safeX, width: Math.max(0, originalRight - safeX) };
    }
    if (!rect || rect.width <= 0 || rect.height <= 0) return { rect: null, bandRect, reason: "empty-refined-rect", segmented };
    return { rect, bandRect, method: "proportional-side-band+color-components", geometryConfidence: segmented.confidence ?? null, segmented, iconRejection, edgeWarning: segmented.warnings?.includes("glyph-touches-crop-edge") || false, reason: null };
  }

  // Search nearby vertical strips only when the original band contains too few
  // components. The strip height scales with the supplied row, while offsets are
  // relative to that row; this recovers layouts whose existing OCR rectangle is
  // vertically displaced without changing already-segmentable fields.
  function verticalSearchBands(width, height, verticalRect, side, options = {}) {
    const cfg = { ...DEFAULTS, ...options };
    if (!verticalRect || !Number.isFinite(verticalRect.y) || !Number.isFinite(verticalRect.height) || verticalRect.height <= 0) return [];
    const searchHeight = Math.min(height, Math.max(cfg.minBandHeight, Math.round(verticalRect.height * 0.8)));
    if (searchHeight < cfg.minBandHeight || height < searchHeight) return [];
    const bands = [], seen = new Set();
    for (const offset of [-1, -0.375, -0.5, -0.625, -0.75, -0.875, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
      const y = Math.max(0, Math.min(height - searchHeight, Math.round(verticalRect.y + offset * verticalRect.height)));
      if (seen.has(y)) continue;
      seen.add(y);
      const bandRect = proportionalBand(width, height, { ...verticalRect, y, height: searchHeight }, side, cfg);
      if (bandRect) bands.push({ bandRect, offset, searchHeight });
    }
    return bands;
  }

  /**
   * Use nearby proportional bands only after the primary segmentation finds too
   * few components. Edge-touching and ambiguous successful runs keep their
   * original result so a retry cannot silently replace a crop that already has
   * four glyph components.
   */
  function locateWithVerticalRecovery(readBandImageData, imageWidth, imageHeight, verticalRect, side, reader, options = {}) {
    if (typeof readBandImageData !== "function") return { rect: null, reason: "band-reader-unavailable", recovery: null };
    const bandRect = proportionalBand(imageWidth, imageHeight, verticalRect, side, options);
    if (!bandRect) return { rect: null, reason: "invalid-search-band", recovery: null };
    const primary = locateBand(readBandImageData(bandRect), bandRect, imageWidth, imageHeight, reader, options);
    const requestedPadding = Number(options.paddingByGlyphHeight ?? DEFAULTS.paddingByGlyphHeight);
    const edgeSafePadding = Number(options.edgeSafePaddingByGlyphHeight);
    const applyEdgeSafePadding = (located, selectedBand, priorRecovery = null) => {
      if (located.reason || !located.segmented?.warnings?.includes("glyph-touches-crop-edge") ||
          !Number.isFinite(edgeSafePadding) || edgeSafePadding <= requestedPadding) return located;
      const safe = locateBand(readBandImageData(selectedBand), selectedBand, imageWidth, imageHeight, reader, {
        ...options, paddingByGlyphHeight: edgeSafePadding
      });
      if (safe.reason) return located;
      const edgeSafe = { method: "edge-safe-padding", requestedPaddingByGlyphHeight: requestedPadding, appliedPaddingByGlyphHeight: edgeSafePadding };
      return {
        ...safe,
        recovery: priorRecovery || edgeSafe,
        edgeSafePadding: edgeSafe,
        recoveries: [...(priorRecovery ? [priorRecovery] : []), edgeSafe],
        appliedMarginPercent: edgeSafePadding * 100
      };
    };
    const primaryWithSafety = applyEdgeSafePadding(primary, bandRect);
    if (primary.reason !== "too-few-components") return { ...primaryWithSafety, recovery: primaryWithSafety.recovery || null };
    for (const candidate of verticalSearchBands(imageWidth, imageHeight, verticalRect, side, options)) {
      const recovered = locateBand(readBandImageData(candidate.bandRect), candidate.bandRect, imageWidth, imageHeight, reader, options);
      const vertical = { method: "proportional-vertical-search", offset: candidate.offset, initialReason: primary.reason };
      if (!recovered.reason && (!recovered.segmented?.warnings?.length || (Number.isFinite(edgeSafePadding) && edgeSafePadding > requestedPadding))) {
        const result = applyEdgeSafePadding(recovered, candidate.bandRect, vertical);
        if (!result.reason) return { ...result, recovery: result.recovery || vertical };
      }
    }
    return { ...primaryWithSafety, recovery: primaryWithSafety.recovery || null };
  }

  /**
   * Refine one trophy crop from the original-color full-image ImageData.
   * verticalRect is supplied by the existing layout localizer in original-image
   * coordinates. x is deliberately ignored: it is not a trustworthy anchor on
   * compact layouts. The segmenter, not a value label, determines glyph bounds.
   */
  function locate(imageData, side, verticalRect, reader, options = {}) {
    const { width, height } = imageData || {};
    const cfg = { ...DEFAULTS, ...options };
    if (!reader || typeof reader.segment !== "function") return { rect: null, reason: "segmenter-unavailable" };
    const bandRect = proportionalBand(width, height, verticalRect, side, cfg);
    if (!bandRect) return { rect: null, reason: "invalid-search-band" };
    const band = cropImageData(imageData, bandRect);
    const refined = locateBand(band, bandRect, width, height, reader, cfg);
    if (refined.reason) return refined;
    const { rect, segmented } = refined;
    const preview = cropImageData(imageData, rect);
    return {
      rect, bandRect, preview: preview && { width: preview.width, height: preview.height, data: preview.data },
      method: refined.method, geometryConfidence: refined.geometryConfidence, segmented, reason: null
    };
  }

  function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  /**
   * Recover glyph groups that were joined while the full screenshot was
   * downsampled for trophy localization. The total rectangle stays untouched;
   * this helper only separates a locator group when the original crop contains
   * exactly two distinct, full-height, row-aligned native components with
   * plausible glyph geometry and spacing. Any weaker evidence keeps the
   * original group and records why it was retained.
   */
  function refineGlyphGroupsFromNativeComponents(groups, nativeComponents, options = {}) {
    const sourceGroups = Array.isArray(groups) ? groups : [];
    const components = Array.isArray(nativeComponents) ? nativeComponents : [];
    const diagnostics = { method: "native-crop-component-geometry", groupCountBefore: sourceGroups.length,
      groupCountAfter: sourceGroups.length, nativeComponentCount: components.length, changed: false, groups: [] };
    if (!sourceGroups.length || !components.length) {
      diagnostics.reason = !components.length ? "native-components-unavailable" : "locator-groups-unavailable";
      return { groups: sourceGroups.map((group) => ({ ...group })), diagnostics };
    }
    const result = [];
    for (let groupIndex = 0; groupIndex < sourceGroups.length; groupIndex++) {
      const group = sourceGroups[groupIndex];
      const matches = components.map((component) => {
        const intersection = Math.max(0, Math.min(group.x + group.width, component.x + component.width) - Math.max(group.x, component.x)) *
          Math.max(0, Math.min(group.y + group.height, component.y + component.height) - Math.max(group.y, component.y));
        return { component, coverage: intersection / Math.max(1, component.width * component.height) };
      }).filter((item) => item.coverage >= Number(options.minimumComponentCoverage ?? .6))
        .map((item) => item.component).sort((a, b) => a.x + a.width / 2 - (b.x + b.width / 2));
      const entry = { groupIndex, originalBounds: { x: group.x, y: group.y, width: group.width, height: group.height },
        nativeComponentIds: matches.map((component) => component.id ?? null), nativeComponentBounds: matches.map(({ id, x, y, width, height, area }) =>
          ({ id: id ?? null, x, y, width, height, area: area ?? null })), separated: false, reason: null };
      if (matches.length !== 2) {
        entry.reason = matches.length > 2 ? "multiple-components-may-include-glyph-fragments" :
          matches.length === 1 ? "single-native-component-already-grouped" : "no-native-components-in-group";
        diagnostics.groups.push(entry); result.push({ ...group }); continue;
      }
      const [left, right] = matches;
      const refHeight = median(matches.map((item) => item.height));
      const topSpread = Math.abs(left.y - right.y), bottomSpread = Math.abs(left.y + left.height - right.y - right.height);
      const centerGap = (right.x + right.width / 2) - (left.x + left.width / 2);
      const boxOverlap = Math.max(0, Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x));
      const metrics = { referenceHeight: refHeight, leftHeightRatio: left.height / Math.max(1, refHeight),
        rightHeightRatio: right.height / Math.max(1, refHeight), topSpreadRatio: topSpread / Math.max(1, refHeight),
        baselineSpreadRatio: bottomSpread / Math.max(1, refHeight), centerGapRatio: centerGap / Math.max(1, refHeight),
        boundingBoxOverlapRatio: boxOverlap / Math.max(1, refHeight),
        leftAreaRatio: (left.area ?? 0) / Math.max(1, refHeight * refHeight),
        rightAreaRatio: (right.area ?? 0) / Math.max(1, refHeight * refHeight),
        leftWidthRatio: left.width / Math.max(1, refHeight), rightWidthRatio: right.width / Math.max(1, refHeight) };
      entry.metrics = metrics;
      const aligned = metrics.topSpreadRatio <= .16 && metrics.baselineSpreadRatio <= .16 &&
        Math.min(left.height, right.height) / Math.max(1, Math.max(left.height, right.height)) >= .78;
      const glyphLike = [left, right].every((component) => {
        const widthRatio = component.width / Math.max(1, component.height);
        const areaRatio = (component.area ?? 0) / Math.max(1, component.height * component.height);
        return widthRatio >= .18 && widthRatio <= 1.55 && areaRatio >= .12;
      });
      const distinctPositions = metrics.centerGapRatio >= .45 && metrics.centerGapRatio <= 1.55 && metrics.boundingBoxOverlapRatio <= .2;
      const neighboringCenters = [];
      if (groupIndex > 0) {
        const previous = sourceGroups[groupIndex - 1];
        neighboringCenters.push(left.x + left.width / 2 - (previous.x + previous.width / 2));
      }
      if (groupIndex + 1 < sourceGroups.length) {
        const next = sourceGroups[groupIndex + 1];
        neighboringCenters.push((next.x + next.width / 2) - (right.x + right.width / 2));
      }
      const positiveNeighborPitches = neighboringCenters.filter((pitch) => pitch > 0);
      const pitchReference = positiveNeighborPitches.length ? median(positiveNeighborPitches) : null;
      const spacingCoherent = pitchReference === null || (metrics.centerGapRatio * refHeight / pitchReference >= .55 &&
        metrics.centerGapRatio * refHeight / pitchReference <= 1.65);
      entry.metrics.neighborPitchReference = pitchReference;
      if (!aligned) entry.reason = "native-components-not-row-aligned";
      else if (!glyphLike) entry.reason = "native-component-fragment-geometry";
      else if (!distinctPositions) entry.reason = "native-components-not-clearly-distinct-glyphs";
      else if (!spacingCoherent) entry.reason = "native-component-spacing-inconsistent-with-neighbors";
      else {
        entry.separated = true;
        entry.reason = "two-full-height-native-components-form-coherent-glyph-positions";
        result.push(...matches.map((component) => ({ x: component.x, y: component.y, width: component.width,
          height: component.height, area: component.area, nativeComponentId: component.id ?? null })));
        diagnostics.changed = true;
      }
      diagnostics.groups.push(entry);
      if (!entry.separated) result.push({ ...group });
    }
    diagnostics.groupCountAfter = result.length;
    diagnostics.ambiguities = diagnostics.groups.filter((entry) => !entry.separated &&
      entry.nativeComponentBounds.length > 1).map(({ groupIndex, reason, nativeComponentIds }) => ({ groupIndex, reason, nativeComponentIds }));
    return { groups: result, diagnostics };
  }

  function locateTrophyTotalByIcon(imageData, side, options = {}) {
    const width = Number(imageData?.width) || 0, height = Number(imageData?.height) || 0;
    const rowHint = options.rowHint || options.coarseRect;
    const result = { rect: null, reason: null, method: "icon-anchored-total", dimensions: { width, height },
      coordinateSpace: "analysis-image-pixels", searchBand: null, icon: null, candidates: [], selectedCandidate: null };
    if (!imageData?.data || !["left", "right"].includes(side) || !rowHint ||
        ![rowHint.x, rowHint.y, rowHint.width, rowHint.height].every(Number.isFinite) || rowHint.height <= 0) {
      return { ...result, reason: "invalid-row-or-side" };
    }
    const numericLocator = globalThis.WarResultsNumericLocatorExperiment;
    if (typeof numericLocator?.findComponents !== "function") return { ...result, reason: "color-component-reader-unavailable" };
    const baseBand = proportionalBand(width, height, rowHint, side, options);
    const band = baseBand && clampRect({ x: baseBand.x, y: baseBand.y - rowHint.height * .45,
      width: baseBand.width, height: baseBand.height + rowHint.height * .9 }, width, height);
    if (!band) return { ...result, reason: "invalid-search-band" };
    result.searchBand = band;
    const components = numericLocator.findComponents(imageData, "trophy").components || [];
    const componentsInBand = components.filter((box) => box.x >= band.x && box.x + box.width <= band.x + band.width &&
      box.height >= Math.max(3, rowHint.height * .035) && box.height <= Math.min(height * .12, rowHint.height * .9) &&
      box.width <= box.height * 1.8 && Math.abs((box.y + box.height / 2) - (rowHint.y + rowHint.height / 2)) <= Math.max(rowHint.height * .72, box.height * 2));
    const rows = [];
    for (const box of [...componentsInBand].sort((a, b) => a.y + a.height - b.y - b.height || a.x - b.x)) {
      const baseline = box.y + box.height;
      let row = rows.find((item) => Math.abs(item.baseline - baseline) <= Math.max(item.height, box.height) * .48);
      if (!row) { row = { baseline, height: box.height, components: [] }; rows.push(row); }
      row.components.push(box);
      row.baseline = row.components.reduce((sum, item) => sum + item.y + item.height, 0) / row.components.length;
      row.height = median(row.components.map((item) => item.height));
    }
    const rowCandidates = rows.map((row) => {
      const height = median(row.components.map((box) => box.height));
      const glyphs = row.components.filter((box) => box.height >= height * .48 && box.height <= height * 1.18);
      const centerY = median(glyphs.map((box) => box.y + box.height / 2));
      const distance = Math.abs(centerY - (rowHint.y + rowHint.height / 2)) / Math.max(height, rowHint.height * .5);
      return { glyphs, height: median(glyphs.map((box) => box.height)), centerY, score: glyphs.length - distance * .35 };
    }).filter((row) => row.glyphs.length >= 2 && Number.isFinite(row.centerY)).sort((a, b) => b.score - a.score);
    const bestRow = rowCandidates[0];
    const rowGlyphs = bestRow?.glyphs || [];
    const rowCenter = bestRow?.centerY ?? (rowHint.y + rowHint.height / 2);
    const glyphHeight = bestRow?.height || 0;
    if (!glyphHeight) return { ...result, reason: "no-glyph-components-in-trophy-row", componentCount: components.length };

    const iconCandidates = components.filter((box) => {
      const ratio = box.width / Math.max(1, box.height), density = box.area / Math.max(1, box.width * box.height);
      const centerY = box.y + box.height / 2;
      return box.x >= band.x && box.x + box.width <= band.x + band.width &&
        ratio >= .88 && ratio <= 1.35 && density >= .24 && box.height >= glyphHeight * 1.35 &&
        box.height <= glyphHeight * 3.2 && Math.abs(centerY - rowCenter) <= Math.max(rowHint.height * .9, box.height * .38);
    }).map((box) => {
      const coarse = options.coarseRect;
      const gap = coarse ? coarse.x - (box.x + box.width) : 0;
      const verticalDistance = Math.abs((box.y + box.height / 2) - rowCenter) / Math.max(1, box.height);
      const coarseDistance = coarse ? Math.abs(gap) / Math.max(1, glyphHeight) : 0;
      return { box, score: 1 - verticalDistance * .45 - coarseDistance * .25 };
    }).sort((a, b) => b.score - a.score);
    const suppliedAnchor = options.iconAnchor && [options.iconAnchor.x, options.iconAnchor.y, options.iconAnchor.width, options.iconAnchor.height].every(Number.isFinite)
      ? options.iconAnchor : null;
    let icon = suppliedAnchor;
    if (!icon) {
      const first = iconCandidates[0], second = iconCandidates[1];
      if (!first) return { ...result, reason: "trophy-icon-not-found", componentCount: components.length, glyphComponentCount: rowGlyphs.length };
      if (second && first.score - second.score < .08) return { ...result, reason: "ambiguous-trophy-icons", componentCount: components.length,
        glyphComponentCount: rowGlyphs.length, iconCandidates: iconCandidates.slice(0, 6).map((item) => ({ ...item.box, score: item.score })) };
      icon = first.box;
    }
    result.icon = { ...icon, source: suppliedAnchor ? "selected-color-localizer-candidate" : "row-aligned-component-geometry" };

    const following = rowGlyphs.filter((box) => {
      const gap = box.x - (icon.x + icon.width), centerY = box.y + box.height / 2;
      return gap >= -glyphHeight * .08 && gap <= Math.max(icon.height * 3.2, glyphHeight * 4) &&
        Math.abs(centerY - (icon.y + icon.height / 2)) <= Math.max(glyphHeight * .55, icon.height * .24);
    }).sort((a, b) => a.x - b.x || a.y - b.y);
    if (!following.length) return { ...result, reason: "no-glyph-run-after-trophy-icon", componentCount: components.length,
      glyphComponentCount: rowGlyphs.length, candidates: [] };
    const gaps = following.slice(1).map((box, index) => box.x - (following[index].x + following[index].width));
    const typicalGap = median(gaps);
    const gapLimit = Math.max(2, glyphHeight * .16, typicalGap + glyphHeight * .1);
    const groups = [[]]; let boundaryGap = null, boundaryIndex = null;
    for (let index = 0; index < following.length; index++) {
      if (index && gaps[index - 1] > gapLimit) {
        if (boundaryGap === null) { boundaryGap = gaps[index - 1]; boundaryIndex = index; }
        groups.push([]);
      }
      groups.at(-1).push(following[index]);
    }
    const selected = groups[0];
    const measure = (group) => {
      const x0 = Math.min(...group.map((box) => box.x)), y0 = Math.min(...group.map((box) => box.y));
      const x1 = Math.max(...group.map((box) => box.x + box.width)), y1 = Math.max(...group.map((box) => box.y + box.height));
      const heights = group.map((box) => box.height), medianHeight = median(heights);
      const baselineSpread = Math.max(...group.map((box) => box.y + box.height)) - Math.min(...group.map((box) => box.y + box.height));
      const heightSpread = Math.max(...heights) - Math.min(...heights);
      const internalGaps = group.slice(1).map((box, index) => box.x - (group[index].x + group[index].width));
      const widthRatio = (x1 - x0) / Math.max(1, group.length * medianHeight);
      const spacingCoherence = internalGaps.length ? Math.max(...internalGaps) - Math.min(...internalGaps) : 0;
      return { rect: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, medianGlyphHeight: medianHeight,
        baselineSpread, heightSpread, widthRatio, spacingCoherence };
    };
    const coarse = options.coarseRect;
    const candidateGroups = groups.map((group, index) => {
      const metrics = measure(group), geometryValid = group.length > 0 && metrics.heightSpread <= metrics.medianGlyphHeight * .55 &&
        metrics.baselineSpread <= metrics.medianGlyphHeight * .55 && metrics.widthRatio >= .18 && metrics.widthRatio <= 1.65;
      const coarseOverlap = coarse ? Math.max(0, Math.min(metrics.rect.x + metrics.rect.width, coarse.x + coarse.width) - Math.max(metrics.rect.x, coarse.x)) /
        Math.max(1, Math.min(metrics.rect.width, coarse.width)) : null;
      const isSelected = index === 0 && geometryValid && (coarseOverlap === null || coarseOverlap >= .5);
      return { ...metrics, componentCount: group.length, groupIndex: index, role: index === 0 ? "icon-adjacent-total-candidate" : "following-numeric-or-bracket-group",
        boundaryBefore: index ? gaps.slice(0, index).at(-1) : null, boundaryGap, boundaryIndex, gapLimit, typicalGap, coarseOverlap, selected: isSelected,
        reason: !geometryValid ? "inconsistent-glyph-row" : coarseOverlap !== null && coarseOverlap < .5 ? "does-not-overlap-coarse-pixel-candidate" :
          index > 0 ? "separated-from-icon-adjacent-group-by-structural-gap" : boundaryIndex !== null ? "icon-adjacent-group-before-next-structural-gap" : "icon-adjacent-group-no-following-separator",
        components: group.map(({ x, y, width: boxWidth, height: boxHeight, area }) => ({ x, y, width: boxWidth, height: boxHeight, area })) };
    });
    const candidate = candidateGroups[0];
    result.candidates = candidateGroups;
    if (!candidate.selected) return { ...result, reason: candidate.reason, componentCount: components.length, glyphComponentCount: rowGlyphs.length };
    const padding = Math.max(Number(options.minimumPaddingPixels ?? 2), Math.ceil(candidate.medianGlyphHeight * Number(options.paddingByGlyphHeight ?? .18)));
    const located = clampRect({ x: candidate.rect.x - padding, y: candidate.rect.y - padding,
      width: candidate.rect.width + padding * 2, height: candidate.rect.height + padding * 2 }, width, height);
    result.rect = located;
    result.selectedCandidate = candidate;
    result.componentCount = components.length;
    result.glyphComponentCount = rowGlyphs.length;
    result.segmentation = { componentCount: candidate.componentCount, bounds: selected.map(({ x, y, width: boxWidth, height: boxHeight, area }) =>
      ({ x, y, width: boxWidth, height: boxHeight, area })) };
    result.reason = null;
    return result;
  }

  return { version: "0.8.0-experimental-native-glyph-groups", defaults: DEFAULTS, proportionalBand, cropImageData, translateBoundsToSource, locateBand,
    verticalSearchBands, locateWithVerticalRecovery, locate, locateTrophyTotalByIcon, refineGlyphGroupsFromNativeComponents };
});

