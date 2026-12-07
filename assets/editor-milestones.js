(async function () {
  const $ = id => document.getElementById(id);
  const { esc, msColor } = Hub;
  // Anime o manga (?t=manga): los hitos de manga van en milestones.json → "manga"
  const K = Hub.K(), manga = K.kind === "manga", N = K.noun;
  Hub.kindSwitch($("kind"), "Anime or manga milestones");
  $("view").href = Hub.withKind("milestones.html");
  document.querySelectorAll(".noun").forEach(el => { el.textContent = N; });
  const [mal, msFile] = await Promise.all([
    Hub.getJson("data/mal.json"),
    Hub.getJson("data/milestones.json", { banner: null, milestones: [] })
  ]);
  const ms = manga ? (msFile.manga = { banner: null, milestones: [], ...msFile.manga }) : msFile;
  const entries = manga ? mal.mangaEntries || [] : mal.entries;
  const banners = manga ? {} : await Hub.loadBanners();   // los banners de AniList son por id de anime
  const fileName = name => manga ? `manga-${name}` : name;
  const byId = new Map(entries.map(e => [e.malId, e]));
  const byTitle = new Map(entries.map(e => [e.title.toLowerCase(), e]));
  let dirty = false;

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) { $("offline").hidden = false; $("publish").disabled = true; }
  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v || !serverOk;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  $("anime-list").innerHTML = [...entries].sort(Hub.byTitle).map(e => `<option value="${esc(e.title)}">`).join("");

  async function upload(kind, name, file) {
    if (!serverOk) { alert("Open the editor through the local server to upload images."); return null; }
    $("status").textContent = "Uploading…";
    const r = await fetch(`/api/upload/${kind}/${name}`, { method: "POST", headers: { "Content-Type": file.type }, body: file })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { alert(r.error); $("status").textContent = dirty ? "Unsaved changes" : ""; return null; }
    return r.path + "?v=" + Date.now();
  }

  // ---------- cabecera ----------
  $("banner-url").value = ms.banner && !ms.banner.startsWith("assets/") ? ms.banner : "";
  if (ms.banner?.startsWith("assets/")) $("banner-url").placeholder = "Uploaded: " + ms.banner;
  $("banner-y").value = ms.bannerY ?? 50;
  $("banner-url").addEventListener("change", e => { ms.banner = e.target.value.trim() || null; setDirty(true); });
  $("banner-y").addEventListener("input", e => { ms.bannerY = Number(e.target.value); setDirty(true); });
  $("banner-reset").addEventListener("click", () => {
    ms.banner = null; delete ms.bannerY; $("banner-url").value = ""; $("banner-url").placeholder = "https://…"; setDirty(true);
  });
  $("banner-file").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const path = await upload("milestones", fileName("header"), f);
    if (path) { ms.banner = path; $("banner-url").value = ""; $("banner-url").placeholder = "Uploaded: " + path; setDirty(true); }
  });

  // ---------- hitos ----------
  const imgOf = m => Hub.msImage(m, byId.get(m.malId) || {}, banners);
  function tileHtml(m) {
    const e = byId.get(m.malId) || {};
    const im = imgOf(m);
    return `<div class="ms-tile left" style="--mc:${msColor(m.n)}" title="Drag to reposition">
      <span class="ms-img">${im.src ? `<img src="${esc(im.src)}" alt="" style="${Hub.frameStyle(im.x, im.y, im.zoom)}">` : ""}</span>
      <span class="ms-badge"><b>${m.n}</b></span>
      <span class="ms-info"><b>${esc(m.title || e.title || "Pick a title")}</b><span>${esc(m.date || e.finished || "Date unknown")}</span></span>
    </div>`;
  }
  function render() {
    ms.milestones.sort((a, b) => a.n - b.n);
    $("list").innerHTML = ms.milestones.map((m, i) => {
      const e = byId.get(m.malId);
      const im = imgOf(m);
      const src = m.image ? "custom" : im.kind;
      return `<div class="ms-ed" data-i="${i}">
        <div class="preview">${tileHtml(m)}</div>
        <div class="fields">
          <label>#<input type="number" data-f="n" value="${m.n}" min="1" step="1"></label>
          <label>${manga ? "Manga" : "Anime"} <input type="text" data-f="anime" list="anime-list" value="${e ? esc(e.title) : ""}" placeholder="Type a title…" class="${e ? "" : "bad"}"></label>
          <label>Date <input type="date" data-f="date" value="${m.date || ""}" title="Empty = MAL finish date${e?.finished ? " (" + e.finished + ")" : ""}"></label>
          <div class="wide">
            <label>Image
              <select data-f="source">
                <option value="banner" ${src === "banner" ? "selected" : ""} ${im.hasBanner ? "" : "disabled"}>AniList banner${im.hasBanner ? " (wide, HD)" : " (not available)"}</option>
                <option value="cover" ${src === "cover" ? "selected" : ""}>MAL cover</option>
                <option value="custom" ${src === "custom" ? "selected" : ""}>My own image</option>
              </select></label>
            <span class="own" ${src === "custom" ? "" : "hidden"}>
              <label>URL <input type="url" data-f="image" value="${m.image && !m.image.startsWith("assets/") ? esc(m.image) : ""}" placeholder="${m.image?.startsWith("assets/") ? "Uploaded" : "https://…"}" style="width:180px"></label>
              <label class="btn">Upload… <input type="file" data-f="file" accept="image/*" hidden></label>
            </span>
          </div>
          <div class="wide">
            <label>Zoom <input type="range" data-f="imageZoom" min="1" max="3" step="0.01" value="${im.zoom}"></label>
            <label>↔ <input type="range" data-f="imageX" min="0" max="100" value="${im.x}"></label>
            <label>↕ <input type="range" data-f="imageY" min="0" max="100" value="${im.y}"></label>
            <button type="button" class="btn" data-f="reframe">Reset framing</button>
            ${m.auto ? '<span class="tag">auto</span>' : ""}
            ${e ? `<a href="${Hub.malUrl(e.malId, K.kind)}" target="_blank" rel="noopener" style="font-size:.8rem">MAL ↗</a>` : ""}
            <button type="button" class="btn danger" data-f="remove">Remove</button>
          </div>
        </div>
      </div>`;
    }).join("");
  }
  const refreshPreview = (row, m) => {
    row.querySelector(".preview").innerHTML = tileHtml(m);
    const im = imgOf(m);
    row.querySelector('[data-f="imageX"]').value = im.x;
    row.querySelector('[data-f="imageY"]').value = im.y;
    row.querySelector('[data-f="imageZoom"]').value = im.zoom;
  };
  const resetFrame = m => { delete m.imageX; delete m.imageY; delete m.imageZoom; };
  const setFrame = (row, m, patch) => {
    for (const [k, v] of Object.entries(patch)) m[k] = k === "imageZoom" ? Number(v) : Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
    setDirty(true); refreshPreview(row, m);
  };

  $("list").addEventListener("input", ev => {
    const row = ev.target.closest(".ms-ed"); if (!row) return;
    const m = ms.milestones[row.dataset.i]; const f = ev.target.dataset.f;
    if (["imageX", "imageY", "imageZoom"].includes(f)) setFrame(row, m, { [f]: Number(ev.target.value) });
  });

  // Arrastrar la imagen en la vista previa para encuadrarla
  let drag = null;
  $("list").addEventListener("pointerdown", ev => {
    const tile = ev.target.closest(".preview .ms-tile"); if (!tile) return;
    const row = tile.closest(".ms-ed"), m = ms.milestones[row.dataset.i], im = imgOf(m);
    drag = { row, m, tile, x: ev.clientX, y: ev.clientY, ix: im.x, iy: im.y, z: im.zoom };
    tile.setPointerCapture(ev.pointerId);
  });
  $("list").addEventListener("pointermove", ev => {
    if (!drag) return;
    const r = drag.tile.getBoundingClientRect();
    setFrame(drag.row, drag.m, {
      imageX: drag.ix - (ev.clientX - drag.x) / r.width * 100 / drag.z,
      imageY: drag.iy - (ev.clientY - drag.y) / r.height * 100 / drag.z
    });
    drag.tile = drag.row.querySelector(".preview .ms-tile");
  });
  const stop = () => { drag = null; };
  $("list").addEventListener("pointerup", stop);
  $("list").addEventListener("pointercancel", stop);

  $("list").addEventListener("change", async ev => {
    const row = ev.target.closest(".ms-ed"); if (!row) return;
    const m = ms.milestones[row.dataset.i]; const f = ev.target.dataset.f; const v = ev.target.value.trim();
    if (f === "n") {
      const n = parseInt(v, 10);
      if (!n || ms.milestones.some(x => x !== m && x.n === n)) { alert("That milestone number is empty or already used."); ev.target.value = m.n; return; }
      m.n = n; setDirty(true); render(); return;
    }
    if (f === "anime") {
      const e = byTitle.get(v.toLowerCase());
      ev.target.classList.toggle("bad", !e);
      if (!e) return;
      m.malId = e.malId; delete m.auto; resetFrame(m); setDirty(true); render(); return;
    }
    if (f === "date") { if (v) m.date = v; else delete m.date; setDirty(true); }
    if (f === "source") {
      if (v === "custom") { row.querySelector(".own").hidden = false; row.querySelector('[data-f="image"]').focus(); return; }
      delete m.image; resetFrame(m);
      if (v === "cover") m.source = "cover"; else delete m.source;
      setDirty(true); render(); return;
    }
    if (f === "image") { if (v) { m.image = v; resetFrame(m); } else delete m.image; setDirty(true); render(); return; }
    if (f === "file") {
      const file = ev.target.files[0]; ev.target.value = "";
      if (!file) return;
      const path = await upload("milestones", fileName(String(m.n)), file);
      if (!path) return;
      m.image = path; resetFrame(m); setDirty(true); render(); return;
    }
    refreshPreview(row, m);
  });
  $("list").addEventListener("click", ev => {
    if (ev.target.dataset.f !== "reframe") return;
    const row = ev.target.closest(".ms-ed"), m = ms.milestones[row.dataset.i];
    resetFrame(m); setDirty(true); refreshPreview(row, m);
  });
  $("list").addEventListener("click", ev => {
    if (ev.target.dataset.f !== "remove") return;
    const row = ev.target.closest(".ms-ed"); const m = ms.milestones[row.dataset.i];
    if (!confirm(`Remove milestone #${m.n}?`)) return;
    ms.milestones.splice(row.dataset.i, 1); setDirty(true); render();
  });
  $("add").addEventListener("click", () => {
    const max = Math.max(0, ...ms.milestones.map(m => m.n));
    ms.milestones.push({ n: max < 50 ? 50 : Math.floor(max / 50) * 50 + 50, malId: null });
    setDirty(true); render();
    $("list").lastElementChild.querySelector('[data-f="anime"]').focus();
  });

  // ---------- guardar / publicar ----------
  async function save() {
    const missing = ms.milestones.filter(m => !byId.has(m.malId));
    if (missing.length) { alert(`Pick ${manga ? "a manga" : "an anime"} for milestone #${missing.map(m => m.n).join(", #")} first.`); return false; }
    $("status").textContent = "Saving…";
    const r = await fetch("/api/milestones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msFile) })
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

  render();
})();
