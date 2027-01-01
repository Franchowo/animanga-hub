// Dibuja la plantilla "wrapped" de un año a partir de sus estadísticas (data/years/AAAA.json o la API del editor).
// Wrapped.render(stats, { format: "wide" | "tall", profile, avatar, imgUrl, studios }) -> HTMLElement
// Los géneros llevan su icono (genre-icons.js) y los estudios su logo (studios: data/studios.json).
window.Wrapped = (function () {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n, d = 0) => n == null ? "–" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const SEASON_COLORS = { Winter: "#38b6ff", Spring: "#ff69c4", Summer: "#ff8c4b", Fall: "#7ed957" };

  const ICON = {
    tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 3 4 4 4-4"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5"><path d="m5 12 5 5 9-10"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="#fff"><path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    rew: '<svg viewBox="0 0 24 24" fill="currentColor" style="height:.8em;vertical-align:-.05em;margin-right:.15em"><path d="M3 4h3v16H3zM21 4v16L8 12z"/></svg>'
  };

  function yearsOn(joined, asOf) {
    if (!joined) return null;
    return (new Date(asOf) - new Date(joined)) / (365.25 * 86400000);
  }

  function render(st, opt = {}) {
    const f = opt.format === "tall" ? "tall" : "wide";
    const img = u => esc(opt.imgUrl ? opt.imgUrl(u) : u);
    const prof = opt.profile || {};
    const y = st.year;
    const asOf = st.asOf || new Date().toISOString().slice(0, 10);
    const yrs = opt.yearsOnMal ?? yearsOn(prof.joined, asOf);
    const updated = new Date(asOf + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });

    const max = Math.max(1, ...st.months, ...st.prevMonths);
    const bars = st.months.map((v, i) => {
      const p = st.prevMonths[i];
      return `<div class="m"><div class="pair">
        <div style="height:${p / max * 100}%"><span>${p}</span></div>
        <div style="height:${v / max * 100}%"><span>${v}</span></div>
      </div><div class="lbl">${MONTHS[i]}</div></div>`;
    }).join("");

    const logo = n => opt.studios?.[n]?.logo;
    const studioIcon = n => logo(n) ? `<img src="${img(logo(n))}" alt="">` : `<b>${esc(n[0])}</b>`;
    const rank = (rows, icon) => {
      const hi = Math.max(...rows.map(r => r.mean), 1), lo = Math.min(...rows.map(r => r.mean));
      return `<ul class="wr-rank">${rows.map(r => {
        const w = 42 + (r.mean - lo) / Math.max(hi - lo, .01) * 48; // 42–90 % del ancho
        return `<li><span class="ic">${icon(r.name)}</span><span class="bar" style="width:${w}%">${esc(r.name)}</span><span class="wr-num">${fmt(r.mean, 2)}</span></li>`;
      }).join("")}</ul>`;
    };

    const seasons = ["Winter", "Spring", "Summer", "Fall"].map(n => {
      const s = st.seasonals[n] || { count: 0 };
      return `<div class="wr-season" style="--sc:${SEASON_COLORS[n]}">
        ${s.featured?.cover ? `<img src="${img(s.featured.cover)}" alt="">` : ""}
        <div><div><b>${n}</b><em>${s.count} watched</em></div><span>${esc(s.featured?.title || "")}</span></div>
      </div>`;
    }).join("");

    const tiles = (st.top10Items || []).map((e, i) => `<div class="wr-tile">
        <div class="ph"><img src="${img(e.cover)}" alt=""></div>
        <span>${esc(e.title)}</span><i>${String(i + 1).padStart(2, "0")}</i>
      </div>`).join("");

    const ch = st.change;
    const el = document.createElement("div");
    el.className = `wr wr-${f}`;
    el.innerHTML = `
      <section class="wr-card wr-main">
        <div class="wr-main-head">
          <div class="wr-kind">${ICON.tv}Anime</div>
          <div><h2 class="wr-h">Main <b>Stats</b></h2>
            <small>${yrs != null ? `Years on MAL: <b>${fmt(yrs, 1)}</b> · ` : ""}Updated <b>${updated}</b></small></div>
          <div class="wr-kind">Manga${ICON.book}</div>
        </div>
        <ul class="wr-list">
          <li><i>${ICON.check}</i>Completed<span class="wr-num">${fmt(st.anime?.completed)}</span></li>
          <li><i>${ICON.star}</i>Mean score<span class="wr-num">${fmt(st.anime?.mean, 2)}</span></li>
          <li><i>${ICON.eye}</i>Episodes<span class="wr-num">${fmt(st.anime?.episodes)}</span></li>
        </ul>
        <ul class="wr-list">
          <li><i>${ICON.check}</i>Completed<span class="wr-num">${fmt(st.manga?.completed)}</span></li>
          <li><i>${ICON.star}</i>Mean score<span class="wr-num">${fmt(st.manga?.mean, 2)}</span></li>
          <li><i>${ICON.eye}</i>Chapters<span class="wr-num">${fmt(st.manga?.chapters)}</span></li>
        </ul>
      </section>
      <section class="wr-card wr-avatar">
        <div class="ph">${opt.avatar ? `<img src="${img(opt.avatar)}" alt="">` : ""}</div>
        <div class="wr-h">${esc(prof.name || "")}</div>
      </section>
      <section class="wr-card wr-chart">
        <div class="wr-chart-head">
          <div class="wr-legend"><span>${y - 1}</span><span>${y}</span></div>
          <h2 class="wr-h">${ICON.rew}My <b>${y}</b></h2>
          <div class="wr-delta"><span class="wr-num">+${st.total}</span>
            <small>${ch == null ? "" : `${ch >= 0 ? "+" : ""}${fmt(ch, 2)}% · ${st.prevTotal} last year`}</small></div>
        </div>
        <div class="wr-bars">${bars}</div>
      </section>
      <section class="wr-card wr-gs">
        <div><h2 class="wr-h">Top 5 <b>Genres</b></h2>${rank(st.genres, GenreIcons.svg)}</div>
        <div><h2 class="wr-h">Top 5 <b>Studios</b></h2>${rank(st.studios, studioIcon)}</div>
      </section>
      <section class="wr-card wr-seas">
        <h2 class="wr-h">Seasonals <b>${y}</b></h2>
        <div class="wr-seas-row">${seasons}</div>
      </section>
      <section class="wr-card wr-top">
        <h2 class="wr-h">Top 10 <b>Watched in ${y}</b></h2>
        <div class="wr-top-row">${tiles}</div>
      </section>`;
    return el;
  }

  // Mete la plantilla en un contenedor y la escala a su ancho
  function mount(frame, el) {
    frame.innerHTML = "";
    frame.classList.add("wr-frame");
    frame.append(el);
    const W = el.offsetWidth, H = el.offsetHeight;
    const fit = () => {
      const s = frame.clientWidth / W;
      el.style.transform = `scale(${s})`;
      frame.style.height = H * s + "px";
    };
    fit();
    new ResizeObserver(fit).observe(frame);
    return el;
  }

  return { render, mount, fmt, SEASON_COLORS };
})();
