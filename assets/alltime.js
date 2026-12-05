(async function () {
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n).toFixed(2);
  const { esc, colorFor } = Hub;
  const { entries, relations, data } = await AllTime.load();
  const byId = new Map(entries.map(e => [e.malId, e]));
  const { groups, M, k } = AllTime.build(entries, relations, data);
  const { ranked } = AllTime.rank(groups, data.order);
  const versions = data.versions;

  // Ediciones: la que está en curso (tu orden actual) y las cerradas (fotos guardadas)
  const eds = [];
  if (ranked.length) eds.push({ id: "now", label: versions.length ? `Edition ${versions.length + 1} · current` : "Current", items: ranked, prev: versions.at(-1), M, k });
  for (let i = versions.length - 1; i >= 0; i--) {
    const v = versions[i];
    eds.push({ id: String(v.n), label: `Edition ${v.n} · ${v.closedAt.slice(0, 4)}`, prev: versions[i - 1], closedAt: v.closedAt, M: v.M, k: v.k,
      items: v.items.map(it => ({ ...it, score: it.score ?? it.mean, counted: it.members.filter(m => m[2] !== 0).length, count: it.members.length, members: it.members.map(([id, score, c]) => ({ ...(byId.get(id) || { title: `MAL #${id}` }), malId: id, score, counted: c !== 0 })) })) });
  }
  if (!eds.length) {
    $("main").innerHTML = '<p class="error">My All-Time Top is coming soon.</p>';
    return;
  }
  const want = new URLSearchParams(location.search).get("e");
  const ed = eds.find(e => e.id === want) || eds[0];
  const moves = AllTime.movement(ed.items, ed.prev);

  $("eds").innerHTML = eds.length > 1 ? eds.map(e =>
    `<a href="?e=${e.id}" ${e === ed ? 'aria-current="page"' : ""}>${esc(e.label)}</a>`).join("") : "";
  const total = ed.items.length;
  $("edinfo").innerHTML = (ed.closedAt
    ? `Snapshot closed on ${esc(ed.closedAt)} · ${total} ranked`
    : `${total} ranked · ${ed.items.reduce((s, g) => s + g.count, 0)} anime`) +
    (ed.prev ? ` · ▲ ▼ = compared with edition ${ed.prev.n}` : "");

  // Las notas que se ven no son las mías: son una media ponderada
  $("about").innerHTML = `<b>About the scores:</b> the numbers shown are <b>not the scores I gave</b>. They are a weighted score,
    so that a single season with one high score doesn't jump above franchises that kept it up for many seasons.
    Each franchise starts from the mean of my scores for its TV seasons (plus the odd movie or OVA I chose to count, like a final chapter; if it has no TV season, all its entries count) and is pulled
    towards my overall TV mean${ed.M ? ` (${fmt(ed.M)})` : ""}: the fewer seasons, the stronger the pull.
    <code>score = (n × mean + k × M) ÷ (n + k)</code>, with n = seasons counted, M = my overall mean${ed.k != null ? ` and k = ${ed.k}` : ""}.
    Open any entry to see my real scores.`;


  const cover = (g, sizes) => Hub.coverImg({ cover: g.cover, crop: g.crop }, sizes);
  const sub = g => g.count > 1 ? `${g.count} entries` : esc(g.members[0]?.type || "");
  const scoreTip = g => `Weighted score ${fmt(g.score)} · my mean ${fmt(g.mean)} over ${g.counted} counted`;
  const scoreHtml = g => `<span class="at-score" style="background:${colorFor(g.score)}" title="${scoreTip(g)}">${fmt(g.score)}</span>`;
  const membersHtml = g => `<ul class="at-members"><li class="at-real">My mean: <b>${fmt(g.mean)}</b> over ${g.counted} counted ${g.counted === 1 ? "entry" : "entries"} → weighted score <b>${fmt(g.score)}</b></li>${g.members.map(e => `<li${e.counted === false ? ' class="off" title="Not counted in the mean: only TV seasons count"' : ""}>
      <span class="sc" style="background:${colorFor(e.score)}">${e.score}</span>
      <a href="${Hub.malUrl(e.malId)}" target="_blank" rel="noopener">${esc(e.title)}</a>
      <small>${e.counted === false ? "not counted · " : e.exception ? "counted · " : ""}${esc(e.type || "")}${e.year ? " · " + e.year : ""}</small></li>`).join("")}</ul>`;

  // Podio: 1-3 grandes (2·1·3) y 4-10 debajo
  const card = (g, i) => `<details class="pd pd-${i + 1}">
      <summary>
        <span class="pd-cover">${cover(g, i < 3 ? "220px" : "140px")}<span class="pd-rank">${i + 1}</span></span>
        <span class="pd-info"><b title="${esc(g.name)}">${esc(g.name)}</b>
          <span class="pd-meta">${scoreHtml(g)} ${sub(g)} ${AllTime.moveHtml(moves.get(g.key))}</span></span>
      </summary>${membersHtml(g)}</details>`;
  const top = ed.items.slice(0, 10);
  $("podium").innerHTML = `<div class="pd-top">${[1, 0, 2].filter(i => top[i]).map(i => card(top[i], i)).join("")}</div>
    <div class="pd-next">${top.slice(3).map((g, k) => card(g, k + 3)).join("")}</div>`;

  const row = (g, i) => `<li class="at-row" data-i="${i}"><details>
      <summary>
        <span class="at-pos">${i + 1}</span>
        <span class="at-mv">${AllTime.moveHtml(moves.get(g.key))}</span>
        <span class="at-cv">${cover(g, "48px")}</span>
        <span class="at-nm"><b>${esc(g.name)}</b><small>${sub(g)}</small></span>
        ${scoreHtml(g)}
      </summary>${membersHtml(g)}</details></li>`;
  function draw() {
    const q = $("q").value;
    const searching = !!q.trim();
    $("podium").hidden = searching;
    $("rest-title").textContent = searching ? "Search results" : "The rest of the ranking";
    const list = ed.items.map((g, i) => [g, i]).filter(([g, i]) => searching
      ? Hub.matches({ title: g.name, malTitle: g.members.map(e => e.title).join(" "), titleEn: g.members.map(e => e.titleEn || "").join(" ") }, q)
      : i >= 10);
    $("list").innerHTML = list.length ? list.map(([g, i]) => row(g, i)).join("") : `<li class="at-none">${searching ? "Nothing found." : ""}</li>`;
  }
  $("q").addEventListener("input", draw);
  draw();
})();
