(() => {
  "use strict";
  const classes = Object.freeze({
    striker: "Attaquant", fortifier: "Fortificateur", healer: "Soigneur",
    skirmisher: "Escarmoucheur", raider: "Fantassin"
  });
  const classAliases = Object.freeze({
    assassin: "striker", gambler: "raider", fortify: "fortifier",
    skirmish: "skirmisher", restoration: "healer",
    attaquant: "striker", fantassin: "raider", fortificateur: "fortifier",
    escarmoucheur: "skirmisher", tirailleur: "skirmisher", soigneur: "healer"
  });
  const tiers = Object.freeze([
    Object.freeze({color: "green", label: "vert", aliases: ["vert"]}),
    Object.freeze({color: "blue", label: "bleu", aliases: ["bleu"]}),
    Object.freeze({color: "purple", label: "violet", aliases: ["violet"]}),
    Object.freeze({color: "orange", label: "orange", aliases: ["red", "rouge"]})
  ]);
  const colorNames = Object.create(null);
  tiers.forEach((tier, index) => {
    for (const name of [tier.color, ...tier.aliases, "t" + (index + 1), "p" + (index + 1)]) {
      colorNames[name] = tier.color;
    }
  });
  const keyOf = value => String(value ?? "").trim().toLowerCase();
  const normalizeColor = value => colorNames[keyOf(value)] || "";
  const normalizeClass = value => {
    const key = keyOf(value);
    return Object.hasOwn(classes, key) ? key :
      Object.hasOwn(classAliases, key) ? classAliases[key] : "";
  };
  // Resolve local entries relative to the catalogue, including under a Pages project path.
  const scriptUrl = typeof document !== "undefined" ? document.currentScript?.src : "";
  const catalogUrl = scriptUrl ? new URL("./data/iso-icons.json", scriptUrl).href : "";
  function artworkUrl(value) {
    if (typeof value !== "string") return "";
    if (/^https:\/\/assets\.marvelstrikeforce\.com\/imgs\/[A-Za-z0-9_]+\.png$/.test(value)) return value;
    if (!/^\.\.\/assets\/iso8\/ICON_EXTRA_ABILITY_ISO8_(ASSASSIN|GAMBLER|FORTIFY|SKIRMISH|RESTORATION)_4\.png$/.test(value)) return "";
    return catalogUrl ? new URL(value, catalogUrl).href : value;
  }
  function resolve(meta, catalog) {
    const cls = normalizeClass(meta?.isoClass);
    const color = normalizeColor(meta?.isoColor);
    const index = tiers.findIndex(item => item.color === color);
    const tier = index < 0 ? null : index + 1;
    const rawLevel = meta?.isoClassLevel;
    const number = typeof rawLevel === "number" || (typeof rawLevel === "string" && /^\d+$/.test(rawLevel.trim()))
      ? Number(rawLevel) : NaN;
    // The active class level is independent of the highest unlocked class level.
    const level = Number.isSafeInteger(number) && number > 0 ? number : null;
    const colorLabel = index < 0 ? "" : tiers[index].label;
    const label = [tier ? "ISO T" + tier : "ISO non renseigné", classes[cls]].filter(Boolean).join(" · ");
    return {
      cls, color, tier, level, colorLabel, classLabel: classes[cls] || "", label,
      availability: cls && color ? "available" : cls || color ? "partial" : "missing",
      url: cls && color ? artworkUrl(catalog?.[cls]?.[color]) : ""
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
      node.className = "isoTierFallback";
      node.textContent = value.tier ? "T" + value.tier : "—";
      node.setAttribute("aria-label", value.label);
    }
    node.title = value.label + (value.level ? " · Niveau ISO " + value.level : "");
    return node;
  }
  globalThis.LoSPIsoDisplay = Object.freeze({normalizeColor, normalizeClass, resolve, badge, classes});
})();
