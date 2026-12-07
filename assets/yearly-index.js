(async function () {
  const { esc, colorFor } = Hub;
  const K = Hub.K(), N = K.noun, link = y => Hub.withKind(`year.html?y=${y}`);
  Hub.kindSwitch(document.getElementById("kind"), "Anime or manga");
  document.getElementById("tl-title").textContent = `${N[0].toUpperCase() + N.slice(1)} per year`;
  document.getElementById("foot-note").textContent = `year = ${K.year} · only scored ${N}`;
  document.getElementById("mal-link").href = `https://myanimelist.net/${K.list}/Franchowo`;
  const gqIn = document.getElementById("gq");
  gqIn.setAttribute("aria-label", `Search ${N} in all years`);
  let data;
  try { data = await Hub.load(K.kind); } catch {
    document.getElementById("decades").innerHTML = '<p class="error">Could not load the data.</p>';
    return;
  }
  const byYear = Hub.groupByYear(data.entries);
  const years = [...byYear.keys()].sort((a, b) => b - a);
  const all = years.flatMap(y => byYear.get(y));
  const mean = list => list.reduce((s, e) => s + e.score, 0) / list.length;
  const ranked = list => [...list].sort((a, b) => b.score - a.score || (b.malScore || 0) - (a.malScore || 0));
  const yearColor = y => Hub.YEAR_COLORS[years.indexOf(y) % 4];

  // Resumen general
  const busiest = years.reduce((a, b) => byYear.get(b).length > byYear.get(a).length ? b : a);
  const scoredYears = years.filter(y => byYear.get(y).length >= 5);
  const bestYear = scoredYears.reduce((a, b) => mean(byYear.get(b)) > mean(byYear.get(a)) ? b : a, scoredYears[0]);
  const tens = all.filter(e => e.score === 10).length;
  const when = new Date(data.mal.syncedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  document.getElementById("overview").innerHTML = `
    <div class="ov"><b>${all.length}</b><span>${N} scored</span></div>
    <div class="ov"><b>${years.length}</b><span>years · ${years[years.length - 1]}–${years[0]}</span></div>
    <div class="ov"><b>${mean(all).toFixed(2)}</b><span>overall mean</span></div>
    <div class="ov"><b style="color:${colorFor(10)}">${tens}</b><span>perfect 10s</span></div>
    <a class="ov" href="${link(busiest)}"><b style="color:${yearColor(busiest)}">${busiest}</b><span>busiest year · ${byYear.get(busiest).length}</span></a>
    <a class="ov" href="${link(bestYear)}"><b style="color:${yearColor(bestYear)}">${bestYear}</b><span>best year · mean ${mean(byYear.get(bestYear)).toFixed(2)}</span></a>
    <p class="synced">Updated ${when}</p>`;

  // Línea temporal (de más antiguo a más reciente, con huecos para años sin anime)
  const max = Math.max(...years.map(y => byYear.get(y).length));
  const first = years[years.length - 1], last = years[0];
  let bars = "";
  for (let y = first; y <= last; y++) {
    const list = byYear.get(y);
    if (!list) { bars += `<span class="tl-gap" title="${y}: none"></span>`; continue; }
    const m = mean(list);
    bars += `<a href="${link(y)}" class="tl-bar" style="height:${Math.max(4, list.length / max * 100)}%;background:${colorFor(Math.round(m))}"
      title="${y}: ${list.length} ${N} · mean ${m.toFixed(2)}" aria-label="${y}, ${list.length} ${N}"></a>`;
  }
  document.getElementById("timeline").innerHTML = bars +
    `<span class="tl-axis"><i>${first}</i><i>${last}</i></span>`;

  // Tarjetas por década
  const decades = new Map();
  for (const y of years) {
    const d = Math.floor(y / 10) * 10;
    if (!decades.has(d)) decades.set(d, []);
    decades.get(d).push(y);
  }
  const card = y => {
    const list = byYear.get(y);
    const covers = ranked(list).slice(0, list.length >= 6 ? 6 : list.length >= 3 ? 3 : 1);
    const counts = Array.from({ length: 10 }, (_, k) => list.filter(e => e.score === 10 - k).length);
    const dist = counts.map((c, k) => c ? `<i style="flex:${c};background:${colorFor(10 - k)}"></i>` : "").join("");
    const m = mean(list);
    return `<a class="ycard n${covers.length}" href="${link(y)}" style="--yc:${yearColor(y)}">
      <span class="mosaic">${covers.map(e => Hub.coverImg(e, "(max-width: 600px) 25vw, 140px")).join("")}</span>
      <span class="ycard-body">
        <b class="ycard-year">${y}</b>
        <span class="ycard-meta">${list.length} ${N} · mean <b style="color:${colorFor(Math.round(m))}">${m.toFixed(2)}</b></span>
        <span class="ycard-top" title="${esc(covers[0].title)}">★ ${esc(covers[0].title)}</span>
      </span>
      <span class="ycard-dist" aria-hidden="true">${dist}</span>
    </a>`;
  };
  document.getElementById("decades").innerHTML = [...decades].map(([d, ys]) => `
    <section class="decade" aria-labelledby="d${d}">
      <h2 id="d${d}"><span>${d}s</span><small>${ys.reduce((s, y) => s + byYear.get(y).length, 0)} ${N}</small></h2>
      <div class="ycards">${ys.map(card).join("")}</div>
    </section>`).join("");

  // Búsqueda en todos los años
  const gq = document.getElementById("gq"), gg = document.getElementById("ggenre");
  const results = document.getElementById("results"), browse = document.getElementById("browse");
  const gCount = new Map();
  for (const e of all) for (const g of e.genres || []) gCount.set(g, (gCount.get(g) || 0) + 1);
  gg.innerHTML += [...gCount].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([g, n]) => `<option value="${esc(g)}">${esc(g)} (${n})</option>`).join("");
  const LIMIT = 120;
  const search = () => {
    const q = gq.value, g = gg.value;
    const active = q.trim() || g;
    results.hidden = !active;
    browse.hidden = !!active;
    if (!active) return;
    const hits = all.filter(e => (!g || (e.genres || []).includes(g)) && Hub.matches(e, q))
      .sort((a, b) => b.score - a.score || b.year - a.year || Hub.byTitle(a, b));
    const mean = hits.length ? (hits.reduce((s, e) => s + e.score, 0) / hits.length).toFixed(2) : null;
    results.innerHTML = `
      <div class="results-head">
        <b>${hits.length} result${hits.length === 1 ? "" : "s"}</b>${mean ? ` · my mean <b style="color:${colorFor(Math.round(mean))}">${mean}</b>` : ""}
        ${hits.length > LIMIT ? `<span>showing the top ${LIMIT}</span>` : ""}
        <button type="button" class="clear" id="clear">Clear</button>
      </div>
      ${hits.length ? `<div class="grid-rule"></div><div class="cover-grid">${hits.slice(0, LIMIT).map(e => Hub.cardHtml(e, { showYear: true })).join("")}</div>`
        : `<p class="no-results">No ${N} found. Try another title or genre.</p>`}`;
    document.getElementById("clear").onclick = () => { gq.value = ""; gg.value = ""; search(); gq.focus(); };
  };
  gq.addEventListener("input", search);
  gg.addEventListener("change", search);
})();
