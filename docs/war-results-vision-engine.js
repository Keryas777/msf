/* Browser-only adapter around the existing WarResultRecognition core. */
(() => {
  "use strict";
  const CORE = window.WarResultRecognition;
  const TROPHY_LOCATOR = window.WarResultsTrophyLocatorExperiment;
  const DIGIT_READER = window.WarResultsDigitReader;
  const OCR_EXPERIMENT = window.WarResultsOcrExperiment;
  const NUMERIC_LOCATOR = window.WarResultsNumericLocatorExperiment;
  const SCORE_LOCATOR = window.WarResultsScoreLocatorExperiment;
  const SCORE_LOCATOR_V020 = window.WarResultsScoreLocatorV020Experiment;
  const IDENTITY_ENGINE = window.WarResultsIdentityEngine;
  const RESULT_ENGINE = window.WarResultsResultEngine;
  const VERSION = "6.3-score-localization-lab";
  let workerPromise = null;
  let worker = null;
  let activeProgress = () => {};

  function loadScript() {
    if (window.Tesseract) return Promise.resolve();
    if (workerPromise) return workerPromise;
    workerPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = window.WarResultsOcrAssets?.scriptPath ||
        "https://cdn.jsdelivr.net/npm/tesseract.js@v5.0.0/dist/tesseract.min.js";
      script.onload = resolve;
      script.onerror = () => { workerPromise = null; reject(new Error("Chargement Tesseract impossible. Vérifie la connexion et réessaie.")); };
      document.head.appendChild(script);
    });
    return workerPromise;
  }

  function readableWorkerStatus(value) {
    const raw = String(value || "");
    const normalized = raw.toLowerCase();
    if (normalized.includes("loading tesseract core")) return "Chargement de Tesseract Core (ressources WASM)…";
    if (normalized.includes("initializing tesseract")) return "Initialisation du moteur Tesseract…";
    if (normalized.includes("loading language traineddata")) return "Chargement du modèle OCR anglais…";
    if (normalized.includes("initializing api")) return "Initialisation de l’API OCR locale…";
    if (normalized.includes("recognizing text")) return "Reconnaissance du texte…";
    return raw ? `Ressource OCR : ${raw}` : "Chargement des ressources OCR locales…";
  }

  async function getWorker() {
    if (worker) return worker;
    activeProgress({ status: "Chargement du script Tesseract.js…", progress: .03 });
    await loadScript();
    activeProgress({ status: "Démarrage du Worker; chargement WASM et du modèle OCR…", progress: .06 });
    try {
      const localAssets = window.WarResultsOcrAssets;
      worker = await window.Tesseract.createWorker("eng", 1, {
        logger: (message) => activeProgress({ status: readableWorkerStatus(message.status), progress: message.progress }),
        workerPath: localAssets?.workerPath || "https://cdn.jsdelivr.net/npm/tesseract.js@v5.0.0/dist/worker.min.js",
        corePath: localAssets?.corePath || "https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.0.0",
        langPath: localAssets?.langPath || "https://tessdata.projectnaptha.com/4.0.0",
        ...(localAssets ? {workerBlobURL:false} : {}),
        cacheMethod: localAssets ? "none" : "write", gzip: true
      });
    } catch (error) {
      worker = null;
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Échec du Worker ou du chargement WASM/modèle OCR : ${detail}`);
    }
    activeProgress({ status: "Worker OCR prêt.", progress: .09 });
    return worker;
  }

  function decode(file) {
    if (typeof createImageBitmap === "function") return createImageBitmap(file);
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(file);
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Cette image ne peut pas être décodée dans ce navigateur.")); };
      image.src = url;
    });
  }

  function makeCanvas(source, maxPixels = 10000000) {
    const scale = Math.min(1, Math.sqrt(maxPixels / (source.width * source.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas indisponible dans ce navigateur.");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { canvas, scale };
  }

  function crop(source, rect, scale = 3, grayscale = false) {
    if (!rect || rect.width < 1 || rect.height < 1) return null;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(4096, Math.round(rect.width * scale));
    canvas.height = Math.min(1024, Math.round(rect.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: grayscale });
    if (!ctx) { canvas.width = canvas.height = 1; throw new Error("Contexte canvas indisponible pour la découpe graphique."); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
    if (grayscale) {
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < image.data.length; i += 4) {
        const gray = .299 * image.data[i] + .587 * image.data[i + 1] + .114 * image.data[i + 2];
        image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.max(0, Math.min(255, Math.round((gray - 127.5) * 1.7 + 127.5)));
      }
      ctx.putImageData(image, 0, 0);
    }
    return canvas;
  }

  function parse(result, scale) {
    return CORE.parseTsv(result?.data?.tsv || "", { x: 0, y: 0 }, scale);
  }

  function numericRead(text) {
    const digits = String(text || "").replace(/\D/g, "");
    return digits.length === 4 || digits.length === 6 ? digits : "";
  }

  const FIELD_SIDES = { localAlliance: "text", opponentAlliance: "text", localScore: "numeric", opponentScore: "numeric", localTrophies: "numeric", opponentTrophies: "numeric", result: "result" };
  function arbitrateZoneNumeric(primary, secondary) {
    if (primary?.alternatives?.length) return { value: "", confidence: null, source: "multiple-reads-disagree", uncertain: true, alternatives: [...new Set([...primary.alternatives, ...(secondary?.value ? [secondary.value] : [])])] };
    return CORE.arbitrateNumeric(primary, secondary);
  }
  function normalizeRect(rect, width, height) {
    if (!rect) return null;
    const x = Math.max(0, Math.min(width - 1, Math.floor(Number(rect.x) || 0)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(Number(rect.y) || 0)));
    const right = Math.max(x + 1, Math.min(width, Math.ceil((Number(rect.x) || 0) + (Number(rect.width) || 0))));
    const bottom = Math.max(y + 1, Math.min(height, Math.ceil((Number(rect.y) || 0) + (Number(rect.height) || 0))));
    return { x, y, width: right - x, height: bottom - y };
  }

  async function analyze(file, onProgress = () => {}, zoneOverrides = {}) {
    if (!CORE) throw new Error("Le module de reconnaissance partagé n’est pas chargé.");
    if (!IDENTITY_ENGINE || !RESULT_ENGINE) throw new Error("Les moteurs spécialisés Identité et Résultat ne sont pas chargés.");
    activeProgress = onProgress;
    activeProgress({ status: "Ouverture et préparation de l’image…", progress: .01 });
    const totalStart = performance.now();
    const heapBefore = performance.memory?.usedJSHeapSize ?? null;
    const source = await decode(file);
    let canvas, scale;
    try {
      const prepared = makeCanvas(source);
      canvas = prepared.canvas; scale = prepared.scale;
    } catch (error) {
      source.close?.();
      throw error;
    }
    const dimensions = { width: source.width, height: source.height };
    const engineStart = performance.now();
    let engine;
    try { engine = await getWorker(); }
    catch (error) { source.close?.(); canvas.width = canvas.height = 1; throw error; }
    const workerLoadMs = Math.round(performance.now() - engineStart);
    const calls = [];
    const run = async (name, image, psm, whitelist = "") => {
      await engine.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: "1", tessedit_char_whitelist: whitelist });
      const t0 = performance.now();
      const output = await engine.recognize(image);
      calls.push({ method: name, ms: Math.round(performance.now() - t0), confidence: output.data?.confidence ?? null });
      return output;
    };
    try {
      onProgress({ status: "Lecture générale", progress: .1 });
      onProgress({ status: "Première lecture OCR (PSM 6)…", progress: .12 });
      const full = await run("full-psm6", canvas, 6);
      onProgress({ status: "Lecture des éléments isolés", progress: .48 });
      onProgress({ status: "Seconde lecture OCR (PSM 11)…", progress: .42 });
      const sparse = await run("sparse-psm11", canvas, 11);
      const fullWords = parse(full, scale), sparseWords = parse(sparse, scale);
      const first = CORE.extract(fullWords, source.width, source.height, { colorResult: null });
      const second = CORE.extract(sparseWords, source.width, source.height, { colorResult: null });
      const fields = { ...first.fields };
      for (const key of ["localScore", "opponentScore", "localTrophies", "opponentTrophies"]) fields[key] = CORE.arbitrateNumeric(first.fields[key], second.fields[key]);
      const zoneInfo = CORE.locateZones(sparseWords, source.width, source.height);
      zoneInfo.method = zoneInfo.zones.method;
      zoneInfo.layout = zoneInfo.zones.layout;
      const manuallyCorrected = new Set();
      for (const [key, rect] of Object.entries(zoneOverrides || {})) if (FIELD_SIDES[key] && rect) {
        zoneInfo.zones[key === "result" ? "resultBand" : key] = normalizeRect(rect, source.width, source.height);
        manuallyCorrected.add(key);
      }

      // The confirmed Safari configuration (adaptive + vertical recovery, 18%)
      // is the normal trophy geometry. Manual rectangles retain priority; if
      // segmentation cannot identify four clean glyphs, keep the existing zone.
      const trophyGeometry = {};
      if (TROPHY_LOCATOR && DIGIT_READER) {
        for (const [key, side] of [["localTrophies", "left"], ["opponentTrophies", "right"]]) {
          if (manuallyCorrected.has(key)) {
            trophyGeometry[key] = { method: "manual-override", marginPercent: 18, fallback: false };
            continue;
          }
          const originalRect = normalizeRect(zoneInfo.zones[key], source.width, source.height);
          if (!originalRect) {
            trophyGeometry[key] = { method: "existing-zone-unavailable", marginPercent: 18, fallback: true };
            continue;
          }
          const verticalRect = { x: 0, y: originalRect.y, width: 0, height: originalRect.height };
          const readBandImageData = (bandRect) => {
            const bandCanvas = crop(source, bandRect, 1, false);
            if (!bandCanvas) return null;
            try { return bandCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, bandCanvas.width, bandCanvas.height); }
            finally { bandCanvas.width = bandCanvas.height = 1; }
          };
          const located = TROPHY_LOCATOR.locateWithVerticalRecovery(
            readBandImageData, source.width, source.height, verticalRect, side, DIGIT_READER,
            { paddingByGlyphHeight: 0.18, minimumPaddingPixels: 2 }
          );
          const cleanFourDigits = !located.reason && located.segmented?.bounds?.length === 4 && !located.segmented?.warnings?.length;
          if (cleanFourDigits) {
            zoneInfo.zones[key] = located.rect;
            trophyGeometry[key] = { method: located.recovery?.method || "adaptive-components", marginPercent: 18, fallback: false,
              recovery: located.recovery || null, glyphs: located.segmented.glyphs?.length || 0, confidence: located.geometryConfidence ?? null };
          } else {
            trophyGeometry[key] = { method: "existing-zone-fallback", marginPercent: 18, fallback: true,
              reason: located.reason || located.segmented?.warnings?.join(",") || "four-clean-glyphs-not-confirmed" };
          }
        }
      }

      // Every proposal below is read from its displayed field crop. The full-image reads
      // are used only as independent hypotheses and as anchors for locating the crops.
      const zoneImages = {};
      const zoneReads = {};
      const identityReads = {};
      const expected = { localScore: 6, opponentScore: 6, localTrophies: 4, opponentTrophies: 4 };
      const zoneKeys = ["localAlliance", "opponentAlliance", "localScore", "opponentScore", "localTrophies", "opponentTrophies", "result"];
      for (const [zoneIndex, key] of zoneKeys.entries()) {
        onProgress({ status: `Découpe et lecture ciblée ${zoneIndex + 1}/7 : ${key}`, progress: .52 + zoneIndex * .055 });
        const rect = normalizeRect(zoneInfo.zones[key === "result" ? "resultBand" : key], source.width, source.height);
        if (!rect || rect.width < 2 || rect.height < 2) {
          zoneReads[key] = { value: "", confidence: null, source: "zone-not-located", uncertain: true };
          continue;
        }
        const numericField = Object.hasOwn(expected, key);
        const sourceCrop = crop(source, rect, 1, false);
        const sourcePreview = sourceCrop?.toDataURL("image/jpeg", .86) || "";
        if (sourceCrop) sourceCrop.width = sourceCrop.height = 1;
        const fieldImage = crop(source, rect, numericField ? 3 : 2, numericField);
        if (!fieldImage) continue;
        try {
          const anchored = key.includes("Score") ? zoneInfo.anchorsFound.scoreValues || zoneInfo.anchorsFound.scoreLabel : key.includes("Trophies") ? zoneInfo.anchorsFound.trophyRow || zoneInfo.anchorsFound.losp : key === "localAlliance" ? zoneInfo.anchorsFound.losp : key === "opponentAlliance" ? zoneInfo.anchorsFound.opponentName : zoneInfo.anchorsFound.resultTitle;
          zoneImages[key] = { rect, sourcePreview, preview: fieldImage.toDataURL("image/jpeg", .86), width: fieldImage.width, height: fieldImage.height, geometryConfidence: anchored ? "anchor-based" : "fallback",
            ...(trophyGeometry[key] ? { locatorMethod: trophyGeometry[key].method, locatorMarginPercent: trophyGeometry[key].marginPercent, locatorFallback: trophyGeometry[key].fallback,
              locatorRecovery: trophyGeometry[key].recovery || null, segmentedGlyphs: trophyGeometry[key].glyphs ?? null, segmentationConfidence: trophyGeometry[key].confidence ?? null,
              segmentationReason: trophyGeometry[key].reason || null } : {}) };
          if (key === "localAlliance" || key === "opponentAlliance") {
            const identity = await IDENTITY_ENGINE.analyzeRegion(source, rect, async (image, psm) => run(`${key}-identity-psm${psm}`, image, psm), { side: key === "localAlliance" ? "local" : "opponent" });
            identityReads[key] = identity;
            zoneImages[key] = { ...zoneImages[key], sourcePreview: identity.sourcePreview, preview: identity.preview,
              width: identity.diagnostics.ocrDimensions.width, height: identity.diagnostics.ocrDimensions.height, ocrMethod: "identity-color-preserving-psm11" };
            zoneReads[key] = { value: identity.text, confidence: identity.confidence, source: "identity-ocr-and-original-color", uncertain: identity.uncertain,
              colorUncertain: identity.colorUncertain, alternatives: identity.alternatives, normalizedName: identity.normalizedName, richName: identity.richName, symbols: identity.symbols,
              identityUncertainty: identity.uncertainty };
          } else if (key === "result") {
            zoneReads[key] = { value: "", confidence: null, source: "awaiting-result-color-engine", uncertain: true };
          } else {
            const output = await run(`${key}-zone-psm7`, fieldImage, 7, "0123456789");
            const raw = String(output.data?.text || "").replace(/\s+/g, " ").trim();
            const value = numericRead(raw);
            const valid = value.length === expected[key];
            zoneReads[key] = { value: valid ? value : "", confidence: output.data?.confidence ?? null, source: `${key}-zone-psm7`, uncertain: !valid || (output.data?.confidence ?? 0) < 60, raw };
          }
        } finally {
          fieldImage.width = fieldImage.height = 1;
        }
      }
      for (const key of ["localAlliance", "opponentAlliance"]) {
        const identity = identityReads[key];
        fields[key] = identity
          ? { value: identity.text, confidence: identity.confidence, source: "identity-ocr-and-original-color", uncertain: identity.uncertain,
              colorUncertain: identity.colorUncertain, alternatives: identity.alternatives, normalizedName: identity.normalizedName, richName: identity.richName, symbols: identity.symbols, identityUncertainty: identity.uncertainty }
          : { value: "", confidence: null, source: "identity-zone-unavailable", uncertain: true, alternatives: [] };
      }
      for (const key of Object.keys(expected)) {
        const zone = zoneReads[key];
        fields[key] = arbitrateZoneNumeric(fields[key], zone);
      }
      const resultRect = normalizeRect(zoneInfo.zones.resultBand, source.width, source.height);
      const resultRead = await RESULT_ENGINE.analyze(source, {
        titleRect: resultRect,
        zone: resultRect,
        recognize: async (image) => run("result-title-ocr-fallback-psm7", image, 7, "ACDEFIORTUVY")
      });
      zoneReads.result = { value: resultRead.value || "", confidence: resultRead.confidence, source: resultRead.source, uncertain: resultRead.uncertain,
        resultDiagnostics: resultRead.diagnostics };
      fields.result = { value: resultRead.value || "", confidence: resultRead.confidence, source: resultRead.source, uncertain: resultRead.uncertain,
        resultDiagnostics: resultRead.diagnostics };
      zoneImages.result = { ...zoneImages.result, ocrMethod: resultRead.source, resultDiagnostics: resultRead.diagnostics };

      const cropMethodResults = Object.fromEntries(Object.entries(zoneReads).map(([key, value]) => [key, value.value || null]));
      const warnings = [...new Set([...first.warnings, ...second.warnings].filter((warning) => !["result_color_uncertain", "opponent_alliance_uncertain"].includes(warning)))];
      for (const [key, item] of Object.entries(fields)) if (!item.value || item.uncertain || item.alternatives?.length) warnings.push(`${key}_requires_review`);
      if (fields.localScore.value && fields.opponentScore.value && fields.result.value && ((Number(fields.localScore.value) > Number(fields.opponentScore.value)) !== (fields.result.value === "win"))) warnings.push("score_result_conflict");
      const fieldStatusSummary = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.alternatives?.length ? "conflict" : value.value ? (value.uncertain ? "uncertain" : "recognized") : "missing"]));
      return {
        fields, identity: identityReads, warnings: [...new Set(warnings)], rawText: `${full.data?.text || ""}\n${sparse.data?.text || ""}`,
        zones: Object.fromEntries(Object.entries(zoneImages).map(([key, value]) => [key, { ...value, method: zoneInfo.method, ocrMethod: zoneReads[key]?.source || "color-analysis", layout: zoneInfo.layout }])),
        metrics: { engine: "Three specialized local browser engines", engineVersion: VERSION, workerLoadMs, totalMs: Math.round(performance.now() - totalStart), calls, dimensions, analyzedCanvas: { width: canvas.width, height: canvas.height }, downscale: scale, methods: calls.map((item) => item.method), panel: zoneInfo.panel, panelMethod: zoneInfo.panelMethod, zonesFound: zoneInfo.anchorsFound, zoneMethod: zoneInfo.method, layout: zoneInfo.layout, trophyGeometry, trophyLocatorDefault: "adaptive+vertical-recovery", trophyMarginPercent: 18, zoneReads, cropMethodResults, fieldStatusSummary,
          engines: { numeric: { methods: calls.filter((item) => /full-|sparse-|Score|Trophies/.test(item.method)).map((item) => item.method), trophyGeometry },
            identity: Object.fromEntries(Object.entries(identityReads).map(([key, item]) => [key, item.diagnostics])), result: resultRead.diagnostics },
          bytes: file.size, jsHeapBeforeBytes: heapBefore, jsHeapAfterBytes: performance.memory?.usedJSHeapSize ?? null, jsHeapDeltaBytes: heapBefore != null && performance.memory?.usedJSHeapSize != null ? performance.memory.usedJSHeapSize - heapBefore : null }
      };
    } finally {
      source.close?.();
      canvas.width = canvas.height = 1;
    }
  }

  // Diagnostic-only A/B comparison. It shares this page's Tesseract.js worker,
  // OCR parameters and source image; it does not replace the production zones.
  async function compareTrophyLocators(file, onProgress = () => {}, options = {}) {
    const marginPercent = [0, 18, 30].includes(Number(options.marginPercent)) ? Number(options.marginPercent) : 18;
    const verticalRecovery = options.verticalRecovery === true;
    const edgeSafePadding = options.edgeSafePadding === true;
    const iconAware = options.iconAware === true;
    const locatorOptions = { paddingByGlyphHeight: marginPercent / 100, minimumPaddingPixels: marginPercent === 0 ? 0 : 2,
      ...(edgeSafePadding ? { edgeSafePaddingByGlyphHeight: 0.3 } : {}), iconAware };
    if (!CORE || !TROPHY_LOCATOR || !DIGIT_READER) throw new Error("Les modules de diagnostic des zones trophées ne sont pas chargés.");
    activeProgress = onProgress;
    const totalStart = performance.now();
    const source = await decode(file);
    let analysisCanvas;
    const callMetrics = [];
    const callTimings = {};
    try {
      const prepared = makeCanvas(source);
      analysisCanvas = prepared.canvas;
      const workerStart = performance.now();
      const engine = await getWorker();
      const workerLoadMs = Math.round(performance.now() - workerStart);
      const run = async (label, image, psm, whitelist = "") => {
        await engine.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: "1", tessedit_char_whitelist: whitelist });
        const start = performance.now();
        const result = await engine.recognize(image);
        const metric = { method: label, ms: Math.round(performance.now() - start), confidence: result.data?.confidence ?? null };
        callMetrics.push(metric);
        callTimings[label] = metric.ms;
        return result;
      };

      onProgress({ status: "Comparaison des localisateurs — lecture des ancres…", progress: .12 });
      const full = await run("comparison-full-psm6", analysisCanvas, 6);
      const sparse = await run("comparison-sparse-psm11", analysisCanvas, 11);
      const sparseWords = parse(sparse, prepared.scale);
      const localized = CORE.locateZones(sparseWords, source.width, source.height);
      const requestedFields = Array.isArray(options.fields) ? options.fields : ["localTrophies", "opponentTrophies"];
      const fields = [
        { key: "localTrophies", side: "left", label: "Trophées LoSP" },
        { key: "opponentTrophies", side: "right", label: "Trophées adverses" }
      ].filter((field) => requestedFields.includes(field.key));
      if (!fields.length) throw new Error("Sélectionne au moins un champ de trophées pour le comparateur A/B.");
      const results = [];
      for (const [index, field] of fields.entries()) {
        onProgress({ status: `Comparaison des découpes — ${field.label}…`, progress: .42 + index * .22 });
        const originalRect = normalizeRect(localized.zones[field.key], source.width, source.height);
        const yBand = originalRect && { x: 0, y: originalRect.y, width: 0, height: originalRect.height };
        const current = await readTrophyVariant(source, originalRect, field.key, "production", run, callTimings);
        let adaptive;
        if (!yBand) adaptive = { rect: null, value: "", raw: "", confidence: null, ms: null, reason: "zone-verticale-production-absente", preview: "", segmentation: null };
        else {
          const readBandImageData = (bandRect) => {
            const bandCanvas = crop(source, bandRect, 1, false);
            try { return bandCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, bandCanvas.width, bandCanvas.height); }
            finally { bandCanvas.width = bandCanvas.height = 1; }
          };
          const primaryBand = TROPHY_LOCATOR.proportionalBand(source.width, source.height, yBand, field.side, locatorOptions);
          const located = verticalRecovery
            ? TROPHY_LOCATOR.locateWithVerticalRecovery(readBandImageData, source.width, source.height, yBand, field.side, DIGIT_READER, locatorOptions)
            : primaryBand
              ? TROPHY_LOCATOR.locateBand(readBandImageData(primaryBand), primaryBand, source.width, source.height, DIGIT_READER, locatorOptions)
              : { rect: null, reason: "invalid-search-band", recovery: null };
          if (located.reason) adaptive = { rect: null, value: "", raw: "", confidence: null, ms: null, reason: located.reason, preview: "", segmentation: located.segmented || null, recovery: located.recovery || null };
          else {
            adaptive = await readTrophyVariant(source, located.rect, field.key, "proportionnel+composantes", run, callTimings, located.segmented, located.bandRect, marginPercent);
            adaptive.recovery = located.recovery || null;
            adaptive.appliedMarginPercent = located.appliedMarginPercent ?? marginPercent;
          }
        }
        results.push({ field: field.key, label: field.label, current, adaptive: { ...adaptive, initialRect: originalRect, finalRect: adaptive.rect || null,
          requestedMarginPercent: marginPercent, marginPercent, appliedMarginPercent: adaptive.appliedMarginPercent ?? marginPercent,
          componentsDetected: adaptive.segmentation?.componentCount ?? adaptive.segmentation?.components?.length ?? adaptive.componentsDetected ?? null,
          edgeWarning: adaptive.segmentation?.edgeWarning ?? adaptive.segmentation?.warnings?.includes("glyph-touches-crop-edge") ?? adaptive.edgeWarning ?? false,
          iconRejection: adaptive.segmentation?.iconRejection || adaptive.iconRejection || { requested: iconAware, applied: false, excludedComponentCount: 0, reason: iconAware ? "segmentation-unavailable" : "disabled" },
          verticalRecovery: adaptive.recoveries?.find((step) => step.method === "proportional-vertical-search") || (adaptive.recovery?.method === "proportional-vertical-search" ? adaptive.recovery : null),
          edgeSafePadding: adaptive.edgeSafePadding || adaptive.recoveries?.find((step) => step.method === "edge-safe-padding") || null },
          rectDelta: current.rect && adaptive.rect ? {
            x: adaptive.rect.x - current.rect.x, y: adaptive.rect.y - current.rect.y,
            width: adaptive.rect.width - current.rect.width, height: adaptive.rect.height - current.rect.height
          } : null });
      }
      const overviewScale = Math.min(1, 1200 / source.width, 1200 / source.height);
      const overview = crop(source, { x: 0, y: 0, width: source.width, height: source.height }, overviewScale, false);
      const sourcePreview = overview?.toDataURL("image/jpeg", .82) || "";
      if (overview) overview.width = overview.height = 1;
      return { fields: results, preview: sourcePreview, dimensions: { width: source.width, height: source.height }, metrics: { engine: "Tesseract.js v5 local browser", workerLoadMs,
        totalMs: Math.round(performance.now() - totalStart), calls: callMetrics,
        dimensions: { width: source.width, height: source.height }, analyzedCanvas: { width: analysisCanvas.width, height: analysisCanvas.height },
        layout: localized.zones.layout, anchorsFound: localized.anchorsFound,
        OCRParams: { fullPsm: 6, sparsePsm: 11, fieldPsm: 7, whitelist: "0123456789", sourceCropScale: 3, grayscaleContrast: 1.7, adaptiveMarginPercent: marginPercent, verticalRecovery, edgeSafePadding, iconAware } } };
    } finally {
      source.close?.();
      if (analysisCanvas) analysisCanvas.width = analysisCanvas.height = 1;
    }
  }

  async function readTrophyVariant(source, rect, field, variant, run, callTimings, segmentation = null, segmentationOrigin = rect, marginPercent = null) {
    if (!rect) return { rect: null, value: "", raw: "", confidence: null, ms: null, reason: "zone-production-absente", preview: "", segmentation };
    const original = crop(source, rect, 1, false);
    const prepared = crop(source, rect, 3, true);
    if (!original || !prepared) return { rect, value: "", raw: "", confidence: null, ms: null, reason: "creation-decoupe-impossible", preview: "", segmentation };
    const sourcePreview = original.toDataURL("image/jpeg", .86);
    const observed = segmentation || DIGIT_READER.segment(original.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, original.width, original.height), "trophy", 4);
    const origin = segmentationOrigin || rect;
    const glyphRects = TROPHY_LOCATOR.translateBoundsToSource(observed.bounds || [], origin);
    const excluded = observed.excludedLeadingComponents || [];
    const segmentationSummary = { glyphs: observed.glyphs?.length || 0, componentCount: observed.components?.length ?? null, reason: observed.reason || null,
      warnings: observed.warnings || [], edgeWarning: observed.warnings?.includes("glyph-touches-crop-edge") || false,
      iconRejection: { requested: Array.isArray(observed.excludedLeadingComponents), applied: excluded.length > 0, excludedComponentCount: excluded.length,
        reason: !Array.isArray(observed.excludedLeadingComponents) ? "disabled" : excluded.length ? "leading-component-penalty-selected-four-glyph-run" : "no-leading-component-excluded" },
      excludedLeadingBounds: TROPHY_LOCATOR.translateBoundsToSource(excluded, origin), componentBounds: observed.bounds || [], glyphRects };
    original.width = original.height = 1;
    try {
      const output = await run(`comparison-${variant}-${field}-psm7`, prepared, 7, "0123456789");
      const raw = String(output.data?.text || "").replace(/\s+/g, " ").trim();
      return { rect, value: numericRead(raw), raw, confidence: output.data?.confidence ?? null,
        ms: callTimings[`comparison-${variant}-${field}-psm7`] ?? null, reason: null, preview: prepared.toDataURL("image/jpeg", .86), sourcePreview, marginPercent,
        segmentation: segmentationSummary };
    } finally { prepared.width = prepared.height = 1; }
  }

  async function analyzeField(file, field, rect, onProgress = () => {}) {
    if (!CORE || !FIELD_SIDES[field]) throw new Error("Champ OCR inconnu.");
    activeProgress = onProgress;
    const source = await decode(file);
    let image;
    try {
      const safe = normalizeRect(rect, source.width, source.height);
      if (!safe || safe.width < 2 || safe.height < 2) throw new Error("La zone corrigée est trop petite ou hors image.");
      const numericField = FIELD_SIDES[field] === "numeric";
      if (field === "localAlliance" || field === "opponentAlliance") {
        const identity = await IDENTITY_ENGINE.analyzeRegion(source, safe, async (input, psm) => {
          const engine = await getWorker();
          await engine.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: "1", tessedit_char_whitelist: "" });
          const output = await engine.recognize(input);
          return output;
        }, { side: field === "localAlliance" ? "local" : "opponent" });
        return { field, value: identity.text, confidence: identity.confidence, uncertain: identity.uncertain, source: "identity-ocr-and-original-color",
          colorUncertain: identity.colorUncertain, alternatives: identity.alternatives, normalizedName: identity.normalizedName, richName: identity.richName, symbols: identity.symbols,
          identityUncertainty: identity.uncertainty, identityDiagnostics: identity.diagnostics, rect: safe,
          sourcePreview: identity.sourcePreview, preview: identity.preview };
      }
      image = crop(source, safe, numericField ? 3 : 2, numericField);
      if (!image) throw new Error("Impossible de créer la découpe de ce champ.");
      const sourceCrop = crop(source, safe, 1, false);
      const sourcePreview = sourceCrop?.toDataURL("image/jpeg", .86) || "";
      if (sourceCrop) sourceCrop.width = sourceCrop.height = 1;
      if (field === "result") {
        const result = await RESULT_ENGINE.analyze(image, { titleRect: { x: 0, y: 0, width: image.width, height: image.height }, zone: safe,
          recognize: async (input) => {
            const engine = await getWorker();
            await engine.setParameters({ tessedit_pageseg_mode: "7", preserve_interword_spaces: "1", tessedit_char_whitelist: "ACDEFIORTUVY" });
            return engine.recognize(input);
          } });
        return { field, value: result.value || "", confidence: result.confidence, uncertain: result.uncertain, source: result.source,
          resultDiagnostics: result.diagnostics, rect: safe, sourcePreview, preview: image.toDataURL("image/jpeg", .86) };
      }
      const engine = await getWorker();
      await engine.setParameters({ tessedit_pageseg_mode: "7", preserve_interword_spaces: "1", tessedit_char_whitelist: numericField ? "0123456789" : "" });
      const output = await engine.recognize(image);
      const raw = String(output.data?.text || "").replace(/\s+/g, " ").trim();
      const value = numericRead(raw);
      const expectedLength = field.includes("Score") ? 6 : 4;
      const valid = value.length === expectedLength;
      return { field, value: valid ? value : "", confidence: output.data?.confidence ?? null, uncertain: !valid || (output.data?.confidence ?? 0) < 60, source: `${field}-manual-zone-psm7`, raw, rect: safe, sourcePreview, preview: image.toDataURL("image/jpeg", .86) };
    } finally {
      source.close?.();
      if (image) image.width = image.height = 1;
    }
  }

  // Laboratory entry point: locate proportional field zones without a full-image
  // OCR pass, then submit only the selected fields to their owning engine.
  async function locateLaboratoryField(file, field) {
    if (!CORE || !FIELD_SIDES[field]) throw new Error("Champ du laboratoire inconnu.");
    const source = await decode(file);
    try {
      const localized = CORE.locateZones([], source.width, source.height);
      const rect = normalizeRect(localized.zones[field === "result" ? "resultBand" : field], source.width, source.height);
      if (!rect || rect.width < 2 || rect.height < 2) throw new Error("Zone proportionnelle indisponible pour ce champ.");
      return { rect, dimensions: { width: source.width, height: source.height }, method: localized.method, layout: localized.layout,
        geometryConfidence: localized.zones.geometryConfidence || "fallback", anchorsFound: localized.anchorsFound };
    } finally { source.close?.(); }
  }

  // Explicit laboratory action. The proportional locator and production
  // analysis remain unchanged. The sampled canvas is released immediately.
  async function locateIdentityExperiment(file, field) {
    if (!["localAlliance","opponentAlliance"].includes(field) || !window.WarResultsIdentityLocalization)
      throw new Error("Localisateur expérimental Identité indisponible.");
    const baseline = await locateLaboratoryField(file, field);
    const source = await decode(file);
    let canvas;
    try {
      const scale = Math.min(1, 800/source.width);
      canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(source.width*scale));
      canvas.height = Math.max(1, Math.round(source.height*scale));
      const ctx = canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      const sx=canvas.width/source.width, sy=canvas.height/source.height;
      const scaleRect=(r,x,y)=>({x:Math.round(r.x*x),y:Math.round(r.y*y),
        width:Math.max(1,Math.round(r.width*x)),height:Math.max(1,Math.round(r.height*y))});
      const geometry=window.WarResultsIdentityLocalization.war(ctx.getImageData(0,0,canvas.width,canvas.height),
        field==="localAlliance"?"local":"opponent",scaleRect(baseline.rect,sx,sy));
      return {...baseline, baseline:baseline.rect, rect:normalizeRect(scaleRect(geometry.selected,1/sx,1/sy),source.width,source.height),
        hypotheses:geometry.hypotheses.map(r=>normalizeRect(scaleRect(r,1/sx,1/sy),source.width,source.height)),
        experimentalGeometry:{method:geometry.method,uncertain:true,crest:geometry.crest}};
    } finally { if(canvas)canvas.width=canvas.height=1; source.close?.(); }
  }

  // A separate worker keeps the optional Identity model away from Numeric and Result.
  async function createIdentityOcrTrial(file) {
    const pixels=window.WarResultsIdentityPixels;
    if(!pixels||!file||file.size!==4113088||!window.crypto?.subtle)
      throw new Error("Modèle tessdata_fast local non compressé et contexte HTTPS requis.");
    const data=new Uint8Array(await file.arrayBuffer());
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),
      b=>b.toString(16).padStart(2,"0")).join("");
    if(hash!=="7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2")
      throw new Error("Empreinte du modèle tessdata_fast inconnue.");
    await loadScript();
    const assets=window.WarResultsOcrAssets;
    const workerUrl=new URL(assets?.workerPath||"https://cdn.jsdelivr.net/npm/tesseract.js@v5.0.0/dist/worker.min.js",location.href).href;
    const coreUrl=new URL(assets?.corePath||"https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.0.0",location.href).href;
    const modelUrl=URL.createObjectURL(file),modelPath=location.origin+"/__identity_local_model__/eng.traineddata";
    // Tesseract.js v5 cannot initialize a named language from a byte array.
    // The isolated worker serves this one model from the local File object.
    const wrapper=`const originalFetch=self.fetch.bind(self);
      self.fetch=(url,...args)=>String(url)===${JSON.stringify(modelPath)}
        ?originalFetch(${JSON.stringify(modelUrl)}):originalFetch(url,...args);
      importScripts(${JSON.stringify(workerUrl)});`;
    const wrapperUrl=URL.createObjectURL(new Blob([wrapper],{type:"text/javascript"}));
    const cleanup=()=>{URL.revokeObjectURL(wrapperUrl);URL.revokeObjectURL(modelUrl);};
    let engine;
    try {
      engine=await window.Tesseract.createWorker("eng",1,{workerPath:wrapperUrl,corePath:coreUrl,
        langPath:location.origin+"/__identity_local_model__",workerBlobURL:false,cacheMethod:"none",gzip:false});
    } catch(error) {cleanup();throw error;}
    return {
      readCount:0,
      async read(source,rect,psm,gray=false) {
        this.readCount++;
        if(rect.width*rect.height>500000||rect.width*2>4096||rect.height*2>1024)
          throw new Error("Zone trop grande pour le redimensionnement déterministe.");
        const original=crop(source,rect,1,false);
        let output;
        try {
          const input=original.getContext("2d",{willReadFrequently:true}).getImageData(0,0,original.width,original.height);
          const enlarged=pixels.resize2(input);
          if(gray)for(let i=0;i<enlarged.data.length;i+=4){
            const g=.299*enlarged.data[i]+.587*enlarged.data[i+1]+.114*enlarged.data[i+2];
            enlarged.data[i]=enlarged.data[i+1]=enlarged.data[i+2]=Math.max(0,Math.min(255,Math.round((g-127.5)*1.7+127.5)));
          }
          output=document.createElement("canvas");output.width=enlarged.width;output.height=enlarged.height;
          output.getContext("2d",{willReadFrequently:true}).putImageData(new ImageData(enlarged.data,enlarged.width,enlarged.height),0,0);
          await engine.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:"1",
            tessedit_char_whitelist:"",user_defined_dpi:"300"});
          return await engine.recognize(output);
        } finally {original.width=original.height=1;if(output)output.width=output.height=1;}
      },
      async release(){try {await engine.terminate();} finally {cleanup();}},
      method:"tessdata-fast-explicit-bicubic-v1"
    };
  }

  async function loadIdentityCandidate() {
    const config=window.WarResultsIdentityCandidateAssets;
    if(!config||config.version!=="fast-bicubic-v1")throw new Error("Candidat Identité indisponible.");
    const url=new URL(config.modelPath,location.href);
    if(url.origin!==location.origin||url.search||url.hash)throw new Error("Adresse du modèle invalide.");
    const response=await fetch(url.href,{credentials:"same-origin",redirect:"error",cache:"no-store"});
    if(!response.ok)throw new Error("Chargement du modèle Identité impossible.");
    return createIdentityOcrTrial(await response.blob());
  }

  async function analyzeIdentityTrial(file,field,rect,trial) {
    if(!["localAlliance","opponentAlliance"].includes(field)||!trial)throw new Error("Essai Identité invalide.");
    const source=await decode(file);
    try {
      const safe=normalizeRect(rect,source.width,source.height);
      const ocrEvidence=[];
      const identity=await IDENTITY_ENGINE.analyzeRegion(source,safe,async(_,psm)=>{
        const result=await trial.read(source,safe,psm);
        ocrEvidence.push({psm,text:String(result.data?.text||"").replace(/\s+/gu," ").trim(),
          confidence:result.data?.confidence??null});
        return result;
      },
        {side:field==="localAlliance"?"local":"opponent"});
      return {field,value:identity.text,confidence:identity.confidence,uncertain:identity.uncertain,
        source:"identity-ocr-trial",colorUncertain:identity.colorUncertain,alternatives:identity.alternatives,
        normalizedName:identity.normalizedName,richName:identity.richName,symbols:identity.symbols,
        identityUncertainty:identity.uncertainty,identityDiagnostics:{...identity.diagnostics,trial:trial.method,ocrEvidence},rect:safe};
    } finally {source.close?.();}
  }

  async function selectIdentityCrop(file,field,locator,trial=null) {
    const policy=window.WarResultsIdentityCropReview;
    if(!policy)throw new Error("Comparaison des recadrages indisponible.");
    const unique=[],seen=new Set();
    for(const rect of [locator.rect,...(locator.hypotheses||[])]){
      if(!rect)continue;
      const key=[rect.x,rect.y,rect.width,rect.height].join(",");
      if(!seen.has(key)){seen.add(key);unique.push(rect);}
    }
    const reads=[],proposals=[];
    for(const rect of unique.slice(0,3)){
      const proposal=trial?await analyzeIdentityTrial(file,field,rect,trial):await analyzeField(file,field,rect);
      proposals.push(proposal);
      reads.push({rect,value:proposal.value,confidence:proposal.confidence});
      if(reads.length===1&&Number.isFinite(proposal.confidence)&&proposal.confidence>=55&&proposal.value)break;
    }
    const choice=policy.choose(reads);
    return {locator:{...locator,rect:reads[choice.selected].rect},proposal:proposals[choice.selected],
      selection:{...choice,reads}};
  }

  async function rankIdentityExperiment(file, rect, proposal, packs, trial=null) {
    const ranker=window.WarResultsIdentityVisualRanking, historical=window.WarResultsIdentityHistoricalVisual,
      generator=window.WarResultsIdentityHypotheses;
    if(!ranker||!historical||!generator)throw new Error("Classement visuel expérimental indisponible.");
    const source=await decode(file);
    let image;
    try {
      const safe=normalizeRect(rect,source.width,source.height);
      image=crop(source,safe,Math.min(1,512/safe.width,96/safe.height),false);
      const data=image.getContext("2d",{willReadFrequently:true}).getImageData(0,0,image.width,image.height);
      const prepared=historical.foreground(data);
      const evidence=[{text:proposal.value,variant:"baseline_rgb_primary"}];
      const worker=trial?null:await getWorker();
      for(const [psm,gray,variant] of [[7,false,"baseline_rgb_psm7"],[11,true,"gray_2x_bicubic"]]){
        let preparedCrop;
        try {
          let result;
          if(trial) result=await trial.read(source,safe,psm,gray);
          else {
            preparedCrop=crop(source,safe,2,gray);
            await worker.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:"1",tessedit_char_whitelist:""});
            result=await worker.recognize(preparedCrop);
          }
          evidence.push({text:String(result.data?.text||"").replace(/\s+/gu," ").trim(),variant,psm,
            confidence:result.data?.confidence??null});
        } finally { if(preparedCrop)preparedCrop.width=preparedCrop.height=1; }
        // A second preprocessing family is useful only when RGB readings disagree
        // or the first reading is weak.
        if(psm===7&&evidence[0].text&&evidence[0].text===evidence[1].text&&
          (evidence[1].confidence??0)>=55)break;
      }
      const reads=[...evidence.map(r=>r.text),...(proposal.alternatives||[])].map(x=>typeof x==="string"?x:x?.text)
        .filter(x=>typeof x==="string"&&x.length>0&&Array.from(x).length<=48);
      const candidates=[...new Set(reads)];
      const base=Array.from(candidates[0]||""),edits=[];
      for(const text of candidates.slice(1)){
        const other=Array.from(text);
        if(other.length===base.length)other.forEach((c,i)=>{
          if(c!==base[i]&&edits.length<256)edits.push({start:i,end:i+1,replacement:c,priority:1});
        });
      }
      if(base.length&&edits.length)candidates.push(...generator.propose(base.join(""),edits,12).candidates);
      const texts=[...new Set(candidates.map(c=>typeof c==="string"?c:c.text).filter(Boolean))];
      const truncated=texts.length>16;
      const multi=window.WarResultsIdentityMultifont;
      const selection=packs.length>1&&multi?await multi.rank(prepared,texts.slice(0,16),packs.slice(0,4),
        {nativeCount:Math.min(3,packs.filter(p=>p.references[0]?.font?.startsWith("Ultimus-")).length)||1}):null;
      const scores=selection?selection.ranked:await historical.rankAsync(prepared,texts.slice(0,16),packs.slice(0,1));
      const fusion=ranker.fuse(scores,evidence,proposal.value);
      const ranked=scores.slice().sort((a,b)=>b.full-a.full).map(r=>({...r,score:r.full}));
      const suggestion=!truncated&&fusion.suggestions.combinedGate!==proposal.value?
        fusion.suggestions.combinedGate:null;
      return {ranked,evidence,fusion,suggestion,truncated,fontDiagnostics:selection?.diagnostics??null,automaticCorrection:false,
        qualification:"historical-comparator-bounded",candidateCount:texts.length};
    } finally { if(image)image.width=image.height=1;source.close?.(); }
  }

  // Localize selected numeric fields without creating or calling a Tesseract
  // worker. This composes the already validated score and trophy locators with
  // their fixed laboratory settings; it does not alter either algorithm.
  async function locateNumericFields(file, fields, onProgress = () => {}, options = {}) {
    const numericFields = new Set(["localScore", "opponentScore", "localTrophies", "opponentTrophies"]);
    const selected = [...new Set(Array.isArray(fields) ? fields : [])].filter((field) => numericFields.has(field));
    if (!selected.length) throw new Error("Sélectionne au moins un champ numérique.");
    if (!CORE) throw new Error("Le module de localisation partagé n’est pas chargé.");
    if (selected.some((field) => field.endsWith("Score")) && !SCORE_LOCATOR_V020)
      throw new Error("Le localisateur V0.2.0 des scores n’est pas chargé.");
    if (selected.some((field) => field.endsWith("Trophies")) && (!NUMERIC_LOCATOR || !TROPHY_LOCATOR || !DIGIT_READER))
      throw new Error("Les localisateurs de trophées ne sont pas chargés.");

    const started = performance.now(), source = await decode(file), fieldsResult = {};
    let scoreCanvas = null, trophyCanvas = null;
    const rects = {};
    try {
      const proportional = CORE.locateZones([], source.width, source.height);
      for (const field of selected) rects[field] = normalizeRect(proportional.zones[field], source.width, source.height);

      const scoreFields = selected.filter((field) => field.endsWith("Score"));
      if (scoreFields.length) {
        scoreCanvas = document.createElement("canvas");
        scoreCanvas.width = source.width; scoreCanvas.height = source.height;
        const context = scoreCanvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(source, 0, 0);
        const pixels = context.getImageData(0, 0, scoreCanvas.width, scoreCanvas.height);
        const proportionalRects = Object.fromEntries(["localScore", "opponentScore"].map((field) =>
          [field, normalizeRect(proportional.zones[field], source.width, source.height)]));
        const comparison = SCORE_LOCATOR_V020.compare(pixels, scoreFields, proportionalRects, ["anchored"]);
        for (const field of scoreFields) {
          const fieldStarted = performance.now();
          const result = comparison.variants?.anchored?.fields?.[field] || {
            field, localized: false, status: "no-localization", finalRect: null, warnings: ["score-localization-result-missing"]
          };
          const finalRect = result.localized ? normalizeRect(result.finalRect, source.width, source.height) : null;
          const previewCanvas = finalRect ? crop(source, finalRect, 1, false) : null;
          const preview = previewCanvas?.toDataURL("image/jpeg", .9) || "";
          if (previewCanvas) previewCanvas.width = previewCanvas.height = 1;
          fieldsResult[field] = {
            field, method: "score-v0.2-anchored", status: finalRect ? "localized" : result.status === "uncertain-candidate" ? "uncertain" : "failed",
            localized: Boolean(result.localized && finalRect), initialRect: rects[field], proportionalRect: rects[field],
            finalRect, cropDimensions: finalRect ? { width: finalRect.width, height: finalRect.height } : null,
            glyphs: result.glyphs || [], warnings: result.warnings || [], elapsedMs: Math.max(0, Math.round(performance.now() - fieldStarted)),
            marginPercent: 14, diagnostics: result, preview
          };
        }
        scoreCanvas.width = scoreCanvas.height = 1; scoreCanvas = null;
      }

      const trophyFields = selected.filter((field) => field.endsWith("Trophies"));
      if (trophyFields.length) {
        const prepared = makeCanvas(source, 2500000); trophyCanvas = prepared.canvas;
        const context = trophyCanvas.getContext("2d", { willReadFrequently: true });
        const trophyPixels = context.getImageData(0, 0, trophyCanvas.width, trophyCanvas.height);
        const analysis = NUMERIC_LOCATOR.locate(trophyPixels, trophyFields);
        const scaleX = source.width / trophyCanvas.width, scaleY = source.height / trophyCanvas.height;
        const toSource = (rect) => rect && normalizeRect({ x: rect.x * scaleX, y: rect.y * scaleY,
          width: rect.width * scaleX, height: rect.height * scaleY }, source.width, source.height);
        const toAnalysis = (rect) => rect && normalizeRect({ x: rect.x / scaleX, y: rect.y / scaleY,
          width: rect.width / scaleX, height: rect.height / scaleY }, trophyCanvas.width, trophyCanvas.height);
        const requestedTrophyStrategy = options.trophyStrategy === "icon-anchored-total" ? "icon-anchored-total" : "current";
        for (const field of trophyFields) {
          const fieldStarted = performance.now();
          onProgress({ status: `Localisation trophées — ${field}`, progress: .2 + .7 * (trophyFields.indexOf(field) + 1) / trophyFields.length });
          const correctedRect = toSource(analysis.fields?.[field]);
          const rawCandidates = analysis.candidates?.[field] || [];
          const candidates = rawCandidates.map((candidate) => ({ ...candidate, rect: toSource(candidate.rect), iconAnchor: toSource(candidate.iconAnchor) }));
          if (requestedTrophyStrategy === "icon-anchored-total") {
            const side = field === "localTrophies" ? "left" : "right";
            const selectedPixelCandidate = rawCandidates.find((candidate) => candidate.selected) || null;
            const rowCandidate = selectedPixelCandidate || rawCandidates.find((candidate) => candidate.iconAnchor) || rawCandidates[0] || null;
            const analysisRect = analysis.fields?.[field] || null;
            const rowHint = analysisRect || rowCandidate?.rect || toAnalysis(rects[field]);
            const locatedTotal = TROPHY_LOCATOR.locateTrophyTotalByIcon(trophyPixels, side, {
              rowHint, coarseRect: analysisRect, iconAnchor: rowCandidate?.iconAnchor || null,
              paddingByGlyphHeight: .18, minimumPaddingPixels: 2
            });
            const finalRect = toSource(locatedTotal.rect);
            const candidateGroups = (locatedTotal.candidates || []).map((candidate) => ({ ...candidate,
              rect: toSource(candidate.rect), components: (candidate.components || []).map(toSource) }));
            const segmentedBounds = (locatedTotal.segmentation?.bounds || []).map(toSource);
            const safeSegmentation = locatedTotal.segmentation ? { ...locatedTotal.segmentation, bounds: segmentedBounds } : null;
            const previewCanvas = finalRect ? crop(source, finalRect, 1, false) : null;
            const preview = previewCanvas?.toDataURL("image/jpeg", .9) || "";
            if (previewCanvas) previewCanvas.width = previewCanvas.height = 1;
            fieldsResult[field] = {
              field, method: "icon-anchored-total-experimental",
              status: finalRect ? "localized" : candidateGroups.length || locatedTotal.icon ? "uncertain" : "failed",
              localized: Boolean(finalRect), requestedStrategy: requestedTrophyStrategy,
              usedStrategy: finalRect ? "icon-anchored-total" : "abstained",
              initialRect: rects[field], proportionalRect: rects[field], correctedRect,
              searchBand: toSource(locatedTotal.searchBand), finalRect, selectedRect: finalRect,
              cropDimensions: finalRect ? { width: finalRect.width, height: finalRect.height } : null,
              glyphs: segmentedBounds, warnings: finalRect ? [] : [locatedTotal.reason || "trophy-total-not-confidently-located"],
              elapsedMs: Math.max(0, Math.round(performance.now() - fieldStarted)), marginPercent: 18,
              locatorDiagnostics: { ...locatedTotal, rect: finalRect, searchBand: toSource(locatedTotal.searchBand),
                icon: toSource(locatedTotal.icon), candidates: candidateGroups,
                segmentation: safeSegmentation, segmentationCoordinateSpace: "capture-image-pixels",
                coordinateTransform: { from: "analysis-image-pixels", to: "capture-image-pixels", scaleX, scaleY },
                coarseCandidate: correctedRect, selectedPixelCandidate: selectedPixelCandidate ? {
                  rect: toSource(selectedPixelCandidate.rect), iconAnchor: toSource(selectedPixelCandidate.iconAnchor),
                  score: selectedPixelCandidate.score, geometryScore: selectedPixelCandidate.geometryScore
                } : null, rowHintCandidate: rowCandidate ? { rect: toSource(rowCandidate.rect), iconAnchor: toSource(rowCandidate.iconAnchor),
                  score: rowCandidate.score, selected: Boolean(rowCandidate.selected), reason: rowCandidate.reason || null } : null },
              preview
            };
            continue;
          }
          let located = { rect: null, reason: analysis.reasons?.[field] || analysis.reason || "no-pixel-group", recovery: null };
          let searchBand = null;
          if (correctedRect) {
            const side = field === "localTrophies" ? "left" : "right";
            const verticalRect = { x: 0, y: correctedRect.y, width: 0, height: correctedRect.height };
            const locatorOptions = { paddingByGlyphHeight: .18, minimumPaddingPixels: 2,
              edgeSafePaddingByGlyphHeight: .3, iconAware: true };
            const readBandImageData = (bandRect) => {
              let lastError = null, previousError = null, lastCanvasDimensions = null;
              for (let attempt = 0; attempt < 2; attempt++) {
                let bandCanvas = null;
                try {
                  bandCanvas = crop(source, bandRect, 1, false);
                  if (!bandCanvas) return null;
                  const width = bandCanvas.width, height = bandCanvas.height;
                  lastCanvasDimensions = { width, height };
                  const context = bandCanvas.getContext("2d", { willReadFrequently: true });
                  if (!context || width < 1 || height < 1) throw new DOMException("Canvas ou contexte invalide.", "InvalidStateError");
                  const pixels = context.getImageData(0, 0, width, height);
                  if (attempt) recoveryDiagnostics.push({ step: "trophy-band-getImageData", attempt: attempt + 1, width, height, recovered: true });
                  return pixels;
                } catch (error) {
                  lastError = error;
                  if (attempt === 0) previousError = { name: error?.name || "Error", message: error?.message || String(error) };
                  if (attempt === 1) break;
                } finally {
                  if (bandCanvas) bandCanvas.width = bandCanvas.height = 1;
                }
              }
              lastError.resourceDiagnostics = { step: "trophy-band-getImageData", rect: bandRect,
                canvasWidth: lastCanvasDimensions?.width ?? null, canvasHeight: lastCanvasDimensions?.height ?? null,
                attempts: 2, captureWidth: source.width, captureHeight: source.height, previousError,
                recoveries: recoveryDiagnostics.slice() };
              throw lastError;
            };
            const recoveryDiagnostics = [];
            searchBand = TROPHY_LOCATOR.proportionalBand(source.width, source.height, verticalRect, side, locatorOptions);
            try {
              located = TROPHY_LOCATOR.locateWithVerticalRecovery(readBandImageData, source.width, source.height,
                verticalRect, side, DIGIT_READER, locatorOptions);
              if (recoveryDiagnostics.length) located.recoveries = [...(located.recoveries || []), ...recoveryDiagnostics];
            } catch (error) {
              error.resourceDiagnostics ||= { step: "trophy-vertical-recovery", rect: searchBand,
                captureWidth: source.width, captureHeight: source.height, recoveries: recoveryDiagnostics };
              throw error;
            }
          }
          const finalRect = located.rect && !located.reason ? normalizeRect(located.rect, source.width, source.height) : null;
          const segmented = located.segmented || null;
          const glyphs = segmented?.bounds && located.bandRect
            ? TROPHY_LOCATOR.translateBoundsToSource(segmented.bounds, located.bandRect) : [];
          const safeSegmentation = segmented ? { ...segmented,
            glyphs: (segmented.glyphs || []).map(({ bitmap, ...glyph }) => glyph),
            components: segmented.components || [], candidates: segmented.candidates || [] } : null;
          const previewCanvas = finalRect ? crop(source, finalRect, 1, false) : null;
          const preview = previewCanvas?.toDataURL("image/jpeg", .9) || "";
          if (previewCanvas) previewCanvas.width = previewCanvas.height = 1;
          const warnings = [...new Set([...(segmented?.warnings || []), ...(located.reason ? [located.reason] : [])])];
          const hasDiagnosticCandidate = Boolean(candidates.length || segmented?.bounds?.length || segmented?.components?.length);
          fieldsResult[field] = {
            field, method: "pixel-content+vertical-recovery-combined", status: finalRect ? "localized" : hasDiagnosticCandidate ? "uncertain" : "failed",
            localized: Boolean(finalRect), initialRect: rects[field], proportionalRect: rects[field], correctedRect, searchBand,
            finalRect, cropDimensions: finalRect ? { width: finalRect.width, height: finalRect.height } : null,
            glyphs, warnings, elapsedMs: Math.max(0, Math.round(performance.now() - fieldStarted)), marginPercent: located.appliedMarginPercent ?? 18,
            diagnostics: { method: analysis.method, analysisDimensions: analysis.dimensions, coordinateTransform: { scaleX, scaleY },
              anchors: (analysis.anchors?.[field] || []).map(toSource), candidates, selectedCandidate: candidates.find((candidate) => candidate.selected) || null,
              reason: analysis.reasons?.[field] || located.reason || null, searchBand,
              segmentationBandRect: located.bandRect || null,
              recovery: located.recovery || null,
              recoveries: located.recoveries || [], edgeSafePadding: located.edgeSafePadding || null, segmentation: safeSegmentation }, preview
          };
        }
        trophyCanvas.width = trophyCanvas.height = 1; trophyCanvas = null;
      }
      onProgress({ progress: 1 });
      return { dimensions: { width: source.width, height: source.height }, layout: proportional.layout,
        totalMs: Math.max(0, Math.round(performance.now() - started)), fields: fieldsResult };
    } finally {
      if (scoreCanvas) scoreCanvas.width = scoreCanvas.height = 1;
      if (trophyCanvas) trophyCanvas.width = trophyCanvas.height = 1;
      source.close?.();
    }
  }

  async function analyzeNumericFields(file, fields, onProgress = () => {}, options = {}) {
    const expected = { localScore: 6, opponentScore: 6, localTrophies: 4, opponentTrophies: 4 };
    const selected = [...new Set(Array.isArray(fields) ? fields : [])].filter((field) => Object.hasOwn(expected, field));
    if (!selected.length) throw new Error("Sélectionne au moins un champ numérique.");
    if (!CORE) throw new Error("Le module de reconnaissance partagé n’est pas chargé.");
    activeProgress = onProgress;
    const started = performance.now();
    const source = await decode(file);
    const calls = [], diagnostics = {};
    try {
      const localized = CORE.locateZones([], source.width, source.height);
      const geometryMode = options.geometryMode === "pixel-content" ? "pixel-content" : "proportional";
      let geometry = null;
      let scoreGeometry = null;
      if (options.scoreLocator === "experimental" && selected.some((field) => field === "localScore" || field === "opponentScore")) {
        if (!SCORE_LOCATOR) throw new Error("Le localisateur expérimental des scores n’est pas chargé.");
        const scoreFields = selected.filter((field) => field === "localScore" || field === "opponentScore");
        const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
        const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        scoreGeometry = SCORE_LOCATOR.compare(pixels, scoreFields, Object.fromEntries(scoreFields.map((field) => [field, normalizeRect(localized.zones[field], source.width, source.height)])));
        canvas.width = canvas.height = 1;
      }
      if (geometryMode === "pixel-content") {
        if (!NUMERIC_LOCATOR) throw new Error("Le localisateur expérimental des pixels n’est pas chargé.");
        const prepared = makeCanvas(source, 2500000), context = prepared.canvas.getContext("2d", { willReadFrequently: true });
        try {
          const imageData = context.getImageData(0, 0, prepared.canvas.width, prepared.canvas.height);
          geometry = NUMERIC_LOCATOR.locate(imageData, selected);
          const scaleX = source.width / prepared.canvas.width, scaleY = source.height / prepared.canvas.height;
          const toSource = (rect) => rect && normalizeRect({ x: rect.x * scaleX, y: rect.y * scaleY, width: rect.width * scaleX, height: rect.height * scaleY }, source.width, source.height);
          geometry.fields = Object.fromEntries(Object.entries(geometry.fields).map(([field, rect]) => [field, toSource(rect)]));
          geometry.anchors = Object.fromEntries(Object.entries(geometry.anchors).map(([field, anchors]) => [field, (anchors || []).map((anchor) => toSource(anchor))]));
          geometry.candidates = Object.fromEntries(Object.entries(geometry.candidates || {}).map(([field, candidates]) => [field, (candidates || []).map((candidate) => ({
            ...candidate, rect: toSource(candidate.rect), iconAnchor: toSource(candidate.iconAnchor)
          }))]));
          geometry.analysisDimensions = { width: prepared.canvas.width, height: prepared.canvas.height };
        } finally { prepared.canvas.width = prepared.canvas.height = 1; }
      }
      const marginPercent = [0, 18, 30].includes(Number(options.marginPercent)) ? Number(options.marginPercent) : 18;
      const variantId = String(options.variantId || "adaptive");
      const locatorOptions = { paddingByGlyphHeight: marginPercent / 100, minimumPaddingPixels: marginPercent === 0 ? 0 : 2,
        ...(variantId.includes("edge-safe") || variantId.includes("combined") ? { edgeSafePaddingByGlyphHeight: .3 } : {}),
        iconAware: variantId.includes("icon-aware") || variantId.includes("combined") };
      const readBandImageData = (bandRect) => {
        const bandCanvas = crop(source, bandRect, 1, false);
        if (!bandCanvas) return null;
        try { return bandCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, bandCanvas.width, bandCanvas.height); }
        finally { bandCanvas.width = bandCanvas.height = 1; }
      };
      for (const [index, field] of selected.entries()) {
        const fieldStarted = performance.now();
        onProgress({ status: `Moteur numérique — ${field} (${index + 1}/${selected.length})`, progress: .08 + index / selected.length * .85 });
        const initialRect = normalizeRect(localized.zones[field], source.width, source.height);
        const scoreExperiment = field === "localScore" || field === "opponentScore" ? scoreGeometry?.fields?.[field] : null;
        const correctedRect = scoreExperiment ? (scoreExperiment.localized ? scoreExperiment.finalRect : null)
          : geometryMode === "pixel-content" ? geometry?.fields?.[field] || null : initialRect;
        let rect = correctedRect;
        let locator = scoreExperiment ? { ...scoreExperiment, method: scoreExperiment.method, variantId: "score-pixel-content-experimental" }
          : { method: geometryMode === "pixel-content" ? geometry?.method || "full-image-color-components" : localized.method,
          variantId: geometryMode === "pixel-content" ? "pixel-content" : "proportional-layout-fallback", marginPercent: null,
          initialRect, correctedRect, anchors: geometry?.anchors?.[field] || [], candidates: geometry?.candidates?.[field] || [],
          selectedCandidate: (geometry?.candidates?.[field] || []).find((candidate) => candidate.selected) || null,
          coordinateTransform: geometry?.analysisDimensions ? { from: "image-data-pixels", to: "source-image-pixels",
            scaleX: source.width / geometry.analysisDimensions.width, scaleY: source.height / geometry.analysisDimensions.height } : null,
          reason: geometryMode === "pixel-content" ? geometry?.reasons?.[field] || null : null };
        if ((geometryMode === "pixel-content" || scoreExperiment) && !correctedRect) {
          diagnostics[field] = { field, initialRect, correctedRect: null, rect: null, locator, raw: "", value: "", confidence: null,
            ms: Math.round(performance.now() - fieldStarted), warning: `zone-not-located:${scoreExperiment?.reason || geometry?.reasons?.[field] || geometry?.reason || "no-reliable-pixel-run"}`,
            uncertainty: "localisation", ocrSkipped: true };
          continue;
        }
        if (field.endsWith("Trophies") && correctedRect && TROPHY_LOCATOR && DIGIT_READER) {
          let refinementAccepted = false;
          const side = field === "localTrophies" ? "left" : "right";
          const verticalRect = { x: 0, y: correctedRect.y, width: 0, height: correctedRect.height };
          const verticalRecovery = variantId !== "adaptive";
          const band = TROPHY_LOCATOR.proportionalBand(source.width, source.height, verticalRect, side, locatorOptions);
          const located = verticalRecovery
            ? TROPHY_LOCATOR.locateWithVerticalRecovery(readBandImageData, source.width, source.height, verticalRect, side, DIGIT_READER, locatorOptions)
            : band ? TROPHY_LOCATOR.locateBand(readBandImageData(band), band, source.width, source.height, DIGIT_READER, locatorOptions)
              : { rect: null, reason: "invalid-search-band" };
          if (!located.reason && located.rect) {
            const refinedRect = normalizeRect(located.rect, source.width, source.height);
            const centerDistanceX = refinedRect && Math.abs(refinedRect.x + refinedRect.width / 2 - (correctedRect.x + correctedRect.width / 2));
            const centerDistanceY = refinedRect && Math.abs(refinedRect.y + refinedRect.height / 2 - (correctedRect.y + correctedRect.height / 2));
            const staysWithCandidate = geometryMode !== "pixel-content" || (refinedRect &&
              centerDistanceX <= Math.max(correctedRect.width * .75, correctedRect.height * 1.5) &&
              centerDistanceY <= Math.max(correctedRect.height * 1.5, correctedRect.width * .35));
            if (staysWithCandidate) rect = refinedRect;
            else locator.reason = "refinement-rejected-outside-selected-candidate";
            refinementAccepted = Boolean(staysWithCandidate);
          }
          locator = { ...locator, method: located.recovery?.method || (located.reason ? locator.method : "adaptive-components"), variantId,
            marginPercent, initialRect, correctedRect, selectedRect: rect, reason: located.reason || locator.reason || located.segmented?.warnings?.join(",") || null,
            recovery: located.recovery || null, segmentation: located.segmented || null,
            refinementAccepted,
            edgeSafePadding: located.edgeSafePadding || null,
            iconRejection: located.iconRejection || located.segmented?.iconRejection || null };
        }
        if (!rect || rect.width < 2 || rect.height < 2) {
          diagnostics[field] = { field, initialRect, correctedRect, rect: null, locator, raw: "", value: "", confidence: null, ms: Math.round(performance.now() - fieldStarted),
            warning: `zone-not-located:${locator.reason || "invalid-rectangle"}`, uncertainty: "localisation", ocrSkipped: true };
          continue;
        }
        const engine = await getWorker();
        const original = crop(source, initialRect || rect, 1, false);
        const originalPreview = original?.toDataURL("image/jpeg", .86) || "";
        if (original) original.width = original.height = 1;
        const corrected = correctedRect && (correctedRect.x !== initialRect?.x || correctedRect.y !== initialRect?.y || correctedRect.width !== initialRect?.width || correctedRect.height !== initialRect?.height)
          ? crop(source, correctedRect, 1, false) : null;
        const correctedPreview = corrected?.toDataURL("image/jpeg", .86) || "";
        if (corrected) corrected.width = corrected.height = 1;
        const sourceCrop = options.compareOcr ? crop(source, rect, 1, false) : null;
        const preprocessed = crop(source, rect, 3, true);
        if (!preprocessed) {
          diagnostics[field] = { field, initialRect, rect, locator, raw: "", value: "", confidence: null, ms: Math.round(performance.now() - fieldStarted),
            originalPreview, warning: "crop-unavailable", uncertainty: "decoupage" };
          continue;
        }
        let ocrComparison = null;
        const output = await (async () => {
          if (options.compareOcr) {
            if (!OCR_EXPERIMENT) throw new Error("Le comparateur OCR expérimental n’est pas chargé.");
            try {
              ocrComparison = await OCR_EXPERIMENT.compare(sourceCrop, preprocessed, engine, DIGIT_READER,
                (step) => onProgress({ status: `Comparaison OCR — ${field} · ${step.strategy} (${step.index}/${step.total})`, progress: .08 + (index + step.index / step.total) / selected.length * .85 }), options.ocrStrategies);
              for (const item of ocrComparison.strategies) calls.push({ field, strategy: item.strategy, ms: item.ms, confidence: item.confidence ?? null });
              const reference = ocrComparison.strategies.find((item) => item.strategy === "reference");
              return { result: { data: { text: reference?.raw || "", confidence: reference?.confidence ?? null } }, ms: reference?.ms || 0 };
            } finally { if (sourceCrop) sourceCrop.width = sourceCrop.height = 1; }
          }
          await engine.setParameters({ tessedit_pageseg_mode: "7", preserve_interword_spaces: "1", tessedit_char_whitelist: "0123456789" });
          const t0 = performance.now();
          const result = await engine.recognize(preprocessed);
          const ms = Math.round(performance.now() - t0);
          calls.push({ field, ms, confidence: result.data?.confidence ?? null });
          return { result, ms };
        })();
        const raw = String(output.result.data?.text || "").replace(/\s+/g, " ").trim();
        const rawDigits = raw.replace(/\D/g, ""), candidate = numericRead(raw), valid = candidate.length === expected[field];
        const warnings = [];
        if (locator.reason) warnings.push(`locator-fallback:${locator.reason}`);
        else if (locator.method === "proportional-layout-fallback") warnings.push("proportional-layout-fallback");
        if (!valid) warnings.push(rawDigits ? "unexpected-digit-count" : "no-numeric-read");
        if ((output.result.data?.confidence ?? 0) < 60) warnings.push("low-ocr-confidence");
        const warning = warnings.join("; ") || null;
        diagnostics[field] = { field, initialRect, correctedRect, rect, locator, originalPreview, correctedPreview,
          preview: preprocessed.toDataURL("image/jpeg", .86), raw, candidate, value: valid ? candidate : "",
          confidence: output.result.data?.confidence ?? null, ms: Math.round(performance.now() - fieldStarted), ocrMs: output.ms,
          ...(ocrComparison ? { ocrComparison, ocrSourcePreview: ocrComparison.strategies.find((item) => item.strategy === "reference")?.preview || "", ocrRectFrozen: true } : {}),
          preprocessing: { scale: 3, grayscale: true, contrast: 1.7, whitelist: "0123456789", psm: 7 },
          warning, warnings, uncertainty: warnings.some((item) => item.startsWith("locator-") || item === "proportional-layout-fallback") ? "localisation"
            : warnings.length ? (warnings.includes("no-numeric-read") || warnings.includes("unexpected-digit-count") ? "validation-numerique" : "lecture-ocr") : null };
        preprocessed.width = preprocessed.height = 1;
      }
      return { engine: "numeric", fields: diagnostics, dimensions: { width: source.width, height: source.height },
        metrics: { engine: "Tesseract.js v5 local numeric-only laboratory", totalMs: Math.round(performance.now() - started), calls,
          selectedFields: selected, anchors: geometryMode === "pixel-content" ? "colored glyph component boxes" : "none", locator: geometryMode === "pixel-content" ? geometry?.method : localized.method,
          geometryMode, analysisDimensions: geometry?.analysisDimensions || null, variantId, marginPercent } };
    } finally { source.close?.(); }
  }

  async function compareScoreLocators(file, fields, onProgress = () => {}) {
    const selected = [...new Set(Array.isArray(fields) ? fields : [])].filter((field) => field === "localScore" || field === "opponentScore");
    if (!selected.length) throw new Error("Sélectionne au moins un score.");
    if (!CORE || !SCORE_LOCATOR) throw new Error("Le localisateur expérimental des scores n’est pas chargé.");
    const started = performance.now(), source = await decode(file), fieldsResult = {};
    try {
      const localized = CORE.locateZones([], source.width, source.height);
      const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      for (const [index, field] of selected.entries()) {
        onProgress({ status: `Localisation expérimentale — ${field} (${index + 1}/${selected.length})`, progress: (index + .4) / selected.length });
        const initialRect = normalizeRect(localized.zones[field], source.width, source.height);
        const result = SCORE_LOCATOR.locate(imageData, field, initialRect);
        const makePreview = (rect) => {
          if (!rect) return "";
          const cropCanvas = document.createElement("canvas"); cropCanvas.width = Math.max(1, Math.round(rect.width)); cropCanvas.height = Math.max(1, Math.round(rect.height));
          cropCanvas.getContext("2d").drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, cropCanvas.width, cropCanvas.height);
          const preview = cropCanvas.toDataURL("image/jpeg", .9); cropCanvas.width = cropCanvas.height = 1; return preview;
        };
        fieldsResult[field] = { ...result, pipelineDiagnostics: SCORE_LOCATOR.diagnoseSearch(imageData, result.searchRegion), proportionalRect: initialRect, proportionalPreview: makePreview(initialRect),
          experimentalPreview: makePreview(result.finalRect), layout: localized.layout, layoutMethod: localized.method,
          anchorsFound: localized.anchorsFound };
      }
      canvas.width = canvas.height = 1;
      onProgress({ progress: 1 });
      return { dimensions: { width: source.width, height: source.height }, layout: localized.layout,
        totalMs: Math.round(performance.now() - started), fields: fieldsResult };
    } finally { source.close?.(); }
  }

  async function compareScoreLocatorsV020(file, fields, variants, onProgress = () => {}) {
    const selected = [...new Set(Array.isArray(fields) ? fields : [])].filter((field) =>
      field === "localScore" || field === "opponentScore");
    const enabled = [...new Set(Array.isArray(variants) ? variants : [])].filter((variant) =>
      ["geometry", "anchored", "joint"].includes(variant));
    if (!selected.length) throw new Error("Sélectionne au moins un score.");
    if (!enabled.length) throw new Error("Sélectionne au moins une variante V0.2.0.");
    if (!CORE || !SCORE_LOCATOR_V020) throw new Error("Le localisateur expérimental V0.2.0 n’est pas chargé.");
    const started = performance.now(), source = await decode(file);
    try {
      const localized = CORE.locateZones([], source.width, source.height);
      const proportionalRects = Object.fromEntries(["localScore", "opponentScore"].map((field) =>
        [field, normalizeRect(localized.zones[field], source.width, source.height)]));
      const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
      const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      onProgress({ status: "V0.2.0 — regroupement, ancrage et comparaison conjointe", progress: .2 });
      const comparison = SCORE_LOCATOR_V020.compare(imageData, selected, proportionalRects, enabled);
      const preview = (rect) => {
        if (!rect) return "";
        const output = document.createElement("canvas");
        output.width = Math.max(1, Math.round(rect.width)); output.height = Math.max(1, Math.round(rect.height));
        output.getContext("2d").drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, output.width, output.height);
        const url = output.toDataURL("image/jpeg", .9); output.width = output.height = 1; return url;
      };
      for (const variant of Object.keys(comparison.variants)) {
        for (const [field, result] of Object.entries(comparison.variants[variant].fields)) {
          const baseline = proportionalRects[field];
          result.proportionalRect = baseline; result.proportionalPreview = preview(baseline);
          result.experimentalPreview = result.localized ? preview(result.finalRect) : "";
          result.candidatePreview = !result.localized && result.diagnosticCandidateRect ? preview(result.diagnosticCandidateRect) : "";
          result.layout = localized.layout; result.layoutMethod = localized.method;
        }
      }
      canvas.width = canvas.height = 1; onProgress({ progress: 1 });
      return { ...comparison, dimensions: { width: source.width, height: source.height }, layout: localized.layout,
        totalMs: Math.round(performance.now() - started) };
    } finally { source.close?.(); }
  }

  async function measureScoreColorRegion(file, rect) {
    if (!SCORE_LOCATOR?.analyzeColorRegion) throw new Error("Outil de mesure colorimétrique indisponible.");
    const source = await decode(file);
    try {
      const canvas = document.createElement("canvas"); canvas.width = source.width; canvas.height = source.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(source, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const analysis = SCORE_LOCATOR.analyzeColorRegion(imageData, rect);
      canvas.width = canvas.height = 1;
      return { ...analysis, maskPreview: SCORE_LOCATOR.renderDiagnosticMask(analysis), dimensions: { width: source.width, height: source.height } };
    } finally { source.close?.(); }
  }

  async function release() {
    activeProgress = () => {};
    if (worker) { await worker.terminate(); worker = null; }
    workerPromise = null;
  }
  window.WarResultsVisionEngine = { analyze, analyzeField, createIdentityOcrTrial, loadIdentityCandidate, analyzeIdentityTrial, selectIdentityCrop, locateLaboratoryField, locateIdentityExperiment, rankIdentityExperiment, locateNumericFields, analyzeNumericFields, compareScoreLocators,
    compareScoreLocatorsV020, measureScoreColorRegion, compareTrophyLocators, release, version: VERSION };
})();

