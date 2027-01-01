(async function () {
  const $ = id => document.getElementById(id);
  const { esc, colorFor } = Hub;
  let entries, relations, data, groups, ranked = [], unranked = [], moves = new Map(), updates = [], dirty = false;

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) {
    $("offline").hidden = false;
    document.querySelectorAll("#publish, #close-ed, #place-all").forEach(b => b.disabled = true);
  }

  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v || !serverOk;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  ({ entries, relations, data } = await AllTime.load());
  data.include = data.include || {};
  data.exclude = data.exclude || {};
  data.log = data.log || [];
  delete data.k;   // ya no se usa: la nota es la media ponderada hacia las mejores temporadas
  const firstSeen = !data.seen;
  data.seen = data.seen || {};
  const byId = new Map(entries.map(e => [e.malId, e]));

  // ---------- cálculo ----------
  function rebuild() {
    const b = AllTime.build(entries, relations, data);
    groups = b.groups;
    data.known = b.known;
    ({ ranked, unranked } = AllTime.rank(groups, data.order));
    data.order = ranked.map(g => g.key);
    moves = AllTime.movement(ranked, data.versions.at(-1));
    trackUpdates();
    // Los cambios apuntados en esta sesión siguen su puesto hasta que guardas (por si lo recolocas después)
    for (const it of sessionLog) { const p = data.order.indexOf(it.key); if (p >= 0) it.to = p + 1; }
  }
  const changed = () => { setDirty(true); rebuild(); render(); };

  // ---------- últimos cambios (se muestran en la web) ----------
  // data.log: [{d, t: "new"|"franchise", key, name, cover, crop, to, from?, added?: [títulos], s, s0?}], el más reciente primero
  const sessionLog = [];
  const LOG_MAX = 30;
  function logChange(g, extra) {
    const it = { d: new Date().toISOString().slice(0, 10), key: g.key, name: g.name, cover: g.cover, crop: g.crop || undefined,
      s: Math.round(g.score * 100) / 100, ...extra };
    // Un mismo anime solo aparece una vez por sesión: el último cambio sustituye al anterior
    const old = sessionLog.findIndex(x => x.key === g.key);
    if (old >= 0) { data.log.splice(data.log.indexOf(sessionLog[old]), 1); sessionLog.splice(old, 1); }
    data.log.unshift(it); sessionLog.push(it);
    data.log.length = Math.min(data.log.length, LOG_MAX);
  }
  function logUpdate(u, to) {
    logChange(u.g, { t: "franchise", from: u.pos, to, s0: u.old.s, added: u.added.map(e => e.title) });
  }

  // ---------- cambios en franquicias ya colocadas ----------
  // data.seen guarda cada franquicia tal y como la revisaste: {clave: {m: {malId: nota}, s: nota ponderada}}.
  // Si entra un anime nuevo, cambia una nota o sale una entry, aparece en "Franchise updates" hasta que la revisas.
  const sig = g => ({ m: Object.fromEntries(g.members.map(e => [e.malId, e.score])), s: Math.round(g.score * 100) / 100 });
  let baselined = false;
  function trackUpdates() {
    for (const k of Object.keys(data.seen)) if (!groups.has(k)) delete data.seen[k];
    updates = [];
    for (const g of ranked) {
      const old = data.seen[g.key];
      if (!old) { data.seen[g.key] = sig(g); baselined = true; continue; }   // recién colocada: punto de partida
      const added = g.members.filter(e => !(e.malId in old.m));
      const removed = Object.keys(old.m).map(Number).filter(id => !g.members.some(e => e.malId === id));
      const rescored = g.members.filter(e => e.malId in old.m && old.m[e.malId] !== e.score);
      if (!added.length && !removed.length && !rescored.length) continue;
      const others = ranked.filter(r => r !== g);
      updates.push({ g, old, added, removed, rescored, pos: ranked.indexOf(g) + 1, suggest: AllTime.suggest(others, g) + 1 });
    }
  }
  function accept(...keys) { for (const k of keys) if (groups.has(k)) data.seen[k] = sig(groups.get(k)); }
  // Cambios hechos por ti en la ventana de una franquicia: no hace falta avisar de ellos
  function changedBy(...keys) { setDirty(true); rebuild(); accept(...keys); trackUpdates(); render(); }

  // ---------- regla: el ranking va de mayor a menor nota ponderada ----------
  // Un anime no puede quedar por encima de otro con más nota ni por debajo de otro con menos.
  // Se compara la nota tal y como se ve (2 decimales): con la misma nota, el orden es libre.
  const pts = key => Math.round(groups.get(key).score * 100);
  // Puestos (desde 1) en los que puede ir `key` sin romper el orden, colocado entre `others`
  function allowedRange(others, key) {
    const s = pts(key);
    let lo = 0, hi = others.length;
    while (lo < others.length && pts(others[lo]) > s) lo++;
    hi = lo;
    while (hi < others.length && pts(others[hi]) >= s) hi++;
    return [lo + 1, hi + 1];
  }
  // null si `key` está bien colocado en `order`; si no, el aviso que se muestra
  function orderError(order, key) {
    const i = order.indexOf(key), others = order.filter(k => k !== key);
    const [lo, hi] = allowedRange(others, key);
    if (i + 1 >= lo && i + 1 <= hi) return null;
    const g = groups.get(key), name = k => `"${groups.get(k).name}" (${fmt(groups.get(k).score)})`;
    const why = i + 1 < lo ? `It would be above ${name(others[i])}, which has a higher score.`
      : `It would be below ${name(others[i - 1])}, which has a lower score.`;
    const where = lo === hi ? `#${lo}` : `#${lo}–#${hi}`;
    return `"${g.name}" (${fmt(g.score)}) can't go to #${i + 1}.\n\n${why}\n\nWith its score it can only go at ${where}.`;
  }

  function moveTo(key, i) {
    const o = data.order.filter(k => k !== key);
    o.splice(Math.max(0, Math.min(i, o.length)), 0, key);
    const err = orderError(o, key);
    if (err) { alert(err); render(); return false; }
    data.order = o;
    changed();
    return true;
  }

  // ---------- pintar ----------
  const fmt = n => Number(n) >= 9.995 ? "10" : Number(n).toFixed(2);   // 10 es la nota máxima: sin decimales
  // Nota ponderada (la que se publica) y, al lado, tu media real
  const scoreTag = g => `<span class="real" title="My real mean over ${g.counted} counted">${fmt(g.mean)}</span><span class="at-score" style="background:${colorFor(g.score)}" title="Score shown on the website (best seasons weigh more)">${fmt(g.score)}</span>`;
  const img = g => `<span class="cv"><img src="${esc(g.cover)}" alt="" loading="lazy" style="${Hub.cropStyle(g.crop)}"></span>`;
  const sub = g => g.count > 1 ? `${g.count} entries` : esc(g.members[0].type || "");

  function renderUpdates() {
    $("upd-panel").hidden = !updates.length;
    $("upd-count").textContent = updates.length;
    $("upd").innerHTML = updates.map(u => {
      const g = u.g, d = g.score - u.old.s;
      const arrow = Math.abs(d) < 0.005 ? '<span class="mv same">score =</span>' : d > 0 ? `<span class="mv up">▲ ${fmt(d)}</span>` : `<span class="mv down">▼ ${fmt(-d)}</span>`;
      const line = (sign, e, extra = "") => `<li>${sign} ${esc(e.title)} <small>${esc(e.type || "")} · ${e.score}${extra}${e.counted ? "" : " · not counted"}</small></li>`;
      return `<li data-key="${esc(g.key)}">
        <div class="upd-head">${img(g)}<span class="nm"><b title="${esc(g.name)}">${esc(g.name)}</b><small>#${u.pos} · ${fmt(u.old.s)} → ${fmt(g.score)}</small></span>${arrow}</div>
        <ul class="upd-what">${u.added.map(e => line("＋", e)).join("")}${u.rescored.map(e => line("✎", e, ` (was ${u.old.m[e.malId]})`)).join("")}${u.removed.map(id => `<li>− ${esc(byId.get(id)?.title || "MAL #" + id)} <small>left the franchise</small></li>`).join("")}</ul>
        <div class="btns" style="margin-top:6px">
          ${u.suggest !== u.pos ? `<button type="button" class="btn" data-a="move" data-pos="${u.suggest}">Move to #${u.suggest}</button>` : ""}
          ${orderError(data.order, g.key) ? `<span class="hint">Its new score doesn't fit at #${u.pos}</span>` : `<button type="button" class="btn" data-a="keep">Keep at #${u.pos}</button>`}
          <button type="button" class="btn" data-a="edit" aria-label="Edit ${esc(g.name)}">✎</button>
        </div></li>`;
    }).join("");
  }

  // Dónde empieza cada tramo de la web pública (índice 0 de la primera fila del tramo)
  const CUTS = { 10: "Podium ends · Elite #11–25", 25: "Top 50 · #26–50", 50: "Top 100 · #51–100", 100: "Top 200 · #101–200", 200: "The rest · #201+" };

  function render() {
    renderUpdates();
    const last = data.versions.at(-1);
    const n = data.versions.length + 1;
    $("ed-status").innerHTML = last
      ? `<b>Edition ${n} in progress</b> since ${esc(last.closedAt)}. Compared with edition ${last.n}: NEW!, ▲ ▼ and =.`
      : `<b>Edition 1 in progress</b>. Build your first ranking, then close it: it becomes the history the next editions compare against.`;
    $("close-ed").textContent = `Close edition ${n} and save it to history`;
    $("close-ed").disabled = !serverOk || !ranked.length;
    $("vers").innerHTML = data.versions.slice().reverse().map(v =>
      `<li>Edition ${v.n} · closed ${esc(v.closedAt)} · ${v.items.length} ranked</li>`).join("");

    $("q-count").textContent = unranked.length;
    $("place-all").disabled = !serverOk || !unranked.length;
    $("queue").innerHTML = unranked.length ? unranked.map(g => {
      const s = AllTime.suggest(ranked, g) + 1;
      return `<li data-key="${esc(g.key)}">${img(g)}<span class="nm" title="${esc(g.name)}">${esc(g.name)}<br><small>${sub(g)}</small></span>
        ${scoreTag(g)}<button type="button" class="btn" data-a="place" data-pos="${s}" title="Place at #${s}" aria-label="Place ${esc(g.name)} at #${s}">→ #${s}</button>
        <button type="button" class="btn" data-a="edit" aria-label="Edit ${esc(g.name)}">✎</button></li>`;
    }).join("") : '<li style="background:#effaf1;border-color:#cfe9d4">Everything is ranked ✓</li>';

    $("rk-count").textContent = `${ranked.length} ranked`;
    $("list").innerHTML = ranked.length ? ranked.map((g, i) => `${CUTS[i] ? `<li class="rk-cut">${CUTS[i]}</li>` : ""}
      <li class="rk-row${i < 10 ? " top10" : ""}${updates.some(u => u.g === g) ? " upd" : ""}" data-key="${esc(g.key)}">
        <span class="grip" title="Drag">⠿</span>
        <input class="pos" type="number" min="1" max="${ranked.length}" value="${i + 1}" aria-label="Position of ${esc(g.name)}">
        ${img(g)}
        <span class="nm"><b title="${esc(g.name)}">${esc(g.name)}</b><small>${sub(g)}</small></span>
        <span class="mv-wrap">${AllTime.moveHtml(moves.get(g.key))}</span>
        ${scoreTag(g)}
        <button type="button" data-a="up" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
        <button type="button" data-a="down" ${i === ranked.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
        <button type="button" data-a="edit" aria-label="Edit ${esc(g.name)}">✎</button>
      </li>`).join("") : '<li class="empty-note">Nothing ranked yet. Use <b>Place all at the suggested spot</b> to start from the scores shown, then reorder.</li>';
    filter();
  }

  function filter() {
    const q = $("q").value;
    let shown = 0;
    for (const li of $("list").querySelectorAll(".rk-row")) {
      const g = groups.get(li.dataset.key);
      const ok = !q || Hub.matches({ title: g.name, malTitle: g.members.map(e => e.title).join(" "), titleEn: g.members.map(e => e.titleEn || "").join(" ") }, q);
      li.hidden = !ok; if (ok) shown++;
    }
    for (const cut of $("list").querySelectorAll(".rk-cut")) cut.hidden = !!q;
    $("rk-count").textContent = q ? `${shown} of ${ranked.length}` : `${ranked.length} ranked`;
  }
  $("q").addEventListener("input", filter);

  // ---------- exportar el top 200 a CSV (privado: solo con el editor abierto en tu ordenador) ----------
  // En la web pública no hay servidor del editor, así que el botón no llega a aparecer.
  $("csv").hidden = !serverOk;
  // Separado por ";" para que Excel en español lo abra en columnas; con BOM para que respete tildes y japonés.
  $("csv").addEventListener("click", () => {
    const cell = v => /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    // Cambio respecto a la última edición cerrada, igual que las flechas del ranking (vacío si aún no hay ninguna)
    const change = m => !m ? "" : m.type === "new" ? "NEW" : m.type === "up" ? `▲${m.n}` : m.type === "down" ? `▼${m.n}` : "=";
    // Puesto en la última edición cerrada (vacío si es nuevo o si aún no hay ninguna)
    const prev = (m, pos) => !m || m.type === "new" ? "" : m.type === "up" ? pos + m.n : m.type === "down" ? pos - m.n : pos;
    const lines = ["Position;Title;Previous position;Change", ...ranked.slice(0, 200).map((g, i) => {
      const m = moves.get(g.key);
      return `${i + 1};${cell(g.name)};${prev(m, i + 1)};${change(m)}`;
    })];
    const blob = new Blob(["\ufeff" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `all-time-top-200-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $("upd").addEventListener("click", e => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const key = b.closest("li[data-key]").dataset.key;
    if (b.dataset.a === "edit") return openGroup(key);
    const u = updates.find(x => x.g.key === key);
    if (b.dataset.a === "move") {
      const o = data.order.filter(k => k !== key); o.splice(Number(b.dataset.pos) - 1, 0, key);
      const err = orderError(o, key); if (err) return alert(err);
    } else { const err = orderError(data.order, key); if (err) return alert(err); }
    accept(key);
    if (u) logUpdate(u, b.dataset.a === "move" ? Number(b.dataset.pos) : u.pos);
    if (b.dataset.a === "move") moveTo(key, Number(b.dataset.pos) - 1); else changed();
  });
  $("upd-all").addEventListener("click", () => {
    const bad = updates.filter(u => orderError(data.order, u.g.key));
    if (bad.length) return alert("These no longer fit where they are with their new score. Move them first:\n\n"
      + bad.map(u => `#${u.pos} ${u.g.name} (${fmt(u.g.score)})`).join("\n"));
    for (const u of updates) logUpdate(u, u.pos);
    accept(...updates.map(u => u.g.key)); changed();
  });

  // ---------- acciones de la lista ----------
  $("list").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const key = b.closest("li").dataset.key, i = data.order.indexOf(key);
    if (b.dataset.a === "up") moveTo(key, i - 1);
    if (b.dataset.a === "down") moveTo(key, i + 1);
    if (b.dataset.a === "edit") openGroup(key);
  });
  $("list").addEventListener("change", e => {
    if (!e.target.matches("input.pos")) return;
    const n = parseInt(e.target.value, 10);
    if (Number.isFinite(n)) moveTo(e.target.closest("li").dataset.key, n - 1);
  });
  $("list").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input.pos")) e.target.blur(); });

  // Arrastrar: mantén pulsado el asa ⠿, la portada o el nombre y desliza. La fila va pegada al puntero,
  // la página se desplaza sola cerca de los bordes (más rápido cuanto más cerca) y la rueda también funciona.
  let drag = null;
  const EDGE = 90, MAX_SPEED = 28;
  $("list").addEventListener("pointerdown", e => {
    const row = e.target.closest(".rk-row");
    if (!row || e.button !== 0 || $("q").value) return;
    if (!e.target.closest(e.pointerType === "touch" ? ".grip" : ".grip, .cv, .nm") || e.target.closest("button, input")) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    const ph = document.createElement("li");
    ph.className = "rk-ph"; ph.style.height = r.height + "px";
    row.after(ph);
    row.classList.add("lifted");
    Object.assign(row.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", zIndex: 50 });
    const tag = document.createElement("span"); tag.className = "drag-pos"; row.append(tag);
    drag = { row, ph, tag, dy: e.clientY - r.top, y: e.clientY, id: e.pointerId, timer: 0 };
    row.setPointerCapture(e.pointerId);
    place();
    drag.timer = setInterval(autoScroll, 16);
  });
  function place() {
    const { row, ph, tag, y, dy } = drag;
    row.style.top = (y - dy) + "px";
    // El hueco va antes de la primera fila cuya mitad queda por debajo del puntero
    const rows = [...$("list").querySelectorAll(".rk-row:not(.lifted)")];
    const next = rows.find(li => { const b = li.getBoundingClientRect(); return y < b.top + b.height / 2; });
    if (next) { if (ph.nextElementSibling !== next) $("list").insertBefore(ph, next); }
    else if (ph !== $("list").lastElementChild) $("list").append(ph);
    const pos = [...$("list").querySelectorAll(".rk-row:not(.lifted), .rk-ph")].indexOf(ph) + 1;
    tag.textContent = "#" + pos;
  }
  function autoScroll() {
    if (!drag) return;
    const y = drag.y, h = innerHeight;
    let v = 0;
    if (y < EDGE) v = -MAX_SPEED * Math.min(1, (EDGE - y) / EDGE);
    else if (y > h - EDGE) v = MAX_SPEED * Math.min(1, (y - (h - EDGE)) / EDGE);
    if (v) { scrollBy({ top: v, behavior: "instant" }); place(); }
  }
  $("list").addEventListener("pointermove", e => { if (drag && e.pointerId === drag.id) { drag.y = e.clientY; place(); } });
  addEventListener("scroll", () => { if (drag) place(); }, { passive: true });
  function endDrag(commit) {
    if (!drag) return;
    const { row, ph, tag, timer } = drag;
    clearInterval(timer);
    tag.remove(); row.classList.remove("lifted"); row.removeAttribute("style");
    const key = row.dataset.key, before = [...$("list").querySelectorAll(".rk-row:not(.lifted), .rk-ph")].indexOf(ph);
    ph.remove();
    drag = null;
    if (commit && before !== data.order.indexOf(key)) moveTo(key, before);
  }
  $("list").addEventListener("pointerup", e => { if (drag && e.pointerId === drag.id) endDrag(true); });
  $("list").addEventListener("pointercancel", () => endDrag(false));
  addEventListener("keydown", e => { if (e.key === "Escape" && drag) endDrag(false); });

  // ---------- pendientes ----------
  $("queue").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const key = b.closest("li").dataset.key;
    if (b.dataset.a === "place") {
      if (ranked.length) logChange(groups.get(key), { t: "new", to: Number(b.dataset.pos) });   // no al montar el ranking desde cero
      moveTo(key, Number(b.dataset.pos) - 1);
    }
    if (b.dataset.a === "edit") openGroup(key);
  });
  $("place-all").addEventListener("click", () => {
    const list = ranked.slice(), fresh = ranked.length > 0;
    for (const g of unranked) list.splice(AllTime.suggest(list, g), 0, g);   // unranked ya va de mayor a menor media
    if (fresh) for (const g of unranked) logChange(g, { t: "new", to: list.indexOf(g) + 1 });
    data.order = list.map(g => g.key);
    changed();
  });

  // ---------- editar una franquicia ----------
  let cur = null;
  function openGroup(key) {
    cur = key;
    const g = groups.get(key);
    const pos = data.order.indexOf(key);
    $("gd-title").textContent = (pos >= 0 ? `#${pos + 1} · ` : "Not ranked · ") + g.name;
    $("gd-name").value = data.groups[key]?.name || "";
    $("gd-name").placeholder = g.autoName;
    $("gd-cover").innerHTML = g.members.map(e => `<option value="${e.malId}" ${e.malId === g.coverId ? "selected" : ""}>${esc(e.title)}</option>`).join("");
    $("gd-members").innerHTML = g.members.map(e => {
      const split = data.pins[e.malId];
      const btn = split ? `<button type="button" class="btn" data-unsplit="${e.malId}">Undo split</button>`
        : g.count > 1 ? `<button type="button" class="btn" data-split="${e.malId}" title="Make it its own entry in the ranking">Split off</button>` : "";
      // Excepción: una película, OVA, special… que sí cuenta para la nota (solo en franquicias con TV)
      // Contar / no contar cualquier entry en la nota de la franquicia (no se puede quitar la última que cuenta)
      const last = e.counted && g.members.filter(m => m.counted).length === 1;
      const cnt = g.count < 2 || last ? ""
        : e.counted ? `<button type="button" class="btn" data-toggle="${e.malId}" title="Leave it out of the franchise score">− Don't count</button>`
        : `<button type="button" class="btn" data-toggle="${e.malId}" title="Count it in the franchise score">+ Count it</button>`;
      return `<li${e.counted ? "" : ' class="off"'}><span class="sc" style="background:${e.counted ? colorFor(e.score) : "#b9b4b6"}">${e.score}</span>
        <span><a href="${Hub.malUrl(e.malId)}" target="_blank" rel="noopener">${esc(e.title)}</a> <small class="hint">${e.exception ? (e.counted ? "counted (your exception) · " : "left out by you · ") : e.counted ? "" : "not counted · "}${esc(e.type || "")} ${e.year || ""}</small></span>${cnt}${btn}</li>`;
    }).join("");
    const merged = Object.keys(data.merges).filter(k => data.merges[k] === key);
    $("gd-merged").innerHTML = merged.length ? `<p class="hint">Merged into this one: ${merged.map(k =>
      `<button type="button" class="btn" data-unmerge="${esc(k)}">Undo merge of ${esc(k)}</button>`).join(" ")}</p>` : "";
    const opts = new Map();
    ranked.concat(unranked).forEach(o => { if (o.key !== key) opts.set(`${o.name} (${o.key})`, o.key); });
    $("gd-groups").innerHTML = [...opts.keys()].map(l => `<option value="${esc(l)}">`).join("");
    $("gd-merge").value = "";
    $("gd").dataset.opts = JSON.stringify([...opts]);
    if (!$("gd").open) $("gd").showModal();
  }
  function custom(key) { return (data.groups[key] = data.groups[key] || {}); }
  function cleanCustom(key) { const c = data.groups[key]; if (c && !c.name && !c.cover) delete data.groups[key]; }

  $("gd-name").addEventListener("change", e => {
    const c = custom(cur); c.name = e.target.value.trim() || undefined; if (!c.name) delete c.name;
    cleanCustom(cur); changed(); openGroup(cur);
  });
  $("gd-cover").addEventListener("change", e => {
    const g = groups.get(cur), id = Number(e.target.value), c = custom(cur);
    if (id === (g.members.find(m => m.type === "TV") || g.members[0]).malId) delete c.cover; else c.cover = id;
    cleanCustom(cur); changed(); openGroup(cur);
  });
  $("gd-members").addEventListener("click", e => {
    const s = e.target.dataset.split, u = e.target.dataset.unsplit;
    const t = e.target.dataset.toggle;
    if (t) {
      const m = groups.get(cur).members.find(x => x.malId === Number(t));
      // Si estaba cambiada a mano, se vuelve a lo normal; si no, se crea la excepción contraria
      if (data.include[t]) delete data.include[t];
      else if (data.exclude[t]) delete data.exclude[t];
      else if (m.counted) data.exclude[t] = true;
      else data.include[t] = true;
      changedBy(cur); openGroup(cur); return;
    }
    if (s) { data.pins[s] = "s" + s; changedBy(cur); openGroup(cur); }
    if (u) { delete data.pins[u]; changedBy(cur); groups.has(cur) ? openGroup(cur) : $("gd").close(); }
  });
  $("gd-merged").addEventListener("click", e => {
    const k = e.target.dataset.unmerge; if (!k) return;
    delete data.merges[k];
    const i = data.order.indexOf(cur);
    if (i >= 0) data.order.splice(i + 1, 0, k);   // vuelve justo debajo
    changedBy(cur, k); openGroup(cur);
  });
  $("gd-merge-go").addEventListener("click", () => {
    const opts = new Map(JSON.parse($("gd").dataset.opts || "[]"));
    const dst = opts.get($("gd-merge").value);
    if (!dst) { alert("Choose a franchise from the list."); return; }
    const from = groups.get(cur).name, to = groups.get(dst).name;
    if (!confirm(`Merge "${from}" into "${to}"? It keeps the position of "${to}".`)) return;
    data.merges[cur] = dst;
    for (const k of Object.keys(data.merges)) if (data.merges[k] === cur) data.merges[k] = dst;
    changedBy(dst); openGroup(dst);
  });


  // ---------- edición, guardar, publicar ----------
  $("close-ed").addEventListener("click", async () => {
    const n = data.versions.length + 1;
    let msg = `Close edition ${n} with ${ranked.length} ranked? It is saved as history and edition ${n + 1} starts, comparing against it.`;
    if (unranked.length) msg += `\n\n${unranked.length} not ranked yet will be left out of edition ${n}.`;
    if (!confirm(msg)) return;
    data.versions.push({ n, closedAt: new Date().toISOString().slice(0, 10), items: AllTime.snapshot(ranked) });
    changed();
    if (await save()) $("status").textContent = `Edition ${n} saved to history ✓ · press Publish to put it online`;
  });

  async function save() {
    $("status").textContent = "Saving…";
    const body = { ...data };
    const r = await fetch("/api/alltime", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return false; }
    setDirty(false); $("status").textContent = "Saved ✓";
    return true;
  }
  $("save").addEventListener("click", save);

  $("publish").addEventListener("click", async () => {
    if (!confirm("Publish your saved changes to the public website?")) return;
    if (dirty && !(await save())) return;
    $("publish").disabled = true; $("status").textContent = "Publishing…";
    const r = await fetch("/api/publish", { method: "POST" }).then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    $("publish").disabled = false;
    if (!r.ok) { $("status").textContent = "Publish failed: " + r.error; alert("Publish failed:\n\n" + r.error); return; }
    $("status").textContent = r.message === "Published" ? "Published ✓ · live in 1–2 min" : r.message;
  });

  rebuild();
  render();
  // Primera vez (o franquicias recién colocadas): se guarda el punto de partida para poder avisar de cambios
  if (baselined && serverOk) { setDirty(true); if (firstSeen) $("status").textContent = "Franchise tracking started · save to keep it"; }
})();
