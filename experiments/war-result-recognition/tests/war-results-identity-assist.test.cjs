"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
let model;

test.before(async () => {
  await import("../../../docs/war-results-identity-assist-model.js");
  model = globalThis.WarResultsIdentityAssistModel;
  assert.ok(model, "review model should publish its browser global under Node as well");
});

test("shared Vision lab loads the review model before the main app and keeps the three engines distinct", () => {
  const html = fs.readFileSync(path.resolve(__dirname, "../../../docs/war-results-vision.html"), "utf8");
  const assist = html.indexOf("war-results-identity-assist-model.js");
  const app = html.indexOf("war-results-vision.js");
  assert.ok(assist >= 0 && app > assist, "review model must be loaded before the lab app");
  assert.ok(html.includes("war-results-identity-engine.js"));
  assert.ok(html.includes("war-results-digit-reader.js"));
  assert.ok(html.includes("war-results-result-engine.js"));
});

function reviewRecord(overrides = {}) {
  return {
    fields: { opponentAlliance: { value: "A<Α", confidence: 72, source: "Tesseract local PSM 11",
      alternatives: ["A<Α", "A<A"], colorUncertain: true,
      richName: { schemaVersion: 1, segments: [
        { text: "A", color: "#ffcc44" }, { text: "<Α", color: null }
      ] },
      identityUncertainty: [{ reason: "ocr-read-disagreement" }] } },
    values: { opponentAlliance: "A<Α" }, corrected: [], confirmed: false,
    analysis: { identity: { opponentAlliance: { diagnostics: {
      ocrSpatialCoverage: { kind: "ocr-spatial-coverage-v1", reads: [
        { ignoredInkPixels: 7, ignoredRegions: [{ bounds: { x0: 1, x1: 2, y0: 0, y1: 1 } }] }
      ] }
    } } } },
    ...overrides
  };
}

test("review view distinguishes automatic suggestion, human correction and visual confirmation", () => {
  const record = reviewRecord();
  assert.equal(model.stateFor(record, "opponentAlliance", record.fields.opponentAlliance),
    "automatic-suggestion-unreviewed");
  record.corrected.push("opponentAlliance");
  assert.equal(model.stateFor(record, "opponentAlliance", record.fields.opponentAlliance),
    "human-correction-pending");
  record.confirmed = true;
  assert.equal(model.stateFor(record, "opponentAlliance", record.fields.opponentAlliance),
    "human-visual-confirmation");
});

test("review view states that visual confirmation does not certify Unicode", () => {
  const html = model.renderReviewHtml(reviewRecord({ confirmed: true }), "opponentAlliance");
  assert.match(html, /Fiche vérifiée visuellement par une personne/u);
  assert.match(html, /Identité Unicode officielle/u);
  assert.match(html, /non certifiée/u);
  assert.match(html, /homoglyphes indiscernables/u);
});

test("review view preserves OCR alternatives, uncertain colors and uncovered-ink diagnostics", () => {
  const record = reviewRecord();
  const html = model.renderReviewHtml(record, "opponentAlliance");
  assert.match(html, /2 autre\(s\) lecture\(s\) disponible\(s\)/u);
  assert.match(html, /Couleurs proposées · incertaines/u);
  assert.match(html, /is-color-unknown/u);
  assert.match(html, /7 pixel\(s\) d’encre non couverts, 1 région\(s\) ignorée\(s\)/u);
  assert.match(html, /Lectures OCR divergentes/u);
});

test("review view escapes OCR text before putting it into HTML", () => {
  const record = reviewRecord();
  record.values.opponentAlliance = "<img src=x onerror=alert(1)>";
  const html = model.renderReviewHtml(record, "opponentAlliance");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes("<img src=x onerror=alert(1)>"));
});

test("missing spatial coverage is disclosed instead of inferred", () => {
  const record = reviewRecord({ analysis: {} });
  assert.deepEqual(model.spatialCoverageFor(record.fields.opponentAlliance, {}), {
    available: false, ignoredInkPixels: null, ignoredRegions: null
  });
  assert.match(model.renderReviewHtml(record, "opponentAlliance"), /non disponible dans ces diagnostics/u);
});

test("private review keeps initial evidence and exact code points after human edits", () => {
  const record = reviewRecord({ id: "fixture", state: "validated", confirmed: true, corrected: ["opponentAlliance"] });
  record.identityReviewInitial = {
    opponentAlliance: model.snapshot(record, "opponentAlliance", {
      fields: record.fields, analysis: {}, identity: record.analysis.identity,
      zones: { opponentAlliance: { rect: { x: 1, y: 2, width: 3, height: 4 } } }
    })
  };
  record.values.opponentAlliance = "AΑe\u0301😀";
  const exported = model.reviewExport(record, "A".repeat(64));
  const field = exported.fields[1];
  assert.equal(field.initial.value, "A<Α");
  assert.deepEqual(field.initial.rect, { x: 1, y: 2, width: 3, height: 4 });
  assert.deepEqual(field.current.codePoints.map(point => point.codePoint), ["U+0041", "U+0391", "U+0065", "U+0301", "U+1F600"]);
  assert.equal(field.officialUnicodeCertification, null);
  assert.equal(exported.captureSha256, "a".repeat(64));
  assert.equal(exported.humanVisualConfirmation, true);
  assert.throws(() => model.reviewExport(record, "bad"));
  assert.equal(model.replaceCodePoint("A😀e\u0301", 1, "Α"), "AΑe\u0301");
  assert.equal(model.replaceCodePoint("A😀", 1, ""), "A");
  assert.match(model.renderReviewHtml(record, "opponentAlliance"), /replace-identity-point/u);
});

test("private review records the exact identity engine source revision", () => {
  const crypto = require("node:crypto");
  const source = fs.readFileSync(path.resolve(__dirname, "../../../docs/war-results-identity-engine.js"));
  const sha = crypto.createHash("sha1").update(`blob ${source.length}\0`).update(source).digest("hex");
  const snapshot = model.snapshot({}, "localAlliance", { fields: {}, metrics: { engineVersion: "fixture" } });
  assert.equal(snapshot.engineVersion.identityGitBlob, sha);
  assert.equal(snapshot.engineVersion.vision, "fixture");
});

test("edited text does not inherit unverified color positions", () => {
  const record = reviewRecord();
  record.values.opponentAlliance = "different";
  const field = model.reviewExport(record, "a".repeat(64)).fields[1];
  assert.deepEqual(field.current.colors, []);
  assert.equal(field.current.colorUncertain, true);
});

test("uncertain windows preserve estimated length disagreements and allow manual review", () => {
  assert.deepEqual(model.uncertainWindows("AΑB", ["AAB"])[0], { index: 1, start: 0, width: 3, total: 3 });
  assert.equal(model.uncertainWindows("ABC", ["ABCD"])[0].reason, "length-disagreement");
  const record = reviewRecord();
  record.analysis.zones = { opponentAlliance: { rect: { width: 100, height: 20 },
    sourcePreview: "data:image/png;base64,AAAA" } };
  assert.match(model.renderReviewHtml(record, "opponentAlliance"), /Agrandir les positions ambiguës/u);
  record.fields.opponentAlliance.alternatives = [];
  record.values.opponentAlliance = "";
  record.analysis.identity.opponentAlliance.alternatives = [];
  const manual=model.renderReviewHtml(record, "opponentAlliance");
  assert.match(manual, /Examiner manuellement la zone du nom/u);
  assert.match(manual, /overflow:auto/u);
  assert.match(manual, /width:200px/u);
  record.analysis.zones.opponentAlliance.sourcePreview = "javascript:alert(1)";
  assert.doesNotMatch(model.renderReviewHtml(record, "opponentAlliance"), /background-image/u);
});
