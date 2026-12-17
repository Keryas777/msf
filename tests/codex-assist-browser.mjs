import assert from "node:assert/strict";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit, devices } from "playwright";

const docs = resolve(fileURLToPath(new URL("../docs/", import.meta.url)));
const candidate = process.env.CODEX_ASSIST_CANDIDATE;
if (!candidate) throw new Error("CODEX_ASSIST_CANDIDATE must point to the candidate explorer directory");
const evidence = process.env.CODEX_ASSIST_EVIDENCE;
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
    if (!executable && !existsSync(engine.executablePath())) {
      reports.push({ name, status: "unavailable" });
      if (process.env.CODEX_ASSIST_REQUIRE_BROWSERS) throw new Error(`${name} unavailable`);
      continue;
    }
    const browser = await engine.launch({ headless: true,
      ...(executable ? { executablePath: executable } : {}),
      ...(engine === chromium ? { args: ["--no-sandbox", "--disable-dev-shm-usage"] } : {}) });
    try {
      const { defaultBrowserType, ...options } = device;
      const context = await browser.newContext(options);
      await context.route("https://losp-auth.deliriousfan7.workers.dev/**", (route) =>
        route.fulfill({ json: { ok: true, user: { name: "Codex Test" } } }));
      const page = await context.newPage();
      const errors = [];
      let requests = 0;
      let bytes = 0;
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("request", (request) => { if (request.url().startsWith(base)) requests++; });
      page.on("response", async (response) => {
        const length = Number((await response.allHeaders())["content-length"] || 0);
        bytes += length;
      });
      await page.goto(`${base}/codex.html`, { waitUntil: "domcontentloaded" });
      const search = page.locator("#codexSearchInput");
      for (const query of ["Appui", "Appuis", "Appui prêt"]) {
        await search.fill(query);
        await search.press("Enter");
        await page.getByRole("heading", { name: `Résultats pour “${query}”` }).waitFor();
        await search.press("Escape");
        if (evidence) await page.screenshot({ path: resolve(evidence, `${name}-recherche-${query.replace(/[^a-zA-Z]/g, "")}.png`) });
      }
      await search.fill("Appuis");
      await page.locator('#codexSearchResults a[href*="id=action-assist"]').first().click();
      await page.locator("#codexFacetSelect").selectOption("assist_decrease");
      await page.locator(".codexResultCard").first().waitFor();
      const echo = page.locator(".codexResultCard").filter({ hasText: /Écho|Echo/i });
      assert.equal(await echo.count(), 1);
      await echo.getByText("Voir la capacité").click();
      await page.locator(".codexMechanicalPanel").waitFor();
      assert.match(await page.locator(".codexMechanicalPanel").textContent(), /chances d.appui/i);
      const associated = page.getByRole("heading", { name: "Statistiques associées" });
      await associated.waitFor();
      await associated.scrollIntoViewIfNeeded();
      assert.match(await page.locator(".codexMechanicalPanel").textContent(), /Aveuglement/);
      const associatedValueWidth = await page.locator(".codexMechanicalPanel .codexDefinitionGrid dd").first()
        .evaluate((element) => element.getBoundingClientRect().width);
      assert.ok(associatedValueWidth >= 120, `Mobile definition value too narrow: ${associatedValueWidth}px`);
      if (evidence) await page.screenshot({ path: resolve(evidence, name + "-echo.png"), fullPage: false });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator(".codexMechanicalPanel").waitFor();
      await page.getByRole("link", { name: "Appuis", exact: true }).first().click();
      await page.getByRole("heading", { name: "Appuis", exact: true }).first().waitFor();
      await page.getByRole("link", { name: "Appui prêt", exact: true }).first().click();
      await page.locator("h1", { hasText: "Appui prêt" }).waitFor();
      await page.getByText("Appuis", { exact: true }).first().click();
      await page.locator(".codexResultCard").first().waitFor();
      for (const facet of ["assist_call", "assist_increase", "assist_decrease", "assist_ready",
        "assist_eligibility", "assist_modifier_control"]) {
        await page.locator("#codexFacetSelect").selectOption(facet);
        await page.waitForURL(url => url.searchParams.get("operation") === facet);
        await page.locator(".codexResultCard").first().waitFor();
        if (evidence) await page.screenshot({ path: resolve(evidence, `${name}-${facet}.png`) });
      }
      await page.locator("#codexFacetSelect").selectOption("assist_call");
      const cardFor = id => page.locator(".codexResultCard").filter({ has: page.locator(`a[href*="id=${id}"]`) }).first();
      const multiple = cardFor("Kingpin");
      await multiple.locator("summary").click();
      assert.equal(await multiple.locator(".codexOccurrence").count(), 2);
      if (evidence) await multiple.screenshot({ path: resolve(evidence, `${name}-appels-multiples.png`) });
      await cardFor("AntMan").locator("summary").click();
      await page.locator("#codexFacetSelect").selectOption("assist_increase");
      const global = cardFor("OldManLogan");
      await global.waitFor();
      await global.locator("summary").click();
      assert.ok(await global.locator(".codexDefinitionGrid dd").count());
      if (evidence) await global.screenshot({ path: resolve(evidence, `${name}-statistique-globale.png`) });
      await global.locator(".codexResultCharacter a").click();
      await page.locator("h1").first().waitFor();
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.locator("#codexFacetSelect").waitFor();
      assert.equal(await page.locator("#codexFacetSelect").inputValue(), "assist_increase");
      assert.deepEqual(errors, []);
      reports.push({ name, status: "passed", requests, contentLengthBytes: bytes,
        checks: ["home search", "six facets", "targeted and multiple calls", "global statistics",
          "character and ability links", "decrease facet", "unique Echo", "mobile layout", "reload", "effect link", "back"] });
      await context.close();
    } finally { await browser.close(); }
  }
} finally {
  await new Promise((done) => server.close(done));
  if (evidence) writeFileSync(resolve(evidence, "browser-report.json"), JSON.stringify(reports, null, 2) + "\n");
  console.log(JSON.stringify(reports, null, 2));
}
