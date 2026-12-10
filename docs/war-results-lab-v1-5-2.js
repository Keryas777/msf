/* Independent laboratory-only runner for the Result engine. */
(function (root) {
  "use strict";
  const $ = (selector) => root.document.querySelector(selector);
  const results = new Map();
  let captures = [];
  const runButton = $("#runResultEngineLabButton"), exportButton = $("#exportResultEngineLabButton");
  if (!runButton || !exportButton) return;

  root.addEventListener("war-results-capture-batch", (event) => {
    captures = (event.detail || []).filter((item) => item?.file).map((item) => ({ file: item.file, name: item.name || item.file.name, url: item.url }));
    const active = new Set(captures.map((item) => root.WarResultsLocatorComparisonStore.fileKey(item.file)));
    for (const id of results.keys()) if (!active.has(id)) results.delete(id);
    runButton.disabled = !captures.length;
    render();
  });
  runButton.addEventListener("click", run);
  exportButton.addEventListener("click", exportResults);

  async function decode(file, url) {
    if (typeof root.createImageBitmap === "function") {
      try { return await root.createImageBitmap(file); } catch (_) { /* use the image fallback */ }
    }
    return new Promise((resolve, reject) => {
      const image = new root.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Capture illisible."));
      image.src = url;
    });
  }
  async function run() {
    if (!captures.length || runButton.disabled) return;
    runButton.disabled = true;
    const status = $("#resultEngineLabStatus");
    status.textContent = "Moteur Résultat · 0/" + captures.length + " captures";
    try {
      for (const [index, item] of captures.entries()) {
        const captureId = root.WarResultsLocatorComparisonStore.fileKey(item.file);
        let source = null;
        try {
          source = await decode(item.file, item.url);
          const result = await root.WarResultsResultEngine.analyze(source);
          results.set(captureId, { captureId, fileName: item.name, source: "WarResultsResultEngine.analyze",
            status: result.value ? "recognized" : "abstention", result });
        } catch (error) {
          results.set(captureId, { captureId, fileName: item.name, source: "WarResultsResultEngine.analyze",
            status: "technical-error", error: { name: error?.name || "Error", message: String(error?.message || error).slice(0, 500) } });
        } finally { source?.close?.(); }
        status.textContent = "Moteur Résultat · " + (index + 1) + "/" + captures.length + " captures traitées";
        render();
        await new Promise((resolve) => root.setTimeout(resolve, 0));
      }
      status.textContent = results.size + " résultat(s) · le score, les trophées et l’identité restent hors de ce moteur.";
    } finally { runButton.disabled = !captures.length; }
  }
  function escape(value) { return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function render() {
    $("#resultEngineLabResults").innerHTML = [...results.values()].map((item) => {
      const detail = item.status === "recognized" ? "Résultat : " + (item.result.value === "win" ? "Victoire LoSP" : "Défaite LoSP") + " · confiance " + (item.result.confidence ?? "—")
        : item.status === "abstention" ? "Abstention · " + escape(item.result.reason || "indices insuffisants")
          : "Échec technique · " + escape(item.error?.message || "erreur inconnue");
      return '<article class="result-card"><strong>' + escape(item.fileName) + '</strong><p>' + detail + '</p><small>Source : ' + escape(item.source) + ' · aucun autre moteur lancé.</small></article>';
    }).join("");
    exportButton.disabled = !results.size;
  }
  function exportResults() {
    if (!results.size) return;
    const blob = new Blob([JSON.stringify({ schema: "msf-war-results-result-lab", schemaVersion: 1, results: [...results.values()] })], { type: "application/json" });
    const url = root.URL.createObjectURL(blob), anchor = root.document.createElement("a");
    anchor.href = url; anchor.download = "msf-war-results-result-lab.json"; anchor.click();
    root.setTimeout(() => root.URL.revokeObjectURL(url), 1000);
  }
})(typeof window !== "undefined" ? window : globalThis);
