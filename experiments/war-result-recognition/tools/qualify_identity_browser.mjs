import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const engineSource = fs.readFileSync(path.resolve(here, "../../../docs/war-results-identity-engine.js"), "utf8");
const assistSource = fs.readFileSync(path.resolve(here, "../../../docs/war-results-identity-assist-model.js"), "utf8");
const labHtml = fs.readFileSync(path.resolve(here, "../../../docs/war-results-vision.html"), "utf8");
const assistScriptIndex = labHtml.indexOf("war-results-identity-assist-model.js");
const appScriptIndex = labHtml.indexOf("war-results-vision.js");
assert.ok(assistScriptIndex >= 0 && appScriptIndex > assistScriptIndex,
  "shared lab must load the identity review model before its app");

async function qualify(browserType) {
  const browser = await browserType.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><meta charset=\"utf-8\"><canvas id=\"fixture\"></canvas>");
    await page.addScriptTag({ content: engineSource });
    await page.addScriptTag({ content: assistSource });
    const result = await page.evaluate(async () => {
      const engine = window.WarResultsIdentityEngine;
      if (!engine) throw new Error("Identity engine global was not initialized");
      const assist = window.WarResultsIdentityAssistModel;
      if (!assist) throw new Error("Identity assist model global was not initialized");
      const assistMarkup = assist.renderReviewHtml({
        fields: { opponentAlliance: { value: "A<Α", source: "fixture OCR", confidence: 83,
          alternatives: ["A<Α", "A<A"], richName: { schemaVersion: 1,
            segments: [{ text: "A", color: "#ffcc44" }, { text: "<Α", color: null }] },
          identityUncertainty: [{ reason: "ocr-read-disagreement" }] } },
        values: { opponentAlliance: "A<Α" }, corrected: [], confirmed: false
      }, "opponentAlliance");
      const assistContainer = document.createElement("div");
      assistContainer.innerHTML = assistMarkup;
      const assistPanel = {
        status: assistContainer.querySelector(".identity-assist-state")?.textContent?.trim(),
        certification: assistContainer.querySelector(".identity-assist-certification")?.textContent?.trim(),
        alternatives: assistContainer.querySelectorAll("details ul li").length,
        unknownColorSegments: assistContainer.querySelectorAll(".is-color-unknown").length
      };
      const canvas = document.querySelector("#fixture");
      canvas.width = 108;
      canvas.height = 32;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.fillStyle = "rgb(12, 20, 40)";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const colors = ["#f5f5fa", "#ff322d", "#2896f0"];
      const boxes = [{ x0: 4, x1: 16 }, { x0: 42, x1: 54 }, { x0: 80, x1: 92 }];
      for (let i = 0; i < boxes.length; i++) {
        const x = [5, 43, 81][i];
        context.fillStyle = colors[i];
        context.fillRect(x, 8, 10, 14);
      }
      const glyphs = ["A", "B", "C"].map((text, index) => ({
        text,
        bounds: { ...boxes[index], y0: 5, y1: 24 },
        correctedBounds: null,
        foregroundPixels: 140,
        color: colors[index],
        colorSupport: 0.96,
        gapBefore: { text: "", uncertain: false, gap: 0 },
        candidate: { text, score: 0.91, collection: "browser-fixture", font: "fixture" },
        collectionEvidence: [{ id: "browser-fixture", result: { candidates: [{ text, score: 0.91 }] } }]
      }));
      const hypothesis = {
        pathId: "browser-fixture-path",
        text: "ABC",
        displayText: "ABC",
        complete: true,
        unknownGlyphs: 0,
        visualScore: 0.91,
        glyphs
      };
      const visual = {
        preferredHypothesis: hypothesis,
        visualBest: hypothesis,
        hypotheses: [hypothesis],
        diagnostics: { budgetExhausted: false }
      };
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const reads = [{ psm: 11, text: "A", confidence: 91,
        wordBoxes: [{ text: "A", confidence: 91, bbox: { x0: 4, y0: 5, x1: 16, y1: 24 } }] }];
      const coverage = engine.analyzeOcrSpatialCoverage(imageData, reads);
      const local = engine.reconstructLocalNameEvidence(imageData, reads, visual);
      const assembled = local.reads[0].localCandidates.find(candidate => candidate.text === "ABC");
      const fixtureMask = new Uint8Array(24 * 24);
      for (let y = 4; y < 20; y++) for (let x = 5; x < 19; x++) fixtureMask[y * 24 + x] = 1;
      const fixtureLibrary = engine.createGlyphLibrary([{ id: "browser-fixture-pack", references: [{
        text: "A", font: "fixture", sourceHash: "browser-fixture", width: 24, height: 24, mask: fixtureMask
      }] }]);
      const createdCanvases = [];
      const createElement = document.createElement.bind(document);
      document.createElement = (tagName, ...args) => {
        const element = createElement(tagName, ...args);
        if (String(tagName).toLowerCase() === "canvas") createdCanvases.push(element);
        return element;
      };
      const calledPsms = [];
      let region;
      try {
        region = await engine.analyzeNameRegion(canvas,
          { x: 0, y: 0, width: canvas.width, height: canvas.height },
          async (ocrCanvas, psm) => {
            calledPsms.push({ psm, width: ocrCanvas.width, height: ocrCanvas.height });
            return { data: { text: "A", confidence: 91, words: [{ text: "A", confidence: 91,
              bbox: { x0: 8, y0: 10, x1: 32, y1: 48 } }], symbols: [{ text: "A", confidence: 91,
              bbox: { x0: 8, y0: 10, x1: 32, y1: 48 } }] } };
          }, [{ id: "browser-fixture", library: fixtureLibrary }], { localHybrid: true });
      } finally {
        document.createElement = createElement;
      }
      return {
        globalAvailable: true,
        assistModelAvailable: true,
        assistPanel,
        coverageStatus: coverage.reads[0].coverageStatus,
        inkCoverage: coverage.reads[0].inkCoverage,
        publicText: local.text,
        uncertain: local.uncertain,
        exactEncodingConfirmed: local.exactEncodingConfirmed,
        assembled: assembled ? {
          text: assembled.text,
          complete: assembled.complete,
          sources: assembled.segments.map(segment => segment.choice.source),
          colors: assembled.segments.map(segment => segment.choice.color ?? null)
        } : null,
        region: {
          localHybridAvailable: Boolean(region.localHybrid),
          text: region.localHybrid?.text,
          exactEncodingConfirmed: region.localHybrid?.exactEncodingConfirmed,
          psmCalls: calledPsms,
          symbolBoxX0: region.localHybrid?.reads?.[0]?.coverage?.symbolBoxes?.[0]?.bounds?.x0,
          temporaryCanvasSizes: createdCanvases.map(element => [element.width, element.height])
        }
      };
    });
    assert.equal(result.globalAvailable, true);
    assert.equal(result.assistModelAvailable, true);
    assert.match(result.assistPanel.status, /Suggestion automatique/u);
    assert.match(result.assistPanel.certification, /non certifiée/u);
    assert.equal(result.assistPanel.alternatives, 2);
    assert.equal(result.assistPanel.unknownColorSegments, 1);
    assert.equal(result.coverageStatus, "uncovered-ink");
    assert.ok(result.inkCoverage > 0 && result.inkCoverage < 1);
    assert.equal(result.publicText, null);
    assert.equal(result.uncertain, true);
    assert.equal(result.exactEncodingConfirmed, false);
    assert.deepEqual(result.assembled?.sources, [
      "ocr-word-character-projection", "selected-visual-hypothesis", "selected-visual-hypothesis"
    ]);
    assert.deepEqual(result.assembled?.colors, ["#f5f5fa", "#ff322d", "#2896f0"]);
    assert.equal(result.region.localHybridAvailable, true);
    assert.equal(result.region.text, null);
    assert.equal(result.region.exactEncodingConfirmed, false);
    assert.deepEqual(result.region.psmCalls.map(call => call.psm), [11, 7]);
    assert.ok(result.region.psmCalls.every(call => call.width === 216 && call.height === 64));
    assert.equal(result.region.symbolBoxX0, 4, "OCR symbol boxes scale back to the original crop");
    assert.deepEqual(result.region.temporaryCanvasSizes, [[1, 1], [1, 1]],
      "both temporary canvases are released after local recognition");
    return { browser: browserType.name(), version: browser.version(), result };
  } finally {
    await browser.close();
  }
}

for (const browserType of [chromium, webkit]) {
  const report = await qualify(browserType);
  process.stdout.write(`${JSON.stringify(report)}\n`);
}
