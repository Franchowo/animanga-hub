(async function () {
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n) >= 9.995 ? "10" : Number(n).toFixed(2);   // 10 es la nota máxima: sin decimales
  const { esc, colorFor } = Hub;
  const { entries, relations, data } = await AllTime.load();
  const byId = new Map(entries.map(e => [e.malId, e]));
  const { groups } = AllTime.build(entries, relations, data);
  const { ranked } = AllTime.rank(groups, data.order);
  const versions = data.versions;

  // Ediciones: la que está en curso (tu orden actual) y las cerradas (fotos guardadas)
  const eds = [];
  if (ranked.length) eds.push({ id: "now", label: versions.length ? `Edition ${versions.length + 1} · current` : "Current", items: ranked, prev: versions.at(-1) });
  for (let i = versions.length - 1; i >= 0; i--) {
    const v = versions[i];
    eds.push({ id: String(v.n), label: `Edition ${v.n} · ${v.closedAt.slice(0, 4)}`, prev: versions[i - 1], closedAt: v.closedAt,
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

  // Las notas que se ven no son las mías: en las franquicias pesan más las mejores temporadas
  $("about").innerHTML = `<b>About the scores:</b> for franchises, the numbers shown are <b>not a plain average of the scores I gave</b>.
    A plain average would let one weaker season drag down a franchise that was great everywhere else, while a single-season anime
    has no such risk. So each franchise's counted seasons (TV seasons, plus the odd movie or OVA I chose to count, like a final chapter, minus spin-offs I chose to leave out;
    if it has no TV season, all its entries count) are sorted from best to worst: the best weighs <i>n</i>, the next <i>n − 1</i>… and the weakest 1.
    A single anime keeps exactly my score, and a franchise where every season got the same score keeps that score too:
    there is no bonus for having more seasons. Open any entry to see my real scores.`;


  const cover = (g, sizes) => Hub.coverImg({ cover: g.cover, crop: g.crop }, sizes);
  const sub = g => g.count > 1 ? `${g.count} entries` : esc(g.members[0]?.type || "");
  const scoreTip = g => g.counted > 1 ? `Score ${fmt(g.score)} (best seasons weigh more) · my plain mean ${fmt(g.mean)} over ${g.counted} counted` : `My score: ${fmt(g.score)}`;
  const scoreHtml = g => `<span class="at-score" style="background:${colorFor(g.score)}" title="${scoreTip(g)}">${fmt(g.score)}</span>`;
  const membersHtml = g => `<ul class="at-members"><li class="at-real">My mean: <b>${fmt(g.mean)}</b> over ${g.counted} counted ${g.counted === 1 ? "entry" : "entries"} → score shown <b>${fmt(g.score)}</b></li>${g.members.map(e => `<li${e.counted === false ? ' class="off" title="Not counted in the franchise score"' : ""}>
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
  // Solo un detalle abierto a la vez (los del podio flotan y se solaparían). "toggle" no burbujea: se escucha en captura.
  document.addEventListener("toggle", e => {
    if (!e.target.open) return;
    for (const d of document.querySelectorAll("#podium details[open], #list details[open]")) if (d !== e.target) d.open = false;
  }, true);
  // Clic fuera o Escape cierran el detalle abierto del podio
  document.addEventListener("click", e => {
    for (const d of document.querySelectorAll("#podium details[open]")) if (!d.contains(e.target)) d.open = false;
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") document.querySelectorAll("#podium details[open], #list details[open]").forEach(d => d.open = false);
  });
  draw();
})();
