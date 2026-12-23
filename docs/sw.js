// docs/sw.js

const CACHE = "losp-v36";

const CORE_ASSETS = [
  "./",
  "./home.html",
  "./war-choose.html",
  "./style.css",
  "./home.css",
  "./install-banner.js",
  "./manifest.webmanifest",
  "./iso-display.js?v=3",
  "./iso-display.css?v=2",
  "./data/iso-icons.json",
  "./assets/iso8/ICON_EXTRA_ABILITY_ISO8_ASSASSIN_4.png",
  "./assets/iso8/ICON_EXTRA_ABILITY_ISO8_GAMBLER_4.png",
  "./assets/iso8/ICON_EXTRA_ABILITY_ISO8_FORTIFY_4.png",
  "./assets/iso8/ICON_EXTRA_ABILITY_ISO8_SKIRMISH_4.png",
  "./assets/iso8/ICON_EXTRA_ABILITY_ISO8_RESTORATION_4.png",
  "./admin-renseignements-guerre.html",
  "./admin-renseignements-guerre.css",
  "./admin-renseignements-guerre.js",
  "./renseignements-guerre.html",
  "./renseignements-guerre.css",
  "./renseignements-guerre.js",
  "./data/war-intelligence.json",
  "./annuaire-alliances.html",
  "./annuaire-alliances.css",
  "./annuaire-alliances-page.js",
  "./alliance-directory.js",
  "./data/alliance-directory.json",
  "./alliance-ranking-locator.html",
  "./alliance-ranking-locator.css?v=1",
  "./alliance-ranking-locator.js?v=1",
  "./alliance-ranking-geometry.js",

  // Images home
  "./HeaderHome.webp",
  "./Contres.webp",
  "./Battleworld.webp",
  "./Classement.webp",
  "./ISO-8.webp",

  // Images stats guerre
  "./HeaderStatGA.webp",
  "./HistoryGA.webp",
  "./ClassementDatas.webp",
  "./DonneesIndividuelles.webp",

  // Icons
  "./icon-192.png",
  "./icon-512.PNG"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS.map((asset) => new Request(asset, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys
            .filter((key) => /^losp-v\d+$/.test(key) && key !== CACHE)
            .map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

const isSameOrigin = (url) => url.origin === self.location.origin;

const isHtmlRequest = (request, url) => {
  return (
    request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/")
  );
};

const isJsonRequest = (url) => {
  return url.pathname.endsWith(".json");
};

// Les rosters et leur horodatage doivent impérativement venir du réseau.
// Pas de Cache API, pas de cache HTTP et pas de repli hors ligne.
const isLiveRosterRequest = (url) => {
  return /\/data\/rosters(?:_[a-z0-9-]+)?\.json$/i.test(url.pathname) ||
    url.pathname.endsWith("/data/rosters-meta.json");
};
const isLiveEventsRequest = url =>
  url.pathname.endsWith("/data/evenements-snapshot.json");


const isScriptOrStyle = (url) => {
  return /\.(css|js)$/i.test(url.pathname);
};

const isImageOrFont = (url) => {
  return /\.(png|jpg|jpeg|webp|svg|woff2?|ico)$/i.test(url.pathname);
};

async function networkFirst(request, fallbackUrl = null, bypassHttpCache = false) {
  try {
    const response = bypassHttpCache ? await fetch(request, { cache: "no-store" }) : await fetch(request);

    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }

    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;

    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }

    throw error;
  }
}

async function cacheFirstWithBackgroundUpdate(request) {
  const cached = await caches.match(request);

  const updatePromise = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }

      return response;
    })
    .catch(() => null);

  if (cached) {
    eventWait(updatePromise);
    return cached;
  }

  const response = await updatePromise;

  if (response) return response;

  return fetch(request);
}

function eventWait(promise) {
  promise.catch(() => {});
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (!isSameOrigin(url)) return;

  // Les rosters et événements vérifiés sont exclusivement en ligne (PWA incluse).
  // Le paramètre unique empêche également de réutiliser une réponse CDN.
  if (isLiveRosterRequest(url) || isLiveEventsRequest(url)) {
    const liveUrl = new URL(request.url);
    liveUrl.searchParams.set("_live", Date.now() + "-" + Math.random().toString(36).slice(2));
    event.respondWith(fetch(new Request(liveUrl.href, request), { cache: "no-store" }));
    return;
  }

  // HTML : toujours réseau d'abord, fallback home si offline.
  if (isHtmlRequest(request, url)) {
    event.respondWith(networkFirst(request, "./home.html", true));
    return;
  }

  // JSON : toujours réseau d'abord.
  // Important pour les debriefs, war/index.json, war-history-lite.json, war-stats.json, joueurs.json, etc.
  if (url.pathname.endsWith("/data/iso-icons.json") ||
      url.pathname.endsWith("/iso-display.js") ||
      url.pathname.endsWith("/iso-display.css") ||
      /\/assets\/iso8\/ICON_EXTRA_ABILITY_ISO8_[A-Z]+_4\.png$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, null, true));
    return;
  }

  if (isJsonRequest(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Auth guard : toujours à jour, même si iOS Safari garde une réponse HTTP
  // avec un ancien ?v=... (les droits et l'aperçu ne doivent pas rester périmés).
  if (url.pathname.endsWith("/auth-guard.js")) {
    event.respondWith(networkFirst(request, null, true));
    return;
  }

  // War intelligence UI: always fetch the current script, bypassing the HTTP cache.
  if (url.pathname.endsWith("/renseignements-guerre.js")) {
    event.respondWith(networkFirst(request, null, true));
    return;
  }

  if (url.pathname.endsWith("/admin-renseignements-guerre.js") ||
      url.pathname.endsWith("/admin-renseignements-guerre.css") ||
      url.pathname.endsWith("/admin-renseignements-guerre.html") ||
      url.pathname.endsWith("/renseignements-guerre.html") ||
      url.pathname.endsWith("/renseignements-guerre.css") ||
      url.pathname.endsWith("/data/war-intelligence.json")) {
    event.respondWith(networkFirst(request, null, true));
    return;
  }

  // Résumé Objectifs : ne jamais réutiliser une ancienne réponse HTTP
  // pour le code ou les deux illustrations de cette version publiée.
  if (/\/(?:(?:evenements|event-calendar)\.(?:js|css)|HeaderObjectifs\.webp|ResumeObjectifs\.webp)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, null, true));
    return;
  }

  // JS/CSS : réseau d'abord pour éviter les vieux fichiers après modif.
  if (isScriptOrStyle(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Images/fonts : réseau d'abord, avec repli hors ligne.
  // Les anciennes illustrations de tuiles ne doivent pas rester affichées.
  if (isImageOrFont(url)) {
    event.respondWith(networkFirst(request));
    return;
  }
});

