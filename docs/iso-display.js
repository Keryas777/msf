(() => {
  "use strict";
  const classes = Object.freeze({
    striker: "Attaquant", fortifier: "Fortificateur", healer: "Soigneur",
    skirmisher: "Tirailleur", raider: "Fantassin"
  });
  const colors = Object.freeze({
    green: "green", vert: "green", t1: "green",
    blue: "blue", bleu: "blue", t2: "blue",
    purple: "purple", violet: "purple", t3: "purple",
    orange: "orange", red: "orange", rouge: "orange", t4: "orange"
  });
  const tiers = Object.freeze({green: 1, blue: 2, purple: 3, orange: 4});
  const normalizeColor = value => {
    const key = String(value ?? "").trim().toLowerCase();
    return Object.hasOwn(colors, key) ? colors[key] : "";
  };
  const normalizeClass = value => {
    const key = String(value ?? "").trim().toLowerCase();
    return Object.hasOwn(classes, key) ? key : "";
  };
  function resolve(meta, catalog) {
    const cls = normalizeClass(meta?.isoClass);
    const color = normalizeColor(meta?.isoColor);
    const tier = tiers[color] || null;
    return {
      cls, color, tier,
      label: [tier ? "ISO T" + tier : "ISO non renseigné", classes[cls]].filter(Boolean).join(" · "),
      url: cls && color ? catalog?.[cls]?.[color] || "" : ""
    };
  }
  function badge(meta, catalog, imageClass) {
    const value = resolve(meta, catalog);
    const node = document.createElement(value.url ? "img" : "span");
    if (value.url) {
      node.className = imageClass || "";
      node.alt = value.label;
      node.loading = "lazy";
      node.decoding = "async";
      node.referrerPolicy = "no-referrer";
      node.src = value.url;
    } else {
      node.className = "isoTierFallback" + (value.color ? " isoTierFallback--" + value.color : "");
      node.textContent = value.tier ? "T" + value.tier : "—";
      node.setAttribute("aria-label", value.label);
    }
    node.title = value.label;
    return node;
  }
  globalThis.LoSPIsoDisplay = Object.freeze({normalizeColor, normalizeClass, resolve, badge, classes});
})();
