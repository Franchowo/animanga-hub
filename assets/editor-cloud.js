// =====================================================================
// EDITOR EN LA WEB (zona privada)
// ---------------------------------------------------------------------
// En tu ordenador el editor habla con tools/editor_server.py. Fuera de él no
// hay servidor: este archivo responde a esas mismas rutas (/api/…) desde el
// navegador, así las páginas del editor son las mismas en los dos sitios.
//
// - "Save" guarda un borrador en este dispositivo (IndexedDB).
// - "Publish" sube todos los borradores a GitHub en un solo commit.
// - Lee los datos directamente de GitHub, no de la web publicada, que va 1–2 min por detrás.
// - Si GitHub cambió el mismo archivo mientras editabas (la sincronización de MAL, otro
//   dispositivo…), se juntan los dos cambios en vez de pisar el suyo.
// - El token de GitHub solo está en este dispositivo y solo se envía a api.github.com.
//
// Carga en el <head>, antes que el resto de scripts.
// =====================================================================
(function () {
  const TOKEN_KEY = "animanga_github_token", ACCESS_KEY = "otaku_hub_access_key";
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const testApi = isLocal && localStorage.getItem("animanga_editor_test_api");   // solo para pruebas en local
  const API = testApi || "https://api.github.com";
  const REPO = "/repos/Franchowo/animanga-hub", BRANCH = "main";
  const ROOT = new URL("../", document.currentScript.src);
  const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  const MOODS = ["tender", "bittersweet", "melancholic", "hopeful", "playful", "mysterious", "nostalgic"];
  const nativeFetch = window.fetch.bind(window);
  const pretty = x => JSON.stringify(x, null, 1);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const store = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };

  // ---------- GitHub ----------
  async function gh(path, { method = "GET", body, raw = false } = {}) {
    let r;
    try {
      r = await nativeFetch(API + path, {
        method, cache: "no-store",
        headers: {
          Authorization: "Bearer " + store(TOKEN_KEY),
          Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        body: body && JSON.stringify(body)
      });
    } catch { throw Object.assign(new Error("No connection to GitHub"), { status: 0 }); }
    if (!r.ok) {
      const detail = await r.json().then(d => d.message).catch(() => "");
      const why = r.status === 401 ? "the GitHub token is not valid or has expired: renew it in the private area"
        : r.status === 403 ? "the GitHub token lacks permission (" + detail + ")" : `GitHub error ${r.status} ${detail}`;
      throw Object.assign(new Error(why), { status: r.status });
    }
    if (r.status === 204) return null;
    // ignoreBOM: el texto debe quedar idéntico al del repositorio para poder compararlo
    return raw ? new TextDecoder("utf-8", { ignoreBOM: true }).decode(await r.arrayBuffer()) : r.json();
  }
  async function readRemote(path) {
    try { return await gh(`${REPO}/contents/${path}?ref=${BRANCH}`, { raw: true }); }
    catch (e) { if (e.status === 404) return null; throw e; }
  }
  // El mismo identificador que usa git para un archivo
  async function gitSha(text) {
    const data = new TextEncoder().encode(text), head = new TextEncoder().encode(`blob ${data.length}\0`);
    const all = new Uint8Array(head.length + data.length);
    all.set(head); all.set(data, head.length);
    return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  const toBase64 = blob => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result.split(",")[1] || ""); fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });

  // ---------- borradores (IndexedDB) ----------
  // { path, savedAt, base, text } · { path, savedAt, blob } · { path, savedAt, deleted: true }
  // base = contenido del que partiste: permite juntar cambios al publicar.
  let dbP = null;
  const db = () => dbP || (dbP = new Promise((res, rej) => {
    const q = indexedDB.open("animanga-editor", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("files", { keyPath: "path" });
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  }));
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction("files", mode), q = fn(t.objectStore("files"));
      t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error);
    });
  }
  const drafts = {
    all: () => tx("readonly", s => s.getAll()),
    get: path => tx("readonly", s => s.get(path)),
    put: d => tx("readwrite", s => s.put({ ...d, savedAt: Date.now() + Math.random() })),
    remove: path => tx("readwrite", s => s.delete(path)),
    clear: () => tx("readwrite", s => s.clear())
  };

  // ---------- juntar cambios ----------
  const isObj = x => x && typeof x === "object" && !Array.isArray(x);
  function listKey(...lists) {
    const items = lists.flatMap(l => l || []);
    if (!items.length || !items.every(isObj)) return null;
    return ["id", "n", "year"].find(k => items.every(i => i[k] !== undefined && i[k] !== null)
      && lists.every(l => !l || new Set(l.map(i => i[k])).size === l.length)) || null;
  }
  function merge3(base, mine, theirs) {
    if (same(mine, base)) return theirs;
    if (same(theirs, base) || same(mine, theirs)) return mine;
    if (isObj(mine) && isObj(theirs)) {
      const b = isObj(base) ? base : {}, out = {};
      for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
        const inM = k in mine, inT = k in theirs, inB = k in b;
        if (inM && inT) out[k] = merge3(b[k], mine[k], theirs[k]);
        else if (inM) { if (!inB || !same(mine[k], b[k])) out[k] = mine[k]; }        // ellos lo borraron
        else if (!inB || !same(theirs[k], b[k])) { if (!inB) out[k] = theirs[k]; }   // lo borraste tú, o es nuevo suyo
      }
      return out;
    }
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      const b = Array.isArray(base) ? base : [], key = listKey(mine, theirs, b);
      if (!key) return mine;
      const byKey = l => Object.fromEntries(l.map(i => ["k" + i[key], i]));
      const merged = merge3(byKey(b), byKey(mine), byKey(theirs)), out = Object.values(merged);
      const cmp = (x, y) => x[key] < y[key] ? -1 : x[key] > y[key] ? 1 : 0;
      const sorted = dir => mine.length > 1 && mine.every((x, i) => !i || cmp(mine[i - 1], x) * dir <= 0);
      if (sorted(1)) out.sort(cmp); else if (sorted(-1)) out.sort((x, y) => cmp(y, x));
      return out;
    }
    return mine;
  }
  const mergeText = (base, mine, theirs) =>
    pretty(merge3(base == null ? undefined : JSON.parse(base), JSON.parse(mine), JSON.parse(theirs)));

  // ---------- leer y guardar archivos ----------
  const loaded = new Map();   // lo que esta página tiene cargado de cada archivo
  async function current(path) {
    const d = await drafts.get(path);
    const text = d && d.text !== undefined ? d.text : await readRemote(path);
    return text;
  }
  async function load(path) {
    const text = await current(path);
    loaded.set(path, text);
    return text;
  }
  // La página manda el archivo entero
  async function saveDoc(path, data) {
    if (!loaded.has(path)) throw new Error("The current data could not be loaded, so saving would overwrite it. Reload the page");
    const mine = pretty(data), from = loaded.get(path), d = await drafts.get(path);
    if (d && d.text !== undefined) {   // otra pestaña pudo guardar antes
      await drafts.put({ path, base: d.base, text: d.text === from ? mine : mergeText(from, mine, d.text) });
    } else await drafts.put({ path, base: from, text: mine });
    loaded.set(path, mine);
  }
  // Cambia una parte del archivo sobre su última versión
  async function updateDoc(path, fallback, change) {
    const d = await drafts.get(path), text = d && d.text !== undefined ? d.text : await readRemote(path);
    const next = await change(text == null ? fallback : JSON.parse(text));
    await drafts.put({ path, base: d && d.text !== undefined ? d.base : text, text: pretty(next) });
    return next;
  }

  // ---------- imágenes ----------
  const stem = p => p.replace(/\.[^./]+$/, "");
  const urls = new Map();   // imagen en borrador -> blob: para verla antes de publicar
  function showDraftImage(path, blob) {
    if (urls.has(path)) URL.revokeObjectURL(urls.get(path));
    if (blob) urls.set(path, URL.createObjectURL(blob)); else urls.delete(path);
  }
  async function saveImage(folder, name, blob, type) {
    const ext = IMAGE_TYPES[(type || "").split(";")[0]];
    if (!ext) throw new Error("Use a JPG, PNG, WEBP or GIF image");
    if (blob.size > 15 * 1024 * 1024) throw new Error("File too large (max 15 MB)");
    const path = `assets/${folder}/${name}.${ext}`;
    for (const d of await drafts.all()) if (d.path !== path && stem(d.path) === stem(path)) { await drafts.remove(d.path); showDraftImage(d.path); }
    await drafts.put({ path, blob });
    showDraftImage(path, blob);
    return path;
  }
  const relative = url => url.origin === ROOT.origin && url.pathname.startsWith(ROOT.pathname)
    ? decodeURIComponent(url.pathname.slice(ROOT.pathname.length)) : null;
  function swapImages(root) {
    if (!urls.size) return;
    for (const img of root.matches?.("img") ? [root] : root.querySelectorAll?.("img") || []) {
      const src = img.getAttribute("src");
      if (!src || /^(blob|data):/.test(src)) continue;
      const rel = relative(new URL(src, location.href));
      if (rel && urls.has(rel)) img.src = urls.get(rel);
    }
  }

  // ---------- publicar ----------
  let publishing = null;
  const publish = () => publishing || (publishing = doPublish().finally(() => { publishing = null; }));
  async function doPublish() {
    const list = await drafts.all();
    if (!list.length) return "Nothing new to publish";
    const uploaded = new Map();
    for (let attempt = 0; ; attempt++) {
      const head = (await gh(`${REPO}/git/ref/heads/${BRANCH}`)).object.sha;
      const baseTree = (await gh(`${REPO}/git/commits/${head}`)).tree.sha;
      const full = await gh(`${REPO}/git/trees/${baseTree}?recursive=1`);
      if (full.truncated) throw new Error("The repository is too large to publish from here");
      const files = new Map(full.tree.filter(t => t.type === "blob").map(t => [t.path, t.sha]));
      const tree = [];
      for (const d of list) {
        if (d.deleted) { if (files.has(d.path)) tree.push({ path: d.path, mode: "100644", type: "blob", sha: null }); continue; }
        if (d.blob) {
          if (!uploaded.has(d.path)) {
            const b = await gh(`${REPO}/git/blobs`, { method: "POST", body: { content: await toBase64(d.blob), encoding: "base64" } });
            uploaded.set(d.path, b.sha);
          }
          for (const p of files.keys()) if (p !== d.path && stem(p) === stem(d.path)) tree.push({ path: p, mode: "100644", type: "blob", sha: null });
          if (files.get(d.path) !== uploaded.get(d.path)) tree.push({ path: d.path, mode: "100644", type: "blob", sha: uploaded.get(d.path) });
          continue;
        }
        let text = d.text;
        const remote = files.get(d.path);
        if (remote && (d.base == null || remote !== await gitSha(d.base)))
          text = mergeText(d.base, text, await gh(`${REPO}/git/blobs/${remote}`, { raw: true }));
        if (remote !== await gitSha(text)) tree.push({ path: d.path, mode: "100644", type: "blob", content: text });
      }
      if (tree.length) {
        const now = new Date(), z = n => String(n).padStart(2, "0");
        const stamp = `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())} ${z(now.getHours())}:${z(now.getMinutes())}`;
        const t = await gh(`${REPO}/git/trees`, { method: "POST", body: { base_tree: baseTree, tree } });
        const c = await gh(`${REPO}/git/commits`, { method: "POST", body: { message: `Update from editor (${stamp})`, tree: t.sha, parents: [head] } });
        try {
          await gh(`${REPO}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: c.sha, force: false } });
        } catch (e) {   // alguien subió algo justo antes: repetir sobre lo nuevo
          if ((e.status === 422 || e.status === 409) && attempt < 3) continue;
          throw e;
        }
      }
      for (const d of list) {   // si se volvió a guardar mientras subía, ese borrador se queda
        const now = await drafts.get(d.path);
        if (now && now.savedAt === d.savedAt) await drafts.remove(d.path);
      }
      return tree.length ? "Published" : "Nothing new to publish";
    }
  }

  // ---------- estadísticas del año (igual que tools/year_stats.py) ----------
  const SEASONS = ["Winter", "Spring", "Summer", "Fall"];
  const lower = s => String(s).toLowerCase();
  function round2(x) {   // como round(x, 2) de Python: los empates exactos van al par
    if (Number.isInteger(x * 8) && Math.abs(x * 100 % 1) === .5) { const f = Math.floor(x * 100); return (f % 2 ? f + 1 : f) / 100; }
    return Number(x.toFixed(2));
  }
  const mean = xs => xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
  const ranked = items => [...items].sort((a, b) => (b.score || 0) - (a.score || 0) || (b.malScore || 0) - (a.malScore || 0)
    || (lower(a.title) < lower(b.title) ? -1 : lower(a.title) > lower(b.title) ? 1 : 0));
  const card = e => ({ malId: e.malId, title: e.title, cover: e.cover ?? null, score: e.score || 0 });
  const bestByMean = (groups, min) => [...groups].filter(([, v]) => v.length >= min)
    .map(([name, v]) => ({ name, count: v.length, mean: mean(v) })).sort((a, b) => b.mean - a.mean || b.count - a.count).slice(0, 5);
  function computeYear(year, mal, picks) {
    const fin = y => mal.entries.filter(e => (e.finished || "").startsWith(y + "-"));
    const done = fin(year), prev = fin(year - 1);
    const months = l => Array.from({ length: 12 }, (_, i) => l.filter(e => Number(e.finished.slice(5, 7)) === i + 1).length);
    const upto = mal.entries.filter(e => e.score && (e.finished || "0000") <= `${year}-12-31`);
    const genres = new Map(), studios = new Map();
    const add = (m, k, v) => m.has(k) ? m.get(k).push(v) : m.set(k, [v]);
    for (const e of upto) {
      for (const x of e.genres || []) add(genres, x, e.score);
      for (const x of e.studios || []) add(studios, x, e.score);
    }
    const seasonals = {};
    SEASONS.forEach((name, i) => {
      const l = done.filter(e => (e.aired || "").startsWith(year + "-") && Math.floor((Number(e.aired.slice(5, 7)) - 1) / 3) === i);
      seasonals[name] = { count: l.length, featured: null, options: ranked(l).map(card) };
    });
    const d = new Date(), z = n => String(n).padStart(2, "0");
    return applyPicks({
      year, asOf: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`,
      anime: mal.totals || {}, manga: mal.manga || {},
      months: months(done), prevMonths: months(prev), total: done.length, prevTotal: prev.length,
      change: prev.length ? round2((done.length - prev.length) / prev.length * 100) : null,
      yearMean: mean(done.filter(e => e.score).map(e => e.score)),
      genres: bestByMean(genres, Math.max(1, upto.length * .05)), studios: bestByMean(studios, 15),
      seasonals, completed: ranked(done).map(card)
    }, picks);
  }
  function applyPicks(stats, picks = {}) {
    const byId = new Map(stats.completed.map(c => [c.malId, c]));
    const order = (picks.top10 || []).filter(i => byId.has(i));
    for (const c of stats.completed) { if (order.length >= 10) break; if (!order.includes(c.malId)) order.push(c.malId); }
    stats.top10 = order.slice(0, 10);
    stats.top10Items = stats.top10.map(i => byId.get(i));
    for (const [name, s] of Object.entries(stats.seasonals))
      s.featured = s.options.find(o => o.malId === picks.seasonals?.[name]) || s.options[0] || null;
    return stats;
  }
  async function liveYear(year) {
    const text = await load(`data/years/${year}.json`);
    const data = text ? JSON.parse(text) : { year, picks: {} };
    if (!(data.frozen && data.stats)) data.stats = computeYear(year, JSON.parse(await current("data/mal.json")), data.picks);
    return data;
  }
  async function saveYear(year, change) {
    const d = await updateDoc(`data/years/${year}.json`, { year, picks: {} }, change), st = d.stats || {};
    const row = {
      year: d.year, published: !!d.frozen, static: !!d.static, count: st.total ?? null, mean: st.yearMean ?? null,
      covers: ((st.top10Items?.length ? st.top10Items : st.completed) || []).slice(0, 6).map(c => c.cover)
    };
    await updateDoc("data/years/index.json", { years: [] }, idx => ({
      ...idx, years: [...idx.years.filter(y => y.year !== row.year), row].sort((a, b) => b.year - a.year)
    }));
    return d;
  }

  // ---------- historial (igual que editor_server.py) ----------
  // El volumen (loudness) no se puede leer desde el navegador: lo añade la sincronización automática.
  function cleanSound(entry, { ost, melody }) {
    const old = entry.ost;
    delete entry.ost; delete entry.melody;
    if (entry.kind === "anime" && ost?.youtube) {
      if (!/^[\w-]{11}$/.test(ost.youtube)) throw new Error("Invalid YouTube link");
      entry.ost = { youtube: ost.youtube, start: Math.max(0, parseInt(ost.start) || 0), title: String(ost.title || "").trim().slice(0, 120) };
      const loud = typeof ost.loudness === "number" && (!old || old.youtube === ost.youtube) ? ost.loudness : old?.youtube === ost.youtube ? old.loudness : null;
      if (typeof loud === "number") entry.ost.loudness = loud;
    }
    if (entry.kind === "manga" && MOODS.includes(melody?.mood)) entry.melody = { mood: melody.mood };
  }
  async function saveHistorySounds(data) {
    const incoming = new Map(data.entries.map(e => [e.id, e])), known = new Set(JSON.parse(loaded.get("data/history.json") || '{"entries":[]}').entries.map(e => e.id));
    const removed = [];
    await updateDoc("data/history.json", { entries: [] }, hist => ({
      ...hist, entries: hist.entries.filter(e => {
        const n = incoming.get(e.id);
        if (n) { cleanSound(e, n); return true; }
        if (!known.has(e.id)) return true;   // añadida desde otro sitio después de abrir la página
        if (/^assets\/history\/[^/]+$/.test(e.image || "")) removed.push(e.image);
        return false;
      })
    }));
    for (const path of removed) { await drafts.put({ path, deleted: true }); showDraftImage(path); }
    loaded.set("data/history.json", pretty(data));
  }
  async function addToHistory(data) {
    const title = String(data.title || "").trim(), end = String(data.end || ""), start = String(data.start || end), day = /^\d{4}-\d{2}-\d{2}$/;
    if (!["anime", "manga"].includes(data.kind) || !title) throw new Error("Missing title or type");
    if (!day.test(end) || !day.test(start)) throw new Error("Set the end date first");
    const m = /^data:(image\/(?:webp|jpeg|png));base64,/.exec(data.image || "");
    if (!m) throw new Error("Missing card image");
    const video = String(data.video || "");
    if (video && !/^https:\/\/i\.imgur\.com\/\w+\.mp4$/.test(video)) throw new Error("Invalid Imgur video link");
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "entry";
    const id = `${end}-${data.kind}-${slug}`;
    const image = await saveImage("history", id, await nativeFetch(data.image).then(r => r.blob()), m[1]);
    let entry, replaced = false;
    await updateDoc("data/history.json", { entries: [] }, hist => {
      const prev = hist.entries.find(e => e.id === id) || {};
      replaced = !!prev.id;
      entry = { id, kind: data.kind, title, score: data.score ?? null, start, end, image, video: video || prev.video || "", details: isObj(data.details) ? data.details : {} };
      if (!entry.video) delete entry.video;
      cleanSound(entry, { ost: data.ost || prev.ost, melody: data.melody || prev.melody });
      const entries = [...hist.entries.filter(e => e.id !== id), entry];
      entries.sort((a, b) => a.end !== b.end ? (a.end < b.end ? 1 : -1) : a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
      return { ...hist, entries };
    });
    return { entry, replaced };
  }

  // ---------- sincronizar MAL: lanza la acción de GitHub y espera a que termine ----------
  async function syncMal() {
    const wf = `${REPO}/actions/workflows/sync-mal.yml`, wait = ms => new Promise(r => setTimeout(r, ms));
    const last = async () => (await gh(`${wf}/runs?event=workflow_dispatch&per_page=1`)).workflow_runs[0];
    const before = (await last())?.id;
    await gh(`${wf}/dispatches`, { method: "POST", body: { ref: BRANCH } });
    for (const until = Date.now() + 4 * 60e3; Date.now() < until;) {
      await wait(testApi ? 200 : 4000);
      const run = await last();
      if (!run || run.id === before || run.status !== "completed") continue;
      if (run.conclusion !== "success") throw new Error("The sync failed on GitHub");
      return;
    }
    throw new Error("The sync is still running on GitHub; reload in a few minutes");
  }

  // ---------- rutas ----------
  async function api(path, method, body) {
    const json = async () => JSON.parse(await new Response(body).text());
    const docs = {
      "/api/overrides": ["data/overrides.json", d => isObj(d) && { ...d, years: d.years || {}, entries: d.entries || {} }],
      "/api/milestones": ["data/milestones.json", d => isObj(d) && Array.isArray(d.milestones) && {
        ...d, milestones: [...d.milestones].sort((a, b) => a.n - b.n)
      }],
      "/api/challenges": ["data/challenges.json", d => isObj(d) && Array.isArray(d.groups) && {
        ...d, groups: d.groups.map(g => ({ ...g, entries: [...g.entries].sort((a, b) => (b.year || 0) - (a.year || 0)) }))
      }],
      "/api/alltime": ["data/alltime.json", d => isObj(d) && Array.isArray(d.order) && d],
      "/api/profile": ["data/profile.json", d => isObj(d) && d]
    };
    let m = /^\/api\/year\/(\d{4})(\/freeze)?$/.exec(path);
    if (m) {
      const year = Number(m[1]);
      if (method === "GET") return { data: await liveYear(year) };
      if (m[2]) {
        const mal = JSON.parse(await current("data/mal.json"));
        return { data: await saveYear(year, d => ({
          ...d, stats: computeYear(year, mal, d.picks), frozen: true, frozenAt: new Date().toISOString().slice(0, 19) + "Z"
        })) };
      }
      const picks = await json();
      if (!isObj(picks)) throw new Error("Invalid format");
      await saveYear(year, d => { d.picks = picks; if (d.frozen && d.stats) applyPicks(d.stats, picks); return d; });
      return {};
    }
    if (path === "/api/private-tabs") return { tabs: [] };
    if (method !== "POST") throw new Error("Unknown route");
    if (path === "/api/ping") { await gh(REPO); return {}; }
    if (path === "/api/publish") return { message: await publish() };
    if (path === "/api/sync") { await syncMal(); return {}; }
    if (docs[path]) {
      const [file, check] = docs[path], data = check(await json());
      if (!data) throw new Error("Invalid format");
      if (path === "/api/milestones" && data.milestones.some(x => !Number.isInteger(x.n) || !Number.isInteger(x.malId)))
        throw new Error("Each milestone needs a number and an anime");
      await saveDoc(file, data);
      return {};
    }
    if (path === "/api/history") {
      const data = await json(), r = await addToHistory(data);
      let message = "Saved on this device";
      if (data.publish) message = await publish().catch(e => `Saved on this device; publish failed (${e.message})`);
      return { ...r, message };
    }
    if (path === "/api/history-data") {
      const data = await json();
      if (!Array.isArray(data.entries)) throw new Error("Invalid format");
      await saveHistorySounds(data);
      return {};
    }
    m = /^\/api\/(?:upload\/(banners|milestones|years|challenges)\/([a-z0-9-]{1,40})|banner\/(\d{4}))$/.exec(path);
    if (m) return { path: await saveImage(m[1] || "banners", m[2] || m[3], body, body.type) };
    throw new Error("Unknown route");
  }
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

  async function editorFetch(input, init = {}) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = (init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (url.origin === location.origin && url.pathname.startsWith("/api/")) {
      try { return reply(200, { ok: true, ...await api(url.pathname, method, init.body) }); }
      catch (e) { return reply(400, { ok: false, error: e.message }); }
    }
    const rel = method === "GET" && relative(url);
    if (rel && /^data\/.+\.json$/.test(rel)) {
      try {
        const text = await load(rel);
        return text === null ? reply(404, {}) : new Response(text, { headers: { "Content-Type": "application/json" } });
      } catch (e) { return reply(503, { error: e.message }); }
    }
    if (rel && urls.has(rel)) return nativeFetch(urls.get(rel));
    // Portadas de MAL para el PNG: sin la copia guardada, que puede no llevar el permiso para usarla en un lienzo
    if (url.hostname === "cdn.myanimelist.net") return nativeFetch(url.href, { cache: "reload" });
    return nativeFetch(input, init);
  }

  window.EditorCloud = {
    isLocal: isLocal && !testApi, drafts, publish, TOKEN_KEY,
    hasToken: () => !!store(TOKEN_KEY),
    // Comprueba que el token puede escribir: crea un blob suelto, que no cambia nada en el repositorio
    async connect(token) {
      const old = store(TOKEN_KEY);
      localStorage.setItem(TOKEN_KEY, token);
      try {
        await gh(REPO);
        await gh(`${REPO}/git/blobs`, { method: "POST", body: { content: "ok", encoding: "utf-8" } });
      } catch (e) {
        if (old) localStorage.setItem(TOKEN_KEY, old); else localStorage.removeItem(TOKEN_KEY);
        throw e;
      }
    },
    disconnect: () => localStorage.removeItem(TOKEN_KEY)
  };

  // ---------- solo en las páginas del editor ----------
  const isEditor = /\/editor[^/]*(\.html)?$/.test(location.pathname);
  if (!isEditor || (isLocal && !testApi)) return;
  if (!store(ACCESS_KEY) || !store(TOKEN_KEY)) {
    window.stop();
    (window.top || window).location.replace(new URL("private.html#/editor", ROOT));
    return;
  }
  window.fetch = editorFetch;
  window.AnimangaEditorReady = drafts.all().then(l => {
    l.forEach(d => d.blob && showDraftImage(d.path, d.blob));
    swapImages(document);
  }).catch(() => {});
  new MutationObserver(ms => ms.forEach(m => m.type === "attributes" ? swapImages(m.target) : m.addedNodes.forEach(n => n.nodeType === 1 && swapImages(n))))
    .observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
  document.addEventListener("DOMContentLoaded", () => {
    const off = document.getElementById("offline");
    if (off) off.innerHTML = 'Read-only: GitHub did not answer or rejected the token. <a href="private.html#/editor">Check the connection in the private area</a>.';
  });
})();
