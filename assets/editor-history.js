// Editor · History: la música de cada ficha (OST de YouTube para anime, melodía para manga) y borrar fichas.
(async function () {
  const $ = id => document.getElementById(id);
  const { esc } = Hub;
  const data = await Hub.getJson("data/history.json", { entries: [] });
  let dirty = false;

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) { $("offline").hidden = false; $("publish").disabled = true; }
  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v || !serverOk;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  // youtu.be/ID, watch?v=ID, /shorts/ID, music.youtube.com… con ?t=90 / 1m30s opcional
  function parseYouTube(raw) {
    let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw); } catch { return null; }
    if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)) return null;
    const p = u.pathname.split("/").filter(Boolean);
    const id = /youtu\.be$/i.test(u.hostname) ? p[0] : u.searchParams.get("v") || (["shorts", "embed", "live"].includes(p[0]) ? p[1] : null);
    if (!/^[\w-]{11}$/.test(id || "")) return null;
    const t = u.searchParams.get("t") || u.searchParams.get("start") || "";
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    const start = m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
    return { id, start };
  }
  const ytUrl = o => o?.youtube ? `https://youtu.be/${o.youtube}${o.start ? "?t=" + o.start : ""}` : "";
  const fmtDate = iso => iso ? iso.split("-").reverse().join("/") : "";

  function render() {
    const list = data.entries;
    $("list").innerHTML = list.length ? list.map((e, i) => `
      <div class="he-row" data-i="${i}">
        <img src="${esc(e.image)}" alt="" loading="lazy">
        <div class="he-info">
          <h3>${esc(e.title)}</h3>
          <div class="meta">${esc(e.kind)} · ${esc(e.score)}/10 · completed ${esc(fmtDate(e.end))}</div>
          ${e.kind === "anime" ? `
          <div class="row">
            <label>OST on YouTube <input type="url" data-f="yt" value="${esc(ytUrl(e.ost))}" placeholder="https://youtu.be/…"></label>
            <label>Start (s) <input type="number" data-f="start" min="0" value="${esc(e.ost?.start || 0)}"></label>
            <label>Song title <input type="text" class="ttl" data-f="title" value="${esc(e.ost?.title || "")}" placeholder="Opening 1 · Artist"></label>
          </div>
          <div class="err" data-err></div>` : `
          <div class="row">
            <label>Original melody
              <select data-f="mood">
                ${Object.entries(Melody.MOODS).map(([k, m]) => `<option value="${k}" ${Melody.forEntry(e).mood === k ? "selected" : ""}>${m.label}</option>`).join("")}
              </select></label>
            <button type="button" class="btn" data-a="listen">▶ Listen</button>
          </div>`}
          <div class="row"><button type="button" class="btn danger" data-a="remove">Remove card</button></div>
        </div>
      </div>`).join("") : `<p>No cards yet.</p>`;
  }

  $("list").addEventListener("input", ev => {
    const t = ev.target, f = t.dataset.f; if (!f) return;
    const row = t.closest("[data-i]"), e = data.entries[row.dataset.i];
    if (f === "mood") { e.melody = { mood: t.value }; if (playing === e) listen(e, row); }
    else {
      const err = row.querySelector("[data-err]");
      if (f === "yt") {
        const v = t.value.trim(), y = v ? parseYouTube(v) : null;
        err.textContent = v && !y ? "That doesn't look like a YouTube video link." : "";
        if (!v) delete e.ost;
        else if (y) {
          const same = e.ost?.youtube === y.id;   // otro vídeo: título y volumen se vuelven a leer
          e.ost = same ? { ...e.ost, start: y.start || e.ost.start || 0 } : { youtube: y.id, start: y.start || 0, title: "" };
          if (!same) row.querySelector('[data-f="title"]').value = "";
          row.querySelector('[data-f="start"]').value = e.ost.start;
          if (!e.ost.title) fetchTitle(e, row);
        }
      }
      if (f === "start" && e.ost) e.ost.start = Math.max(0, parseInt(t.value) || 0);
      if (f === "title" && e.ost) e.ost.title = t.value;
    }
    setDirty(true);
  });

  // Rellena el título de la canción con el del vídeo (si YouTube lo permite)
  async function fetchTitle(e, row) {
    const id = e.ost.youtube;
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`)
      .then(r => r.ok ? r.json() : null).catch(() => null);
    if (r?.title && e.ost?.youtube === id && !e.ost.title) {
      e.ost.title = r.title; row.querySelector('[data-f="title"]').value = r.title;
    }
  }

  let playing = null;
  function listen(e, row) {
    Melody.stop(0);
    document.querySelectorAll('[data-a="listen"]').forEach(b => b.textContent = "▶ Listen");
    if (playing === e && !row) { playing = null; return; }
    playing = e;
    Melody.play(Melody.forEntry(e));
    (row || document.querySelector(`[data-i="${data.entries.indexOf(e)}"]`)).querySelector('[data-a="listen"]').textContent = "■ Stop";
  }

  $("list").addEventListener("click", ev => {
    const a = ev.target.dataset.a; if (!a) return;
    const row = ev.target.closest("[data-i]"), e = data.entries[row.dataset.i];
    if (a === "listen") { if (playing === e) { Melody.stop(); playing = null; ev.target.textContent = "▶ Listen"; } else listen(e); }
    if (a === "remove") {
      if (!confirm(`Remove "${e.title}" from the history? Its card image is deleted when you save.`)) return;
      if (playing === e) { Melody.stop(); playing = null; }
      data.entries.splice(row.dataset.i, 1); setDirty(true); render();
    }
  });

  async function save() {
    if (document.querySelector("[data-err]:not(:empty)")) { alert("Fix the YouTube links marked in red first."); return false; }
    $("status").textContent = "Saving…";
    const r = await fetch("/api/history-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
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
