(async function () {
  const { esc, colorFor } = Hub;
  const year = Number(new URLSearchParams(location.search).get("y"));
  let data;
  try { data = await Hub.load(); } catch {
    document.getElementById("main").innerHTML = '<p class="error">Could not load the data.</p>';
    return;
  }
  const byYear = Hub.groupByYear(data.entries);
  const list = byYear.get(year);
  if (!list) {
    document.getElementById("main").innerHTML = `<p class="error">No anime found for ${esc(year || "that year")}.</p>`;
    return;
  }
  document.title = `${year} · Yearly Ranks · Franchowo AniManga Hub`;

  // Año anterior / siguiente
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const i = years.indexOf(year);
  for (const [id, y] of [["prev", years[i - 1]], ["next", years[i + 1]]]) {
    const a = document.getElementById(id);
    if (y) { a.href = `year.html?y=${y}`; a.querySelector("span").textContent = y; }
    else a.setAttribute("aria-disabled", "true");
  }

  // Banner: el que elijas en el editor o, si no hay, la portada de tu favorito del año
  const scored = list.filter(e => e.score);
  const best = [...scored].sort((a, b) => b.score - a.score || (b.malScore || 0) - (a.malScore || 0))[0] || list[0];
  const yo = data.overrides.years[year] || {};
  const banner = document.getElementById("banner");
  const img = document.createElement("img");
  img.alt = "";
  if (yo.banner) {
    img.src = yo.banner;
    img.style.objectPosition = `${yo.bannerX ?? 50}% ${yo.bannerY ?? 50}%`;
  } else {
    img.src = best.cover;
    img.style.objectPosition = "50% 25%";
    banner.classList.add("fallback");
  }
  banner.prepend(img);
  document.getElementById("year-title").textContent = year;

  // KPIs
  const avg = scored.reduce((s, e) => s + e.score, 0) / (scored.length || 1);
  const eps = list.reduce((s, e) => s + (e.episodes || 0), 0);
  const withMal = scored.filter(e => e.malScore);
  const hot = [...withMal].sort((a, b) => Math.abs(b.score - b.malScore) - Math.abs(a.score - a.malScore))[0];
  const counts = Array.from({ length: 10 }, (_, k) => scored.filter(e => e.score === k + 1).length);
  const max = Math.max(...counts, 1);
  const diff = hot ? (hot.score - hot.malScore) : 0;
  document.getElementById("stats").innerHTML = `
    <div class="stat"><span>Completed</span><b>${list.length}</b><small>${eps} episodes</small></div>
    <div class="stat"><span>My mean score</span><b>${scored.length ? avg.toFixed(2) : "–"}</b><small>${withMal.length ? "MAL mean: " + (withMal.reduce((s, e) => s + e.malScore, 0) / withMal.length).toFixed(2) : ""}</small></div>
    <div class="stat"><span>Favourite</span><b style="color:${colorFor(best.score)}">${best.score || "–"}</b><small title="${esc(best.title)}">${esc(best.title)}</small></div>
    <div class="stat"><span>Most unpopular opinion</span><b>${hot ? (diff > 0 ? "+" : "") + diff.toFixed(2) : "–"}</b><small title="${hot ? esc(hot.title) : ""}">${hot ? `${esc(hot.title)} (MAL ${hot.malScore})` : ""}</small></div>
    <div class="stat"><span>My scores 1→10</span><div class="dist">${counts.map((c, k) =>
      `<i style="height:${c / max * 100}%;background:${c ? colorFor(k + 1) : "#eee"}" title="Score ${k + 1}: ${c}"></i>`).join("")}</div></div>`;

  // Podio: top 3 del año (empates por nota de MAL)
  const top = [...list].sort((a, b) => b.score - a.score || (b.malScore || 0) - (a.malScore || 0)).slice(0, 3);
  const medals = ["1st", "2nd", "3rd"];
  if (top.length >= 3) {
    document.getElementById("podium").innerHTML = `<h2>Top of ${year}</h2><div class="podium-row">` +
      [1, 0, 2].map(k => {
        const e = top[k];
        return `<a class="podium-item p${k + 1}" href="${Hub.malUrl(e.malId)}" target="_blank" rel="noopener" style="--c:${colorFor(e.score)}">
          <span class="medal">${medals[k]}</span>
          <span class="frame"><img src="${esc(e.cover)}" alt="" style="${Hub.cropStyle(e.crop)}"></span>
          <span class="p-name">${esc(e.title)}</span>
          <span class="p-score">${e.score}<small>/10</small></span>
        </a>`;
      }).join("") + "</div>";
  }

  // Cuadrícula
  const grid = document.getElementById("grid");
  const sorters = {
    az: Hub.byTitle,
    score: (a, b) => b.score - a.score || Hub.byTitle(a, b)
  };
  const state = { sort: "az", q: "", genre: null };

  // Chips de género, de más a menos frecuente
  const genreCount = new Map();
  for (const e of list) for (const g of e.genres || []) genreCount.set(g, (genreCount.get(g) || 0) + 1);
  const genres = [...genreCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const chips = document.getElementById("chips");
  const renderChips = () => {
    chips.innerHTML = [["All", list.length], ...genres].map(([g, n]) => {
      const on = g === "All" ? !state.genre : state.genre === g;
      return `<button type="button" class="chip" data-genre="${esc(g)}" aria-pressed="${on}">${esc(g)} <small>${n}</small></button>`;
    }).join("");
  };

  const render = () => {
    const shown = list
      .filter(e => !state.genre || (e.genres || []).includes(state.genre))
      .filter(e => Hub.matches(e, state.q))
      .sort(sorters[state.sort]);
    grid.innerHTML = shown.length
      ? shown.map(e => Hub.cardHtml(e)).join("")
      : `<p class="no-results">No anime match${state.q ? ` “${esc(state.q)}”` : ""}${state.genre ? ` in ${esc(state.genre)}` : ""}.</p>`;
    const filtered = state.q || state.genre;
    document.getElementById("result-count").textContent = filtered ? `${shown.length} of ${list.length}` : "";
  };

  renderChips();
  render();
  document.querySelector(".toolbar").addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    document.querySelectorAll(".toolbar button").forEach(x => x.setAttribute("aria-pressed", x === b));
    state.sort = b.dataset.sort;
    render();
  });
  chips.addEventListener("click", ev => {
    const b = ev.target.closest(".chip");
    if (!b) return;
    const g = b.dataset.genre;
    state.genre = g === "All" || state.genre === g ? null : g;
    renderChips();
    render();
  });
  document.getElementById("q").addEventListener("input", ev => {
    state.q = ev.target.value;
    render();
  });

  document.getElementById("legend").innerHTML = "<em>Score</em>" +
    Array.from({ length: 10 }, (_, k) => `<span style="background:${colorFor(k + 1)}">${k + 1}</span>`).join("");
})();
