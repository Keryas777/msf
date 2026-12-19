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
const fullReview = process.argv.includes("--full-review");
const identityExperiment = process.argv.includes("--identity-experiment");
const experimentPack = option("--experiment-pack");
const experimentModel = option("--experiment-model");
const experimentRepeat=Number(option("--experiment-repeat")||1);
if(!Number.isInteger(experimentRepeat)||experimentRepeat<1||experimentRepeat>8)throw Error("Repeat must be 1–8.");
const selectedBrowser = option("--browser");
if (!tessdata) throw Error("Provide --tessdata with an English traineddata file.");
if (capture && !output) throw Error("Use --output with --capture. Keep the report private.");
if (capture && !/\.(?:png|jpe?g)$/iu.test(capture)) throw Error("The lab accepts PNG and JPEG.");
const field = option("--field") || "opponentAlliance";
if (!["opponentAlliance","localAlliance"].includes(field)) throw Error("Choose an Identity field.");
const browsers = [chromium, webkit].filter(type => !selectedBrowser || type.name() === selectedBrowser);
if (!browsers.length) throw Error("Choose chromium or webkit.");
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

// Linux PSS includes the browser processes and JS/WASM workers, plus the Node
// harness. Proportional accounting avoids counting shared pages at full size.
function procFile(pid, name) {
  try {
    return fs.readFileSync(`/proc/${pid}/${name}`,"utf8");
  } catch {
    return "";
  }
}

function processTreePss() {
  if (process.platform !== "linux") return null;
  const childrenByParent = new Map();
  for (const pid of fs.readdirSync("/proc").filter(name => /^\d+$/u.test(name))) {
    const parent = /^PPid:\s+(\d+)/mu.exec(procFile(pid,"status"))?.[1];
    if (!parent) continue;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent,[]);
    childrenByParent.get(parent).push(pid);
  }
  const descendants = [String(process.pid)];
  for (const pid of descendants) descendants.push(...(childrenByParent.get(pid) || []));
  const readings = descendants.map(pid => /^Pss:\s+(\d+)/mu.exec(procFile(pid,"smaps_rollup"))?.[1]);
  // An inaccessible process would make this total misleading.
  return descendants.length > 1 && readings.every(Boolean)
    ? readings.reduce((total, value) => total + Number(value),0)
    : null;
}

async function downloadJson(page, button) {
  const [download] = await Promise.all([
    page.waitForEvent("download"), button.click()
  ]);
  return JSON.parse(fs.readFileSync(await download.path(),"utf8"));
}

async function runIdentityLab(page) {
  const laboratory = page.locator("#identityEngineLab");
  await laboratory.evaluate(element => { element.open = true; });
  const start = performance.now();
  await laboratory.locator("#runIdentityEngineLabButton").click();
  const cards = laboratory.locator(".lab-result-card");
  await cards.first().waitFor({ timeout:120000 });
  const firstResultMs = Math.round(performance.now()-start);
  await page.waitForFunction(() => document.querySelector("#labProgress").hidden &&
    document.querySelectorAll("#labResults .lab-result-card").length === 2,null,{ timeout:120000 });
  const readyMs = Math.round(performance.now()-start);
  const payload = await downloadJson(page,laboratory.locator("#exportLabJsonButton"));
  assert.deepEqual(payload.records.map(record => record.field).sort(),["localAlliance","opponentAlliance"]);
  for (const record of payload.records) {
    assert.equal(record.engine,"identity");
    assert.ok(record.diagnostic.identityDiagnostics.calls.some(call => call.psm === 11));
    assert.ok(record.diagnostic.locator.rect.width > 0);
  }
  return { firstResultMs, readyMs, payload };
}

async function downloadReview(page, card, sha) {
  const payload = await downloadJson(page,card.locator('[data-action="export-identity-review"]'));
  assert.equal(payload.captureSha256,sha);
  assert.equal(payload.humanVisualConfirmation,false);
  assert.equal(payload.officialUnicodeCertification,null);
  return payload;
}

async function exerciseReview(page, card, sha, initial) {
  const zooms = card.locator(".identity-uncertain-windows");
  const zoomCount = await zooms.count();
  for (const zoom of await zooms.all()) {
    await zoom.locator("summary").click();
    const preview=await zoom.getByRole("img").first().evaluate(el => el.tagName==="IMG"?el.src:getComputedStyle(el).backgroundImage);
    assert.match(preview, /data:image\//u);
  }
  const candidates = [field, ...initial.fields.map(entry => entry.field).filter(key => key !== field)];
  const editedField = candidates.find(key => initial.fields.some(entry => entry.field === key && entry.current.value));
  if (!editedField) return { zoomCount, correction: "unavailable-empty-ocr" };
  const wrap = card.locator(`[data-field-wrap="${editedField}"]`);
  const input = wrap.locator(`input[data-field="${editedField}"]`);
  const before = Array.from(await input.inputValue());
  const replacement = "\u{1D400}\u0301";
  await wrap.locator(".identity-point-editor summary").click();
  const row = wrap.locator(".identity-point-row").first();
  await row.locator("input").fill(replacement);
  await row.locator("button").click();
  const edited = replacement + before.slice(1).join("");
  assert.equal(await input.inputValue(),edited);
  const checked = await downloadReview(page,card,sha);
  const entry = checked.fields.find(entry => entry.field === editedField);
  assert.equal(entry.current.value,edited);
  assert.equal(entry.current.corrected,true);
  assert.deepEqual(entry.current.codePoints.slice(0,2).map(point => point.codePoint),["U+1D400","U+0301"]);
  assert.equal(entry.current.state,"human-correction-pending");
  assert.deepEqual(entry.initial,initial.fields.find(entry => entry.field === editedField).initial);
  return { zoomCount, correction: "simulated-edit-round-trip", editedField, checked };
}

async function browserRun(type, origin) {
  const executablePath = type === chromium && process.env.IDENTITY_CHROMIUM_PATH;
  const browser = await type.launch(executablePath ? { executablePath } : {});
  let memoryTimer;
  try {
    const mobile = devices[type === webkit ? "iPhone 13" : "Pixel 7"];
    const context = await browser.newContext({ ...mobile, acceptDownloads:true, serviceWorkers:"block" });
    await context.route("**/*",route => {
      const url = new URL(route.request().url());
      return url.origin === origin || url.protocol === "blob:" || url.protocol === "data:"
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror",error => pageErrors.push(error.message));
    await page.goto(origin+"/war-results-vision.html");
    const file = capture
      ? { name:path.basename(capture), mimeType:/\.png$/iu.test(capture) ? "image/png" : "image/jpeg",
        buffer:fs.readFileSync(capture) }
      : await synthetic(page);
    const baselineKiB = capture ? processTreePss() : null;
    let sampledPeakKiB = baselineKiB;
    const sampleMemory = () => {
      const sample = processTreePss();
      if (sample !== null) sampledPeakKiB = Math.max(sampledPeakKiB ?? 0,sample);
    };
    if (baselineKiB !== null) memoryTimer = setInterval(sampleMemory,250);
    const importStart = performance.now();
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
      const locationStart = performance.now();
      const location = rect ? { method:"provided-rect",rect:{ x:rect[0],y:rect[1],width:rect[2],height:rect[3] } }
        : synth ? { method:"synthetic",rect:{ x:0,y:0,width:700,height:130 } }
          : await engine.locateLaboratoryField(file,key);
      const locationMs = Math.round(performance.now()-locationStart);
      try {
        const started = performance.now();
        const data = await engine.analyzeField(file,key,location.rect);
        const { preview, sourcePreview, ...diagnostic } = data;
        return { sha256, location, locationMs, durationMs:Math.round(performance.now()-started), diagnostic };
      } finally { await engine.release(); }
    }, { key:field, rect, synth:!capture });
    result.importToFirstReadingMs = Math.round(performance.now()-importStart);
    assert.equal(result.sha256,sha);
    assert.ok(result.diagnostic.identityDiagnostics.calls.some(call => call.psm === 11));
    const localizationRects=option("--localization-rects");
    if(localizationRects){
      const rectangles=JSON.parse(fs.readFileSync(localizationRects,"utf8"));
      result.localizationComparison=await page.evaluate(async rects=>{
        const url=document.querySelector(".zone-source-wrap img")?.src;
        const blob=await fetch(url).then(r=>r.blob()),file=new File([blob],"local.png",{type:blob.type});
        const engine=WarResultsVisionEngine,out=[];
        try{
          for(const [field,boxes] of Object.entries(rects)){
            const automatic=await engine.locateIdentityExperiment(file,field);
            for(const [method,rect] of [["proportional",automatic.baseline],["adaptive",automatic.rect],["manual",boxes.manual]]){
              const start=performance.now(),read=await engine.analyzeField(file,field,rect);
              out.push({field,method,rect,value:read.value,confidence:read.confidence,
                alternatives:read.alternatives,ms:Math.round(performance.now()-start)});
            }
          }
          return out;
        }finally{await engine.release();}
      },rectangles);
    }
    if(identityExperiment){
      const lab=page.locator("#identityEngineLab");
      await lab.locator("summary").first().click();
      await lab.locator("details summary").last().click();
      if(process.argv.includes("--crop-selection"))await page.locator("#identityCropEvidence").check();
      if(experimentModel)await page.locator("#identityOcrModelInput").setInputFiles(experimentModel);
      if(experimentPack){
        await page.locator("#identityPackInput").setInputFiles(experimentPack);
        await page.waitForFunction(()=>!document.querySelector("#identityPackSelect").disabled);
        await page.locator("#identityPackSelect").selectOption(option("--experiment-selection")||"0");
        await page.waitForFunction(()=>!document.querySelector("#runIdentityExperiment").disabled);
      }
      const started=performance.now(),runs=[];
      let payload;
      for(let i=0;i<experimentRepeat;i++){
        const runStart=performance.now();
        await page.locator("#runIdentityExperiment").click();
        try { await page.locator("#exportIdentityExperiment:enabled").waitFor({timeout:experimentModel?30000:180000}); }
        catch(error) {
          const status=await page.evaluate(()=>({analysis:document.querySelector("#analysisStatus")?.textContent,
            experiment:document.querySelector("#identityExperimentStatus")?.textContent}));
          throw Error("Identity experiment incomplete "+JSON.stringify(status)+" "+error.message);
        }
        payload=await downloadJson(page,page.locator("#exportIdentityExperiment"));
        runs.push({durationMs:Math.round(performance.now()-runStart),processTreePssKiB:processTreePss()});
      }
      assert.equal(payload.results.length,2);
      assert.ok(payload.results.every(r=>!r.error),JSON.stringify(payload.results.map(r=>r.error)));
      if(experimentPack)assert.ok(payload.results.every(r=>r.visual?.automaticCorrection===false));
      result.identityExperiment={durationMs:Math.round(performance.now()-started),runs,payload};
    }
    if (capture && fullReview) {
      if (!rect) result.identityLab = await runIdentityLab(page);
      const reviewStart = performance.now();
      await page.locator("#analyzeButton").click();
      const card = page.locator(".result-card").first();
      await card.locator('[data-action="export-identity-review"]:enabled').waitFor({ timeout:120000 });
      result.fullReviewReadyMs = Math.round(performance.now()-reviewStart);
      result.privateReview = await downloadReview(page,card,sha);
      result.reviewInteraction = await exerciseReview(page,card,sha,result.privateReview);
    }
    if (!capture) assert.match(result.diagnostic.value,/VISION\s+TEST/iu);
    assert.deepEqual(pageErrors,[]);
    if (baselineKiB !== null) {
      sampleMemory();
      result.memory = { metric:"linux-process-tree-pss", intervalMs:250, baselineKiB, sampledPeakKiB };
    } else result.memory = null;
    return { browser:type.name(),browserVersion:browser.version(),mobileEmulation:true,engine:"real-tesseract-js-5.0.0",...result };
  } finally { clearInterval(memoryTimer); await browser.close(); }
}

server.listen(0,"127.0.0.1",async () => {
  const origin = "http://127.0.0.1:"+server.address().port;
  try {
    const results = [];
    for (const browser of browsers) {
      try { results.push(await browserRun(browser,origin)); }
      catch (error) {
        if (!capture) throw error;
        results.push({ browser:browser.name(), error:String(error.stack || error) });
        process.exitCode = 1;
      }
    }
    if (output) fs.writeFileSync(output,JSON.stringify({ version:2,fixture:capture ? "private" : "synthetic",
      languageSha256:crypto.createHash("sha256").update(rawLanguage).digest("hex"), results },null,2),{ mode:0o600 });
    if (process.exitCode) {
      console.error("Private browser replay reported failures. See the private output.");
      return;
    }
    process.stdout.write(JSON.stringify({ replay:"passed", browsers:results.map(result => result.browser),
      fixture:capture ? "private" : "synthetic" })+"\n");
  } catch (error) {
    console.error(capture ? "Private browser replay failed. Check local OCR assets and the capture." : error);
    process.exitCode = 1;
  } finally { server.close(); }
});
