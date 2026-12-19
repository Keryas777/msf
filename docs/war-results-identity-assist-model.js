/* Local review copy for alliance-name suggestions in the shared Vision lab. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsIdentityAssistModel = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  // Updated with the engine source. The corresponding test checks this Git blob.
  const IDENTITY_ENGINE_GIT_BLOB = "42ac744cbe1744bb13f7f288dc51cf66e00baee4";
  const html = value => String(value ?? "").replace(/[&<>"']/gu, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);

  function identityData(record, key) {
    return record?.analysis?.identity?.[key] || {};
  }

  function alternativesFor(meta, identity) {
    const raw = [...(Array.isArray(meta?.alternatives) ? meta.alternatives : []),
      ...(Array.isArray(identity?.alternatives) ? identity.alternatives : [])];
    return [...new Set(raw.map(item => typeof item === "string" ? item :
      typeof item?.text === "string" ? item.text : typeof item?.value === "string" ? item.value : "")
      .filter(Boolean))];
  }

  function uncertaintyFor(meta, identity) {
    const raw = [meta?.identityUncertainty, meta?.uncertainty,
      identity?.identityUncertainty, identity?.uncertainty].flatMap(value => Array.isArray(value) ? value : []);
    const seen = new Set();
    return raw.filter(item => {
      const key = typeof item === "string" ? item : JSON.stringify(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function spatialCoverageFor(meta, identity) {
    const diagnostics = [identity?.diagnostics, meta?.identityDiagnostics, meta?.diagnostics].filter(Boolean);
    for (const diagnostic of diagnostics) {
      const coverage = diagnostic.spatialCoverage || diagnostic.ocrSpatialCoverage || diagnostic.coverage ||
        (diagnostic.kind === "ocr-spatial-coverage-v1" ? diagnostic : null);
      const reads = Array.isArray(coverage?.reads) ? coverage.reads :
        Array.isArray(diagnostic.reads) ? diagnostic.reads : [];
      if (!reads.length) continue;
      const normalized = reads.map(read => read.coverage || read);
      const ignoredInkPixels = normalized.reduce((sum, read) => sum +
        (Number.isFinite(read.ignoredInkPixels) ? read.ignoredInkPixels : 0), 0);
      const ignoredRegions = normalized.reduce((sum, read) => sum +
        (Array.isArray(read.ignoredRegions) ? read.ignoredRegions.length : 0), 0);
      const known = normalized.some(read => Number.isFinite(read.ignoredInkPixels) || Array.isArray(read.ignoredRegions));
      if (known) return { available: true, ignoredInkPixels, ignoredRegions };
    }
    return { available: false, ignoredInkPixels: null, ignoredRegions: null };
  }

  function stateFor(record, key, meta) {
    if (record?.confirmed) return "human-visual-confirmation";
    if (record?.corrected?.includes(key) || meta?.manuallyEdited) return "human-correction-pending";
    return "automatic-suggestion-unreviewed";
  }

  function richNameFor(meta, identity) {
    const richName = meta?.richName || identity?.richName;
    return richName?.schemaVersion === 1 && Array.isArray(richName.segments) ? richName.segments : [];
  }

  function sourceFor(meta, identity) {
    return meta?.source || identity?.source || identity?.diagnostics?.method || "OCR local";
  }

  function uncertaintyLabel(item) {
    const reason = typeof item === "string" ? item : item?.reason || "incertitude non détaillée";
    const labels = {
      "ocr-read-disagreement": "Lectures OCR divergentes",
      "conflicting-reads": "Lectures contradictoires",
      "no-text-read": "Aucune lecture textuelle exploitable",
      "low-text-confidence": "Confiance OCR faible",
      "insufficient-color-pixels": "Couverture couleur insuffisante",
      "low-symbol-confidence": "Symbole à confirmer",
      "coverage-gap": "Zone d’encre non couverte par une boîte OCR",
      "unlocated-ink": "Encre non associée à un caractère proposé",
      "unanchored-ocr-token": "Lecture OCR non alignée sur une preuve visuelle"
    };
    const details = typeof item === "object" && item ? Object.entries(item)
      .filter(([key]) => key !== "reason").map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`) : [];
    return `${labels[reason] || reason}${details.length ? ` — ${details.join(", ")}` : ""}`;
  }

  function codePoints(value) {
    return Array.from(String(value ?? ""), character => ({
      character, codePoint: "U+" + character.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")
    }));
  }

  function replaceCodePoint(value, index, replacement) {
    const points = Array.from(String(value ?? ""));
    if (!Number.isInteger(index) || index < 0 || index >= points.length) return points.join("");
    points.splice(index, 1, ...Array.from(String(replacement ?? "")));
    return points.join("");
  }

  function snapshot(record, key, result) {
    const meta = result?.fields?.[key] || {};
    const identity = result?.identity?.[key] || {};
    return {
      value: String(meta.value ?? ""),
      alternatives: alternativesFor(meta, identity),
      alternativeEvidence: Array.isArray(identity.alternatives) ? identity.alternatives :
        (Array.isArray(meta.alternatives) ? meta.alternatives : []),
      ocrReads: Array.isArray(identity.ocrReads) ? identity.ocrReads : [],
      richName: richNameFor(meta, identity).map(segment => ({ ...segment })),
      uncertainty: uncertaintyFor(meta, identity),
      confidence: meta.confidence ?? identity.confidence ?? null,
      colorUncertain: Boolean(meta.colorUncertain || identity.colorUncertain),
      source: sourceFor(meta, identity),
      rect: result?.zones?.[key]?.rect ? { ...result.zones[key].rect } : null,
      diagnostics: identity.diagnostics || meta.identityDiagnostics || null,
      engineVersion: { identityGitBlob: IDENTITY_ENGINE_GIT_BLOB,
        vision: result?.metrics?.engineVersion || null }
    };
  }

  function reviewExport(record, sha256) {
    if (!/^[a-f0-9]{64}$/i.test(sha256 || "")) throw new Error("Empreinte SHA-256 originale indisponible.");
    const fields = ["localAlliance", "opponentAlliance"].map(key => {
      const initial = record.identityReviewInitial?.[key] || null;
      const value = String(record.values?.[key] ?? "");
      const meta = record.fields?.[key] || {};
      const segments = richNameFor(meta, record.analysis?.identity?.[key] || {});
      const colorsMatch = segments.map(segment => segment.text || "").join("") === value;
      return {
        field: key, initial, currentRect: record.analysis?.zones?.[key]?.rect || initial?.rect || null,
        current: { value, codePoints: codePoints(value), corrected: Boolean(record.corrected?.includes(key)),
          colors: colorsMatch ? segments : [],
          colorUncertain: Boolean(meta.colorUncertain || !colorsMatch), state: stateFor(record, key, meta) },
        initialCodePoints: codePoints(initial?.value || ""),
        officialUnicodeCertification: null
      };
    });
    return { schemaVersion: 1, scope: "private-identity-human-review", captureSha256: sha256.toLowerCase(),
      engine: "War Results Vision Identité", reviewModelVersion: "1.0.0",
      humanVisualConfirmation: Boolean(record.confirmed && record.state === "validated"),
      officialUnicodeCertification: null, fields };
  }

  function codePointEditor(value, key, id) {
    const points = codePoints(value);
    if (!points.length) return "";
    return `<details class="identity-point-editor"><summary>Examiner ou corriger les caractères Unicode</summary>
      <p>Chaque ligne représente un point de code, y compris les marques combinatoires.</p>
      ${points.map((point, index) => `<div class="identity-point-row"><span>${index + 1} · ${html(point.codePoint)}</span>
        <input aria-label="Remplacement du point de code ${index + 1}" value="${html(point.character)}">
        <button type="button" data-action="replace-identity-point" data-id="${html(id)}" data-field="${html(key)}" data-index="${index}">Appliquer</button></div>`).join("")}</details>`;
  }

  function uncertainWindows(value, alternatives, symbols = []) {
    const base = Array.from(value || alternatives[0] || "");
    const positions = new Set();
    const reasons = new Map();
    for (const alternative of alternatives) {
      const other = Array.from(alternative);
      // Only common ends identify a possible interval after a length change.
      // These are text positions, never measured glyph boundaries.
      if (other.length !== base.length) {
        let first = 0, last = 0;
        while (first < Math.min(base.length, other.length) && base[first] === other[first]) first++;
        while (last < Math.min(base.length, other.length) - first &&
          base[base.length - 1 - last] === other[other.length - 1 - last]) last++;
        const index = Math.min(Math.max(0, base.length - 1), first);
        if (base.length) { positions.add(index); reasons.set(index, "length-disagreement"); }
      } else other.forEach((char, index) => {
        if (char !== base[index]) positions.add(index);
      });
    }
    for (const symbol of symbols) {
      if (Number.isFinite(symbol?.confidence) && symbol.confidence < 55 && Number.isInteger(symbol.index)) {
        const index = Array.from(base.join("").slice(0, symbol.index)).length;
        if (index < base.length) positions.add(index);
      }
    }
    const width = Math.min(3, base.length);
    return [...positions].slice(0, 6).map(index => ({
      index, start: Math.max(0, Math.min(base.length - width, index - 1)), width, total: base.length,
      ...(reasons.has(index) ? { reason: reasons.get(index) } : {})
    }));
  }

  function uncertainPreview(record, key, value, alternatives, symbols) {
    const zone = record?.analysis?.zones?.[key];
    const image = zone?.sourcePreview;
    const rect = zone?.rect;
    if (typeof image !== "string" || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/u.test(image) ||
        !Number.isFinite(rect?.width) || !Number.isFinite(rect?.height) || rect.width <= 0 || rect.height <= 0) return "";
    const windows = uncertainWindows(value, alternatives, symbols);
    if (!windows.length) return `<details class="identity-uncertain-windows"><summary>Examiner manuellement la zone du nom</summary>
      <p>La lecture ne fournit pas de position ambiguë exploitable. L’image complète permet une vérification libre.</p>
      <div style="overflow:auto;max-height:22rem"><img alt="Zone source du nom, sans frontières de caractères certifiées"
        src="${html(image)}" style="width:${Math.min(1600,Math.round(rect.width*2))}px;max-width:none;height:auto"></div></details>`;
    return `<details class="identity-uncertain-windows"><summary>Agrandir les positions ambiguës</summary>
      <p>Repères horizontaux approximatifs issus du texte, sans segmentation certifiée.</p>
      <img alt="Zone source complète du nom" src="${html(image)}" style="max-width:100%;height:auto">
      ${windows.map(window => {
        const ratio = window.total / window.width;
        const position = window.total === window.width ? 0 : 100 * window.start / (window.total - window.width);
        return `<figure><div role="img" aria-label="Découpe approximative autour de la position ${window.index + 1}"
          style="aspect-ratio:${rect.width / ratio}/${rect.height};background-image:url(${html(image)});background-size:${ratio * 100}% 100%;background-position:${position}% center"></div>
          <figcaption>Position ${window.index + 1} · repère estimé</figcaption></figure>`;
      }).join("")}</details>`;
  }

  function renderReviewHtml(record, key) {
    const meta = record?.fields?.[key] || {};
    const identity = identityData(record, key);
    const value = record?.values?.[key] || meta.value || "";
    const alternatives = alternativesFor(meta, identity);
    const uncertainties = uncertaintyFor(meta, identity);
    const colorSegments = richNameFor(meta, identity);
    const coverage = spatialCoverageFor(meta, identity);
    const state = stateFor(record, key, meta);
    const statusText = state === "human-visual-confirmation" ?
      "Fiche vérifiée visuellement par une personne" : state === "human-correction-pending" ?
        "Correction humaine saisie — confirmation de la fiche en attente" :
        "Suggestion automatique — lecture humaine en attente";
    const source = sourceFor(meta, identity);
    const colorTextMatches = colorSegments.map(segment => segment.text || "").join("") === value;
    const colorsHtml = colorSegments.length ? `<div class="identity-assist-colors"><strong>Couleurs proposées${!colorTextMatches ? " · lecture initiale uniquement" : meta.colorUncertain || identity.colorUncertain ? " · incertaines" : ""} :</strong><div>${colorSegments.map(segment => {
      const valid = /^#[0-9a-f]{6}$/iu.test(String(segment.color || ""));
      return `<span class="${valid ? "" : "is-color-unknown"}"${valid ? ` style="color:${html(segment.color)}"` : ""}>${html(segment.text || "")}</span>`;
    }).join("")}</div></div>` : `<p class="identity-assist-colors"><strong>Couleurs :</strong> non déterminées pour cette proposition.</p>`;
    const uncertaintyHtml = uncertainties.length ? `<ul>${uncertainties.map(item => `<li>${html(uncertaintyLabel(item))}</li>`).join("")}</ul>` :
      `<p>Aucune ambiguïté signalée par le moteur. Cela ne lève pas les homographes visuellement indiscernables.</p>`;
    const alternativesHtml = alternatives.length ? `<details><summary>${alternatives.length} autre(s) lecture(s) disponible(s)</summary><ul>${alternatives.map(item => `<li>${html(item)}</li>`).join("")}</ul></details>` :
      `<p>Aucune lecture alternative fournie.</p>`;
    const coverageHtml = coverage.available ?
      `<p class="identity-assist-coverage">Boîtes OCR : ${coverage.ignoredInkPixels} pixel(s) d’encre non couverts, ${coverage.ignoredRegions} région(s) ignorée(s). Cette mesure géométrique ne prouve pas l’exhaustivité OCR.</p>` :
      `<p class="identity-assist-coverage">Couverture spatiale OCR : non disponible dans ces diagnostics.</p>`;
    const symbols = Array.isArray(meta.symbols) ? meta.symbols : Array.isArray(identity.symbols) ? identity.symbols : [];
    const symbolHtml = symbols.length ? `<p>Symboles repérés : ${symbols.map(item => html(typeof item === "string" ? item : item.text || "symbole incertain")).join(" · ")}</p>` :
      `<p>Symboles : aucun signalement distinct.</p>`;
    const evidence = { source, confidence: meta.confidence ?? identity.confidence ?? null,
      colorUncertain: Boolean(meta.colorUncertain || identity.colorUncertain),
      uncertaintyCount: uncertainties.length, alternativeCount: alternatives.length,
      spatialCoverage: coverage.available ? coverage : "not-provided",
      officialUnicodeCertification: "not-provided" };
    return `<section class="identity-assist-review" aria-label="Aide à la vérification du nom d’alliance">
      <p class="identity-assist-state"><strong>${statusText}</strong></p>
      <p><strong>Lecture proposée :</strong> ${html(value || "aucune")}</p>
      <p><strong>Source :</strong> ${html(source)}${Number.isFinite(meta.confidence ?? identity.confidence) ? ` · score OCR ${Math.round(meta.confidence ?? identity.confidence)} %` : ""}</p>
      ${alternativesHtml}${colorsHtml}${symbolHtml}${uncertaintyHtml}${coverageHtml}
      ${uncertainPreview(record, key, value, alternatives, symbols)}
      ${codePointEditor(value, key, record?.id || "")}
      <p class="identity-assist-certification"><strong>Identité Unicode officielle :</strong> non certifiée. La correction ou validation visuelle confirme seulement le texte affiché; elle ne tranche pas les homoglyphes indiscernables.</p>
      <details><summary>Provenance de la proposition</summary><pre>${html(JSON.stringify(evidence, null, 2))}</pre></details>
    </section>`;
  }

  return { stateFor, uncertaintyLabel, spatialCoverageFor, renderReviewHtml, codePoints, replaceCodePoint, uncertainWindows, snapshot, reviewExport };
});
