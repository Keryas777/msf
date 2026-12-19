import assert from "node:assert/strict";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit, devices } from "playwright";

const docs = resolve(fileURLToPath(new URL("../docs/", import.meta.url)));
const candidate = process.env.CODEX_SEMANTIC_CANDIDATE;
if (!candidate) throw new Error("CODEX_SEMANTIC_CANDIDATE must point to the candidate explorer directory");
const evidence = process.env.CODEX_SEMANTIC_EVIDENCE;
if (evidence) mkdirSync(evidence, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = createServer((request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "");
    const prefix = "data/msf-capabilities-explorer/";
    const baseline = path.startsWith("baseline/");
    if (baseline) path = path.slice("baseline/".length);
    const root = path.startsWith(prefix) ? resolve(baseline ? process.env.CODEX_SEMANTIC_BASELINE : candidate) : docs;
    if (path.startsWith(prefix)) path = path.slice(prefix.length);
    let file = resolve(root, path);
    if (baseline && !path.includes("/") && ["codex.js", "codex-core.js", "codex.css"].includes(path)) {
      file = resolve(process.env.CODEX_SEMANTIC_OLD_UI, path);
    }
    const stat = statSync(file);
    if ((!file.startsWith(root + sep) && !(baseline && file.startsWith(resolve(process.env.CODEX_SEMANTIC_OLD_UI) + sep))) || !stat.isFile()) throw new Error("Invalid path");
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
for (const [name, engine, device, executable] of [
  ["chromium-mobile", chromium, devices["Pixel 7"], process.env.CODEX_CHROMIUM_EXECUTABLE],
  ["webkit-iphone", webkit, devices["iPhone 13"], process.env.CODEX_WEBKIT_EXECUTABLE],
]) {
  const started = Date.now();
  const browser = await engine.launch({headless: true, ...(executable ? {executablePath: executable} : {}),
    ...(engine === chromium ? {args: ["--no-sandbox", "--disable-dev-shm-usage"]} : {})});
  try {
    const {defaultBrowserType, ...options} = device;
    const context = await browser.newContext(options);
    await context.route("https://losp-auth.deliriousfan7.workers.dev/**", route =>
      route.fulfill({json: {ok: true, user: {name: "Codex Test"}}}));
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    let requests = 0, bytes = 0;
    page.on("pageerror", e => errors.push(String(e)));
    page.on("request", r => {if (r.url().startsWith(base)) requests++;});
    page.on("response", async r => {bytes += Number((await r.allHeaders())["content-length"] || 0);});
    const shot = async label => {if (evidence) await page.screenshot({path: resolve(evidence, name + "-" + label + ".png")});};
    if (process.env.CODEX_SEMANTIC_BASELINE && process.env.CODEX_SEMANTIC_OLD_UI) {
      await page.goto(base + "/baseline/codex.html?view=character&id=Destroyer", {waitUntil: "domcontentloaded"});
      await page.locator(".codexAbilityCards .codexAbilityCard").first().waitFor();
      await page.locator(".codexAbilityCards .codexAbilityCard").nth(1).click();
      await page.getByRole("heading", {name: "Armure enchantée", exact: true}).first().waitFor();
      await page.getByText("Augmente la jauge de vitesse du camp allié de 5 %", {exact: true}).first().scrollIntoViewIfNeeded();
      await shot("avant-passif");
    }
    const loadStart = Date.now();
    await page.goto(base + "/codex.html", {waitUntil: "domcontentloaded"});
    const search = page.locator("#codexSearchInput");
    await search.fill("Echo");
    const echoLink = page.locator('#codexSearchResults a[href*="id=Echo"]').first();
    await echoLink.waitFor(); await echoLink.click();
    await page.getByRole("heading", {name: "Echo", exact: true}).first().waitFor();
    await search.fill("Appuis");
    await page.locator('#codexSearchResults a[href*="id=action-assist"]').first().click();
    await page.locator("#codexFacetSelect").selectOption("assist_decrease");
    const echo = page.locator(".codexResultCard").filter({hasText: /Echo/i});
    await echo.waitFor();
    assert.equal(await echo.count(), 1);
    await echo.locator("summary").click();
    assert.match(await echo.textContent(), /Aveuglement/);
    await shot("echo-reduction");
    await page.goto(base + "/codex.html?view=character&id=Destroyer", {waitUntil: "domcontentloaded"});
    const cards = page.locator(".codexAbilityCards .codexAbilityCard");
    await cards.first().waitFor(); assert.equal(await cards.count(), 2);
    await cards.nth(1).click();
    await page.getByRole("heading", {name: "Armure enchantée", exact: true}).first().waitFor();
    const text = await page.locator(".codexMechanicalPanel").count() ? await page.locator(".codexMechanicalPanel").textContent() : await page.locator("main").textContent();
    assert.match(text, /75 %/); assert.match(text, /25 %/);
    assert.match(text, /Au tour d’un ennemi/);
    assert.match(text, /À la mort d’un allié/);
    await page.getByText("Au tour d’un ennemi", {exact: true}).first().scrollIntoViewIfNeeded();
    await shot("apres-passif");
    await page.reload({waitUntil: "domcontentloaded"});
    await page.getByRole("heading", {name: "Armure enchantée", exact: true}).first().waitFor();
    await page.goto(base + "/codex.html?view=character&id=Destroyer", {waitUntil: "domcontentloaded"});
    const meter = page.locator(".codexMechanicCard").filter({has: page.getByRole("heading", {name: "Jauge de vitesse", exact: true})});
    await meter.first().waitFor(); await meter.first().getByRole("link", {name: "Explorer"}).click();
    await page.locator(".codexResultCard").first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get("character"), "Destroyer");
    assert.equal(await page.locator(".codexResultCard").count(), 1);
    await shot("contexte-jauge");
    await page.reload({waitUntil: "domcontentloaded"});
    await page.getByText("Afficher tous les résultats").click();
    await page.locator(".codexResultCard").first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get("character"), null);
    await page.goBack({waitUntil: "domcontentloaded"});
    await page.getByText("Afficher tous les résultats").waitFor();
    await page.locator("#codexCharacterQuery").fill("Echo");
    await page.locator("#codexCharacterQuery").press("Enter");
    await page.waitForURL(url => url.searchParams.get("cq") === "Echo");
    await page.goto(base + "/codex.html?view=ability&id=" + process.env.CODEX_DESTROYER_ACTIVE_ID, {waitUntil: "domcontentloaded"});
    await page.getByRole("heading", {name: "Explosion de visière", exact: true}).first().waitFor();
    assert.match(await page.locator("main").textContent(), /cosmique aléatoire/i);
    await page.locator(".codexPhaseItems").getByText(/Applique Appui prêt à un allié cosmique aléatoire/).first().scrollIntoViewIfNeeded();
    await shot("apres-appui-cosmique");
    assert.deepEqual(errors, []);
    reports.push({name, status: "passed", requests, contentLengthBytes: bytes, elapsedMs: Date.now() - started,
      navigationMs: Date.now() - loadStart, physicalDevice: false});
    await context.close();
  } finally {await browser.close();}
}
if (evidence) writeFileSync(resolve(evidence, "semantic-browser-report.json"), JSON.stringify(reports, null, 2) + "\n");
console.log(JSON.stringify(reports, null, 2));
server.close();
