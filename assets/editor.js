(async function () {
  const $ = id => document.getElementById(id);
  const { esc } = Hub;
  // Anime o manga (?t=manga). ovFile es overrides.json entero; ov, la parte del tipo elegido
  // (los mismos objetos: editar ov edita ovFile, que es lo que se guarda).
  const K = Hub.K(), manga = K.kind === "manga";
  let mal, ovFile, ov, entries, year, current = null, dirty = false;
  const remerge = () => Hub.mergeKind(mal, ov, K.kind);
  Hub.kindSwitch($("kind"), "Anime or manga");
  $("f-year-label").textContent = manga ? "Year (publication)" : "Year (airing)";
  // AniList no tiene banners para manga: solo portada difuminada o tu propia imagen
  if (manga) { $("pick-head").style.display = "none"; $("banner-pick").style.display = "none"; }

  // ---------- carga ----------
  async function loadAll() {
    const [m, o] = await Promise.all([Hub.getJson("data/mal.json"), Hub.getJson("data/overrides.json", { years: {}, entries: {} })]);
    mal = m; ovFile = o;
    ovFile.years = ovFile.years || {}; ovFile.entries = ovFile.entries || {};
    ov = Hub.kindOverrides(ovFile, K.kind);
    entries = remerge();
  }
  await loadAll();

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) {
    $("offline").hidden = false;
    $("sync").disabled = true;
    $("publish").disabled = true;
  }

  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v || !serverOk;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  // ---------- años ----------
  function allYears() {
    return [...new Set(entries.map(e => e.year).filter(Boolean))].sort((a, b) => b - a);
  }
  function fillYears() {
    const ys = allYears();
    const want = Number(new URLSearchParams(location.search).get("y")) || year || ys[0];
    year = ys.includes(want) ? want : ys[0];
    $("year-select").innerHTML = ys.map(y => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("");
  }
  $("year-select").addEventListener("change", e => {
    year = Number(e.target.value);
    history.replaceState(null, "", Hub.withKind(`?y=${year}`));
    renderAll();
  });

  // ---------- overrides ----------
  function entryOv(id) { return ov.entries[id] || (ov.entries[id] = {}); }
  function cleanEntry(id) {
    const o = ov.entries[id];
    if (o && !Object.keys(o).length) delete ov.entries[id];
  }
  function setField(id, key, value) {
    const o = entryOv(id);
    if (value === undefined || value === null || value === "" || value === false) delete o[key];
    else o[key] = value;
    cleanEntry(id);
    entries = remerge();
    setDirty(true);
  }
  function yearOv() { return ov.years[year] || (ov.years[year] = {}); }

  // ---------- banner ----------
  const banners = manga ? {} : await Hub.loadBanners();   // los de AniList son por id de anime
  const yearList = () => entries.filter(e => e.year === year && !e.hidden);
  function cleanYear() {
    if (ov.years[year] && !Object.keys(ov.years[year]).length) delete ov.years[year];
  }
  function paintBanner() {
    const yo = ov.years[year] || {};
    const bn = Hub.yearBanner(yearList(), yo, banners);
    const b = $("banner");
    let img = b.querySelector("img");
    if (!img) { img = document.createElement("img"); img.alt = ""; b.prepend(img); }
    if (img.getAttribute("src") !== bn.src) img.src = bn.src || "";
    img.setAttribute("style", Hub.frameStyle(bn.x, bn.y, bn.zoom));
    b.classList.toggle("fallback", bn.kind === "cover");
    $("banner-src").textContent = {
      custom: "Using your own image.",
      anime: `Using the AniList banner of ${bn.anime?.title}.`,
      auto: `Automatic: AniList banner of ${bn.anime?.title} (your Top 3). Pick another below or upload your own.`,
      cover: `Automatic: blurred cover of your favourite${manga ? "" : " (no AniList banner available)"}.`
    }[bn.kind] + " Drag the image to reposition it.";
    $("banner-x").value = bn.x; $("banner-y").value = bn.y; $("banner-zoom").value = bn.zoom;
    return bn;
  }
  function renderBanner() {
    const yo = ov.years[year] || {};
    $("banner-year").textContent = year;
    $("banner-url").value = yo.banner && !yo.banner.startsWith("assets/") ? yo.banner : "";
    $("banner-url").placeholder = yo.banner?.startsWith("assets/") ? "Uploaded image" : "https://…";
    const bn = paintBanner();
    const opts = yearList().filter(e => banners[e.malId]).sort((a, b) => b.score - a.score || Hub.byTitle(a, b));
    $("pick-count").textContent = `· ${opts.length} with an AniList banner`;
    const auto = !yo.banner && !yo.bannerFrom;
    $("banner-pick").innerHTML = `<button type="button" class="auto" data-pick="auto" aria-pressed="${auto}">Automatic<br>(#1 of your Top 3)</button>` +
      opts.map(e => `<button type="button" data-pick="${e.malId}" aria-pressed="${!yo.banner && yo.bannerFrom === e.malId}" title="${Hub.esc(e.title)} · ${e.score || "–"}">
        <img src="${Hub.esc(banners[e.malId])}" alt="" loading="lazy"><span>${Hub.esc(e.title)}</span></button>`).join("");
  }
  // Encuadre: siempre editable, sea cual sea la imagen
  function setFrame(patch) {
    const yo = yearOv();
    if (patch.x != null) yo.bannerX = Math.round(Math.min(100, Math.max(0, patch.x)) * 10) / 10;
    if (patch.y != null) yo.bannerY = Math.round(Math.min(100, Math.max(0, patch.y)) * 10) / 10;
    if (patch.zoom != null) yo.bannerZoom = Number(patch.zoom);
    if (yo.bannerX === 50) delete yo.bannerX;
    const defY = Hub.yearBanner(yearList(), yo, banners).kind === "cover" ? 25 : 50;  // la portada empieza más arriba
    if (yo.bannerY === defY) delete yo.bannerY;
    if (yo.bannerZoom === 1) delete yo.bannerZoom;
    cleanYear(); setDirty(true); paintBanner();
  }
  $("banner-x").addEventListener("input", e => setFrame({ x: Number(e.target.value) }));
  $("banner-y").addEventListener("input", e => setFrame({ y: Number(e.target.value) }));
  $("banner-zoom").addEventListener("input", e => setFrame({ zoom: Number(e.target.value) }));
  $("banner-center").addEventListener("click", () => {
    const yo = yearOv(); delete yo.bannerX; delete yo.bannerY; delete yo.bannerZoom; cleanYear(); setDirty(true); paintBanner();
  });
  let bdrag = null;
  $("banner").addEventListener("pointerdown", ev => {
    const bn = Hub.yearBanner(yearList(), ov.years[year] || {}, banners);
    bdrag = { x: ev.clientX, y: ev.clientY, bx: bn.x, by: bn.y, z: bn.zoom };
    $("banner").setPointerCapture(ev.pointerId);
  });
  $("banner").addEventListener("pointermove", ev => {
    if (!bdrag) return;
    const r = $("banner").getBoundingClientRect();
    setFrame({ x: bdrag.bx - (ev.clientX - bdrag.x) / r.width * 100 / bdrag.z, y: bdrag.by - (ev.clientY - bdrag.y) / r.height * 100 / bdrag.z });
  });
  const endDrag = () => { bdrag = null; };
  $("banner").addEventListener("pointerup", endDrag);
  $("banner").addEventListener("pointercancel", endDrag);

  $("banner-pick").addEventListener("click", ev => {
    const b = ev.target.closest("[data-pick]"); if (!b) return;
    const yo = yearOv();
    delete yo.banner;
    if (b.dataset.pick === "auto") delete yo.bannerFrom; else yo.bannerFrom = Number(b.dataset.pick);
    delete yo.bannerX; delete yo.bannerY; delete yo.bannerZoom;
    cleanYear(); setDirty(true); renderBanner();
  });
  $("banner-url").addEventListener("change", e => {
    const v = e.target.value.trim();
    if (v) { yearOv().banner = v; delete yearOv().bannerFrom; } else delete yearOv().banner;
    cleanYear(); setDirty(true); renderBanner();
  });
  $("banner-reset").addEventListener("click", () => {
    const yo = yearOv();
    for (const k of ["banner", "bannerFrom", "bannerX", "bannerY", "bannerZoom"]) delete yo[k];
    cleanYear(); setDirty(true); renderBanner();
  });
  $("banner-file").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!serverOk) { alert("Open the editor through the local server to upload images."); return; }
    $("status").textContent = "Uploading…";
    const url = manga ? `/api/upload/banners/manga-${year}` : `/api/banner/${year}`;
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": f.type }, body: f }).then(r => r.json());
    e.target.value = "";
    if (!r.ok) { alert(r.error); setDirty(dirty); return; }
    const yo = yearOv();
    yo.banner = r.path + "?v=" + Date.now();
    for (const k of ["bannerFrom", "bannerX", "bannerY", "bannerZoom"]) delete yo[k];
    setDirty(true); renderBanner();
  });

  // ---------- Top 3 ----------
  function renderPodium() {
    const list = yearList().sort((a, b) => b.score - a.score || Hub.byTitle(a, b));
    const picks = (ov.years[year] || {}).podium || [];
    const auto = Hub.yearTop3(list, {});
    $("podium-picks").innerHTML = ["1st", "2nd", "3rd"].map((label, i) => `<label>${label}
      <select data-place="${i}">
        <option value="">By score (${Hub.esc(auto[i]?.title || "–")})</option>
        ${list.map(e => `<option value="${e.malId}" ${picks[i] === e.malId ? "selected" : ""}>${Hub.esc(e.title)} (${e.score || "–"})</option>`).join("")}
      </select></label>`).join("");
  }
  $("podium-picks").addEventListener("change", e => {
    const i = Number(e.target.dataset.place);
    const yo = yearOv();
    const p = [...(yo.podium || [null, null, null])];
    while (p.length < 3) p.push(null);
    const v = Number(e.target.value) || null;
    if (v) p.forEach((x, k) => { if (x === v && k !== i) p[k] = null; });  // un anime no puede repetirse
    p[i] = v;
    if (p.some(Boolean)) yo.podium = p; else delete yo.podium;
    cleanYear(); setDirty(true); renderPodium(); paintBanner();
  });

  // ---------- cuadrícula ----------
  function renderGrid() {
    const list = entries.filter(e => e.year === year).sort(Hub.byTitle);
    const hidden = list.filter(e => e.hidden).length;
    $("count").textContent = `${list.length - hidden} visible${hidden ? ` · ${hidden} hidden` : ""}`;
    $("grid").innerHTML = list.map(e => {
      const cls = [e.hidden && "is-hidden", ov.entries[e.malId] && "is-edited", current === e.malId && "is-selected"].filter(Boolean).join(" ");
      return Hub.cardHtml(e, { link: false, extraClass: cls });
    }).join("");
  }
  $("grid").addEventListener("click", e => {
    const b = e.target.closest("[data-id]");
    if (b) openDialog(Number(b.dataset.id));
  });
  function renderAll() { renderBanner(); renderPodium(); renderGrid(); $("view").href = Hub.withKind(`year.html?y=${year}`); }

  // ---------- diálogo de recorte ----------
  const dlg = $("dlg"), box = $("crop-box"), cimg = $("crop-img");
  const get = () => entries.find(e => e.malId === current);
  function paintCrop() { cimg.setAttribute("style", Hub.cropStyle(get().crop)); }

  function openDialog(id) {
    current = id;
    const e = get();
    $("dlg-title").textContent = e.malTitle;
    cimg.src = e.cover;
    $("crop-zoom").value = e.crop?.zoom ?? 1;
    $("f-title").value = ov.entries[id]?.title || "";
    $("f-title").placeholder = e.malTitle;
    $("f-year").value = e.year;
    $("f-cover").value = ov.entries[id]?.cover || "";
    $("f-hidden").checked = e.hidden;
    $("f-mal").href = Hub.malUrl(id, K.kind);
    paintCrop();
    renderGrid();
    dlg.showModal();
  }
  dlg.addEventListener("close", () => {
    const moved = get() && get().year !== year;
    current = null;
    if (moved) fillYears();
    renderAll();
  });

  function updateCrop(patch) {
    const c = { x: 50, y: 50, zoom: 1, ...(get().crop || {}), ...patch };
    c.x = Math.min(100, Math.max(0, Math.round(c.x * 10) / 10));
    c.y = Math.min(100, Math.max(0, Math.round(c.y * 10) / 10));
    const isDefault = c.x === 50 && c.y === 50 && Number(c.zoom) === 1;
    setField(current, "crop", isDefault ? null : c);
    paintCrop();
  }
  let drag = null;
  box.addEventListener("pointerdown", ev => {
    const c = get().crop || {};
    drag = { x: ev.clientX, y: ev.clientY, cx: c.x ?? 50, cy: c.y ?? 50 };
    box.setPointerCapture(ev.pointerId);
  });
  box.addEventListener("pointermove", ev => {
    if (!drag) return;
    const size = box.clientWidth;
    const z = Number(get().crop?.zoom ?? 1);
    // arrastrar a la derecha = ver más de la izquierda
    updateCrop({ x: drag.cx - (ev.clientX - drag.x) / size * 100 / z, y: drag.cy - (ev.clientY - drag.y) / size * 100 / z });
  });
  box.addEventListener("pointerup", () => { drag = null; });
  box.addEventListener("pointercancel", () => { drag = null; });
  $("crop-zoom").addEventListener("input", e => updateCrop({ zoom: Number(e.target.value) }));

  $("f-title").addEventListener("change", e => setField(current, "title", e.target.value.trim()));
  $("f-year").addEventListener("change", e => {
    const y = Number(e.target.value);
    setField(current, "year", y && y !== get().malYear ? y : null);
  });
  $("f-cover").addEventListener("change", e => {
    setField(current, "cover", e.target.value.trim());
    cimg.src = get().cover;
  });
  $("f-hidden").addEventListener("change", e => setField(current, "hidden", e.target.checked));
  $("dlg-reset").addEventListener("click", () => {
    delete ov.entries[current];
    entries = remerge();
    setDirty(true);
    openDialog(current);
  });

  // ---------- guardar / sincronizar ----------
  async function save() {
    $("status").textContent = "Saving…";
    const r = await fetch("/api/overrides", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ovFile) })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return false; }
    setDirty(false);
    $("status").textContent = "Saved ✓";
    return true;
  }
  $("save").addEventListener("click", save);

  // Publicar: guarda si hace falta y sube los cambios a GitHub
  $("publish").addEventListener("click", async () => {
    if (!confirm("Publish your saved changes to the public website?")) return;
    if (dirty && !(await save())) return;
    $("publish").disabled = true;
    $("status").textContent = "Publishing…";
    const r = await fetch("/api/publish", { method: "POST" }).then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    $("publish").disabled = false;
    if (!r.ok) { $("status").textContent = "Publish failed: " + r.error; alert("Publish failed:\n\n" + r.error); return; }
    $("status").textContent = r.message === "Published"
      ? "Published ✓ · live in 1–2 min"
      : r.message;
  });
  $("sync").addEventListener("click", async () => {
    if (dirty && !confirm("You have unsaved changes. They will be kept, but remember to save afterwards. Sync now?")) return;
    $("sync").disabled = true;
    $("status").textContent = "Syncing with MyAnimeList…";
    const r = await fetch("/api/sync", { method: "POST" }).then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    $("sync").disabled = false;
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return; }
    mal = await Hub.getJson("data/mal.json");
    entries = remerge();
    fillYears(); renderAll();
    $("status").textContent = `Synced: ${mal.entries.length} anime · ${(mal.mangaEntries || []).length} manga` + (dirty ? " · unsaved changes" : "");
  });

  fillYears();
  renderAll();
})();
