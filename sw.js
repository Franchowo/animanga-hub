// Service Worker de ANIMANGA HUB (debe estar en la raíz).
// - Archivos del hub: siempre la versión nueva si hay red; si falla o tarda más de 4 s, la última copia.
// - Portadas y fuentes: copia primero (no cambian).
// - Google Sheets y las APIs nunca se guardan aquí: pueden llevar tu clave.
// Sube VERSION solo si cambia este archivo o la lista SHELL.
const VERSION = "animanga-2";
const COVERS = "animanga-covers";
const FONTS = "animanga-fonts";
const MAX_COVERS = 800;
const TIMEOUT = 4000;
const V = "assets/vault/";
const SHELL = [
  "index.html", "private.html", "manifest.json", "data/library.json",
  "assets/base.css?v=4", "assets/styles.css?v=5", "assets/bg.js", "assets/install.js", "assets/no-zoom.js", "assets/editor-cloud.js", "assets/favicon.svg", V + "vault.css",
  ...["config", "utils", "ui", "visual", "sortable", "auth", "state", "anilist", "local-store", "sheets-api", "cloud-sync", "app", "library",
    "calificador", "planificador", "ranker", "plantillas", "montaje", "topglobal", "editor-access", "pwa"].map(f => `${V}${f}.js`),
  ...["general", "general-sin-cambios", "winter", "spring", "summer", "fall"].map(f => `assets/plantillas/${f}.png`),
  ...["latin-600", "latin-700", "latin-ext-600", "latin-ext-700"].map(f => `assets/fonts/barlow-${f}-normal.woff2`),
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))));
  self.skipWaiting();
});

// Solo se borran cachés propias: el dominio se comparte con otras webs (OTAKU HUB, Mangateca…).
self.addEventListener("activate", e => {
  const keep = [VERSION, COVERS, FONTS];
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("animanga-") && !keep.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || req.headers.has("range")) return;
  if (url.origin === location.origin) {
    if (/\.(mp4|webm)$/.test(url.pathname)) return;
    e.respondWith(networkFirst(req));
  } else if (["s4.anilist.co", "cdn.myanimelist.net"].includes(url.hostname) && req.destination === "image" && !url.searchParams.has("nocache")) {
    e.respondWith(cacheFirst(req, COVERS, MAX_COVERS));
  } else if (["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) {
    e.respondWith(cacheFirst(req, FONTS));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  const copy = () => cache.match(req, { ignoreSearch: req.mode === "navigate" });
  // "no-cache": pregunta a GitHub si hay versión nueva en vez de fiarse de la copia de 10 minutos del navegador.
  const fromNet = fetch(req.mode === "navigate" ? req : new Request(req, { cache: "no-cache" })).then(res => {
    if (res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  const slow = new Promise(r => setTimeout(r, TIMEOUT)).then(copy);
  try {
    return (await Promise.race([fromNet, slow])) || (await fromNet);
  } catch (err) {
    return (await copy()) || (req.mode === "navigate" && (await cache.match("index.html"))) || Response.error();
  }
}

async function cacheFirst(req, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  // Las respuestas opacas ocupan muchísimo en la cuota: solo se guardan las legibles.
  if (res.ok) {
    await cache.put(req, res.clone()).catch(() => {});
    if (max) cache.keys().then(ks => ks.length > max && Promise.all(ks.slice(0, ks.length - max).map(k => cache.delete(k))));
  }
  return res;
}
