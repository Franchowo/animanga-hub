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
  const card = (g, i) => `<details class="pd pd-${i + 1}" data-key="${esc(g.key)}">
      <summary>
        <span class="pd-cover">${cover(g, i < 3 ? "220px" : "140px")}<span class="pd-rank">${i + 1}</span></span>
        <span class="pd-info"><b title="${esc(g.name)}">${esc(g.name)}</b>
          <span class="pd-meta">${scoreHtml(g)} ${sub(g)} ${AllTime.moveHtml(moves.get(g.key))}</span></span>
      </summary>${membersHtml(g)}</details>`;
  const top = ed.items.slice(0, 10);
  $("podium").innerHTML = `<div class="pd-top">${[1, 0, 2].filter(i => top[i]).map(i => card(top[i], i)).join("")}</div>
    <div class="pd-next">${top.slice(3).map((g, k) => card(g, k + 3)).join("")}</div>`;

  // Tramos del ranking: cabecera fija mientras recorres cada uno, número de puesto con su estilo y chips para saltar
  const TIERS = [
    { id: "top10", from: 1, to: 10, name: "Top 10", chip: "Top 10" },
    { id: "elite", from: 11, to: 25, name: "Elite", chip: "11–25", cls: "t25" },
    { id: "top50", from: 26, to: 50, name: "Top 50", chip: "26–50", cls: "t50" },
    { id: "top100", from: 51, to: 100, name: "Top 100", chip: "Top 100", cls: "t100" },
    { id: "top200", from: 101, to: 200, name: "Top 200", chip: "Top 200", cls: "t200" },
    { id: "rest", from: 201, to: Infinity, name: "The rest", chip: "201+", cls: "trest" }
  ];
  const tierOf = i => TIERS.find(t => i + 1 >= t.from && i + 1 <= t.to);
  const shown = TIERS.filter(t => t.from <= total);
  $("jump").innerHTML = total > 10 ? shown.map(t => `<a href="#tier-${t.id}" data-t="${t.id}">${t.chip}</a>`).join("") : "";
  const tierHead = t => `<li class="at-tier ${t.cls}" id="tier-${t.id}"><b>${t.name}</b><small>#${t.from}–${Math.min(t.to, total)}</small></li>`;

  const row = (g, i) => `<li class="at-row ${tierOf(i).cls || ""}" data-i="${i}" data-key="${esc(g.key)}"><details>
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
    let html = "", last = null;
    for (const [g, i] of list) {
      const t = tierOf(i);
      if (!searching && t !== last) { html += tierHead(t); last = t; }
      html += row(g, i);
    }
    $("list").innerHTML = html || `<li class="at-none">${searching ? "Nothing found." : ""}</li>`;
    $("jump").hidden = searching;
    sticky();
  }

  // Altura de las barras fijas (cambia si los chips ocupan dos líneas en el móvil)
  function sticky() {
    const top = document.querySelector(".topbar")?.offsetHeight || 0;
    document.documentElement.style.setProperty("--at-top", top + "px");
    document.documentElement.style.setProperty("--at-jump", ($("jump").hidden ? 0 : $("jump").offsetHeight) + "px");
    activeChip();
  }
  addEventListener("resize", sticky);
  // Chip del tramo que estás viendo
  function activeChip() {
    const line = ($("jump").getBoundingClientRect().bottom || 0) + 8;
    let cur = "top10";
    for (const h of document.querySelectorAll(".at-tier")) if (h.getBoundingClientRect().top <= line) cur = h.id.slice(5);
    if ($("podium").getBoundingClientRect().bottom > line + 40) cur = "top10";
    for (const a of $("jump").querySelectorAll("a")) {
      const on = a.dataset.t === cur, was = a.classList.contains("on");
      a.classList.toggle("on", on);
      // En el móvil los chips van en una fila deslizable: mantener visible el activo (sin mover la página)
      if (on && !was) { const j = $("jump"); j.scrollLeft = a.offsetLeft - (j.clientWidth - a.offsetWidth) / 2; }
    }
  }
  addEventListener("scroll", activeChip, { passive: true });
  $("jump").addEventListener("click", e => {
    const a = e.target.closest("a[data-t]"); if (!a) return;
    e.preventDefault();
    const bars = (document.querySelector(".topbar")?.offsetHeight || 0) + $("jump").offsetHeight;
    let y;
    if (a.dataset.t === "top10") y = $("podium").getBoundingClientRect().top + scrollY - bars - 6;
    else {
      // Una cabecera fija informa de su posición pegada, no de la real: se mide desde la primera fila del tramo
      const head = document.getElementById("tier-" + a.dataset.t), first = head.nextElementSibling;
      y = first.getBoundingClientRect().top + scrollY - head.offsetHeight - bars;
    }
    scrollTo({ top: y, behavior: "smooth" });
  });
  $("q").addEventListener("input", draw);

  // Últimos cambios: anime nuevos y franquicias con títulos nuevos (solo en la edición en curso)
  const log = !ed.closedAt ? (data.log || []).filter(it => groups.has(it.key)).slice(0, 5) : [];
  if (log.length) {
    const day = d => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const what = it => {
      if (it.t === "new") return `<span class="mv new">NEW!</span> <span>entered at <b>#${it.to}</b></span>`;
      const d = (it.from || it.to) - it.to;
      const mv = d > 0 ? `<span class="mv up">▲${d}</span>` : d < 0 ? `<span class="mv down">▼${-d}</span>` : '<span class="mv same">=</span>';
      const add = it.added?.length ? `+ ${esc(it.added[0])}${it.added.length > 1 ? ` and ${it.added.length - 1} more` : ""}` : "updated";
      return `${mv} <span>${d ? `#${it.from} → <b>#${it.to}</b>` : `stays at <b>#${it.to}</b>`}</span><small class="lg-add">${add}</small>`;
    };
    const sc = it => it.s0 != null && Math.abs(it.s0 - it.s) >= 0.005
      ? `<span class="lg-scores"><span class="lg-sc">${fmt(it.s0)} →</span>${scoreHtml({ score: it.s, mean: it.s, counted: 1 })}</span>` : scoreHtml({ score: it.s, mean: it.s, counted: 1 });
    $("log").hidden = false;
    $("log").innerHTML = `<h2 id="log-title">Latest changes</h2><ol class="lg-list">${log.map(it => `<li>
        <button type="button" class="lg-item" data-key="${esc(it.key)}" title="Show it in the ranking">
          <span class="at-cv">${cover(it, "48px")}</span>
          <span class="lg-main"><b>${esc(groups.get(it.key)?.name || it.name)}</b><span class="lg-what">${what(it)}</span></span>
          <span class="lg-side">${sc(it)}<small>${day(it.d)}</small></span>
        </button></li>`).join("")}</ol>`;
    $("log").addEventListener("click", e => {
      const b = e.target.closest(".lg-item"); if (!b) return;
      if ($("q").value) { $("q").value = ""; draw(); }
      const el = document.querySelector(`#podium [data-key="${CSS.escape(b.dataset.key)}"], #list [data-key="${CSS.escape(b.dataset.key)}"]`);
      if (!el) return;
      const bars = (document.querySelector(".topbar")?.offsetHeight || 0) + $("jump").offsetHeight;
      scrollTo({ top: el.getBoundingClientRect().top + scrollY - bars - 60, behavior: "smooth" });
      const d = el.matches("details") ? el : el.querySelector("details");
      if (d) d.open = true;
      el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    });
  }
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
