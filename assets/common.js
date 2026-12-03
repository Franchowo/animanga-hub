// Utilidades compartidas por la web pública y el editor.
window.Hub = (function () {
  // Colores de nota sacados del diseño de Figma.
  const SCORE_COLORS = {
    1: "#a3181d", 2: "#e33131", 3: "#f25822", 4: "#ff8a00", 5: "#ffd21f",
    6: "#a8d630", 7: "#49c449", 8: "#3cc6a2", 9: "#5f7593", 10: "#6a3fa0"
  };
  const NO_SCORE = "#c9c9c9";
  const YEAR_COLORS = ["#ff8c4b", "#ff69c4", "#38b6ff", "#7ed957"]; // naranja, rosa, azul, verde

  const colorFor = s => SCORE_COLORS[Math.round(s)] || NO_SCORE;
  const malUrl = id => "https://myanimelist.net/anime/" + id;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byTitle = (a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true });

  // Búsqueda sin distinguir mayúsculas, tildes ni signos; busca en el título original, el inglés y los estudios.
  const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function matches(e, q) {
    const words = norm(q).split(" ").filter(Boolean);
    if (!words.length) return true;
    const hay = e._hay || (e._hay = norm([e.title, e.malTitle, e.titleEn, ...(e.studios || [])].join(" ")));
    return words.every(w => hay.includes(w));
  }

  async function getJson(url, fallback) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      if (fallback !== undefined) return fallback;
      throw e;
    }
  }

  // Une la lista de MAL con tus ajustes manuales (overrides.json).
  async function load() {
    const [mal, ov] = await Promise.all([
      getJson("data/mal.json"),
      getJson("data/overrides.json", { years: {}, entries: {} })
    ]);
    ov.years = ov.years || {};
    ov.entries = ov.entries || {};
    return { mal, overrides: ov, entries: merge(mal, ov) };
  }

  function merge(mal, ov) {
    return mal.entries.filter(e => e.score > 0).map(e => {
      const o = ov.entries[e.malId] || {};
      return {
        ...e,
        malTitle: e.title,
        malYear: e.year,
        malCover: e.cover,
        title: o.title || e.title,
        year: o.year || e.year,
        cover: o.cover || e.cover,
        crop: o.crop || null,
        hidden: !!o.hidden
      };
    });
  }

  function groupByYear(entries) {
    const map = new Map();
    for (const e of entries) {
      if (e.hidden || !e.year) continue;
      if (!map.has(e.year)) map.set(e.year, []);
      map.get(e.year).push(e);
    }
    for (const list of map.values()) list.sort(byTitle);
    return map;
  }

  // Estilo del recorte de portada: {x, y} en %, zoom >= 1. El marco es cuadrado.
  // El zoom se hace agrandando la imagen y desplazándola con márgenes, no con transform:
  // transform la pasa a una capa de GPU que reduce peor la imagen y la deja granulada.
  function cropStyle(crop) {
    const c = crop || {};
    const x = c.x ?? 50, y = c.y ?? 50, z = Number(c.zoom ?? 1);
    let s = `object-position:${x}% ${y}%`;
    if (z > 1) {
      const size = (z * 100).toFixed(2);
      s += `;width:${size}%;height:${size}%;max-width:none;margin-left:${(-(z - 1) * x).toFixed(2)}%;margin-top:${(-(z - 1) * y).toFixed(2)}%`;
    }
    return s;
  }

  function scoreBar(score) {
    const col = colorFor(score);
    let html = "";
    for (let i = 1; i <= 10; i++) html += `<i style="background:${i <= score ? col : "#111"}"></i>`;
    return `<span class="bar" aria-hidden="true">${html}</span>`;
  }

  // MAL sirve cada portada en ~225 px (normal) y ~425 px (sufijo "l"). Con srcset el navegador
  // elige la que encaja con el tamaño en pantalla; reducir mucho una imagen grande la deja granulada.
  const GRID_SIZES = "(max-width: 600px) 31vw, (max-width: 900px) 16vw, (max-width: 1200px) 12vw, 150px";
  function coverImg(e, sizes, { lazy = true } = {}) {
    const m = /^(https:\/\/cdn\.myanimelist\.net\/images\/.+?)l(\.(?:jpg|webp))$/.exec(e.cover || "");
    const zoomed = Number(e.crop?.zoom ?? 1) > 1;
    const srcset = m && !zoomed ? ` srcset="${esc(m[1] + m[2])} 225w, ${esc(e.cover)} 425w" sizes="${sizes}"` : "";
    return `<img src="${esc(e.cover)}"${srcset} alt=""${lazy ? ' loading="lazy"' : ""} decoding="async" style="${cropStyle(e.crop)}">`;
  }

  function cardHtml(e, { link = true, extraClass = "", showYear = false } = {}) {
    const col = colorFor(e.score);
    const label = `${e.title}, ${e.score ? "score " + e.score : "not scored"}`;
    const tag = link ? "a" : "button";
    const attrs = link
      ? `href="${malUrl(e.malId)}" target="_blank" rel="noopener"`
      : `type="button" data-id="${e.malId}"`;
    return `<${tag} class="cover-card ${extraClass}" ${attrs} style="--c:${col}" aria-label="${esc(label)}">
      ${showYear ? `<span class="year-badge">${e.year}</span>` : ""}
      <span class="frame">${coverImg(e, GRID_SIZES)}</span>
      ${scoreBar(e.score)}
      <span class="tip"><b>${esc(e.title)}</b>${e.score ? `My score: ${e.score}` : "Not scored"}${e.malScore ? ` · MAL: ${e.malScore}` : ""}</span>
    </${tag}>`;
  }

  // ---------- Milestones ----------
  // Un color por cada centena, como en el diseño original: rojo, naranja, amarillo, lima, azul, morado.
  const MS_COLORS = ["#ff4b4b", "#ffb03b", "#ffd43b", "#b5d94f", "#38b6ff", "#8e55f2"];
  const msColor = n => MS_COLORS[Math.floor(n / 100) % MS_COLORS.length];

  // Une cada hito con su anime (todos los completados, también sin nota) y su fecha.
  async function loadMilestones() {
    const [mal, ms] = await Promise.all([
      getJson("data/mal.json"),
      getJson("data/milestones.json", { banner: null, milestones: [] })
    ]);
    const byId = new Map(mal.entries.map(e => [e.malId, e]));
    const list = ms.milestones.map(m => {
      const e = byId.get(m.malId) || {};
      return {
        ...m,
        title: m.title || e.title || `MAL #${m.malId}`,
        cover: e.cover,
        score: e.score || 0,
        date: m.date || e.finished || null,
        image: m.image || null
      };
    }).sort((a, b) => a.n - b.n);
    return { mal, ms, list, total: mal.entries.length };
  }

  return { MS_COLORS, msColor, loadMilestones, SCORE_COLORS, YEAR_COLORS, colorFor, malUrl, esc, byTitle, matches, getJson, load, merge, groupByYear, cropStyle, coverImg, scoreBar, cardHtml };
})();
