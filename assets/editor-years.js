(async function () {
  const $ = id => document.getElementById(id);
  const { esc } = Hub;
  const THIS_YEAR = new Date().getFullYear();
  // Solo el servidor local necesita pasar por /api/img; en la web basta la portada original
  const proxied = u => (EditorCloud.isLocal && u && /^https:\/\/cdn\.myanimelist\.net\//.test(u)) ? "/api/img/" + encodeURIComponent(u) : u;
  let profile, year, data, picks, dirty = false;

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) {
    $("offline").hidden = false;
    document.querySelectorAll("#publish, #dl-wide, #dl-tall, #freeze").forEach(b => b.disabled = true);
    return; // sin servidor no hay estadísticas en vivo
  }
  profile = await Hub.getJson("data/profile.json", {});
  const studios = await Hub.getJson("data/studios.json", {});   // logos de los estudios

  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  // ---------- años ----------
  const idx = await Hub.getJson("data/years/index.json", { years: [] });
  const years = [...new Set([THIS_YEAR, ...idx.years.filter(y => !y.static).map(y => y.year)])].sort((a, b) => b - a);
  $("year-select").innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join("");
  $("year-select").addEventListener("change", e => {
    if (dirty && !confirm("Discard unsaved changes?")) { e.target.value = year; return; }
    load(Number(e.target.value));
  });

  async function load(y) {
    year = y;
    $("status").textContent = "Loading…";
    const r = await fetch(`/api/year/${y}`).then(r => r.json());
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return; }
    data = r.data;
    picks = JSON.parse(JSON.stringify(data.picks || {}));
    if (!picks.top10?.length) picks.top10 = [...data.stats.top10];   // empieza ordenado por nota
    setDirty(false);
    renderAll();
  }

  // Aplica tus elecciones a las estadísticas sin volver a pedirlas (igual que year_stats.apply_picks)
  function applied() {
    const st = JSON.parse(JSON.stringify(data.stats));
    const byId = new Map(st.completed.map(c => [c.malId, c]));
    const order = picks.top10.filter(i => byId.has(i));
    for (const c of st.completed) { if (order.length >= 10) break; if (!order.includes(c.malId)) order.push(c.malId); }
    st.top10 = order.slice(0, 10);
    st.top10Items = st.top10.map(i => byId.get(i));
    for (const [name, s] of Object.entries(st.seasonals)) {
      const pick = picks.seasonals?.[name];
      s.featured = s.options.find(o => o.malId === pick) || s.options[0] || null;
    }
    return st;
  }
  const renderOpts = extra => ({
    profile, studios, avatar: picks.avatar || profile.avatar, yearsOnMal: picks.yearsOnMal ?? null, imgUrl: proxied, ...extra
  });

  function renderPreviews() {
    const st = applied();
    Wrapped.mount($("pv-wide"), Wrapped.render(st, renderOpts({ format: "wide" })));
    Wrapped.mount($("pv-tall"), Wrapped.render(st, renderOpts({ format: "tall" })));
  }

  function renderControls() {
    const st = data.stats;
    const byId = new Map(st.completed.map(c => [c.malId, c]));
    const frozen = !!data.frozen;
    $("year-status").innerHTML = frozen
      ? `<b>${year} is closed</b> and public. Its numbers are frozen; you can still change your Top 10, featured seasonals and avatar.`
      : `<b>${year} in progress</b> · ${st.total} anime completed in ${year} so far. Not public: it closes on 1 January ${year + 1}${year < THIS_YEAR ? " (or now, with the button below)" : ""}.`;
    $("freeze").hidden = frozen || year >= THIS_YEAR;

    // Top 10
    const list = picks.top10.filter(i => byId.has(i)).slice(0, 10);
    picks.top10 = list;
    $("top-list").innerHTML = list.map((id, i) => `<li data-i="${i}">
      <b>${i + 1}</b><span title="${esc(byId.get(id).title)}">${esc(byId.get(id).title)}</span>
      <button type="button" data-a="up" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
      <button type="button" data-a="down" ${i === list.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
      <button type="button" data-a="del" aria-label="Remove">✕</button>
    </li>`).join("");
    const rest = st.completed.filter(c => !list.includes(c.malId));
    $("top-add").innerHTML = `<option value="">${list.length >= 10 ? "Top 10 is full: remove one first" : "Choose an anime…"}</option>` +
      rest.map(c => `<option value="${c.malId}">${esc(c.title)} (${c.score || "–"})</option>`).join("");
    $("top-add").disabled = list.length >= 10;

    // Seasonals
    $("seas").innerHTML = Object.entries(st.seasonals).map(([name, s]) => `<label class="field">${name} · ${s.count} watched
      <select data-season="${name}" ${s.options.length ? "" : "disabled"}>
        ${s.options.length ? s.options.map(o => `<option value="${o.malId}" ${(picks.seasonals?.[name] ?? s.options[0].malId) === o.malId ? "selected" : ""}>${esc(o.title)} (${o.score || "–"})</option>`).join("") : "<option>Nothing yet</option>"}
      </select></label>`).join("");

    // Orden dentro de cada nota
    const rank = new Map((picks.tierOrder || []).map((id, i) => [id, i]));
    let rowsHtml = "";
    for (let s = 10; s >= 1; s--) {
      const list = st.completed.filter(c => c.score === s)
        .sort((a, b) => (rank.get(a.malId) ?? Infinity) - (rank.get(b.malId) ?? Infinity));
      if (!list.length) continue;
      rowsHtml += `<div class="te-row"><b style="background:${Hub.colorFor(s)}">${s}</b><div class="te-covers">${list.map(c =>
        `<span draggable="true" tabindex="0" data-id="${c.malId}" title="${esc(c.title)}" aria-label="${esc(c.title)}, score ${s}"><img src="${esc(c.cover)}" alt="" loading="lazy"></span>`).join("")}</div></div>`;
    }
    $("tier-ed").innerHTML = rowsHtml || '<p class="hint">No scored anime yet.</p>';

    $("years-on").value = picks.yearsOnMal ?? "";
    $("years-on").placeholder = profile.joined ? `Auto (${((new Date() - new Date(profile.joined)) / 31557600000).toFixed(1)})` : "";
  }
  function renderAll() { renderControls(); renderPreviews(); }
  const changed = () => { setDirty(true); renderAll(); };

  $("top-list").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const i = Number(b.closest("li").dataset.i), t = picks.top10;
    if (b.dataset.a === "up") [t[i - 1], t[i]] = [t[i], t[i - 1]];
    if (b.dataset.a === "down") [t[i + 1], t[i]] = [t[i], t[i + 1]];
    if (b.dataset.a === "del") t.splice(i, 1);
    changed();
  });
  $("top-add").addEventListener("change", e => {
    const id = Number(e.target.value); if (!id) return;
    picks.top10.push(id); changed();
  });
  // Arrastrar portadas dentro de su nota (no entre notas)
  const commitTierOrder = () => {
    picks.tierOrder = [...$("tier-ed").querySelectorAll(".te-covers span")].map(el => Number(el.dataset.id));
    setDirty(true);
  };
  let dragEl = null;
  $("tier-ed").addEventListener("dragstart", e => {
    dragEl = e.target.closest(".te-covers span"); if (!dragEl) return;
    dragEl.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragEl.dataset.id);
  });
  $("tier-ed").addEventListener("dragover", e => {
    if (!dragEl) return;
    const box = e.target.closest(".te-covers");
    if (box !== dragEl.parentElement) return;   // solo dentro de la misma nota
    e.preventDefault();
    const over = e.target.closest(".te-covers span");
    if (!over || over === dragEl) return;
    const r = over.getBoundingClientRect();
    box.insertBefore(dragEl, e.clientX > r.left + r.width / 2 ? over.nextSibling : over);
  });
  $("tier-ed").addEventListener("drop", e => e.preventDefault());
  $("tier-ed").addEventListener("dragend", () => {
    if (!dragEl) return;
    dragEl.classList.remove("dragging"); dragEl = null;
    commitTierOrder();
  });
  $("tier-ed").addEventListener("keydown", e => {
    const el = e.target.closest(".te-covers span");
    if (!el || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    if (e.key === "ArrowLeft" && el.previousElementSibling) el.parentElement.insertBefore(el, el.previousElementSibling);
    else if (e.key === "ArrowRight" && el.nextElementSibling) el.parentElement.insertBefore(el.nextElementSibling, el);
    else return;
    el.focus();
    commitTierOrder();
  });

  $("seas").addEventListener("change", e => {
    const s = e.target.dataset.season; if (!s) return;
    picks.seasonals = { ...(picks.seasonals || {}), [s]: Number(e.target.value) }; changed();
  });
  $("years-on").addEventListener("change", e => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v)) picks.yearsOnMal = v; else delete picks.yearsOnMal;
    changed();
  });
  $("avatar-file").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    $("status").textContent = "Uploading…";
    const r = await fetch(`/api/upload/years/avatar-${year}`, { method: "POST", headers: { "Content-Type": f.type }, body: f }).then(r => r.json());
    if (!r.ok) { alert(r.error); $("status").textContent = ""; return; }
    picks.avatar = r.path + "?v=" + Date.now(); changed();
  });
  $("avatar-reset").addEventListener("click", () => { delete picks.avatar; changed(); });

  // ---------- guardar, cerrar, publicar ----------
  async function save() {
    $("status").textContent = "Saving…";
    const r = await fetch(`/api/year/${year}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(picks) })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return false; }
    setDirty(false); $("status").textContent = "Saved ✓";
    return true;
  }
  $("save").addEventListener("click", save);

  $("freeze").addEventListener("click", async () => {
    if (!confirm(`Close ${year}? Its numbers will be frozen and the year becomes public after you publish.`)) return;
    if (dirty && !(await save())) return;
    const r = await fetch(`/api/year/${year}/freeze`, { method: "POST" }).then(r => r.json());
    if (!r.ok) { alert(r.error); return; }
    await load(year);
    $("status").textContent = `${year} closed ✓ · press Publish to put it online`;
  });

  $("publish").addEventListener("click", async () => {
    if (!confirm("Publish your saved changes to the public website?")) return;
    if (dirty && !(await save())) return;
    $("publish").disabled = true; $("status").textContent = "Publishing…";
    const r = await fetch("/api/publish", { method: "POST" }).then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    $("publish").disabled = false;
    if (!r.ok) { $("status").textContent = "Publish failed: " + r.error; alert("Publish failed:\n\n" + r.error); return; }
    $("status").textContent = r.message === "Published" ? "Published ✓ · live in 1–2 min" : r.message;
  });

  // ---------- exportar a PNG ----------
  let fontCSS = null;
  async function fontEmbedCSS() {
    if (fontCSS) return fontCSS;
    const href = document.querySelector('link[href*="fonts.googleapis.com/css2"]').href;
    let css = await fetch(href).then(r => r.text());
    const urls = [...new Set(css.match(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g) || [])];
    for (const u of urls) {
      const blob = await fetch(u).then(r => r.blob());
      const data = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      css = css.split(u).join(data);
    }
    return (fontCSS = css);
  }
  async function exportPng(format) {
    const btn = $(format === "wide" ? "dl-wide" : "dl-tall");
    btn.disabled = true; $("status").textContent = "Creating image…";
    try {
      const el = Wrapped.render(applied(), renderOpts({ format }));
      $("stage").innerHTML = ""; $("stage").append(el);
      await document.fonts.ready;
      await Promise.all([...el.querySelectorAll("img")].map(i => i.decode().catch(() => null)));
      const url = await htmlToImage.toPng(el, {
        width: el.offsetWidth, height: el.offsetHeight, pixelRatio: format === "tall" ? 2 : 1,
        fontEmbedCSS: await fontEmbedCSS(), cacheBust: false
      });
      const a = document.createElement("a");
      a.href = url; a.download = `franchowo-${year}-${format}.png`; a.click();
      // También se guarda en la web: el año publicado ofrecerá esta imagen para descargar
      const blob = await fetch(url).then(r => r.blob());
      const r = await fetch(`/api/upload/years/${year}-${format}`, { method: "POST", headers: { "Content-Type": "image/png" }, body: blob }).then(r => r.json());
      if (r.ok) { picks.images = { ...(picks.images || {}), [format]: r.path }; setDirty(true); }
      $("status").textContent = "Image downloaded ✓" + (r.ok ? " · save to keep it on the site" : "");
    } catch (err) {
      $("status").textContent = "Could not create the image: " + err.message;
    } finally {
      $("stage").innerHTML = ""; btn.disabled = false;
    }
  }
  $("dl-wide").addEventListener("click", () => exportPng("wide"));
  $("dl-tall").addEventListener("click", () => exportPng("tall"));

  load(years.includes(THIS_YEAR) ? THIS_YEAR : years[0]);
})();
