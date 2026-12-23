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
  // Class levels from the provider CSV are cumulative. A stored 1–5 is
  // already a level within a tier. The equipped colour comes from isoColor.
  function classLevel(value) {
    const n = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value.trim()))
      ? Number(value) : NaN;
    return Number.isSafeInteger(n) && n >= 1 && n <= 20 ? ((n - 1) % 5) + 1 : null;
  }
  function unlocked(value) {
    const n = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value.trim()))
      ? Number(value) : NaN;
    if (!Number.isSafeInteger(n) || n < 1 || n > 20) return null;
    const tier = Math.ceil(n / 5);
    return {tier, color: tiers[tier - 1].color, level: classLevel(n),
      label: "T" + tier + " · niv. " + classLevel(n)};
  }
  function resolve(meta, catalog) {
    const cls = normalizeClass(meta?.isoClass);
    const color = normalizeColor(meta?.isoColor);
    const index = tiers.findIndex(item => item.color === color);
    const tier = index < 0 ? null : index + 1;
    const level = classLevel(meta?.isoClassLevel);
    const none = meta?.isoExplicitZero === true && !cls && !color;
    const colorLabel = index < 0 ? "" : tiers[index].label;
    const label = [tier ? "ISO T" + tier : "ISO non renseigné", classes[cls]].filter(Boolean).join(" · ");
    return {
      cls, color, tier, level, colorLabel, classLabel: classes[cls] || "", label,
      availability: none ? "none" : cls && color ? "available" : cls || color ? "partial" : "missing",
      url: cls && color ? artworkUrl(catalog?.[cls]?.[color]) : ""
    };
  }
  function describe(meta) {
    const v = resolve(meta);
    if (v.availability === "none") return "Aucun ISO-8 équipé";
    if (v.availability === "missing") return "ISO non renseigné";
    return [v.classLabel, v.colorLabel, v.level ? "niv. " + v.level : ""]
      .filter(Boolean).join(" · ") || "ISO non renseigné";
  }
  function compare(before, after, maxBefore, maxAfter) {
    const a = resolve(before), b = resolve(after);
    const changed = (a.availability === "none" && b.availability === "available") ||
      (b.availability === "none" && a.availability === "available") ||
      Boolean(a.cls && b.cls && a.cls !== b.cls) ||
      Boolean(a.color && b.color && a.color !== b.color) ||
      Boolean(a.level && b.level && a.level !== b.level);
    const x = unlocked(maxBefore), y = unlocked(maxAfter);
    return {equippedChanged: changed, before: describe(before), after: describe(after),
      unlockChanged: Boolean(x && y && Number(maxAfter) > Number(maxBefore)),
      unlockBefore: x?.label || "", unlockAfter: y?.label || ""};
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
  globalThis.LoSPIsoDisplay = Object.freeze({normalizeColor, normalizeClass, classLevel, unlocked, describe, compare, resolve, badge, classes});
})();

