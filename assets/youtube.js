(async function () {
  const { esc } = Hub;
  const $ = id => document.getElementById(id);
  let data;
  try { data = await Hub.getJson("data/youtube.json"); } catch {
    $("main").innerHTML = '<p class="error">Could not load the videos.</p>'; return;
  }
  const ch = data.channel;
  const videos = data.videos.filter(v => !v.short);
  const fmt = n => n == null ? "–" : Number(n).toLocaleString("en-US");
  const date = s => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const thumb = (id, q = "hqdefault") => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
  const watch = id => `https://www.youtube.com/watch?v=${id}`;
  // Serie = lo que va antes de " | " en el título ("Top 20 Anime Openings", "Duo Rank"…)
  const series = v => (v.title.split(" | ")[0] || v.title).trim();

  // Ficha del canal
  const views = videos.reduce((s, v) => s + (v.views || 0), 0);
  $("channel").innerHTML = `
    <div class="yt-logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg></div>
    <div><h2>${esc(ch.title)}</h2><p>@${esc(ch.handle)} · anime opening rankings and yearly bests</p></div>
    <div class="yt-stats">
      <div><b>${videos.length}</b><span>latest videos</span></div>
      <div><b>${fmt(views)}</b><span>views on them</span></div>
      <div><b>${videos[0] ? date(videos[0].published) : "–"}</b><span>last upload</span></div>
    </div>
    <a class="yt-sub" href="${esc(ch.url)}?sub_confirmation=1" target="_blank" rel="noopener">Subscribe</a>`;

  // Reproductor: muestra la miniatura y solo carga YouTube (sin cookies) al pulsar
  let current = null;
  function show(v, autoplay) {
    current = v.id;
    $("player").innerHTML = autoplay
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
      : `<img src="${thumb(v.id, "maxresdefault")}" onerror="this.src='${thumb(v.id)}'" alt="">
         <button type="button" class="yt-play" aria-label="Play ${esc(v.title)}"><i></i></button>`;
    $("info").innerHTML = `
      <span class="yt-kicker">${v === videos[0] ? "Latest video" : "Now playing"}</span>
      <h3>${esc(v.title)}</h3>
      <div class="yt-meta">${date(v.published)} · ${fmt(v.views)} views</div>
      ${v.description ? `<p>${esc(v.description)}</p>` : "<p></p>"}
      <a class="yt-watch" href="${watch(v.id)}" target="_blank" rel="noopener">Watch on YouTube ↗</a>`;
    document.querySelectorAll(".yt-card").forEach(c => c.setAttribute("aria-current", c.dataset.id === v.id));
    $("player").querySelector(".yt-play")?.addEventListener("click", () => show(v, true));
  }

  // Filtros por serie
  const counts = new Map();
  videos.forEach(v => counts.set(series(v), (counts.get(series(v)) || 0) + 1));
  const groups = [...counts].sort((a, b) => b[1] - a[1]);
  let filter = null;
  const renderChips = () => {
    $("chips").innerHTML = groups.length > 1 ? [["All", videos.length], ...groups].map(([g, n]) =>
      `<button type="button" class="chip" data-s="${esc(g)}" aria-pressed="${g === "All" ? !filter : filter === g}">${esc(g)} <small>${n}</small></button>`).join("") : "";
  };
  const renderGrid = () => {
    $("grid").innerHTML = videos.filter(v => !filter || series(v) === filter).map(v => `
      <button type="button" class="yt-card" data-id="${v.id}" aria-current="${v.id === current}">
        <span class="yt-thumb"><img src="${thumb(v.id, "mqdefault")}" alt="" loading="lazy">${v === videos[0] ? '<span class="now">NEW</span>' : ""}</span>
        <span class="yt-card-body"><b>${esc(v.title)}</b><span>${date(v.published)} · ${fmt(v.views)} views</span></span>
      </button>`).join("");
  };
  $("chips").addEventListener("click", e => {
    const b = e.target.closest(".chip"); if (!b) return;
    filter = b.dataset.s === "All" || filter === b.dataset.s ? null : b.dataset.s;
    renderChips(); renderGrid();
  });
  $("grid").addEventListener("click", e => {
    const c = e.target.closest(".yt-card"); if (!c) return;
    show(videos.find(v => v.id === c.dataset.id), true);
    $("player").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  renderChips();
  renderGrid();
  if (videos[0]) show(videos[0], false);
})();
