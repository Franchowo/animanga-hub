// Genres & Studios: pinta data/rankings.json (lo calcula tools/taste_ranks.py en cada sincronización de MAL).
(async function () {
  const $ = id => document.getElementById(id);
  const { esc } = Hub;
  let data, studios, anime;
  try {
    const [d, st, l] = await Promise.all([Hub.getJson("data/rankings.json"), Hub.getJson("data/studios.json", {}), Hub.load()]);
    data = d; studios = st;
    const ov = l.overrides.entries;
    anime = new Map(l.mal.entries.map(e => [e.malId, { ...e, title: ov[e.malId]?.title || e.title, cover: ov[e.malId]?.cover || e.cover, crop: ov[e.malId]?.crop }]));
  } catch (e) {
    $("main").innerHTML = `<p class="error">Could not load the rankings. Try again in a moment.</p>`;
    return;
  }

  const BOARDS = { genres: "genre", studios: "studio" };
  let board = new URLSearchParams(location.search).get("b") === "studios" ? "studios" : "genres";

  const fmt = n => n.toFixed(2);
  const date = s => new Date(s.length > 10 ? s : s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const titleOf = c => anime.get(c.malId)?.title || c.title;
  const scoreTag = (s, cls = "at-score") => `<span class="${cls}" style="background:${Hub.colorFor(s)}">${Number.isInteger(s) && cls === "sc" ? s : fmt(s)}</span>`;

  // Flecha de puesto: compara con el ranking de antes del último cambio
  function moveHtml(ch) {
    if (!ch) return `<span class="mv same" title="Same position"><span aria-hidden="true">=</span><span class="tr-sr">Same position</span></span>`;
    const [a, b] = ch.rank;
    if (a == null) return `<span class="mv new">NEW!</span>`;
    if (b == null) return `<span class="mv down">OUT</span>`;
    if (a === b) return moveHtml(null);
    const up = b < a, txt = `${up ? "Up" : "Down"} ${Math.abs(a - b)}, from #${a}`;
    return `<span class="mv ${up ? "up" : "down"}" title="${txt}"><span aria-hidden="true">${up ? "▲" : "▼"} ${Math.abs(a - b)}</span><span class="tr-sr">${txt}</span></span>`;
  }
  // Variación de la media: con 2 decimales, o 3 si es tan pequeña que no se vería
  function deltaHtml(from, to) {
    if (from == null || to == null) return "";
    const d = to - from;
    if (Math.abs(d) < .0005) return `<span class="tr-d">mean unchanged</span>`;
    const n = Math.abs(d).toFixed(Math.abs(d) < .01 ? 3 : 2);
    return `<span class="tr-d ${d > 0 ? "up" : "down"}">${d > 0 ? "▲ +" : "▼ −"}${n}</span>`;
  }
  const VERB = { added: "Completed", scored: "Scored", rescored: "Score changed", unscored: "Score removed", removed: "Removed from my list", retagged: "MAL changed its tags" };
  const what = c => c.kind === "rescored" ? `Score changed ${c.was} → ${c.score}` : c.score && (c.kind === "added" || c.kind === "scored") ? `${VERB[c.kind]} · scored ${c.score}` : VERB[c.kind];

  function iconHtml(name) {
    if (board === "genres") return `<span class="tr-ic">${GenreIcons.svg(name)}</span>`;
    const logo = studios[name]?.logo;
    return `<span class="tr-ic tr-logo">${logo ? `<img src="${esc(logo)}" alt="" decoding="async">` : `<b>${esc(name.split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase())}</b>`}</span>`;
  }
  function lastHtml(l) {
    if (!l) return "";
    return `<span class="tr-lc"><small>Last change</small><span class="tr-lt" title="${esc(titleOf(l))}">${esc(titleOf(l))}</span>
      <span class="tr-lm">${l.score ? scoreTag(l.score, "sc") : ""}${deltaHtml(l.from, l.to)}</span></span>`;
  }
  const countHtml = r => `${r.scored} scored${r.count > r.scored ? ` · ${r.count} watched` : ""}`;

  function draw() {
    const B = data[board], rows = B.rows, up = B.updates[0], ch = up?.changes || {};
    for (const b of $("boards").children) b.setAttribute("aria-pressed", b.dataset.b === board);

    // Último cambio de este ranking: qué anime fue y a quién movió
    $("last").hidden = !up;
    if (up) {
      const main = up.anime[up.anime.length - 1], a = anime.get(main.malId), others = up.anime.slice(0, -1);
      const moved = Object.entries(ch).sort((x, y) => (x[1].rank[1] ?? 999) - (y[1].rank[1] ?? 999));
      $("last").innerHTML = `${a ? `<span class="tr-lcv">${Hub.coverImg(a, "84px", { lazy: false })}</span>` : ""}
        <div class="tr-lb"><p class="tr-lk">Last change · ${date(up.date)}</p>
          <h2><a href="${Hub.malUrl(main.malId)}" target="_blank" rel="noopener">${esc(titleOf(main))}</a></h2>
          <p class="tr-lw">${esc(what(main))}${others.length ? ` · also ${others.map(o => esc(titleOf(o))).join(", ")}` : ""}</p>
          <ul class="tr-chips">${moved.map(([n, c]) => `<li><button type="button" data-name="${esc(n)}"${c.rank[1] == null ? " disabled" : ""}>${c.rank[1] ? `<i>#${c.rank[1]}</i>` : ""}<b>${esc(n)}</b>${moveHtml(c)}${c.mean[0] !== c.mean[1] ? deltaHtml(...c.mean) : ""}</button></li>`).join("")}</ul></div>`;
    }

    const card = r => {
      const [c1, c2] = board === "genres" ? GenreIcons.colors(r.name) : ["#d4084f", "#a8063e"];
      return `<li class="tr-card r${r.rank}" style="--c1:${c1};--c2:${c2}"><button type="button" data-name="${esc(r.name)}">
        <span class="tr-rk">${r.rank}</span><span class="tr-mv">${moveHtml(ch[r.name])}</span>
        ${iconHtml(r.name)}
        <span class="tr-nm">${esc(r.name)}</span>
        <span class="tr-mean">${scoreTag(r.mean)}<small>${countHtml(r)}</small></span>
        ${lastHtml(B.last[r.name])}</button></li>`;
    };
    $("top").innerHTML = `<ol class="tr-top5 ${board}">${rows.slice(0, 5).map(card).join("")}</ol>
      <ol class="tr-next5 ${board}" start="6">${rows.slice(5, 10).map(card).join("")}</ol>`;

    $("rest").hidden = rows.length <= 10;
    $("list").innerHTML = rows.slice(10).map(r => `<li class="tr-row"><button type="button" data-name="${esc(r.name)}">
        <span class="at-pos">${r.rank}</span><span class="at-mv">${moveHtml(ch[r.name])}</span>${iconHtml(r.name)}
        <span class="at-nm"><b>${esc(r.name)}</b><small>${countHtml(r)}</small></span>
        ${lastHtml(B.last[r.name])}${scoreTag(r.mean)}</button></li>`).join("");

    const older = B.updates.slice(1);
    $("log").hidden = !older.length;
    $("log-list").innerHTML = older.map(u => `<li class="tr-lg"><div><b>${u.anime.map(a => `${esc(titleOf(a))} <small>${esc(what(a))}</small>`).join("<br>")}</b><small>${date(u.date)}</small></div>
      <p>${Object.entries(u.changes).sort((x, y) => (x[1].rank[1] ?? 999) - (y[1].rank[1] ?? 999)).map(([n, c]) =>
        `<span>${esc(n)} ${c.rank[0] !== c.rank[1] ? moveHtml(c) : ""} ${c.mean[0] !== c.mean[1] ? deltaHtml(...c.mean) : ""}</span>`).join("")}</p></li>`).join("");
  }

  // Detalle: todos los animes que forman la media
  function open(name) {
    const B = data[board], r = B.rows.find(x => x.name === name);
    if (!r) return;
    const list = [...anime.values()].filter(e => (e[board] || []).includes(name))
      .sort((a, b) => b.score - a.score || (b.malScore || 0) - (a.malScore || 0) || a.title.localeCompare(b.title));
    const l = B.last[name];
    $("detail").innerHTML = `<div class="tr-dh">${iconHtml(name)}<div><h2 id="detail-title">${esc(name)}</h2>
        <p>#${r.rank} ${BOARDS[board]} · ${countHtml(r)}</p></div>${scoreTag(r.mean)}<button type="button" class="tr-x" aria-label="Close">×</button></div>
      ${l ? `<p class="tr-dl"><b>Last change:</b> ${esc(titleOf(l))} · ${esc(what(l))} · ${date(l.date)}${l.from != null ? `<br>Mean ${fmt(l.from)} → ${fmt(l.to)} ${deltaHtml(l.from, l.to)}` : ""}</p>` : ""}
      <ul class="tr-dlist">${list.map(e => `<li><a href="${Hub.malUrl(e.malId)}" target="_blank" rel="noopener"><span class="at-cv">${Hub.coverImg(e, "40px")}</span><span>${esc(e.title)}</span>${e.score ? scoreTag(e.score, "sc") : `<small>Not scored</small>`}</a></li>`).join("")}</ul>`;
    $("detail").showModal();
    $("detail").scrollTop = 0;
  }

  $("main").addEventListener("click", ev => {
    const n = ev.target.closest("button[data-name]"), b = ev.target.closest("button[data-b]");
    if (n) open(n.dataset.name);
    if (b && b.dataset.b !== board) {
      board = b.dataset.b;
      history.replaceState(null, "", board === "studios" ? "?b=studios" : location.pathname);
      draw();
    }
  });
  $("detail").addEventListener("click", ev => { if (ev.target === $("detail") || ev.target.closest(".tr-x")) $("detail").close(); });
  draw();
})();
