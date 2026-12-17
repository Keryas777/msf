/* Experimental orchestration for Template Matching; deliberately separate from production OCR. */
(function (root) {
  "use strict";
  const fields = ["localScore", "opponentScore", "localTrophies", "opponentTrophies"];
  const labels = { localScore: "Score LoSP", opponentScore: "Score adverse", localTrophies: "Trophées LoSP", opponentTrophies: "Trophées adverses" };
  const reps = ["native", "normalized", "sheared"], corpora = ["score", "trophy", "mixed"];
  const thresholdTools = root.WarResultsTemplateMatchingThresholds;
  const $ = (s) => root.document.querySelector(s);
  let files = [], lastReport = null, libraryPromise = null, morphologyReferences = null, morphologyGlyphDescriptors = new WeakMap(), fieldPreviews = new Map(),
    glyphPreviewPayloads = new WeakMap(), previewPayloads = new Map(), previewIdsByDimensions = new Map(), nextPreviewId = 1, activeContext = { stage: "idle" };
  const status = (s, error = false) => { const el = $("#templateMatchingStatus"); if (el) { el.textContent = s; el.classList.toggle("is-error", error); } };
  function selectedThreshold() {
    const preset = $("#templateMatchingThresholdPreset")?.value || "0.025";
    const value = Number(preset === "custom" ? $("#templateMatchingCustomThreshold")?.value : preset);
    if (!Number.isFinite(value) || value < 0 || value > 0.1) throw new RangeError("Le seuil doit être compris entre 0 et 0,100.");
    return value;
  }
  function reportThresholds(report) { return report?.configurations?.fieldThresholds || Number(report?.configurations?.selectedThreshold ?? 0.025); }
  function updateThresholdResults() {
    if (!lastReport || !thresholdTools) return;
    let threshold;
    try { threshold = selectedThreshold(); }
    catch (error) { status(error.message, true); return; }
    lastReport.configurations.fieldThresholds = null;
    lastReport.configurations.profile = { id: "custom", version: null };
    thresholdTools.applyThreshold(lastReport, threshold);
    applyMorphologyThreshold(lastReport, threshold);
    lastReport.configurations.selectedThreshold = threshold;
    const fields = $("#templateMatchingResults").querySelectorAll("details.tm-field");
    fields.forEach((fieldElement, fieldIndex) => {
      const field = lastReport.fields[fieldIndex]; if (!field) return;
      fieldElement.querySelectorAll("details.tm-config").forEach((configElement, configIndex) => {
        const config = field.configurations[configIndex]; if (!config) return;
        const summary = configElement.querySelector(":scope > summary");
        if (summary) summary.textContent = `${strategyLabel(config.maskStrategy)} · ${config.representation} · corpus ${config.corpus} · ${config.exclusion === "capture" ? "capture source exclue" : "bibliothèque complète"} · visuel ${config.reconstructed}${config.morphologyVersion ? ` · + morphologie V1.5 (${config.morphologicalReconstructed || "calculée"})` : ""}`;
        configElement.querySelectorAll("article.tm-glyph").forEach((article, glyphIndex) => {
          const glyph = config.glyphResults[glyphIndex]; if (!glyph) return;
          const strong = article.querySelector("strong"); if (strong) strong.textContent = `Position ${glyphIndex + 1}: ${glyph.proposedDigit ?? "abstention"}`;
          const reason = article.querySelector("[data-tm-ambiguity]"); if (reason) reason.textContent = glyph.ambiguity || "";
          const morphologyFinal = article.querySelector("[data-tm-morph-final]");
          if (morphologyFinal && glyph.morphology?.finalDecision) morphologyFinal.textContent = `Décision V1.5 : ${glyph.morphology.finalDecision.proposedDigit ?? "abstention"} · ${glyph.morphology.finalDecision.reason}`;
          const morphologyDetail = article.querySelector("[data-tm-morph-detail]");
          if (morphologyDetail && glyph.morphology?.finalDecision) morphologyDetail.textContent = morphologyFinal?.textContent || "";
        });
      });
    });
    evaluate(lastReport, lastReport.fields[0] || { configurations: [] });
  }
  const b64 = (value) => root.WarResultsTemplateMatching.decodeBase64(value);
  const asMask = (data) => ({ mask: data.mask ? root.WarResultsTemplateMatching.decodeBytes(data.mask) : root.WarResultsTemplateMatching.maskFromRgba(data.rgba, data.width, data.height), width: data.width, height: data.height });
  async function loadLibrary() {
    if (!libraryPromise) libraryPromise = root.fetch("./data/numeric-references/manifest.json").then((r) => { if (!r.ok) throw new Error(`Manifeste permanent indisponible (${r.status}).`); return r.json(); }).then(async (manifest) => {
      if (manifest.schema !== "msf-numeric-reference-manifest" || !manifest.libraryPath || !manifest.sha256) throw new Error("Manifeste de références invalide.");
      const response = await root.fetch(`./data/numeric-references/${manifest.libraryPath}`); if (!response.ok) throw new Error(`Bibliothèque permanente indisponible (${response.status}).`);
      const bytes = new Uint8Array(await response.arrayBuffer()), digest = [...new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
      if (digest !== manifest.sha256 || bytes.length !== manifest.sizeBytes) throw new Error("L’intégrité de la bibliothèque permanente ne correspond pas au manifeste.");
      const lib = JSON.parse(new TextDecoder().decode(bytes));
      if (lib.schema !== "msf-numeric-glyph-library" || lib.schemaVersion !== 1 || !Array.isArray(lib.references)) throw new Error("Schéma de bibliothèque permanente invalide.");
      const invalid = lib.references.filter((r) => !/^\d$/.test(String(r.digit)) || r.metadata?.status !== "manually-validated" || r.metadata?.synthetic || !r.source?.captureId || !r.native?.rgba || !r.native?.mask || !r.normalized?.rgba || !r.sheared?.rgba);
      if (invalid.length) throw new Error(`${invalid.length} référence(s) permanente(s) invalide(s).`);
      if (lib.references.length !== manifest.referenceCount) throw new Error("Le nombre de références ne correspond pas au manifeste.");
      return { ...lib, manifest };
    });
    return libraryPromise;
  }
  async function bytesFor(file) { return root.WarResultsNumericLibrary.readFileBytes(file); }
  async function hash(bytes) {
    const digest = await root.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function bytesToBase64(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return root.btoa(binary);
  }
  async function decode(file) {
    if (root.createImageBitmap) return root.createImageBitmap(file);
    return new Promise((resolve, reject) => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { URL.revokeObjectURL(url); resolve(img); }; img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Capture illisible.")); }; img.src = url; });
  }
  function groupsFor(field, localized, rect, pixels) {
    if (field.endsWith("Score")) return { groups: (localized.glyphs || []).map((b) => ({ ...b, x: b.x - rect.x, y: b.y - rect.y })), diagnostics: null };
    let groups = [];
    if (localized.locatorDiagnostics?.segmentationCoordinateSpace === "capture-image-pixels") {
      groups = (localized.locatorDiagnostics.segmentation?.bounds || []).map((b) => ({ ...b, x: b.x - rect.x, y: b.y - rect.y }));
    } else {
      const bounds = localized.diagnostics?.segmentation?.bounds, band = localized.diagnostics?.segmentationBandRect;
      groups = Array.isArray(bounds) && band ? bounds.map((b) => ({ ...b, x: band.x + b.x - rect.x, y: band.y + b.y - rect.y })) : [];
    }
    if (!field.endsWith("Trophies") || localized.usedStrategy !== "icon-anchored-total" || !groups.length || !pixels) return { groups, diagnostics: null };
    const library = root.WarResultsNumericLibrary, locator = root.WarResultsTrophyLocatorExperiment;
    const reader = library?.componentReaderForField(field, pixels);
    if (!reader || typeof locator?.refineGlyphGroupsFromNativeComponents !== "function") return { groups, diagnostics: {
      method: "native-crop-component-geometry", groupCountBefore: groups.length, groupCountAfter: groups.length,
      nativeComponentCount: null, changed: false, reason: "native-component-reader-unavailable", groups: [] } };
    const nativeComponents = library.componentLabels(reader.foreground(pixels, "trophy"), pixels.width, pixels.height).boxes;
    return locator.refineGlyphGroupsFromNativeComponents(groups, nativeComponents);
  }
  async function extract(file, field, includeOwnershipDiagnostics = false, strategy = "current", localizedOverride = null, currentExtraction = null, trophyLocatorStrategy = "current") {
    const located = localizedOverride ? { fields: { [field]: localizedOverride } } : await root.WarResultsVisionEngine.locateNumericFields(file, [field], () => {}, { trophyStrategy: trophyLocatorStrategy });
    const result = located.fields?.[field], rect = result?.finalRect;
    if (result?.status !== "localized" || !rect) return { error: result?.reason || result?.status || "localization-failed", failureClass: "not-localized", localizationStatus: result?.status || "failed" };
    const image = await decode(file);
    let canvas = null;
    try {
      let pixels = null, lastReadError = null, firstReadFailure = null;
      const resourceRecoveries = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        canvas = root.document.createElement("canvas"); canvas.width = Math.round(rect.width); canvas.height = Math.round(rect.height);
        try {
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx || canvas.width < 1 || canvas.height < 1) throw new DOMException("Canvas ou contexte invalide.", "InvalidStateError");
          ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
          pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
          if (attempt) resourceRecoveries.push({ step: "field-crop-getImageData", attempt: attempt + 1, recovered: true,
            previousError: firstReadFailure });
          break;
        } catch (error) {
          lastReadError = error; canvas.width = canvas.height = 1; canvas = null;
          if (attempt === 0) firstReadFailure = { name: error?.name || "Error", message: error?.message || String(error) };
          if (attempt === 1) {
            error.resourceDiagnostics = { step: "field-crop-getImageData", attempts: 2,
              captureWidth: image.width, captureHeight: image.height, canvasWidth: Math.round(rect.width), canvasHeight: Math.round(rect.height), rect,
              previousError: firstReadFailure };
            throw error;
          }
        }
      }
      if (!pixels) throw lastReadError || new Error("Lecture des pixels indisponible.");
      const grouping = groupsFor(field, result, rect, pixels), groups = grouping.groups;
      if (!groups.length) return { error: "physical-groups-unavailable", failureClass: "not-segmented", localizationStatus: "localized", resourceRecoveries };
      const reader = root.WarResultsNumericLibrary.componentReaderForField(field, pixels);
      const extracted = root.WarResultsNumericLibrary.extractGlyphsFromBoundsWithStrategy(pixels, field.endsWith("Score") ? "score" : "trophy", groups, reader,
        { strategy, includeOwnershipDiagnostics, currentExtraction });
      let ownershipDiagnostics = null;
      if (includeOwnershipDiagnostics && extracted.ownershipDiagnostics) {
        const measured = extracted.ownershipDiagnostics, scaleX = rect.width / canvas.width, scaleY = rect.height / canvas.height;
        const toCaptureBounds = (box) => ({ x: rect.x + box.x * scaleX, y: rect.y + box.y * scaleY,
          width: box.width * scaleX, height: box.height * scaleY });
        ownershipDiagnostics = { ...measured, captureCoordinateSpace: "original-image-pixels",
          sourceImageDimensions: { width: image.width, height: image.height },
          sourceCropRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          rasterToSourceScale: { x: scaleX, y: scaleY },
          fieldRaster: { width: canvas.width, height: canvas.height, pixelFormat: "RGBA8",
            channelOrder: "RGBA", rowOrder: "top-to-bottom", encoding: "base64-row-major",
            rgbaBase64: bytesToBase64(pixels.data) },
          foregroundMask: { width: canvas.width, height: canvas.height, encoding: measured.foregroundMaskEncoding,
            foregroundPixelCount: measured.foregroundPixelCount, runs: measured.foregroundRuns },
          positions: measured.positions.map((position) => ({ ...position, captureBounds: toCaptureBounds(position.clippedBounds) })) };
      }
      const cropPreview = canvas.toDataURL("image/png");
      return { rect, extracted, ownershipDiagnostics, segmentationDiagnostics: grouping.diagnostics, cropPreview,
        dimensions: { width: image.width, height: image.height }, warnings: result.warnings || [], resourceRecoveries };
    } finally { if (canvas) canvas.width = canvas.height = 1; image.close?.(); }
  }
  function checked(attr) { return [...root.document.querySelectorAll(`[${attr}]:checked`)].map((e) => e.getAttribute(attr)); }
  function selectedFields() { return [...root.document.querySelectorAll("#laboratoryFields input[data-lab-field]:checked")].map((e) => e.dataset.labField).filter((f) => fields.includes(f)); }
  const strategyLabels = { current: "Masque actuel — référence", "green-otsu": "Canal vert + Otsu", adaptive: "Masque adaptatif V1.2",
    "adaptive-quality": "Masque adaptatif qualitatif V1.4" };
  function strategyLabel(strategy) { return strategyLabels[strategy] || strategy || strategyLabels.current; }
  function pixelDifference(referenceRuns, comparisonRuns, width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return null;
    const reference = new Uint8Array(width * height), comparison = new Uint8Array(width * height);
    const paint = (mask, runs) => { for (const [y, x, length] of runs || []) if (y >= 0 && y < height)
      mask.fill(1, y * width + Math.max(0, x), y * width + Math.min(width, x + length)); };
    paint(reference, referenceRuns); paint(comparison, comparisonRuns);
    let added = 0, removed = 0;
    for (let index = 0; index < reference.length; index++) {
      if (comparison[index] && !reference[index]) added++;
      else if (reference[index] && !comparison[index]) removed++;
    }
    return { added, removed };
  }
  function maskPreview(diagnostics) {
    const raster = diagnostics?.fieldRaster; if (!raster?.rgbaBase64) return null;
    const pixels = new Uint8Array(raster.width * raster.height * 4);
    for (const [y, x, length] of diagnostics.foregroundRuns || []) for (let dx = 0; dx < length; dx++) {
      const offset = (y * raster.width + x + dx) * 4; pixels.set([255, 201, 72, 255], offset);
    }
    return bytesToBase64(pixels);
  }
  function previewIdFor(bytes, width, height) {
    const dimensionKey = `${width}x${height}`;
    let entries = previewIdsByDimensions.get(dimensionKey);
    if (!entries) { entries = new Map(); previewIdsByDimensions.set(dimensionKey, entries); }
    let id = entries.get(bytes);
    if (!id) { id = `tm-preview-${nextPreviewId++}`; entries.set(bytes, id); previewPayloads.set(id, { bytes, width, height }); }
    return id;
  }
  function canvasPreview(bytes, width, height, context = {}) {
    if (typeof bytes !== "string" || !bytes) return `<span class="tm-preview-unavailable" role="img" aria-label="Aperçu indisponible">Aperçu indisponible · ${context.reason || "données graphiques absentes"}</span>`;
    const encodedContext = encodeURIComponent(JSON.stringify(context));
    const id = previewIdFor(bytes, width, height);
    return `<canvas class="tm-reference-preview" width="1" height="1" data-preview-id="${id}" data-preview-width="${width}" data-preview-height="${height}" data-preview-context="${encodedContext}"></canvas>`;
  }
  function previewIsExpanded(canvas, scope) {
    for (let node = canvas; node; node = node.parentElement) {
      if (node.tagName === "DETAILS" && !node.open) return false;
      if (node === scope) return true;
    }
    return scope === root.document;
  }
  function renderPreviewCanvases(report, scope = root.document) {
    for (const canvas of scope.querySelectorAll("canvas[data-preview-id]:not([data-preview-rendered]):not([data-preview-failed])")) {
      if (!previewIsExpanded(canvas, scope)) continue;
      const context = JSON.parse(decodeURIComponent(canvas.dataset.previewContext || "%7B%7D"));
      const asset = previewPayloads.get(canvas.dataset.previewId);
      if (!asset) { canvas.dataset.previewFailed = "true"; continue; }
      const w = Number(canvas.dataset.previewWidth), h = Number(canvas.dataset.previewHeight), preview = asset.bytes;
      activeContext = { ...context, stage: "preview-decode", functionName: "decodeBase64 → atob", data: { type: "base64 string", length: preview.length, width: w, height: h } };
      try {
        const bytes = b64(preview);
        activeContext = { ...activeContext, stage: "preview-paint", functionName: "ImageData / putImageData", data: { type: bytes.constructor?.name || typeof bytes, length: bytes.length, width: w, height: h } };
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(bytes), w, h), 0, 0);
        canvas.dataset.previewRendered = "true";
      } catch (error) {
        report.diagnostics.push({ ...activeContext, error: { name: error?.name || "Error", message: error?.message || String(error), stack: error?.stack || null } });
        report.previewFailureCount = (report.previewFailureCount || 0) + 1;
        canvas.width = canvas.height = 1; canvas.dataset.previewFailed = "true";
      }
    }
  }
  function releasePreviewCanvases(scope) {
    for (const canvas of scope.querySelectorAll("canvas[data-preview-rendered]")) {
      canvas.width = canvas.height = 1; canvas.removeAttribute("data-preview-rendered");
    }
  }
  function evaluate(report, fieldResult) {
    thresholdTools.applyThreshold(report, reportThresholds(report));
    const truth = String(fieldResult.truth || "").replace(/\D/g, "");
    for (const run of fieldResult.configurations) {
      run.evaluation = truth ? { truth, exactField: run.reconstructed === truth,
        glyphs: run.glyphResults.map((g, i) => ({ position: i, correct: g.proposedDigit === truth[i] })) } : null;
    }
    const totals = { glyphs: 0, correct: 0, errors: 0, abstentions: 0 };
    for (const field of report.fields) {
      const truth = String(field.truth || "").replace(/\D/g, "");
      for (const config of field.configurations || []) for (let i = 0, length = Math.max(truth.length, config.glyphResults.length); i < length; i++) {
        const proposed = config.glyphResults[i]?.proposedDigit ?? null, expected = truth[i];
        if (expected == null && !truth) continue;
        totals.glyphs++;
        if (proposed == null) totals.abstentions++;
        else if (expected != null && proposed === expected) totals.correct++;
        else totals.errors++;
      }
    }
    $("#templateMatchingSummary").textContent = `Champs ${report.fields.length} · glyphes évalués ${totals.glyphs} · exacts ${totals.correct}/${totals.glyphs} · erreurs ${totals.errors} · abstentions ${totals.abstentions} · ${report.elapsedMs} ms. Les scores sont des indices visuels, pas des probabilités.`;
    renderConfigurationSummary(report);
    renderThresholdSummary(report);
  }
  function applyMorphologyThreshold(report, threshold) {
    const api = root.WarResultsTemplateMatchingMorphology;
    if (!api) return;
    for (const field of report?.fields || []) for (const config of field.configurations || []) {
      const fieldThreshold = typeof threshold === "number" ? threshold : Number(threshold?.[field.field] ?? threshold?.default);
      let accepted = 0, interventions = 0, elapsedMs = 0;
      for (const glyph of config.glyphResults || []) {
        if (!glyph.morphology?.rank) continue;
        api.applyThreshold(glyph, fieldThreshold);
        const decision = glyph.morphology.finalDecision;
        if (decision.proposedDigit != null) accepted++;
        if (decision.intervened) interventions++;
        elapsedMs += Number(glyph.morphology.elapsedMs) || 0;
      }
      if (config.morphologyVersion) config.morphologySummary = { accepted, interventions, abstentions: config.glyphResults.length - accepted, elapsedMs };
    }
  }
  function renderConfigurationSummary(report) {
    const target = $("#templateMatchingConfigurationSummary"); if (!target) return;
    const groups = new Map();
    for (const field of report.fields) for (const config of field.configurations || []) {
      const key = [config.maskStrategy || "current", config.representation, config.corpus, config.exclusion].join("|");
      if (!groups.has(key)) groups.set(key, { maskStrategy: config.maskStrategy || "current", representation: config.representation, corpus: config.corpus, exclusion: config.exclusion,
        exactFields: 0, evaluatedFields: 0, evaluatedGlyphs: 0, correctGlyphs: 0, errors: 0, abstentions: 0, elapsedMs: 0,
        morphologyVersion: config.morphologyVersion || null, morphologyCorrect: 0, morphologyErrors: 0, morphologyAbstentions: 0,
        morphologyAccepted: 0, morphologyInterventions: 0, morphologyElapsedMs: 0 });
      if (config.morphologyVersion) groups.get(key).morphologyVersion = config.morphologyVersion;
      const total = groups.get(key), truth = String(field.truth || "").replace(/\D/g, "");
      total.elapsedMs += Number(config.elapsedMs) || 0;
      total.morphologyElapsedMs += Number(config.morphologySummary?.elapsedMs) || 0;
      total.morphologyInterventions += Number(config.morphologySummary?.interventions) || 0;
      if (truth) { total.evaluatedFields++; if (config.reconstructed === truth) total.exactFields++; }
      for (let i = 0, length = Math.max(truth.length, (config.glyphResults || []).length); i < length; i++) {
        const glyph = config.glyphResults[i] || {}, expected = truth[i];
        if (expected == null && !truth) continue;
        total.evaluatedGlyphs++;
        if (expected != null && glyph.proposedDigit === expected) total.correctGlyphs++;
        else if (glyph.proposedDigit == null) total.abstentions++;
        else total.errors++;
        const morphDigit = glyph.morphology?.finalDecision?.proposedDigit;
        if (expected != null && glyph.morphology?.rank) {
          if (morphDigit === expected) total.morphologyCorrect++;
          else if (morphDigit == null) total.morphologyAbstentions++;
          else total.morphologyErrors++;
          if (morphDigit != null) total.morphologyAccepted++;
          if (glyph.morphology.finalDecision.intervened) total.morphologyInterventions++;
        }
      }
    }
    const rows = [...groups.values()];
    if (!rows.length) { target.innerHTML = ""; return; }
    target.innerHTML = `<h4>Comparaison synthétique des configurations</h4><div class="tm-summary-scroll"><table class="tm-summary-table"><thead><tr><th>Masque</th><th>Représentation</th><th>Corpus</th><th>Références</th><th>Glyphes exacts</th><th>Champs exacts</th><th>Erreurs</th><th>Abstentions</th><th>V1.5 · exacts / erreurs / abstentions / interventions</th><th>Temps visuel / morphologie</th></tr></thead><tbody>${rows.map((r) => `<tr><th>${strategyLabel(r.maskStrategy)}</th><td>${r.representation}</td><td>${r.corpus}</td><td>${r.exclusion === "capture" ? "capture exclue" : "complet"}</td><td>${r.correctGlyphs}/${r.evaluatedGlyphs}${r.evaluatedGlyphs ? ` (${Math.round(100 * r.correctGlyphs / r.evaluatedGlyphs)} %)` : ""}</td><td>${r.exactFields}/${r.evaluatedFields}${r.evaluatedFields ? ` (${Math.round(100 * r.exactFields / r.evaluatedFields)} %)` : ""}</td><td>${r.errors}</td><td>${r.abstentions}</td><td>${r.morphologyVersion ? `${r.morphologyCorrect} / ${r.morphologyErrors} / ${r.morphologyAbstentions} / ${r.morphologyInterventions}` : "—"}</td><td>${Math.round(r.elapsedMs)} / ${r.morphologyVersion ? Math.round(r.morphologyElapsedMs) : "—"} ms</td></tr>`).join("")}</tbody></table></div>`;
  }
  function renderThresholdSummary(report) {
    const target = $("#templateMatchingThresholdSummary");
    if (!target || !report.thresholdAnalysis) return;
    const allRows = report.thresholdAnalysis.simulatedThresholds || [];
    const configurations = allRows[0]?.configurations || [];
    const previous = target.querySelector("#tmThresholdConfiguration")?.value;
    const options = configurations.map((item) => {
      const provenance = item.exclusion === "capture" ? "capture exclue" : "bibliothèque complète";
      return `<option value="${item.maskStrategy || "current"}|${item.representation}|${item.corpus}|${item.exclusion}">${strategyLabel(item.maskStrategy)} · ${item.representation} · ${item.corpus} · ${provenance}</option>`;
    }).join("");
    target.innerHTML = `<details class="tm-threshold-results"><summary>Comparer les seuils calculés · sans nouvelle reconnaissance ni nouveau calcul morphologique</summary><label for="tmThresholdConfiguration">Configuration</label><select id="tmThresholdConfiguration">${options}</select><div class="tm-summary-scroll"><table class="tm-summary-table"><thead><tr><th>Seuil</th><th>Positions</th><th>Exploitables</th><th>Meilleur candidat correct</th><th>Acceptés</th><th>Erreurs acceptées</th><th>Abstentions seuil</th><th>Isolation</th><th>Classes manquantes</th><th>Champs exacts</th><th>Précision</th><th>Couverture</th><th>V1.5 · acceptés / erreurs / abstentions / interventions</th></tr></thead><tbody id="tmThresholdRows"></tbody></table></div></details>`;
    const select = target.querySelector("#tmThresholdConfiguration");
    if (previous && configurations.some((item) => `${item.maskStrategy || "current"}|${item.representation}|${item.corpus}|${item.exclusion}` === previous)) select.value = previous;
    const renderRows = () => {
      const key = select.value;
      const rows = allRows.map((snapshot) => ({ threshold: snapshot.threshold,
        config: snapshot.configurations.find((item) => `${item.maskStrategy || "current"}|${item.representation}|${item.corpus}|${item.exclusion}` === key) })).filter((row) => row.config);
      target.querySelector("#tmThresholdRows").innerHTML = rows.map(({ threshold, config }) => {
        const pct = (value) => value == null ? "—" : `${(value * 100).toFixed(1)} %`;
        return `<tr><th>${threshold.toFixed(3).replace(".", ",")}</th><td>${config.positionsExpected}</td><td>${config.glyphsExploitable}</td><td>${config.bestCandidatesCorrect}</td><td>${config.accepted}</td><td>${config.acceptedErrors}</td><td>${config.thresholdAbstentions}</td><td>${config.isolationAbstentions}</td><td>${config.missingClassAbstentions}</td><td>${config.exactFields}/${config.evaluatedFields || "—"}</td><td>${config.precisionAmongAccepted == null ? "—" : pct(config.precisionAmongAccepted)}</td><td>${config.coverage == null ? "—" : pct(config.coverage)}</td><td>${config.morphologyEvaluated ? `${config.morphologyAccepted} / ${config.morphologyAcceptedErrors} / ${config.morphologyAbstentions} / ${config.morphologyInterventions}` : "—"}</td></tr>`;
      }).join("");
    };
    select.addEventListener("change", renderRows); renderRows();
  }
  function morphologyMarkup(result) {
    if (!result) return "";
    if (result.error) return `<small class="tm-morphology-summary">V1.5 indisponible · ${result.error.message}</small>`;
    const rank = result.rank, decision = result.finalDecision;
    if (!rank) return "";
    const best = rank.best, second = rank.second, measures = rank.measurements || {};
    const finalText = decision ? `Décision V1.5 : ${decision.proposedDigit ?? "abstention"} · ${decision.reason}` : "Décision V1.5 en attente";
    const classes = (rank.classes || []).slice(0, 5).map((item) => `${item.digit}: ${item.distance.toFixed(3)}`).join(" · ");
    const holes = (measures.enclosedBackground4Connected || []).map((item) => `y=${item.centerY.toFixed(2)}, aire=${item.area}`).join("; ") || "aucune cavité fermée détectée";
    return `<small class="tm-morphology-summary">V1.5 · ${best?.digit ?? "—"} (d ${best?.distance?.toFixed(3) ?? "—"}) · second ${second?.digit ?? "—"} · marge ${rank.margin?.toFixed(3) ?? "—"} · <span data-tm-morph-final>${finalText}</span></small><details class="tm-morphology-details"><summary>Descripteurs et décision morphologique · ${result.elapsedMs?.toFixed(2) ?? "—"} ms</summary><p data-tm-morph-detail>${finalText}</p><p>Cavités 4/8 connexité : ${(measures.enclosedBackground4Connected || []).length}/${measures.enclosedBackground8ConnectedCount ?? "—"} · ${holes} · densité ${measures.density?.toFixed(3) ?? "—"} · encre basse ${measures.lowerInk?.toFixed(3) ?? "—"}.</p><p>Classements par distance : ${classes || "indisponibles"}. Distance/marge morphologiques : indices géométriques, pas des probabilités. Références utilisées : ${rank.referenceCount ?? 0}; exclusions : ${(rank.excludedCaptureIds || []).join(", ") || "aucune"}.</p></details>`;
  }
  function render(report) {
    const results = $("#templateMatchingResults");
    releasePreviewCanvases(results); previewPayloads = new Map(); previewIdsByDimensions = new Map(); nextPreviewId = 1;
    results.innerHTML = report.fields.map((field) => `<details class="tm-field"><summary>${field.fileName} · ${labels[field.field]} · ${field.glyphCount} glyphes · ${field.elapsedMs} ms · localisation ${field.localizationStatus} · traitement ${field.processingStatus || "inconnu"}</summary>${fieldErrorMarkup(field)}<img class="tm-field-crop" data-field-preview-id="${field.id}" alt="Découpe numérique de ${labels[field.field]}"><label>Valeur réelle (évaluation seulement)<input inputmode="numeric" pattern="[0-9]*" data-tm-truth="${field.id}" value="${field.truth || ""}" placeholder="Saisie manuelle après reconnaissance"></label>${field.configurations.map((config) => `<details class="tm-config"><summary>${strategyLabel(config.maskStrategy)} · ${config.morphologyVersion ? "TM + morphologie V1.5" : "TM visuel"} · utilisé ${config.usedMaskStrategy || config.maskStrategy || "current"} · ${config.representation} · corpus ${config.corpus} · ${config.exclusion === "capture" ? "capture source exclue" : "bibliothèque complète"} · ${config.reconstructed}</summary>${config.missingDigits.length ? `<p class="analysis-status is-error">Classes sans référence après exclusion : ${config.missingDigits.join(", ")}</p>` : ""}<div class="tm-glyph-list">${config.glyphResults.map((g, i) => {
      const previewContext = { capture: field.fileName, captureId: field.captureId, fileName: field.fileName, field: field.field, representation: config.representation, corpus: config.corpus, exclusion: config.exclusion, glyphPosition: i + 1 };
      return `<article class="tm-glyph"><div>${canvasPreview(g.glyphPreview, g.glyphWidth, g.glyphHeight, { ...previewContext, previewKind: "analyzed-glyph", reason: g.ambiguity || "glyphe non isolé" })}<strong>Position ${i + 1}: ${g.proposedDigit ?? "abstention"}</strong><small>Indice ${g.similarity == null ? "—" : g.similarity.toFixed(4)} · second ${g.secondDigit ?? "—"} (${g.secondSimilarity == null ? "—" : g.secondSimilarity.toFixed(4)}) · écart ${g.gap == null ? "—" : g.gap.toFixed(4)} · ${g.elapsedMs} ms</small><small data-tm-ambiguity>${g.ambiguity || ""}</small>${morphologyMarkup(g.morphology)}</div><div>${g.bestPreview ? canvasPreview(g.bestPreview.rgba, g.bestPreview.width, g.bestPreview.height, { ...previewContext, previewKind: "best-reference" }) : ""}<small>${g.bestReference ? `Réf. ${g.bestReference.id} · ${g.bestReference.fieldType} · ${g.bestReference.field} · ${g.bestReference.side} · capture ${g.bestReference.captureId.slice(0, 12)}…` : "Aucune référence disponible"}</small><small>Classes: ${g.classes.map((x) => `${x.digit}:${x.similarity == null ? "n/a" : x.similarity.toFixed(3)}`).join(" · ")}</small></div></article>`;
    }).join("")}</div></details>`).join("")}</details>`).join("");
    results.querySelectorAll(".tm-field").forEach((details, index) => {
      const field = report.fields[index], comparisons = field?.isolationComparisons || [];
      if (field?.field?.endsWith("Trophies") && field.locatorDiagnostics) {
        const locatorPanel = root.document.createElement("section"); locatorPanel.className = "tm-trophy-locator-diagnostics";
        const title = root.document.createElement("h4"); title.textContent = `Localisation trophées · demandé ${field.requestedTrophyLocatorStrategy || "current"} · utilisé ${field.usedTrophyLocatorStrategy || "current"}`;
        locatorPanel.append(title);
        const rectText = root.document.createElement("p"); rectText.textContent = `Découpe sélectionnée : ${JSON.stringify(field.cropRect || null)} · référence actuelle : ${JSON.stringify(field.referenceCropRect || field.locatorDiagnostics.coarseCandidate || null)}`;
        locatorPanel.append(rectText);
        if (field.referencePreview || field.selectedLocatorPreview) {
          const previews = root.document.createElement("div"); previews.className = "tm-trophy-locator-previews";
          for (const [label, src] of [["Localisateur actuel — référence", field.referencePreview], ["Localisateur demandé", field.selectedLocatorPreview]]) if (src) {
            const figure = root.document.createElement("figure"), caption = root.document.createElement("figcaption"), image = root.document.createElement("img");
            caption.textContent = label; image.src = src; image.alt = caption.textContent; image.className = "tm-field-crop"; figure.append(caption, image); previews.append(figure);
          }
          locatorPanel.append(previews);
        }
        const diagnostic = root.document.createElement("pre"); diagnostic.textContent = JSON.stringify({ searchBand: field.locatorDiagnostics.searchBand,
          icon: field.locatorDiagnostics.icon, coarseCandidate: field.locatorDiagnostics.coarseCandidate,
          selectedPixelCandidate: field.locatorDiagnostics.selectedPixelCandidate, rowHintCandidate: field.locatorDiagnostics.rowHintCandidate,
          candidates: field.locatorDiagnostics.candidates,
          reason: field.locatorDiagnostics.reason }, null, 2);
        locatorPanel.append(diagnostic); details.insertBefore(locatorPanel, details.querySelector(".tm-config"));
      }
      if (field?.segmentationDiagnostics) {
        const segmentationPanel = root.document.createElement("section"); segmentationPanel.className = "tm-trophy-locator-diagnostics tm-trophy-glyph-segmentation";
        const heading = root.document.createElement("h4"); heading.textContent = `Segmentation des glyphes · ${field.segmentationDiagnostics.groupCountBefore} → ${field.segmentationDiagnostics.groupCountAfter} groupes · ${field.segmentationDiagnostics.nativeComponentCount ?? "?"} composantes natives`;
        const detail = root.document.createElement("pre"); detail.textContent = JSON.stringify(field.segmentationDiagnostics, null, 2);
        segmentationPanel.append(heading, detail); details.insertBefore(segmentationPanel, details.querySelector(".tm-config"));
      }
      if (!comparisons.length) return;
      const panel = root.document.createElement("section"); panel.className = "tm-mask-comparisons";
      panel.innerHTML = "<h4>Masques et isolation</h4>";
      const currentRuns = comparisons.find((item) => item.requestedStrategy === "current")?.ownershipDiagnostics?.foregroundRuns || [];
      const raster = field.ownershipDiagnostics?.fieldRaster;
      for (const comparison of comparisons) {
        const diagnostics = comparison.ownershipDiagnostics || {};
        const summary = root.document.createElement("details"), componentCount = diagnostics.components?.length ?? 0;
        const ambiguous = (diagnostics.components || []).filter((item) => item.outcome !== "assigned").length;
        const positions = diagnostics.positions || [], isolated = comparison.isolatedGlyphCount ?? 0;
        const chosen = comparison.selectedStrategy === "green-otsu" || ["adaptive-green-otsu", "adaptive-quality-green-otsu"].includes(comparison.usedStrategy);
        const delta = comparison.requestedStrategy === "current" || !raster ? null : pixelDifference(currentRuns, diagnostics.foregroundRuns, raster.width, raster.height);
        const strategyDetail = comparison.strategyDiagnostics || {};
        const reason = strategyDetail.qualitative?.reason || strategyDetail.alternative?.reason || (chosen ? "Masque Otsu retenu après échec du contrôle de qualité du masque actuel." :
          ["adaptive", "adaptive-quality"].includes(comparison.requestedStrategy) ? "Le masque actuel est conservé : le contrôle qualitatif et les garde-fous ne démontrent pas un avantage suffisant pour Otsu." : "Masque actuel de référence.");
        summary.innerHTML = `<summary>${strategyLabel(comparison.requestedStrategy)} · utilisé : ${comparison.usedStrategy} · ${isolated}/${comparison.glyphCount} glyphes isolés · ${componentCount} composantes · ${ambiguous} ambiguës/non attribuées · ${Number(comparison.elapsedMs || 0).toFixed(1)} ms</summary>`;
        const detail = root.document.createElement("div");
        const componentRows = (diagnostics.components || []).map((component) => {
          const candidates = (component.candidates || []).filter((item) => item.intersectionPixels > 0)
            .map((item) => `pos. ${item.groupIndex + 1}: recouvrement ${item.componentCoverage.toFixed(3)}, IoU ${item.intersectionOverUnion.toFixed(3)}, score ${item.ownershipScore.toFixed(3)}${item.eligible ? " (éligible)" : ""}`).join("; ");
          return `C${component.componentId} · ${component.outcome} · ${component.foregroundPixelCount} px · ${component.bounds.x},${component.bounds.y} ${component.bounds.width}×${component.bounds.height}${candidates ? ` · candidats ${candidates}` : ""}${component.reason ? ` · ${component.reason}` : ""}`;
        });
        const qualitative = strategyDetail.qualitative;
        const geometry = strategyDetail.alternative ? `Seuil Otsu ${strategyDetail.alternative.threshold ?? "indisponible"} · ${strategyDetail.alternative.componentCount ?? 0} composantes · ${strategyDetail.alternative.assigned ?? 0} attribuées · ${strategyDetail.alternative.unassigned ?? 0} non attribuées${strategyDetail.alternative.reason ? ` · garde-fou : ${strategyDetail.alternative.reason}` : ""}.` : "";
        const qualityText = qualitative ? `Qualité ${strategyDetail.version || "V1.4"} · excès de composantes/glyphe ${qualitative.current?.excessComponentsPerGlyph?.toFixed(3) ?? "n/a"} → ${qualitative.alternative?.excessComponentsPerGlyph?.toFixed(3) ?? "n/a"} · fragments secondaires ${qualitative.current?.secondaryFragmentPixelFraction?.toFixed(4) ?? "n/a"} → ${qualitative.alternative?.secondaryFragmentPixelFraction?.toFixed(4) ?? "n/a"} · pixels conservés ${(100 * (qualitative.retainedFraction ?? 0)).toFixed(1)} % · couverture ×${(qualitative.coverageRatio ?? 0).toFixed(3)} · garde-fou pixels ${qualitative.pixelChangeSafe ? "OK" : "refusé"}.` : "";
        const deltaText = delta ? `Pixels ajoutés par rapport au masque actuel : ${delta.added} · pixels retirés : ${delta.removed}.` : "Référence pixel : masque actuel.";
        detail.innerHTML = `<p>${reason}</p><p>${geometry} ${qualityText} ${deltaText}</p><p>${positions.map((p) => `Position ${p.position}: ${p.status}${p.reason ? ` (${p.reason})` : ""} · ${p.foregroundPixelCount} px · ${p.clippedBounds.width}×${p.clippedBounds.height} px · rectangle ${p.clippedBounds.x},${p.clippedBounds.y}`).join("<br>")}</p><p>${componentRows.join("<br>")}</p>`;
        if (raster) detail.innerHTML += canvasPreview(maskPreview({ ...diagnostics, fieldRaster: raster }), raster.width, raster.height,
          { capture: field.fileName, field: field.field, maskStrategy: comparison.requestedStrategy, previewKind: "foreground-mask" });
        summary.append(detail); panel.append(summary);
      }
      const firstConfig = details.querySelector(".tm-config"); details.insertBefore(panel, firstConfig || details.querySelector("img"));
    });
    results.querySelectorAll("details").forEach((details) => details.addEventListener("toggle", () => {
      if (details.open) {
        if (details.classList.contains("tm-field")) {
          const image = details.querySelector("img[data-field-preview-id]"), src = image && fieldPreviews.get(image.dataset.fieldPreviewId);
          if (image && src) image.src = src;
        }
        renderPreviewCanvases(report, details);
      } else {
        releasePreviewCanvases(details);
        if (details.classList.contains("tm-field")) details.querySelector("img[data-field-preview-id]")?.removeAttribute("src");
      }
    }));
    renderPreviewCanvases(report, results);
    results.querySelectorAll("[data-tm-truth]").forEach((input) => input.addEventListener("input", () => {
      const row = report.fields.find((f) => f.id === input.dataset.tmTruth); if (!row) return; row.truth = input.value;
      for (const c of row.configurations) for (let i = 0; i < c.glyphResults.length; i++) c.glyphResults[i].truthDigit = row.truth.replace(/\D/g, "")[i] ?? null;
      evaluate(report, row);
    }));
    $("#copyTemplateMatchingJsonButton").disabled = false; $("#exportTemplateMatchingJsonButton").disabled = false;
    $("#exportTemplateMatchingSummaryJsonButton").disabled = false;
    updateIsolationExportButton(report);
  }
  function referenceData(ref, representation) { return representation === "native" ? ref.native : representation === "sheared" ? ref.sheared : ref.normalized; }
  async function captureManifestFor(items) {
    const manifest = [];
    for (const capture of items) {
      const bytes = await bytesFor(capture.file);
      manifest.push({ captureId: await hash(bytes), fileName: capture.name || capture.file?.name || "capture",
        sizeBytes: Number(capture.file?.size) || bytes.byteLength });
    }
    return manifest;
  }
  function sameCaptureSet(previous, current) {
    if (!Array.isArray(previous) || previous.length !== current.length) return false;
    const left = previous.map((item) => item.captureId).sort(), right = current.map((item) => item.captureId).sort();
    return left.every((captureId, index) => captureId === right[index]);
  }
  function fieldErrorMarkup(field) {
    if (!field.error) return "";
    if (field.processingStatus === "technical-error") return `<p class="analysis-status is-error">Champ en échec technique : ${field.error.message || field.error}</p><details><summary>Détails techniques</summary><pre>${JSON.stringify(field.error, null, 2)}</pre></details>`;
    const label = field.processingStatus === "not-localized" ? "Champ non localisé" : field.processingStatus === "not-segmented" ? "Glyphes non segmentés" : "Champ non analysé";
    return `<p class="analysis-status">${label} : ${field.error.message || field.error}</p>`;
  }
  async function run(retryOnly = false, options = {}) {
    const selected = selectedFields(), representations = checked("data-tm-representation"), selectedCorpora = checked("data-tm-corpus"), strategies = checked("data-tm-mask-strategy");
    const morphologyEnabled = Boolean($("#templateMatchingMorphologyV15")?.checked);
    const trophyLocatorStrategy = $("#templateMatchingTrophyLocatorStrategy")?.value === "icon-anchored-total" ? "icon-anchored-total" : "current";
    if (!files.length || !selected.length || !representations.length || !selectedCorpora.length || !strategies.length) { status("Importe des captures et sélectionne des champs, représentations, stratégies de masque et corpus.", true); return; }
    const previousReport = retryOnly ? lastReport : null;
    const requestedProfile = options.profile || (retryOnly && previousReport?.configurations?.profile?.id === REFERENCE_PROFILE.id ? REFERENCE_PROFILE : null);
    const fieldThresholds = requestedProfile?.fieldThresholds || null;
    try { if (!fieldThresholds) selectedThreshold(); else for (const value of Object.values(fieldThresholds)) if (!Number.isFinite(value) || value < 0 || value > 0.1) throw new RangeError("Seuil de profil invalide."); } catch (error) { status(error.message, true); return; }
    if (retryOnly && (!previousReport || previousReport.schema !== "msf-template-matching-report")) { status("Aucune campagne partielle à reprendre.", true); return; }
    const button = $("#runTemplateMatchingButton"); button.disabled = true;
    let captureManifest;
    try { status(retryOnly ? "Vérification des fichiers de la campagne précédente…" : "Empreinte des captures…"); captureManifest = await captureManifestFor(files); }
    catch (error) { button.disabled = false; status(`Impossible de vérifier les captures : ${error.message || error}`, true); return; }
    if (retryOnly) {
      const old = previousReport.configurations;
      const compatible = JSON.stringify(old?.fields || []) === JSON.stringify(selected)
        && JSON.stringify(old?.representations || []) === JSON.stringify(representations)
        && JSON.stringify(old?.corpora || []) === JSON.stringify(selectedCorpora)
        && JSON.stringify(old?.maskStrategies || []) === JSON.stringify(strategies)
        && old?.recognitionStrategy === (morphologyEnabled ? "template-matching+morphology-v1.5-experimental" : "template-matching-v1.4-reference")
        && old?.trophyLocatorStrategy === trophyLocatorStrategy
        && old?.excludeSourceCapture === $("#templateMatchingExcludeCapture").checked
        && old?.compareFullCorpus === $("#templateMatchingCompareFullCorpus").checked
        && old?.includeOwnershipDiagnostics === $("#templateMatchingOwnershipDiagnostics").checked;
      const sameProfile = JSON.stringify(old?.fieldThresholds || null) === JSON.stringify(fieldThresholds)
        && (old?.profile?.id || "custom") === (requestedProfile?.id || "custom");
      if (!sameCaptureSet(previousReport.captureManifest, captureManifest)) {
        button.disabled = false; status("Les captures importées ne correspondent pas à la campagne interrompue. Réimporte les mêmes fichiers avant la reprise.", true); return;
      }
      if (!compatible || !sameProfile) { button.disabled = false; status("Les paramètres de la campagne ont changé. Restaure les mêmes champs, corpus, stratégies, profil et options avant la reprise ; le seuil peut changer.", true); return; }
    }
    const resultsPanel = $("#templateMatchingResults"); releasePreviewCanvases(resultsPanel);
    if (!retryOnly) { fieldPreviews.clear(); resultsPanel.replaceChildren(); previewPayloads.clear(); previewIdsByDimensions.clear(); nextPreviewId = 1; }
    $("#copyTemplateMatchingJsonButton").disabled = true; $("#exportTemplateMatchingJsonButton").disabled = true;
    $("#exportTemplateMatchingSummaryJsonButton").disabled = true; $("#exportTemplateMatchingIsolationJsonButton").disabled = true;
    updateReferenceExports(null);
    status("Chargement de la bibliothèque permanente…");
    const report = previousReport || { schema: "msf-template-matching-report", schemaVersion: 1, reportStatus: "incomplete", analysisCompleted: false,
      captureManifest,
      startedAt: new Date().toISOString(), configurations: { representations, corpora: selectedCorpora, maskStrategies: strategies,
        fields: selected,
        adaptiveMaskQualityVersion: strategies.includes("adaptive-quality") ? "adaptive-mask-quality-v1" : null, trophyLocatorStrategy, excludeSourceCapture: $("#templateMatchingExcludeCapture").checked,
        recognitionStrategy: morphologyEnabled ? "template-matching+morphology-v1.5-experimental" : "template-matching-v1.4-reference",
        morphologyVersion: morphologyEnabled ? root.WarResultsTemplateMatchingMorphology?.version || null : null,
        morphologyDecisionLimits: morphologyEnabled ? root.WarResultsTemplateMatchingMorphology?.DECISION_LIMITS || null : null,
        compareFullCorpus: $("#templateMatchingCompareFullCorpus").checked, includeOwnershipDiagnostics: $("#templateMatchingOwnershipDiagnostics").checked,
        profile: requestedProfile ? { id: requestedProfile.id, version: requestedProfile.version } : { id: "custom", version: null },
        fieldThresholds, initialAbstentionGap: .025, selectedThreshold: fieldThresholds ? null : selectedThreshold(),
        shiftTolerancePixels: 1, classAggregation: "mean-of-top-three-per-class" },
      library: { totalReferences: 0, excludedReferencesByCapture: {}, referencesByDigit: {}, version: null }, fields: [], diagnostics: [], warnings: [], elapsedMs: 0 };
    report.configurations.selectedThreshold = fieldThresholds ? null : selectedThreshold();
    report.configurations.fields = selected;
    report.reportStatus = "incomplete"; report.analysisCompleted = false; delete report.failure;
    lastReport = report;
    const started = performance.now();
    try {
      activeContext = { stage: "library-load", functionName: "loadLibrary", data: { type: "permanent library" } };
      const library = await loadLibrary(), references = root.WarResultsTemplateMatching.prepareReferences(library.references), exclude = report.configurations.excludeSourceCapture;
      if (morphologyEnabled) {
        if (!root.WarResultsTemplateMatchingMorphology) throw new Error("Module morphologique V1.5 indisponible.");
        morphologyReferences = root.WarResultsTemplateMatchingMorphology.prepareReferences(library.references);
      }
      Object.assign(report, { engineVersion: root.WarResultsTemplateMatching.version, libraryVersion: library.manifest.libraryVersion,
        libraryManifestSha256: library.manifest.sha256, libraryExportedAt: library.exportedAt });
      Object.assign(report.library, { totalReferences: library.references.length, version: library.schemaVersion });
      for (const d of "0123456789") report.library.referencesByDigit[d] = references.filter((r) => r.digit === d).length;
      for (const [captureIndex, capture] of files.entries()) {
        const file = capture.file, fileName = capture.name || file.name;
        const captureId = captureManifest[captureIndex]?.captureId;
        report.library.excludedReferencesByCapture[captureId] = references.filter((r) => r.source.captureId === captureId).length;
        for (const field of selected) {
          let row = report.fields.find((item) => item.id === `${captureId}:${field}`);
          if (retryOnly && row && !["technical-error", "not-processed", "pending"].includes(row.processingStatus)) continue;
          if (!row) {
            row = { id: `${captureId}:${field}`, captureId, fileName, field, truth: "", elapsedMs: 0, configurations: [], localizationStatus: "pending", processingStatus: "pending", glyphCount: 0 };
            report.fields.push(row);
          } else {
            report.diagnostics = report.diagnostics.filter((item) => !(item.stage === "field-processing" && item.captureId === captureId && item.field === field));
            report.warnings = report.warnings.filter((item) => !(item.capture === fileName && item.field === field));
            row.processing = row.processing || { attempts: 0, recoveries: [] };
            Object.assign(row, { fileName, elapsedMs: 0, configurations: [], error: null, extractionRecoveries: [],
              isolationComparisons: [], locatorDiagnostics: null, ownershipDiagnostics: null, segmentationDiagnostics: null,
              selectedLocatorPreview: null, referencePreview: null, referenceCropRect: null, cropRect: null,
              extractionDimensions: null, cropDimensions: null, performance: null,
              processingStatus: "pending", localizationStatus: "pending", glyphCount: 0 });
          }
          const attemptsBeforeRun = retryOnly ? Number(row.processing?.attempts) || 0 : 0;
          try {
          const previouslyProcessed = report.fields.filter((item) => item.processingStatus === "processed").length;
          status(`Capture ${captureIndex + 1}/${files.length} · ${previouslyProcessed} champ(s) traité(s) · ${fileName} · ${labels[field]}…`);
          activeContext = { stage: "localize-and-extract", capture: fileName, field, functionName: "extract / locateNumericFields / extractGlyphsFromBounds", data: { type: "original image file", size: file?.size ?? null } };
          const fieldStarted = performance.now();
          const exclusionModes = exclude ? ($( "#templateMatchingCompareFullCorpus").checked ? [true, false] : [true]) : [false];
      let referenceLocalization = null;
      if (field.endsWith("Trophies") && trophyLocatorStrategy !== "current") {
        const reference = await root.WarResultsVisionEngine.locateNumericFields(file, [field], () => {}, { trophyStrategy: "current" });
        referenceLocalization = reference.fields?.[field] || null;
      }
      const located = await root.WarResultsVisionEngine.locateNumericFields(file, [field], () => {}, { trophyStrategy: trophyLocatorStrategy });
          const localized = located.fields?.[field];
      row.requestedTrophyLocatorStrategy = field.endsWith("Trophies") ? trophyLocatorStrategy : "not-applicable";
      row.usedTrophyLocatorStrategy = field.endsWith("Trophies") ? localized?.usedStrategy || "current" : "not-applicable";
      row.localizationStatus = localized?.status || "failed";
      row.localizationWarnings = localized?.warnings || [];
      row.locatorDiagnostics = localized?.locatorDiagnostics || localized?.diagnostics || null;
      if (referenceLocalization) {
        row.referenceCropRect = referenceLocalization.finalRect || null;
        row.referencePreview = referenceLocalization.preview || "";
      }
      row.selectedLocatorPreview = localized?.preview || "";
          const fieldStrategies = field.endsWith("Score") ? [...new Set(["current", ...strategies])] : ["current"];
          let currentExtraction = null;
          for (const strategy of fieldStrategies) {
          activeContext = { stage: "localize-and-extract", capture: fileName, field, maskStrategy: strategy,
            functionName: "extract / extractGlyphsFromBoundsWithStrategy", data: { type: "original image file", size: file?.size ?? null } };
          const extractionStarted = performance.now();
          const extraction = await extract(file, field, report.configurations.includeOwnershipDiagnostics, strategy, localized, currentExtraction, trophyLocatorStrategy);
          if (extraction.resourceRecoveries?.length) { row.extractionRecoveries ||= []; row.extractionRecoveries.push(...extraction.resourceRecoveries); }
          if (strategy === "current" && !extraction.error) currentExtraction = extraction.extracted;
          const extractionElapsedMs = performance.now() - extractionStarted;
          if (extraction.error) {
            if (strategy === strategies[0]) {
              row.error = extraction.error;
              row.localizationStatus = extraction.localizationStatus || (extraction.failureClass ? "failed" : "blocked");
              if (extraction.failureClass === "not-localized") row.processingStatus = "not-localized";
              else if (extraction.failureClass === "not-segmented") row.processingStatus = "not-segmented";
            }
            row.isolationComparisons ||= []; row.isolationComparisons.push({ requestedStrategy: strategy,
              requestedTrophyLocatorStrategy: field.endsWith("Trophies") ? trophyLocatorStrategy : "not-applicable",
              error: extraction.error }); continue;
          }
          if (strategy === strategies[0]) {
            row.localizationStatus = "localized"; row.localizationWarnings = extraction.warnings; row.cropRect = extraction.rect;
            row.locatorDiagnostics = localized?.locatorDiagnostics || localized?.diagnostics || null;
            row.glyphCount = extraction.extracted.glyphs.length; row.extractionDimensions = extraction.dimensions;
            row.cropDimensions = { width: Math.round(extraction.rect.width), height: Math.round(extraction.rect.height) };
            row.ownershipDiagnostics = extraction.ownershipDiagnostics; row.segmentationDiagnostics = extraction.segmentationDiagnostics || null;
            fieldPreviews.set(row.id, extraction.cropPreview);
          }
          row.isolationComparisons ||= [];
          const diagnostics = extraction.ownershipDiagnostics;
          if (diagnostics?.fieldRaster && !row.ownershipDiagnostics?.fieldRaster) row.ownershipDiagnostics = diagnostics;
          const { fieldRaster, ...maskDiagnostics } = diagnostics || {};
          row.isolationComparisons.push({ requestedStrategy: strategy,
            requestedTrophyLocatorStrategy: field.endsWith("Trophies") ? trophyLocatorStrategy : "not-applicable",
            usedTrophyLocatorStrategy: field.endsWith("Trophies") ? localized?.usedStrategy || "current" : "not-applicable",
            usedStrategy: extraction.extracted.strategy,
            selectedStrategy: extraction.extracted.strategyDiagnostics?.selected || "current",
            strategyDiagnostics: extraction.extracted.strategyDiagnostics || null, glyphCount: extraction.extracted.glyphs.length,
            isolatedGlyphCount: extraction.extracted.glyphs.filter((g) => g.native && !["ambiguous", "empty"].includes(g.integrity?.status)).length,
            ownershipDiagnostics: maskDiagnostics, elapsedMs: extractionElapsedMs });
          if (!strategies.includes(strategy) && !(field.endsWith("Trophies") && strategy === "current")) continue;
          for (const representation of representations) for (const corpus of selectedCorpora) for (const useExclusion of exclusionModes) {
            const config = { maskStrategy: strategy, requestedMaskStrategy: field.endsWith("Score") ? strategy : "current",
              maskStrategyVersion: strategy === "adaptive-quality" ? "adaptive-mask-quality-v1" : null,
              morphologyVersion: morphologyEnabled ? root.WarResultsTemplateMatchingMorphology.version : null,
              requestedRecognitionStrategy: report.configurations.recognitionStrategy,
              usedMaskStrategy: extraction.extracted.strategy, representation, corpus, exclusion: useExclusion ? "capture" : "none", glyphResults: [] }, refs = references.filter((r) => corpus === "mixed" || r.source.fieldType === corpus);
            row.configurations.push(config);
            const excluded = useExclusion ? [captureId] : [];
            const excludedRefs = refs.filter((r) => excluded.includes(r.source.captureId));
            config.referenceSelection = { availableReferenceIds: refs.filter((r) => !excluded.includes(r.source.captureId)).map((r) => r.id),
              excludedReferenceIds: excludedRefs.map((r) => r.id), excludedCaptureIds: excluded };
            for (let i = 0; i < extraction.extracted.glyphs.length; i++) {
              const glyph = extraction.extracted.glyphs[i], t0 = performance.now();
              if (!glyph.native || glyph.integrity.status === "ambiguous") {
                const reason = glyph.integrity?.reason || glyph.integrity?.status || "invalid-glyph-mask";
                report.warnings.push({ stage: "glyph-preview", capture: fileName, field, representation, corpus, exclusion: config.exclusion,
                  glyphPosition: i + 1, functionName: "extractGlyphsFromBounds", data: { type: "missing RGBA bytes", width: glyph.bounds?.width ?? null, height: glyph.bounds?.height ?? null }, reason });
                config.glyphResults.push({ proposedDigit: null, ambiguity: reason, classes: [], elapsedMs: performance.now() - t0,
                  glyphWidth: glyph.bounds?.width ?? null, glyphHeight: glyph.bounds?.height ?? null }); continue;
              }
              const data = representation === "native" ? glyph.native : representation === "sheared" ? glyph.sheared : glyph.normalized;
              activeContext = { stage: "template-match", capture: fileName, field, representation, corpus, exclusion: config.exclusion,
                glyphPosition: i + 1, functionName: "rank / btoa", data: { type: data?.rgba?.constructor?.name || typeof data?.rgba, width: data?.width, height: data?.height, length: data?.rgba?.length, byteLength: data?.rgba?.byteLength } };
              const ranked = root.WarResultsTemplateMatching.rank(asMask(data), refs, { representation, category: corpus, excludeCaptureIds: excluded, shiftTolerance: 1 });
              const best = ranked.best?.references?.[0], source = best && library.references.find((r) => r.id === best.id), previewData = source && referenceData(source, representation);
              let glyphPreview = glyphPreviewPayloads.get(glyph.native);
              if (!glyphPreview) { glyphPreview = btoa(String.fromCharCode(...glyph.native.rgba)); glyphPreviewPayloads.set(glyph.native, glyphPreview); }
              const result = { ...ranked, similarity: ranked.best?.similarity ?? null, secondDigit: ranked.second?.digit ?? null, secondSimilarity: ranked.second?.similarity ?? null,
                elapsedMs: performance.now() - t0, truthDigit: null, glyphPreview, glyphWidth: glyph.native.width, glyphHeight: glyph.native.height,
                bestReference: best ? { id: best.id, captureId: best.captureId, fieldType: best.fieldType, field: best.field, side: best.side } : null,
                bestPreview: previewData ? { rgba: source[representation === "native" ? "native" : representation === "sheared" ? "sheared" : "normalized"].rgba, width: previewData.width, height: previewData.height } : null };
              if (morphologyEnabled) {
                const morphologyStarted = performance.now();
                try {
                  const nativeMask = asMask(glyph.native);
                  let descriptor = morphologyGlyphDescriptors.get(glyph.native), descriptorElapsedMs = 0;
                  if (!descriptor) {
                    const descriptorStarted = performance.now();
                    descriptor = root.WarResultsTemplateMatchingMorphology.describe(nativeMask);
                    descriptorElapsedMs = performance.now() - descriptorStarted;
                    morphologyGlyphDescriptors.set(glyph.native, descriptor);
                  }
                  const morphologyRank = root.WarResultsTemplateMatchingMorphology.rank(nativeMask, morphologyReferences,
                    { category: corpus, excludeCaptureIds: excluded, descriptor });
                  result.morphology = { version: root.WarResultsTemplateMatchingMorphology.version, rank: morphologyRank,
                    decisionLimits: root.WarResultsTemplateMatchingMorphology.DECISION_LIMITS,
                    performance: { descriptorMs: descriptorElapsedMs, discriminationMs: morphologyRank.elapsedMs },
                    elapsedMs: performance.now() - morphologyStarted };
                } catch (error) {
                  result.morphology = { version: root.WarResultsTemplateMatchingMorphology.version, error: { name: error?.name || "Error", message: error?.message || String(error) }, elapsedMs: performance.now() - morphologyStarted };
                  report.warnings.push({ stage: "morphology-ranking", capture: fileName, field, representation, corpus, exclusion: config.exclusion,
                    glyphPosition: i + 1, reason: result.morphology.error.message });
                }
              }
              config.glyphResults.push(result);
            }
            config.missingDigits = rankedMissing(refs, excluded); config.reconstructed = root.WarResultsTemplateMatching.reconstructDigits(config.glyphResults);
            config.elapsedMs = config.glyphResults.reduce((n, g) => n + g.elapsedMs, 0);
            config.morphologyElapsedMs = config.glyphResults.reduce((n, g) => n + Number(g.morphology?.elapsedMs || 0), 0);
          }
          }
          row.elapsedMs = performance.now() - fieldStarted;
          row.performance = { extractionAndComparisonMs: row.elapsedMs,
            visualComparisonMs: row.configurations.reduce((sum, config) => sum + (Number(config.elapsedMs) || 0), 0),
            morphologyMs: row.configurations.reduce((sum, config) => sum + (Number(config.morphologyElapsedMs) || 0), 0) };
          if (row.configurations.some((config) => config.glyphResults?.length)) { row.processingStatus = "processed"; row.error = null; }
          else if (!["not-localized", "not-segmented"].includes(row.processingStatus)) row.processingStatus = "technical-error";
          const resourceRecoveries = [...(row.locatorDiagnostics?.recoveries || row.locatorDiagnostics?.diagnostics?.recoveries || []), ...(row.extractionRecoveries || [])];
          const attemptsThisRun = 1 + resourceRecoveries.length;
          row.processing = { attempts: attemptsBeforeRun + attemptsThisRun,
            recoveredAfterRetry: attemptsBeforeRun > 0 || resourceRecoveries.length > 0,
            recoveries: [...(row.processing?.recoveries || []), ...resourceRecoveries] };
          } catch (error) {
            row.processingStatus = "technical-error";
            row.error = { name: error?.name || "Error", message: error?.message || String(error), stack: error?.stack || null,
              resourceDiagnostics: error?.resourceDiagnostics || null };
            const priorRecoveries = [...(row.locatorDiagnostics?.recoveries || row.locatorDiagnostics?.diagnostics?.recoveries || []), ...(row.extractionRecoveries || [])];
            row.processing = { attempts: attemptsBeforeRun + (Number(error?.resourceDiagnostics?.attempts) || 1) + priorRecoveries.length, recoveredAfterRetry: false,
              recoveries: [...(row.processing?.recoveries || []), ...priorRecoveries, ...(error?.resourceDiagnostics?.recoveries || [])] };
            report.diagnostics.push({ stage: "field-processing", capture: fileName, captureId, field,
              functionName: activeContext?.functionName || null, error: row.error, processing: row.processing });
          }
        }
      }
      const processingSummary = summarizeProcessing(report, files.length, selected.length);
      report.processingSummary = processingSummary;
      report.analysisCompleted = processingSummary.technicalFailures === 0 && processingSummary.pendingFields === 0;
      report.reportStatus = report.analysisCompleted ? "complete" : "partial";
      report.elapsedMs = performance.now() - started; report.completedAt = new Date().toISOString();
      report.performance = summarizePerformance(report);
      report.processingSummary = summarizeProcessing(report, files.length, selected.length);
      thresholdTools.applyThreshold(report, reportThresholds(report));
      applyMorphologyThreshold(report, reportThresholds(report));
      report.configurations.selectedThreshold = fieldThresholds ? null : selectedThreshold();
      activeContext = { stage: "render-report", functionName: "render / renderPreviewCanvases", data: { type: "diagnostic report", fields: report.fields.length } };
      render(report); evaluate(report, report.fields[0] || { configurations: [] });
      status(report.analysisCompleted ? `Comparaison terminée · ${processingSummary.processedFields}/${processingSummary.requestedFields} champs.`
        : `Rapport partiel · ${processingSummary.processedFields} traités, ${processingSummary.technicalFailures} en échec, ${processingSummary.pendingFields} en attente. Les résultats disponibles sont finalisés et exportables.`, !report.analysisCompleted);
      const retryButton = $("#retryIncompleteTemplateMatchingButton"); if (retryButton) retryButton.hidden = report.analysisCompleted;
      updateReferenceExports(report);
    } catch (error) {
      const diagnostic = { ...activeContext, error: { name: error?.name || "Error", message: error?.message || String(error), stack: error?.stack || null } };
      if (!report.diagnostics.some((entry) => entry.error?.stack === diagnostic.error.stack && entry.stage === diagnostic.stage)) report.diagnostics.push(diagnostic);
      report.reportStatus = "incomplete"; report.completedAt = new Date().toISOString(); report.elapsedMs = performance.now() - started; report.failure = diagnostic;
      report.performance = summarizePerformance(report);
      report.processingSummary = summarizeProcessing(report, files.length, selected.length);
      try { thresholdTools.applyThreshold(report, reportThresholds(report)); applyMorphologyThreshold(report, reportThresholds(report));
        report.configurations.selectedThreshold = fieldThresholds ? null : selectedThreshold(); } catch (thresholdError) {
        report.diagnostics.push({ stage: "partial-threshold-finalization", error: { name: thresholdError?.name || "Error", message: thresholdError?.message || String(thresholdError) } });
      }
      lastReport = report;
      const where = [diagnostic.capture, labels[diagnostic.field] || diagnostic.field, diagnostic.representation, diagnostic.corpus, diagnostic.stage, diagnostic.functionName].filter(Boolean).join(" · ");
      status(`Rapport incomplet · ${where} · ${diagnostic.error.message}. Les diagnostics partiels peuvent être exportés en JSON.`, true);
      $("#copyTemplateMatchingJsonButton").disabled = false; $("#exportTemplateMatchingJsonButton").disabled = false;
      $("#exportTemplateMatchingSummaryJsonButton").disabled = false;
      updateIsolationExportButton(report);
      const retryButton = $("#retryIncompleteTemplateMatchingButton"); if (retryButton) retryButton.hidden = false;
      updateReferenceExports(report);
    }
    finally { button.disabled = false; }
  }
  function rankedMissing(refs, excluded) {
    return [..."0123456789"].filter((d) => !refs.some((r) => r.digit === d && !excluded.includes(r.source.captureId)));
  }
  function summarizePerformance(report) {
    const captures = new Map(), fields = [];
    for (const field of report?.fields || []) {
      const performanceData = field.performance || { extractionAndComparisonMs: Number(field.elapsedMs) || 0,
        visualComparisonMs: (field.configurations || []).reduce((sum, config) => sum + (Number(config.elapsedMs) || 0), 0),
        morphologyMs: (field.configurations || []).reduce((sum, config) => sum + (Number(config.morphologyElapsedMs) || 0), 0) };
      fields.push({ captureId: field.captureId, fileName: field.fileName, field: field.field, ...performanceData });
      const captureKey = field.captureId || field.fileName;
      if (!captures.has(captureKey)) captures.set(captureKey, { captureId: field.captureId || null, fileName: field.fileName,
        extractionAndComparisonMs: 0, visualComparisonMs: 0, morphologyMs: 0, totalMs: 0 });
      const total = captures.get(captureKey);
      for (const key of ["extractionAndComparisonMs", "visualComparisonMs", "morphologyMs"]) total[key] += Number(performanceData[key]) || 0;
      total.totalMs += Number(performanceData.extractionAndComparisonMs) || 0;
    }
    return { fields, captures: [...captures.values()], totalMorphologyMs: fields.reduce((sum, item) => sum + item.morphologyMs, 0),
      totalVisualComparisonMs: fields.reduce((sum, item) => sum + item.visualComparisonMs, 0),
      totalProcessingMs: [...captures.values()].reduce((sum, item) => sum + item.totalMs, 0) };
  }
  function summarizeProcessing(report, requestedCaptures, fieldsPerCapture) {
    const summary = { requestedCaptures, processedCaptures: 0, partialCaptures: 0, unprocessedCaptures: 0,
      requestedFields: requestedCaptures * fieldsPerCapture, processedFields: 0, notLocalizedFields: 0, notSegmentedFields: 0,
      technicalFailures: 0, pendingFields: 0, retryAttempts: 0, recoveredFields: 0 };
    const captures = new Map();
    for (const row of report?.fields || []) {
      const state = captures.get(row.captureId) || { processed: 0, failed: 0, pending: 0 };
      if (["processed", "not-localized", "not-segmented"].includes(row.processingStatus)) {
        summary.processedFields++; state.processed++;
        if (row.processingStatus === "not-localized") summary.notLocalizedFields++;
        if (row.processingStatus === "not-segmented") summary.notSegmentedFields++;
      }
      else if (row.processingStatus === "technical-error") { summary.technicalFailures++; state.failed++; }
      else { summary.pendingFields++; state.pending++; }
      summary.retryAttempts += Math.max(0, (row.processing?.attempts || 1) - 1);
      if (row.processing?.recoveredAfterRetry) summary.recoveredFields++;
      captures.set(row.captureId, state);
    }
    summary.pendingFields += Math.max(0, summary.requestedFields - (summary.processedFields + summary.technicalFailures + summary.pendingFields));
    for (const state of captures.values()) {
      const allFieldsProcessed = state.processed === fieldsPerCapture;
      if (allFieldsProcessed) summary.processedCaptures++;
      else if (state.processed) summary.partialCaptures++;
      else summary.unprocessedCaptures++;
    }
    summary.unprocessedCaptures += Math.max(0, requestedCaptures - captures.size);
    return summary;
  }
  function json() { return root.WarResultsTemplateMatching.serializeReport(lastReport); }
  function exportFile() { const blob = new Blob([json()], { type: "application/json" }), url = URL.createObjectURL(blob), a = root.document.createElement("a"); a.href = url; a.download = "msf-template-matching-diagnostics.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  function exportCompactFile() {
    const compact = { schema: "msf-template-matching-numeric-summary", schemaVersion: 2,
      reportStatus: lastReport?.reportStatus || "unknown", analysisCompleted: Boolean(lastReport?.analysisCompleted),
      profile: lastReport?.configurations?.profile || { id: "custom", version: null },
      selectedThreshold: lastReport?.configurations?.selectedThreshold ?? null,
      selectedThresholds: lastReport?.configurations?.fieldThresholds || null, processingSummary: lastReport?.processingSummary || null,
      report: thresholdTools.compactReport(lastReport) };
    const blob = new Blob([JSON.stringify(compact)], { type: "application/json" }), url = URL.createObjectURL(blob), a = root.document.createElement("a");
    a.href = url; a.download = "msf-template-matching-numeric-summary.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function isolationPayload(report) {
    return { schema: "msf-template-matching-isolation-diagnostics", schemaVersion: 2,
      reportStatus: report?.reportStatus || "incomplete", analysisCompleted: Boolean(report?.analysisCompleted),
      performance: report?.performance || summarizePerformance(report),
      createdAt: new Date().toISOString(), library: { version: report?.libraryVersion || null, manifestSha256: report?.libraryManifestSha256 || null },
      configurations: { representations: report?.configurations?.representations || [], corpora: report?.configurations?.corpora || [],
        maskStrategies: report?.configurations?.maskStrategies || ["current"],
        adaptiveMaskQualityVersion: report?.configurations?.adaptiveMaskQualityVersion || null,
        recognitionStrategy: report?.configurations?.recognitionStrategy || "template-matching-v1.4-reference",
        morphologyVersion: report?.configurations?.morphologyVersion || null,
        morphologyDecisionLimits: report?.configurations?.morphologyDecisionLimits || null,
        profile: report?.configurations?.profile || { id: "custom", version: null },
        fieldThresholds: report?.configurations?.fieldThresholds || null,
        trophyLocatorStrategy: report?.configurations?.trophyLocatorStrategy || "current",
        excludeSourceCapture: Boolean(report?.configurations?.excludeSourceCapture), compareFullCorpus: Boolean(report?.configurations?.compareFullCorpus),
        selectedThreshold: report?.configurations?.selectedThreshold ?? 0.025, includeOwnershipDiagnostics: Boolean(report?.configurations?.includeOwnershipDiagnostics) },
      reportStatus: report?.reportStatus || "unknown", analysisCompleted: Boolean(report?.analysisCompleted),
      processingSummary: report?.processingSummary || null,
      fields: (report?.fields || []).filter((field) => field.ownershipDiagnostics || field.locatorDiagnostics || field.error || ["technical-error", "not-processed", "pending", "not-localized", "not-segmented"].includes(field.processingStatus)).map((field) => ({
        captureId: field.captureId, fileName: field.fileName, field: field.field, localizationStatus: field.localizationStatus,
        processingStatus: field.processingStatus || (field.error ? "technical-error" : "processed"), processing: field.processing || null, error: field.error || null,
        requestedTrophyLocatorStrategy: field.requestedTrophyLocatorStrategy || "current",
        performance: field.performance || null,
        usedTrophyLocatorStrategy: field.usedTrophyLocatorStrategy || "current", locatorDiagnostics: field.locatorDiagnostics || null,
        segmentationDiagnostics: field.segmentationDiagnostics || null,
        localizationWarnings: field.localizationWarnings || [], cropRect: field.cropRect || null,
        cropDimensions: field.cropDimensions || null, ownershipDiagnostics: field.ownershipDiagnostics,
        recognitionDiagnostics: (field.configurations || []).filter((config) => config.morphologyVersion).map((config) => ({
          requestedRecognitionStrategy: config.requestedRecognitionStrategy, morphologyVersion: config.morphologyVersion,
          appliedThreshold: config.appliedThreshold ?? null,
          maskStrategy: config.maskStrategy, representation: config.representation, corpus: config.corpus, exclusion: config.exclusion,
          elapsedMs: config.morphologyElapsedMs || 0,
          glyphs: (config.glyphResults || []).map((glyph, index) => ({ position: index + 1,
            visual: { best: glyph.best?.digit ?? null, similarity: glyph.best?.similarity ?? null,
              second: glyph.second?.digit ?? null, secondSimilarity: glyph.second?.similarity ?? null, gap: glyph.gap ?? null,
              decision: glyph.thresholdDecision || null },
            morphology: glyph.morphology ? { version: glyph.morphology.version, rank: glyph.morphology.rank || null,
              error: glyph.morphology.error || null, elapsedMs: glyph.morphology.elapsedMs || 0,
              finalDecision: glyph.morphology.finalDecision || null, thresholdDecisions: glyph.morphology.thresholdDecisions || {} } : null }))
        })),
        isolationComparisons: field.isolationComparisons || []
      })) };
  }
  function updateIsolationExportButton(report = lastReport) {
    const button = $("#exportTemplateMatchingIsolationJsonButton");
    if (button) button.disabled = !report || !report.fields?.some((field) => field.ownershipDiagnostics?.fieldRaster?.rgbaBase64 || field.locatorDiagnostics);
  }
  function updateReferenceExports(report = lastReport) {
    const summary = $("#numericReferenceSummaryExportButton"), isolation = $("#numericReferenceIsolationExportButton");
    if (summary) summary.disabled = !report;
    if (isolation) isolation.disabled = !report || !report.fields?.some((field) => field.ownershipDiagnostics?.fieldRaster?.rgbaBase64 || field.locatorDiagnostics);
  }
  function exportIsolationFile() {
    const payload = isolationPayload(lastReport);
      if (!payload.fields.length) { status("Aucun diagnostic approfondi de localisation ou d’isolation à exporter.", true); return; }
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" }), url = URL.createObjectURL(blob), a = root.document.createElement("a");
    a.href = url; a.download = "msf-template-matching-isolation-diagnostics.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function updateButton() {
    $("#runTemplateMatchingButton").disabled = !files.length || !selectedFields().length;
    const reference = $("#runNumericReferenceProfileButton"); if (reference) reference.disabled = !files.length;
  }
  const REFERENCE_PROFILE = Object.freeze({ id: "numeric-validation", version: "1.5.2", fieldThresholds: Object.freeze({
    localScore: 0.010, opponentScore: 0.010, localTrophies: 0.005, opponentTrophies: 0.005
  }) });
  function selectOnly(selector, attribute, value) {
    root.document.querySelectorAll(selector).forEach((input) => { input.checked = input.getAttribute(attribute) === value; });
  }
  async function runReferenceProfile() {
    if (!files.length) { status("Importe les captures dans la zone commune avant de lancer le profil numérique.", true); return; }
    if (lastReport && !root.confirm("Le lancement du profil de référence remplacera le rapport numérique affiché. Les captures, corrections saisies et exports déjà téléchargés restent inchangés. Continuer ?")) return;
    if ($("#labEngineSelect")?.value !== "numeric") {
      $("#labEngineSelect").value = "numeric";
      root.WarResultsVisionLaboratory?.renderFields?.("numeric");
    }
    const fields = root.document.querySelectorAll("#laboratoryFields input[data-lab-field]"); fields.forEach((input) => { input.checked = true; });
    selectOnly("input[data-tm-representation]", "data-tm-representation", "native");
    selectOnly("input[data-tm-corpus]", "data-tm-corpus", "score");
    selectOnly("input[data-tm-mask-strategy]", "data-tm-mask-strategy", "adaptive-quality");
    $("#templateMatchingMorphologyV15").checked = true;
    $("#templateMatchingTrophyLocatorStrategy").value = "icon-anchored-total";
    $("#templateMatchingExcludeCapture").checked = true;
    $("#templateMatchingCompareFullCorpus").checked = false;
    $("#templateMatchingOwnershipDiagnostics").checked = true;
    updateButton();
    await run(false, { profile: REFERENCE_PROFILE });
  }
  function init() {
    const panel = $("#templateMatchingPanel"); if (!panel || panel.dataset.ready) return; panel.dataset.ready = "true";
    root.addEventListener("war-results-capture-batch", (e) => { files = (e.detail || []).filter((x) => x.file).map((x) => ({ file: x.file, name: x.name || x.file.name })); updateButton(); });
    $("#laboratoryFields").addEventListener("change", updateButton);
    $("#runTemplateMatchingButton").addEventListener("click", () => run(false));
    $("#runNumericReferenceProfileButton")?.addEventListener("click", runReferenceProfile);
    $("#retryIncompleteTemplateMatchingButton")?.addEventListener("click", () => run(true));
    $("#copyTemplateMatchingJsonButton").addEventListener("click", async () => { try { await root.navigator.clipboard.writeText(json()); status("Diagnostics JSON copié."); } catch (e) { status(`Copie indisponible : ${e.message}`, true); } });
    $("#exportTemplateMatchingJsonButton").addEventListener("click", exportFile);
    $("#exportTemplateMatchingSummaryJsonButton").addEventListener("click", exportCompactFile);
    $("#exportTemplateMatchingIsolationJsonButton").addEventListener("click", exportIsolationFile);
    $("#numericReferenceSummaryExportButton")?.addEventListener("click", exportCompactFile);
    $("#numericReferenceIsolationExportButton")?.addEventListener("click", exportIsolationFile);
    const preset = $("#templateMatchingThresholdPreset"), custom = $("#templateMatchingCustomThreshold");
    preset.addEventListener("change", () => { custom.disabled = preset.value !== "custom"; if (lastReport) updateThresholdResults(); });
    custom.addEventListener("input", () => { if (preset.value === "custom" && lastReport) updateThresholdResults(); });
    updateButton();
  }
  root.WarResultsTemplateMatchingUI = Object.freeze({ run: () => run(false), retry: () => run(true), runReferenceProfile,
    getReport: () => lastReport, referenceProfile: REFERENCE_PROFILE });
  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})(typeof window !== "undefined" ? window : globalThis);
