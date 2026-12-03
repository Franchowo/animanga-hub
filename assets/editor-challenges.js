(async function () {
  const $ = id => document.getElementById(id);
  const { esc } = Hub;
  const data = await Hub.getJson("data/challenges.json", { groups: [] });
  let dirty = false;

  const serverOk = await fetch("/api/ping", { method: "POST" }).then(r => r.ok).catch(() => false);
  if (!serverOk) { $("offline").hidden = false; $("publish").disabled = true; }
  function setDirty(v) {
    dirty = v;
    $("save").disabled = !v || !serverOk;
    $("status").textContent = v ? "Unsaved changes" : "";
  }
  window.addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

  async function upload(name, file) {
    if (!serverOk) { alert("Open the editor through the local server to upload images."); return null; }
    $("status").textContent = "Uploading…";
    const r = await fetch(`/api/upload/challenges/${name}`, { method: "POST", headers: { "Content-Type": file.type }, body: file })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { alert(r.error); $("status").textContent = dirty ? "Unsaved changes" : ""; return null; }
    return r.path + "?v=" + Date.now();
  }

  function render() {
    $("groups").innerHTML = data.groups.map((g, gi) => `
      <section class="panel" data-g="${gi}">
        <h2>${esc(g.name)} (${esc(g.short)}) <button type="button" class="btn" data-a="add">+ Add challenge</button></h2>
        <div class="row">
          <label>Banner URL <input type="url" data-f="banner" value="${g.banner && !g.banner.startsWith("assets/") ? esc(g.banner) : ""}" placeholder="${g.banner?.startsWith("assets/") ? "Uploaded image" : "https://…"}"></label>
          <label class="btn">Upload banner… <input type="file" data-f="banner-file" accept="image/*" hidden></label>
        </div>
        ${g.entries.map((e, ei) => `
          <div class="ce-row" data-e="${ei}">
            <div class="ce-badge">
              <div class="ch-badge">${e.badge ? `<img src="${esc(e.badge)}" alt="">` : `<b>${esc(g.short)}</b>`}</div>
              <label class="btn" style="text-align:center">Upload badge… <input type="file" data-f="badge-file" accept="image/*" hidden></label>
            </div>
            <label>Year <input type="number" data-f="year" value="${e.year}" min="2000" max="2100"></label>
            <label>Status
              <select data-f="status">
                <option value="participant" ${e.status === "participant" ? "selected" : ""}>In progress</option>
                <option value="completed" ${e.status === "completed" ? "selected" : ""}>Completed</option>
              </select></label>
            <label>Done <input type="number" data-f="done" value="${e.done}" min="0"></label>
            <label>Total <input type="number" data-f="total" value="${e.total}" min="1"></label>
            <span></span>
            <div class="ce-wide">
              <label class="grow">Level <input type="text" data-f="level" value="${esc(e.level || "")}" placeholder="e.g. Ringmaster Level"></label>
              <label>Colour <input type="color" data-f="color" value="${esc(e.color || "#2f8fe0")}"></label>
              <label class="grow">Challenge post URL <input type="url" data-f="url" value="${esc(e.url || "")}" placeholder="https://myanimelist.net/forum/…"></label>
              <button type="button" class="btn danger" data-a="remove">Remove</button>
            </div>
          </div>`).join("")}
        <div class="ce-preview">${Challenges.groupHtml(g)}</div>
      </section>`).join("");
  }
  const refreshPreview = gi => {
    document.querySelector(`[data-g="${gi}"] .ce-preview`).innerHTML = Challenges.groupHtml(data.groups[gi]);
  };

  $("groups").addEventListener("input", ev => {
    const t = ev.target, f = t.dataset.f; if (!f || f.endsWith("file")) return;
    const gi = t.closest("[data-g]").dataset.g, g = data.groups[gi];
    const row = t.closest("[data-e]");
    if (!row) { if (f === "banner") g.banner = t.value.trim() || null; setDirty(true); refreshPreview(gi); return; }
    const e = g.entries[row.dataset.e];
    e[f] = ["year", "done", "total"].includes(f) ? Number(t.value) : t.value;
    if (f === "done" && e.total && e.done >= e.total && e.status !== "completed") {
      e.status = "completed"; row.querySelector('[data-f="status"]').value = "completed";
    }
    setDirty(true); refreshPreview(gi);
  });
  $("groups").addEventListener("change", async ev => {
    const t = ev.target, f = t.dataset.f; if (!f || !f.endsWith("file")) return;
    const file = t.files[0]; t.value = ""; if (!file) return;
    const gi = t.closest("[data-g]").dataset.g, g = data.groups[gi];
    const row = t.closest("[data-e]");
    const name = row ? `${g.id}-${g.entries[row.dataset.e].year}` : `${g.id}-banner`;
    const path = await upload(name, file);
    if (!path) return;
    if (row) g.entries[row.dataset.e].badge = path; else g.banner = path;
    setDirty(true); render();
  });
  $("groups").addEventListener("click", ev => {
    const a = ev.target.dataset.a; if (!a) return;
    const gi = ev.target.closest("[data-g]").dataset.g, g = data.groups[gi];
    if (a === "add") {
      const year = Math.max(new Date().getFullYear(), ...g.entries.map(e => e.year + 0));
      const prev = g.entries[0] || {};
      g.entries.unshift({ year: g.entries.some(e => e.year === year) ? year + 1 : year, status: "participant", done: 0, total: prev.total || 10, level: "", color: prev.color || "#2f8fe0", badge: "", url: "" });
    }
    if (a === "remove") {
      const ei = ev.target.closest("[data-e]").dataset.e, e = g.entries[ei];
      if (!confirm(`Remove ${g.short} ${e.year}?`)) return;
      g.entries.splice(ei, 1);
    }
    setDirty(true); render();
  });

  async function save() {
    $("status").textContent = "Saving…";
    const r = await fetch("/api/challenges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
      .then(r => r.json()).catch(err => ({ ok: false, error: String(err) }));
    if (!r.ok) { $("status").textContent = "Error: " + r.error; return false; }
    data.groups.forEach(g => g.entries.sort((a, b) => b.year - a.year));
    render(); setDirty(false); $("status").textContent = "Saved ✓";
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
