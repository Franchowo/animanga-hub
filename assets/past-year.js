(async function () {
  const { esc, colorFor } = Hub;
  const $ = id => document.getElementById(id);
  const year = Number(new URLSearchParams(location.search).get("y"));
  let idx, data, profile, studios;
  try {
    [idx, data, profile, studios] = await Promise.all([
      Hub.getJson("data/years/index.json"),
      Hub.getJson(`data/years/${year}.json`),
      Hub.getJson("data/profile.json", {}),
      Hub.getJson("data/studios.json", {})
    ]);
  } catch {
    $("main").innerHTML = `<p class="error">No wrapped found for ${esc(year || "that year")}.</p>`;
    return;
  }
  if (!data.frozen) {
    $("main").innerHTML = `<p class="error">My ${year} wrapped will be published on 1 January ${year + 1}.</p>`;
    return;
  }
  const st = data.stats;
  document.title = `${year} · Past Years · Franchowo AniManga Hub`;
  $("title").innerHTML = `My <b>${year}</b>`;

  // Año anterior / siguiente (solo publicados)
  const pub = idx.years.filter(y => y.published).map(y => y.year).sort((a, b) => a - b);
  const i = pub.indexOf(year);
  for (const [id, y] of [["prev", pub[i - 1]], ["next", pub[i + 1]]]) {
    const a = $(id);
    if (y) { a.href = `past-year.html?y=${y}`; a.querySelector("span").textContent = y; }
    else a.setAttribute("aria-disabled", "true");
  }

  // Plantilla: imagen original (años antiguos) o HTML a partir de los datos congelados
  const imgs = data.images || data.picks?.images || {};
  if (data.static && imgs.wide) {
    $("wrapped").innerHTML = `<picture>
      ${imgs.tall ? `<source media="(max-width: 700px)" srcset="${esc(imgs.tall)}">` : ""}
      <img class="py-shot" src="${esc(imgs.wide)}" alt="My ${year} anime wrapped: stats, top genres and studios, seasonals and top 10">
    </picture>`;
  } else {
    const small = matchMedia("(max-width: 700px)");
    const draw = () => Wrapped.mount($("wrapped"), Wrapped.render(st, {
      format: small.matches ? "tall" : "wide", profile, studios, avatar: data.picks?.avatar || profile.avatar,
      yearsOnMal: data.picks?.yearsOnMal
    }));
    draw();
    small.addEventListener("change", draw);
  }
  $("actions").innerHTML = [["wide", "Wide image (MAL)"], ["tall", "Tall image (AniList)"]]
    .filter(([k]) => imgs[k]).map(([k, label]) => `<a href="${esc(imgs[k])}" download>⇩ ${label}</a>`).join("");

  // Completados en el año, por nota
  // Dentro de cada nota: tu orden del editor (picks.tierOrder), mejor a la izquierda
  const rank = new Map((data.picks?.tierOrder || []).map((id, i) => [id, i]));
  const byRank = (a, b) => (rank.get(a.malId) ?? Infinity) - (rank.get(b.malId) ?? Infinity);
  const rows = [];
  for (let s = 10; s >= 1; s--) {
    const list = st.completed.filter(e => e.score === s).sort(byRank);
    rows.push(`<div class="tier-row">
      <div class="tier-label" style="background:${colorFor(s)}">${s}<small>${list.length}</small></div>
      <div class="tier-covers">${list.length ? list.map(e => `<a href="${Hub.malUrl(e.malId)}" target="_blank" rel="noopener" title="${esc(e.title)}" aria-label="${esc(e.title)}, score ${s}">${Hub.coverImg(e, "64px")}</a>`).join("") : '<span class="tier-empty">—</span>'}</div>
    </div>`);
  }
  const unscored = st.completed.filter(e => !e.score).length;
  $("tier").innerHTML = `<h2 id="tier-title">Completed anime in <b>${year}</b></h2>
    <p class="sub">${st.total} anime finished between 1 January and 31 December ${year} · my mean ${st.yearMean.toFixed(2)}${unscored ? ` · ${unscored} without score not shown` : ""}</p>
    ${rows.join("")}`;
})();
