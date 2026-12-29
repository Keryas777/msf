const APP_BASE = "https://raw.githubusercontent.com/Keryas777/msf/refs/heads/feat/losp-studio-v01-20261229/docs/studio/";
const DATA_BASE = "https://keryas777.github.io/msf/data/";
const PUBLIC_BASE = "https://keryas777.github.io/msf/";
const DATA_FILES = new Set([
  "alliances.json",
  "teams.json",
  "msf-characters.json",
  "dd-character-traits.json",
  "dd-official-traits.json",
  "iso-icons.json",
  "rosters_zeus.json",
  "rosters_athena.json",
  "rosters_kronos.json",
  "rosters_dionysos.json",
  "rosters_poseidon.json",
  "rosters_hades.json"
]);
const APP_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/studio.css", ["studio.css", "text/css; charset=utf-8"]],
  ["/studio.js", ["studio.js", "text/javascript; charset=utf-8"]]
]);

function responseFrom(upstream, contentType, cacheControl) {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", cacheControl);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(upstream.body, {status:upstream.status,headers:headers});
}

export default {
  async fetch(request) {
    if (request.method !== "GET") return new Response("Method not allowed.", {status:405,headers:{"Allow":"GET","Cache-Control":"no-store"}});
    const url = new URL(request.url);
    const appFile = APP_FILES.get(url.pathname);
    if (appFile) {
      const upstream = await fetch(APP_BASE + appFile[0], {cf:{cacheTtl:0,cacheEverything:false}});
      return responseFrom(upstream, appFile[1], "no-store");
    }
    if (url.pathname === "/icon-192.png") {
      const upstream = await fetch(PUBLIC_BASE + "icon-192.png", {cf:{cacheTtl:86400,cacheEverything:false}});
      return responseFrom(upstream, "image/png", "public, max-age=86400");
    }
    if (url.pathname.startsWith("/api/data/")) {
      const file = decodeURIComponent(url.pathname.slice("/api/data/".length));
      if (!DATA_FILES.has(file)) return new Response("Not found.", {status:404,headers:{"Cache-Control":"no-store"}});
      const upstream = await fetch(DATA_BASE + encodeURIComponent(file), {cf:{cacheTtl:300,cacheEverything:false}});
      return responseFrom(upstream, "application/json; charset=utf-8", "public, max-age=300");
    }
    if (url.pathname === "/api/logo") {
      const upstream = await fetch(PUBLIC_BASE + "icon-192.png", {cf:{cacheTtl:86400,cacheEverything:false}});
      return responseFrom(upstream, "image/png", "public, max-age=86400");
    }
    if (url.pathname === "/api/portrait") {
      const name = url.searchParams.get("name") || "";
      if (!/^Portrait_[A-Za-z0-9_-]{1,140}\.png$/i.test(name)) return new Response("Not found.", {status:404,headers:{"Cache-Control":"no-store"}});
      const upstream = await fetch("https://assets.marvelstrikeforce.com/imgs/" + encodeURIComponent(name), {cf:{cacheTtl:86400,cacheEverything:false}});
      return responseFrom(upstream, "image/png", "public, max-age=86400");
    }
    return new Response("Not found.", {status:404,headers:{"Cache-Control":"no-store"}});
  }
};