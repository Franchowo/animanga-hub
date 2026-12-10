// History: fichas de cada anime/manga completado (data/history.json), por año.
(async function () {
  const { esc, getJson } = Hub;
  // Mismos colores que la plantilla de Templates (no los del resto del hub)
  const CARD_COLORS = { 1: "#be332c", 2: "#f3322a", 3: "#fe6d01", 4: "#fc9a01", 5: "#fce532",
    6: "#aee432", 7: "#4ac649", 8: "#4cbeb9", 9: "#697a9a", 10: "#683d9c" };
  const colorOf = s => CARD_COLORS[Math.min(10, Math.max(1, Math.round(+s) || 10))];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtDate = iso => { const [y, m, d] = (iso || "").split("-"); return y ? `${+d} ${MONTHS[+m - 1]} ${y}` : ""; };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const yearsEl = document.getElementById("hx-years"), subEl = document.getElementById("hx-sub");
  let all = [];
  try {
    all = ((await getJson("data/history.json")).entries || []).filter(e => e && e.end && e.image);
  } catch {
    yearsEl.innerHTML = `<p class="error">Could not load the history.</p>`;
    return;
  }
  all.sort((a, b) => b.end.localeCompare(a.end) || a.title.localeCompare(b.title));

  const params = new URLSearchParams(location.search);
  let filter = ["anime", "manga"].includes(params.get("t")) ? params.get("t") : "all";

  function render() {
    const list = all.filter(e => filter === "all" || e.kind === filter);
    const nA = list.filter(e => e.kind === "anime").length, nM = list.length - nA;
    subEl.textContent = list.length
      ? [nA && `${nA} anime`, nM && `${nM} manga`].filter(Boolean).join(" · ") + " completed"
      : "";
    if (!list.length) { yearsEl.innerHTML = `<p class="hx-empty">Nothing here yet.</p>`; return; }

    const byYear = new Map();
    for (const e of list) { const y = e.end.slice(0, 4); (byYear.get(y) || byYear.set(y, []).get(y)).push(e); }
    let i = 0;
    yearsEl.innerHTML = [...byYear].map(([year, items]) => {
      const a = items.filter(e => e.kind === "anime").length, m = items.length - a;
      return `<section class="hx-year" aria-labelledby="y${year}">
        <div class="hx-year-head">
          <h2 id="y${year}">${year}</h2>
          <div class="hx-year-stats">
            ${a ? `<span class="hx-chip"><b>${a}</b> anime</span>` : ""}
            ${m ? `<span class="hx-chip"><b>${m}</b> manga</span>` : ""}
          </div>
        </div>
        <div class="hx-grid">${items.map(e => card(e, i++)).join("")}</div>
      </section>`;
    }).join("");
  }

  function card(e, i) {
    const idx = all.indexOf(e);
    return `<figure class="hx-item" style="--i:${i % 8};--c:${colorOf(e.score)}">
      <div class="hx-float">
        <button type="button" class="hx-card" data-idx="${idx}" aria-label="${esc(e.title)}, ${esc(e.score)}/10 — open">
          <img src="${esc(e.image)}" alt="" loading="${i < 4 ? "eager" : "lazy"}" decoding="async" width="1280" height="720">
        </button>
      </div>
      <div class="hx-shadow" aria-hidden="true"></div>
      <figcaption class="hx-meta">
        <span class="hx-kind">${esc(e.kind)}</span>
        <span class="hx-title">${esc(e.title)}</span>
        <time datetime="${esc(e.end)}">${esc(fmtDate(e.end))}</time>
      </figcaption>
    </figure>`;
  }

  // Inclinación 3D con brillo que sigue al ratón (como la vista previa de Templates)
  function tilt(el, ev, kx = 7, ky = 9) {
    const b = el.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width, y = (ev.clientY - b.top) / b.height;
    el.style.setProperty("--rx", ((.5 - y) * kx) + "deg"); el.style.setProperty("--ry", ((x - .5) * ky) + "deg");
    el.style.setProperty("--mx", (x * 100) + "%"); el.style.setProperty("--my", (y * 100) + "%");
    el.classList.add("tilt");
  }
  function untilt(el) { el.classList.remove("tilt"); el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); }

  yearsEl.addEventListener("pointermove", ev => {
    if (reduce || ev.pointerType === "touch") return;
    const c = ev.target.closest(".hx-card");
    yearsEl.querySelectorAll(".hx-card.tilt").forEach(o => o !== c && untilt(o));
    if (c) tilt(c, ev);
  });
  yearsEl.addEventListener("pointerleave", () => yearsEl.querySelectorAll(".hx-card.tilt").forEach(untilt));

  // Filtro Todo / Anime / Manga (se queda en la URL para poder compartirlo)
  const filterEl = document.getElementById("hx-filter");
  const syncFilter = () => filterEl.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === filter));
  filterEl.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-k]");
    if (!b || b.dataset.k === filter) return;
    filter = b.dataset.k; syncFilter(); render();
    const u = new URL(location.href);
    if (filter === "all") u.searchParams.delete("t"); else u.searchParams.set("t", filter);
    history.replaceState(null, "", u);
  });

  // Ficha en grande: reproduce la animación de Imgur si la hay; si no carga, se queda la imagen
  const lb = document.getElementById("hx-lightbox"), media = document.getElementById("hx-lb-media"), cap = document.getElementById("hx-lb-cap");
  let lastFocus = null;
  function open(e) {
    lastFocus = document.activeElement;
    media.style.setProperty("--c", colorOf(e.score));
    media.innerHTML = `<img src="${esc(e.image)}" alt="${esc(e.title)} stat card">`;
    if (e.video && !reduce) {
      const v = document.createElement("video");
      Object.assign(v, { src: e.video, autoplay: true, muted: true, loop: true, playsInline: true, poster: e.image });
      v.setAttribute("aria-label", `${e.title} animated stat card`);
      v.style.opacity = "0";
      v.addEventListener("playing", () => { v.style.opacity = "1"; }, { once: true });
      v.addEventListener("error", () => v.remove(), { once: true });
      media.appendChild(v);
    }
    const range = e.start && e.start !== e.end ? `${fmtDate(e.start)} – ${fmtDate(e.end)}` : fmtDate(e.end);
    cap.innerHTML = `<strong>${esc(e.title)}</strong><span>${esc(e.kind)} · ${esc(e.score)}/10 · ${esc(range)}</span>` +
      (e.video ? `<a href="${esc(e.video.replace(/^https:\/\/i\.imgur\.com\/(\w+)\.\w+$/, "https://imgur.com/$1"))}" target="_blank" rel="noopener">View on Imgur</a>` : "");
    lb.hidden = false; document.body.style.overflow = "hidden";
    startAudio(e);
    document.getElementById("hx-close").focus();
  }
  function close() {
    lb.hidden = true; media.innerHTML = ""; document.body.style.overflow = "";
    stopAudio();
    lastFocus?.focus();
  }

  // Música al abrir la ficha: la OST de YouTube (anime) o una melodía compuesta para ella (manga)
  const audioEl = document.getElementById("hx-audio");
  let muted = false, ytFrame = null;
  try { muted = localStorage.getItem("hx-muted") === "1"; } catch {}
  const MOOD_TEXT = m => (window.Melody?.MOODS[m]?.label || "").toLowerCase();
  function startAudio(e) {
    stopAudio();
    let label = "";
    if (e.kind === "anime" && e.ost?.youtube) {
      const id = encodeURIComponent(e.ost.youtube), start = Math.max(0, parseInt(e.ost.start) || 0);
      ytFrame = document.createElement("iframe");
      ytFrame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&start=${start}&loop=1&playlist=${id}&controls=0&rel=0&playsinline=1&enablejsapi=1${muted ? "&mute=1" : ""}`;
      ytFrame.title = "Soundtrack"; ytFrame.tabIndex = -1; ytFrame.setAttribute("aria-hidden", "true"); ytFrame.allow = "autoplay; encrypted-media";
      ytFrame.className = "hx-yt";
      label = `<span class="hx-audio-k">OST</span><span class="hx-audio-t">${esc(e.ost.title || "Soundtrack")}</span>`;
    } else if (e.kind === "manga" && window.Melody) {
      const p = Melody.forEntry(e);
      Melody.play(p); if (muted) Melody.setMuted(true);
      label = `<span class="hx-audio-k">Melody</span><span class="hx-audio-t">An original ${esc(MOOD_TEXT(p.mood))} tune for this manga</span>`;
    }
    if (!label) { audioEl.hidden = true; return; }
    audioEl.innerHTML = `<span class="hx-eq" aria-hidden="true"><i></i><i></i><i></i></span>${label}
      <button type="button" class="hx-mute" aria-pressed="${muted}">${muted ? "Unmute" : "Mute"}</button>`;
    if (ytFrame) audioEl.prepend(ytFrame);
    audioEl.classList.toggle("muted", muted);
    audioEl.hidden = false;
  }
  function stopAudio() {
    window.Melody?.stop();
    ytFrame?.remove(); ytFrame = null;
    audioEl.innerHTML = ""; audioEl.hidden = true;
  }
  audioEl.addEventListener("click", ev => {
    const b = ev.target.closest(".hx-mute");
    if (!b) return;
    muted = !muted;
    try { localStorage.setItem("hx-muted", muted ? "1" : "0"); } catch {}
    b.textContent = muted ? "Unmute" : "Mute"; b.setAttribute("aria-pressed", muted);
    audioEl.classList.toggle("muted", muted);
    if (ytFrame) ytFrame.contentWindow?.postMessage(JSON.stringify({ event: "command", func: muted ? "mute" : "unMute", args: [] }), "*");
    else window.Melody?.setMuted(muted);
  });
  yearsEl.addEventListener("click", ev => {
    const c = ev.target.closest(".hx-card");
    if (c) open(all[+c.dataset.idx]);
  });
  document.getElementById("hx-close").addEventListener("click", close);
  lb.addEventListener("click", ev => { if (ev.target === lb) close(); });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && !lb.hidden) close(); });
  lb.addEventListener("pointermove", ev => { if (!reduce && ev.pointerType !== "touch") tilt(media, ev, 4, 5); });
  lb.addEventListener("pointerleave", () => untilt(media));

  syncFilter();
  render();
})();
