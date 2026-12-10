/* Threshold-only decisions and compact exports for the experimental matcher UI. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsTemplateMatchingThresholds = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const PRESETS = [0.025, 0.020, 0.015, 0.010, 0.005, 0];
  const ISOLATION_REASONS = new Set([
    "component-ownership-not-unique", "invalid-glyph-mask", "no-foreground-components-matched-to-localizer-group",
    "empty-isolated-mask", "no-physical-glyph-groups", "physical-groups-unavailable"
  ]);

  function decide(glyph, threshold) {
    const gap = Number(glyph?.gap);
    const missingClasses = Array.isArray(glyph?.missingClasses) ? glyph.missingClasses : [];
    const blockedReason = glyph?.initialAmbiguity || glyph?.ambiguity || null;
    if (blockedReason && blockedReason !== "insufficient-class-separation") return { proposedDigit: null, reason: blockedReason };
    if (missingClasses.length) return { proposedDigit: null, reason: "missing-class-references" };
    if (!Array.isArray(glyph?.classes) || glyph.classes.filter((item) => item?.similarity != null).length < 2 || !Number.isFinite(gap)) {
      return { proposedDigit: null, reason: "insufficient-classes" };
    }
    // At zero, a tie is still unresolved and must remain an abstention.
    if (gap <= 0 || gap < threshold) return { proposedDigit: null, reason: "insufficient-class-separation" };
    return { proposedDigit: glyph.best?.digit ?? null, reason: glyph.best?.digit == null ? "no-candidate" : null };
  }

  function evaluateConfiguration(config, truth, threshold) {
    const digits = String(truth || "").replace(/\D/g, "");
    const glyphs = config?.glyphResults || [];
    const metrics = { positionsExpected: digits.length, glyphsExploitable: 0, bestCandidatesCorrect: 0, accepted: 0,
      acceptedErrors: 0, thresholdAbstentions: 0, isolationAbstentions: 0, missingClassAbstentions: 0,
      otherAbstentions: 0, exactField: false };
    const reconstructed = [];
    for (let index = 0; index < Math.max(digits.length, glyphs.length); index++) {
      const glyph = glyphs[index] || {}, expected = digits[index], decision = decide(glyph, threshold);
      reconstructed.push(decision.proposedDigit ?? "?");
      if (expected == null) continue;
      const best = glyph.best?.digit;
      const structurallyBlocked = !Array.isArray(glyph.classes) || glyph.classes.length === 0 || ISOLATION_REASONS.has(decision.reason);
      if (!structurallyBlocked && best != null) {
        metrics.glyphsExploitable++;
        if (best === expected) metrics.bestCandidatesCorrect++;
      }
      if (decision.proposedDigit == null) {
        if (decision.reason === "insufficient-class-separation") metrics.thresholdAbstentions++;
        else if (decision.reason === "missing-class-references") metrics.missingClassAbstentions++;
        else if (ISOLATION_REASONS.has(decision.reason)) metrics.isolationAbstentions++;
        else metrics.otherAbstentions++;
      } else {
        metrics.accepted++;
        if (decision.proposedDigit !== expected) metrics.acceptedErrors++;
      }
    }
    metrics.reconstructed = reconstructed.join("");
    metrics.exactField = Boolean(digits) && metrics.reconstructed === digits;
    metrics.precisionAmongAccepted = metrics.accepted ? (metrics.accepted - metrics.acceptedErrors) / metrics.accepted : null;
    metrics.coverage = metrics.positionsExpected ? metrics.accepted / metrics.positionsExpected : null;
    return metrics;
  }

  function summarize(report, threshold) {
    const groups = new Map();
    for (const field of report?.fields || []) for (const config of field.configurations || []) {
      const key = [config.maskStrategy || "current", config.representation, config.corpus, config.exclusion].join("|");
      if (!groups.has(key)) groups.set(key, { maskStrategy: config.maskStrategy || "current", representation: config.representation, corpus: config.corpus, exclusion: config.exclusion,
        positionsExpected: 0, glyphsExploitable: 0, bestCandidatesCorrect: 0, accepted: 0, acceptedErrors: 0,
        thresholdAbstentions: 0, isolationAbstentions: 0, missingClassAbstentions: 0, otherAbstentions: 0, exactFields: 0, evaluatedFields: 0,
        morphologyEvaluated: 0, morphologyAccepted: 0, morphologyAcceptedErrors: 0, morphologyAbstentions: 0, morphologyInterventions: 0 });
      const total = groups.get(key), metrics = evaluateConfiguration(config, field.truth, threshold);
      for (const keyName of ["positionsExpected", "glyphsExploitable", "bestCandidatesCorrect", "accepted", "acceptedErrors", "thresholdAbstentions", "isolationAbstentions", "missingClassAbstentions", "otherAbstentions"])
        total[keyName] += metrics[keyName];
      if (String(field.truth || "").replace(/\D/g, "")) { total.evaluatedFields++; if (metrics.exactField) total.exactFields++; }
      const truth = String(field.truth || "").replace(/\D/g, ""), api = typeof globalThis !== "undefined" ? globalThis.WarResultsTemplateMatchingMorphology : null;
      if (config.morphologyVersion && api) for (let i = 0; i < (config.glyphResults || []).length; i++) {
        const glyph = config.glyphResults[i]; if (!glyph.morphology?.rank) { if (truth[i] != null) total.morphologyAbstentions++; continue; }
        const decision = api.decide(glyph.morphology.rank, glyph, threshold); total.morphologyEvaluated++;
        if (decision.proposedDigit == null) total.morphologyAbstentions++;
        else { total.morphologyAccepted++; if (truth[i] != null && decision.proposedDigit !== truth[i]) total.morphologyAcceptedErrors++; }
        if (decision.intervened) total.morphologyInterventions++;
      }
    }
    return [...groups.values()].map((item) => ({ ...item,
      precisionAmongAccepted: item.accepted ? (item.accepted - item.acceptedErrors) / item.accepted : null,
      coverage: item.positionsExpected ? item.accepted / item.positionsExpected : null,
      threshold
    }));
  }

  function applyThreshold(report, threshold) {
    const thresholdFor = (field) => {
      const value = typeof threshold === "number" ? threshold : Number(threshold?.[field?.field] ?? threshold?.default);
      if (!Number.isFinite(value) || value < 0 || value > 0.1) throw new RangeError("Chaque seuil doit être compris entre 0 et 0,100.");
      return value;
    };
    const morphologyApi = typeof globalThis !== "undefined" ? globalThis.WarResultsTemplateMatchingMorphology : null;
    for (const field of report?.fields || []) for (const config of field.configurations || []) {
      const fieldThreshold = thresholdFor(field);
      config.appliedThreshold = fieldThreshold;
      if (!Object.hasOwn(config, "referenceThreshold")) {
        config.referenceThreshold = 0.025;
        config.referenceReconstructed = config.reconstructed ?? null;
      }
      for (const glyph of config.glyphResults || []) {
        if (!Object.hasOwn(glyph, "initialProposedDigit")) glyph.initialProposedDigit = glyph.proposedDigit ?? null;
        if (!Object.hasOwn(glyph, "initialAmbiguity")) glyph.initialAmbiguity = glyph.ambiguity ?? null;
        const decision = decide(glyph, fieldThreshold);
        glyph.proposedDigit = decision.proposedDigit;
        glyph.ambiguity = decision.reason;
        glyph.thresholdDecision = { threshold: fieldThreshold, proposedDigit: decision.proposedDigit, abstentionReason: decision.reason };
        if (glyph.morphology?.rank && morphologyApi) {
          glyph.morphology.thresholdDecisions ||= {};
          glyph.morphology.thresholdDecisions[String(fieldThreshold)] = morphologyApi.decide(glyph.morphology.rank, glyph, fieldThreshold);
          glyph.morphology.finalDecision = glyph.morphology.thresholdDecisions[String(fieldThreshold)];
        }
      }
      config.reconstructed = config.glyphResults.map((g) => g.proposedDigit ?? "?").join("");
      if (config.morphologyVersion) {
        config.morphologicalReconstructed = config.glyphResults.map((g) => g.morphology?.finalDecision?.proposedDigit ?? "?").join("");
        config.morphologyThresholdAnalysis = Object.fromEntries(PRESETS.map((value) => [String(value), (() => {
          const decisions = config.glyphResults.map((glyph) => morphologyApi?.decide(glyph.morphology?.rank, glyph, value) || { proposedDigit: null, intervened: false });
          return { accepted: decisions.filter((item) => item.proposedDigit != null).length,
            interventions: decisions.filter((item) => item.intervened).length, abstentions: decisions.filter((item) => item.proposedDigit == null).length };
        })()]));
      }
    }
    report.thresholdAnalysis = { referenceThreshold: 0.025,
      selectedThreshold: typeof threshold === "number" ? threshold : null,
      selectedThresholds: typeof threshold === "number" ? null : { ...threshold },
      simulatedThresholds: PRESETS.map((value) => ({ threshold: value, configurations: summarize(report, value) })) };
    return report.thresholdAnalysis;
  }

  function compactReport(report) {
    const omitted = new Set(["glyphPreview", "bestPreview", "rgba", "rgbaBase64", "mask", "cropPreview", "foregroundRgbaBase64",
      "fieldRaster", "foregroundRuns", "ownershipDiagnostics", "components"]);
    const strip = (value) => {
      if (Array.isArray(value)) return value.map(strip);
      if (!value || typeof value !== "object") return value;
      const out = {};
      for (const [key, child] of Object.entries(value)) {
        if (omitted.has(key)) continue;
        if (key === "isolationComparisons" && Array.isArray(child)) {
          out[key] = child.map((item) => ({ requestedStrategy: item.requestedStrategy || "current",
            usedStrategy: item.usedStrategy || "current", selectedStrategy: item.selectedStrategy || "current",
            strategyDiagnostics: strip(item.strategyDiagnostics || null), glyphCount: item.glyphCount ?? null,
            isolatedGlyphCount: item.isolatedGlyphCount ?? null, elapsedMs: item.elapsedMs ?? null, error: item.error || null }));
          continue;
        }
        out[key] = strip(child);
      }
      return out;
    };
    return strip(report);
  }

  return { PRESETS, decide, evaluateConfiguration, summarize, applyThreshold, compactReport };
});
