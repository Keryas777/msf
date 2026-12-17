"use strict";

// Real browser OCR smoke and private replay. Pass --capture with an original
// PNG or JPEG privately. With no capture, use an original synthetic test image.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const zlib = require("node:zlib");
const { chromium, webkit, devices } = require("playwright");

const docs = path.resolve(__dirname, "../../../docs");
const pageHtml = fs.readFileSync(path.join(docs,"war-results-vision.html"),"utf8");
const assets = new Set(["war-results-vision.html", ...[...pageHtml.matchAll(
  /(?:src|href)="\.\/([A-Za-z0-9._-]+\.(?:js|css))(?:\?[^"]*)?"/gu)].map(match => match[1])]);
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css" };
const option = name => {
  const at = process.argv.indexOf(name);
  if (at < 0) return null;
  if (!process.argv[at+1] || process.argv[at+1].startsWith("--")) throw Error(`Missing value for ${name}`);
  return process.argv[at+1];
};
const capture = option("--capture"), output = option("--output"), tessdata = option("--tessdata");
if (!tessdata) throw Error("Provide --tessdata with an English traineddata file.");
if (capture && !output) throw Error("Use --output with --capture. Keep the report private.");
if (capture && !/\.(?:png|jpe?g)$/iu.test(capture)) throw Error("The lab accepts PNG and JPEG.");
const field = option("--field") || "opponentAlliance";
if (!["opponentAlliance","localAlliance"].includes(field)) throw Error("Choose an Identity field.");
const rect = option("--rect")?.split(",").map(Number);
if (rect && (rect.length !== 4 || rect.some(value => !Number.isInteger(value) || value < 0) ||
             rect[2] < 2 || rect[3] < 2)) throw Error("Use --rect x,y,width,height.");

const rawLanguage = fs.readFileSync(tessdata);
const language = tessdata.endsWith(".gz") ? rawLanguage : zlib.gzipSync(rawLanguage);
const packageDir = name => path.dirname(require.resolve(name + "/package.json"));
const staticAssets = new Map([
  ["/ocr/eng.traineddata.gz",{ body:language,type:"application/octet-stream" }],
  ...["tesseract.min.js","worker.min.js"].map(name => ["/ocr/"+name,{
    file:path.join(packageDir("tesseract.js"),"dist",name),type:"text/javascript"
  }])
]);
for (const name of fs.readdirSync(packageDir("tesseract.js-core"))) {
  if (/^tesseract-core(?:-simd)?(?:-lstm)?\.wasm(?:\.js)?$/u.test(name)) {
    staticAssets.set("/ocr/core/"+name,{ file:path.join(packageDir("tesseract.js-core"),name),
      type:name.endsWith(".js") ? "text/javascript" : "application/wasm" });
  }
}
const server = http.createServer((request,response) => {
  const url = new URL(request.url,"http://localhost");
  const resource = staticAssets.get(url.pathname);
  if (resource) {
    response.setHeader("Content-Type",resource.type);
    if (resource.body) response.end(resource.body);
    else fs.createReadStream(resource.file).pipe(response);
    return;
  }
  const name = url.pathname.slice(1);
  if (!assets.has(name)) { response.writeHead(404); response.end(); return; }
  response.setHeader("Content-Type",types[path.extname(name)]);
  const source = path.join(docs,name);
  if (name === "war-results-vision-engine.js") {
    // Serve the same pinned OCR resources locally for this replay.
    const origin = "http://127.0.0.1:"+server.address().port;
    response.end(fs.readFileSync(source,"utf8")
      .replaceAll("https://cdn.jsdelivr.net/npm/tesseract.js@v5.0.0/dist/",origin+"/ocr/")
      .replaceAll("https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.0.0",origin+"/ocr/core")
      .replaceAll("https://tessdata.projectnaptha.com/4.0.0",origin+"/ocr"));
  } else fs.createReadStream(source).pipe(response);
});

async function synthetic(page) {
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 700; canvas.height = 130;
    const context = canvas.getContext("2d");
    context.fillStyle = "white"; context.fillRect(0,0,700,130);
    context.fillStyle = "black"; context.font = "bold 62px Arial";
    context.fillText("VISION TEST",35,88);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name:"identity-test.png", mimeType:"image/png", buffer:Buffer.from(bytes,"base64") };
}

async function browserRun(type, origin) {
  const browser = await type.launch();
  try {
    const mobile = devices[type === webkit ? "iPhone 13" : "Pixel 7"];
    const context = await browser.newContext({ ...mobile, acceptDownloads:true, serviceWorkers:"block" });
    await context.route("**/*",route => {
      const url = new URL(route.request().url());
      return url.origin === origin || url.protocol === "blob:" || url.protocol === "data:"
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin+"/war-results-vision.html");
    const file = capture
      ? { name:path.basename(capture), mimeType:/\.png$/iu.test(capture) ? "image/png" : "image/jpeg",
        buffer:fs.readFileSync(capture) }
      : await synthetic(page);
    await page.locator("#captureInput").setInputFiles(file);
    const sha = crypto.createHash("sha256").update(file.buffer).digest("hex");
    const result = await page.evaluate(async ({ key, rect, synth }) => {
      const url = document.querySelector(".zone-source-wrap img")?.src;
      if (!url || !url.startsWith("blob:")) throw Error("Imported image unavailable");
      const blob = await fetch(url).then(response => response.blob());
      const file = new File([blob],"capture",{ type:blob.type });
      const digest = await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest),n => n.toString(16).padStart(2,"0")).join("");
      const engine = window.WarResultsVisionEngine;
      const safe = rect ? { x:rect[0],y:rect[1],width:rect[2],height:rect[3] }
        : synth ? { x:0,y:0,width:700,height:130 } : (await engine.locateLaboratoryField(file,key)).rect;
      try {
        const started = performance.now();
        const data = await engine.analyzeField(file,key,safe);
        const { preview, sourcePreview, ...diagnostic } = data;
        return { sha256, durationMs:Math.round(performance.now()-started), diagnostic };
      } finally { await engine.release(); }
    }, { key:field, rect, synth:!capture });
    assert.equal(result.sha256,sha);
    assert.ok(result.diagnostic.identityDiagnostics.calls.some(call => call.psm === 11));
    if (capture && process.argv.includes("--full-review")) {
      await page.locator("#analyzeButton").click();
      const card = page.locator(".result-card").first();
      await card.locator('[data-action="export-identity-review"]:enabled').waitFor({ timeout:120000 });
      const exportButton = card.locator('[data-action="export-identity-review"]');
      const [download] = await Promise.all([page.waitForEvent("download"),exportButton.click()]);
      const payload = JSON.parse(fs.readFileSync(await download.path(),"utf8"));
      assert.equal(payload.captureSha256,sha);
      assert.equal(payload.humanVisualConfirmation,false);
      result.privateReview = payload;
    }
    if (!capture) assert.match(result.diagnostic.value,/VISION\s+TEST/iu);
    return { browser:type.name(),mobileEmulation:true,engine:"real-tesseract-js-5.0.0",...result };
  } finally { await browser.close(); }
}

server.listen(0,"127.0.0.1",async () => {
  const origin = "http://127.0.0.1:"+server.address().port;
  try {
    const results = [];
    for (const browser of [chromium,webkit]) results.push(await browserRun(browser,origin));
    if (output) fs.writeFileSync(output,JSON.stringify({ version:1,fixture:capture ? "private" : "synthetic",results },null,2));
    process.stdout.write(JSON.stringify({ replay:"passed", browsers:results.map(result => result.browser),
      fixture:capture ? "private" : "synthetic" })+"\n");
  } catch (error) {
    console.error(capture ? "Private browser replay failed. Check local OCR assets and the capture." : error);
    process.exitCode = 1;
  } finally { server.close(); }
});
