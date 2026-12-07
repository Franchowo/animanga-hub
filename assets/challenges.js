// Página pública de My Challenges y utilidades que también usa el editor.
window.Challenges = (function () {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const label = { completed: "Completed", participant: "In progress" };

  function entryHtml(g, e) {
    const pct = e.total ? Math.min(100, e.done / e.total * 100) : 0;
    const title = `${g.name} (${g.short}) ${e.year}`;
    return `<article class="ch-entry ${e.status}">
      ${e.url ? `<a class="ch-badge" href="${esc(e.url)}" target="_blank" rel="noopener" title="Open my ${esc(g.short)} ${e.year} post on MyAnimeList">` : `<div class="ch-badge">`}${e.badge ? `<img src="${esc(e.badge)}" alt="${esc(g.short)} ${e.year} ${esc(label[e.status] || "")} badge${e.url ? ", opens the challenge post" : ""}" loading="lazy">` : `<b>${esc(g.short)} ${e.year}</b>`}${e.url ? "</a>" : "</div>"}
      <div class="ch-info">
        <div class="ch-top">
          <h3 class="ch-name">${esc(title)}</h3>
          <span class="ch-pill ${e.status}">${label[e.status] || esc(e.status)}</span>
          ${e.level ? `<span class="ch-level" style="color:${esc(e.color || "#545454")}">${esc(e.level)}</span>` : ""}
        </div>
        <div class="ch-progress">
          <div class="ch-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${e.total}" aria-valuenow="${e.done}" aria-label="${esc(title)} progress"><i style="width:${pct}%"></i></div>
          <span class="ch-count">${e.done} / ${e.total} <small>${esc(g.unit || "")}</small></span>
          ${e.url ? `<a class="ch-link" href="${esc(e.url)}" target="_blank" rel="noopener">Challenge post ↗</a>` : ""}
        </div>
      </div>
    </article>`;
  }

  function groupHtml(g) {
    const done = g.entries.filter(e => e.status === "completed").length;
    return `<section class="ch-group" aria-labelledby="g-${esc(g.id)}">
      ${g.banner ? `<img class="ch-banner" src="${esc(g.banner)}" alt="${esc(g.name)}">` : `<div class="ch-banner placeholder">${esc(g.name)}</div>`}
      <div class="ch-group-head">
        <h2 id="g-${esc(g.id)}">${esc(g.name)} <b>(${esc(g.short)})</b></h2>
        <span>${done} completed of ${g.entries.length}</span>
      </div>
      <div class="ch-list">${g.entries.map(e => entryHtml(g, e)).join("")}</div>
    </section>`;
  }

  function statsHtml(data) {
    const all = data.groups.flatMap(g => g.entries.map(e => ({ ...e, unit: g.unit })));
    const done = all.filter(e => e.status === "completed").length;
    const open = all.filter(e => e.status !== "completed").length;
    const sum = u => all.filter(e => e.unit === u).reduce((s, e) => s + (e.done || 0), 0);
    const units = ["anime", "manga"].filter(u => data.groups.some(g => (g.unit || "anime") === u));
    return `
      <div class="ov"><b style="color:#1d7a34">${done}</b><span>challenges completed</span></div>
      <div class="ov"><b style="color:#0b6aa2">${open}</b><span>in progress</span></div>
      ${units.map(u => `<div class="ov"><b>${sum(u)}</b><span>${u} for challenges</span></div>`).join("")}`;
  }

  async function page() {
    const groupsEl = document.getElementById("groups");
    if (!groupsEl) return;
    let data;
    try { data = await Hub.getJson("data/challenges.json"); } catch {
      groupsEl.innerHTML = '<p class="error">Could not load the data.</p>'; return;
    }
    // Selector Anime | Manga: cada grupo de retos es de un tipo ("unit")
    const kind = Hub.kind();
    Hub.kindSwitch(document.getElementById("kind"), "Challenge type");
    const shown = { ...data, groups: data.groups.filter(g => (g.unit || "anime") === kind) };
    document.getElementById("stats").innerHTML = statsHtml(shown);
    groupsEl.innerHTML = shown.groups.length ? shown.groups.map(groupHtml).join("")
      : `<p class="no-results">No ${kind} challenges yet.</p>`;
  }
  page();

  return { groupHtml, statsHtml, label };
})();
