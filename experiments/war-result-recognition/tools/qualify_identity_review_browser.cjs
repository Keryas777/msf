"use strict";

// Real shared lab UI with a synthetic image and a stubbed OCR response.
// The stub exercises review interactions, not OCR accuracy.
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { chromium, webkit, devices } = require("playwright");
const root = path.resolve(__dirname, "../../../docs");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = path.resolve(root, "." + name);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end(); return;
  }
  res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
});

async function run(browserType, base, mobile = false) {
  const executablePath = browserType === chromium && process.env.IDENTITY_CHROMIUM_PATH;
  const browser = await browserType.launch(executablePath ? { executablePath, args: ["--no-sandbox"] } : {});
  try {
    const profile = mobile ? devices[browserType === webkit ? "iPhone 13" : "Pixel 7"] : {};
    const page = await browser.newPage({ ...profile, acceptDownloads: true });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await page.goto(base + "/war-results-vision.html");
    await page.evaluate(() => {
      const fields = {
        localAlliance: { value: "Alpha", alternatives: ["Alpha", "Alphα"] },
        opponentAlliance: { value: "AΑ", alternatives: ["AΑ", "AA"], richName: {
          schemaVersion: 1, segments: [{ text: "A", color: "#ff0000" }, { text: "Α", color: null }] } },
        localScore: { value: "222222" }, opponentScore: { value: "111111" },
        localTrophies: { value: "2222" }, opponentTrophies: { value: "1111" }, result: { value: "win" }
      };
      const rect = { x: 1, y: 2, width: 3, height: 4 };
      const preview = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
      window.WarResultsVisionEngine.analyze = async () => ({ fields, identity: {},
        zones: { localAlliance: { rect, preview, sourcePreview: preview },
          opponentAlliance: { rect, preview, sourcePreview: preview } },
        metrics: { dimensions: { width: 100, height: 50 }, methods: [], engines: {} },
        warnings: [], rawText: "" });
    });
    await page.locator("#captureInput").setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: png });
    await page.locator("#analyzeButton").click();
    const card = page.locator(".result-card").first();
    const windows = card.locator('[data-field-wrap="opponentAlliance"] .identity-uncertain-windows');
    await windows.locator("summary").click();
    assert.match(await windows.locator('[role="img"]').first().evaluate(el => getComputedStyle(el).backgroundImage), /data:image\/png/);
    await card.locator('[data-field-wrap="opponentAlliance"] .field-proposals button').last().click();
    assert.equal(await card.locator('input[data-field="opponentAlliance"]').inputValue(), "AA");
    await card.locator('[data-field-wrap="opponentAlliance"] .identity-point-editor summary').click();
    const point = card.locator('[data-field-wrap="opponentAlliance"] .identity-point-row').nth(1);
    await point.locator("input").fill("Α");
    await point.locator("button").click();
    assert.equal(await card.locator('input[data-field="opponentAlliance"]').inputValue(), "AΑ");
    await card.locator("[data-date]").fill("2026-12-17");
    await card.locator("[data-confirm]").check();
    await card.locator('[data-action="validate"]').click();
    const downloadPromise = page.waitForEvent("download");
    await card.locator('[data-action="export-identity-review"]').click();
    const download = await downloadPromise;
    const exported = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.equal(exported.captureSha256, crypto.createHash("sha256").update(png).digest("hex"));
    assert.equal(exported.humanVisualConfirmation, true);
    assert.equal(exported.fields[1].initial.value, "AΑ");
    assert.equal(exported.fields[1].current.value, "AΑ");
    assert.deepEqual(exported.fields[1].current.codePoints.map(p => p.codePoint), ["U+0041", "U+0391"]);
    assert.equal(exported.fields[1].officialUnicodeCertification, null);
    assert.deepEqual(errors, []);
    return { browser: browserType.name(), mobileEmulation: mobile, review: "passed", ocr: "synthetic stub" };
  } finally { await browser.close(); }
}

server.listen(0, "127.0.0.1", async () => {
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const browser of process.argv.includes("--chromium-only") ? [chromium] : [chromium, webkit])
      for (const mobile of [false, true])
        process.stdout.write(JSON.stringify(await run(browser, base, mobile)) + "\n");
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { server.close(); }
});
