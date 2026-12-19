import assert from "node:assert/strict";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit, devices } from "playwright";

const docs = resolve(fileURLToPath(new URL("../docs/", import.meta.url)));
const candidate = process.env.CODEX_CATALOGUE_CANDIDATE;
if (!candidate) throw new Error("CODEX_CATALOGUE_CANDIDATE must point to the candidate explorer directory");
const evidence = process.env.CODEX_CATALOGUE_EVIDENCE;
if (evidence) mkdirSync(evidence, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = createServer((request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "");
    const prefix = "data/msf-capabilities-explorer/";
    const root = path.startsWith(prefix) ? resolve(candidate) : docs;
    if (path.startsWith(prefix)) path = path.slice(prefix.length);
    const file = resolve(root, path);
    const stat = statSync(file);
    if (!file.startsWith(root + sep) || !stat.isFile()) throw new Error("Invalid path");
    response.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": path.endsWith("manifest.json") ? "no-cache" : "no-store" });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const reports = [];
try {
  for (const [name, engine, device, executable] of [
    ["chromium-mobile", chromium, devices["Pixel 7"], process.env.CODEX_CHROMIUM_EXECUTABLE],
    ["webkit-iphone", webkit, devices["iPhone 13"], process.env.CODEX_WEBKIT_EXECUTABLE],
  ]) {
    if (process.env.CODEX_CATALOGUE_ENGINES &&
        !process.env.CODEX_CATALOGUE_ENGINES.split(",").includes(name)) continue;
    if (!executable && !existsSync(engine.executablePath())) {
      reports.push({name, status: "unavailable"});
      if (process.env.CODEX_CATALOGUE_REQUIRE_BROWSERS) throw new Error(name + " unavailable");
      continue;
    }
    const browser = await engine.launch({headless: true, timeout: 20000,
      ...(executable ? {executablePath: executable} : {}),
      ...(engine === chromium ? {args: ["--no-sandbox", "--disable-dev-shm-usage"]} : {})});
    try {
      const {defaultBrowserType, ...options} = device;
      const context = await browser.newContext(options);
      await context.route("https://losp-auth.deliriousfan7.workers.dev/**", route =>
        route.fulfill({json: {ok: true, user: {name: "Codex Test"}}}));
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(20000);
      const errors = [];
      page.on("pageerror", e => errors.push(String(e)));
      let requests = 0, bytes = 0;
      page.on("request", r => {if (r.url().startsWith(base)) requests++;});
      page.on("response", async r => {bytes += Number((await r.allHeaders())["content-length"] || 0);});
      await page.goto(base + "/codex.html", {waitUntil: "domcontentloaded"});
      const search = page.locator("#codexSearchInput");
      await search.fill("Le Destructeur");
      await search.press("Enter");
      await page.getByRole("heading", {name: /Résultats pour/}).waitFor();
      const link = page.locator('a[href*="view=character"][href*="id=Destroyer"]:visible').first();
      await link.click();
      await page.getByRole("heading", {name: "Le Destructeur", exact: true}).first().waitFor();
      const cards = page.locator(".codexAbilityCards .codexAbilityCard");
      assert.equal(await cards.count(), 2);
      assert.match(await cards.allTextContents().then(x => x.join(" ")), /Explosion de visière/);
      assert.match(await cards.allTextContents().then(x => x.join(" ")), /Armure enchantée/);
      if (evidence) await page.screenshot({path: resolve(evidence, name + "-destroyer.png"), fullPage: true});
      await page.reload({waitUntil: "domcontentloaded"});
      await cards.first().waitFor();
      await cards.first().click();
      await page.getByRole("heading", {name: "Explosion de visière", exact: true}).first().waitFor();
      if (evidence) await page.screenshot({path: resolve(evidence, name + "-capacite.png")});
      await page.goBack({waitUntil: "domcontentloaded"});
      await cards.first().waitFor();
      await page.goto(base + "/codex.html?view=mechanic&id=action-assist&operation=assist_ready",
        {waitUntil: "domcontentloaded"});
      await page.locator("#codexFacetSelect").waitFor();
      assert.equal(await page.locator("#codexFacetSelect").inputValue(), "assist_ready");
      await page.goto(base + "/codex.html?view=entity&id=PVE_Boss_Destroyer", {waitUntil: "domcontentloaded"});
      await page.getByText("Cette fiche représente une invocation, une variante ou une entité de combat.").waitFor();
      assert.deepEqual(errors, []);
      reports.push({name, status: "passed", requests, contentLengthBytes: bytes,
        checks: ["search", "two abilities", "reload", "back", "assist route", "PvE separation"]});
      await context.close();
    } finally {await browser.close();}
  }
} finally {
  await new Promise(done => server.close(done));
  if (evidence) writeFileSync(resolve(evidence, "browser-report.json"), JSON.stringify(reports, null, 2) + "\n");
  console.log(JSON.stringify(reports, null, 2));
}
