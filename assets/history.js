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
    noWarmUntil = Date.now() + 800;   // devolver el foco a la tarjeta no debe volver a cargar la OST
    lastFocus?.focus();
  }

  // Música al abrir la ficha: la OST de YouTube (anime) o una melodía compuesta para ella (manga)
  const audioEl = document.getElementById("hx-audio");
  let muted = false;
  try { muted = localStorage.getItem("hx-muted") === "1"; } catch {}
  const MOOD_TEXT = m => (window.Melody?.MOODS[m]?.label || "").toLowerCase();

  // --- YouTube: reproductor oculto que se prepara (en silencio) al pasar el ratón o tocar la ficha,
  //     así al abrirla la canción ya está cargada y suena al instante.
  // Volumen igualado: YouTube baja las canciones más fuertes que su nivel de referencia (loudness > 0)
  // pero no sube las flojas, y desde fuera no se puede pasar del 100 %. Así que el nivel común es el
  // de la OST más floja: las demás se bajan hasta ella y todas suenan igual (como mínimo -7 dB, y sin
  // pasar de -16 dB para que una canción muy floja no deje todo demasiado bajo).
  const quietest = Math.min(0, ...all.filter(e => e.ost?.youtube).map(e => Math.min(0, +e.ost.loudness || 0)));
  const YT_TARGET = Math.max(-16, Math.min(-7, quietest - .3));
  const MELODY_LEVEL = Math.pow(10, (YT_TARGET + 7) / 20);   // las melodías siguen al mismo nivel
  const ytVolume = o => Math.round(100 * Math.min(1, Math.pow(10, (YT_TARGET - Math.min(0, +o.loudness || 0)) / 20)));
  const ytHost = document.createElement("div");
  ytHost.className = "hx-yt-host"; ytHost.setAttribute("aria-hidden", "true");
  document.body.appendChild(ytHost);
  let yt = null, ytTimer = 0, noWarmUntil = 0;
  const ytCmd = (func, args = []) => yt?.frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  function ytPrepare(e) {
    clearTimeout(ytTimer);
    if (yt?.e === e) return;
    ytDestroy();
    const id = encodeURIComponent(e.ost.youtube), start = Math.max(0, parseInt(e.ost.start) || 0);
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&start=${start}&loop=1&playlist=${id}&controls=0&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    f.title = "Soundtrack"; f.tabIndex = -1; f.allow = "autoplay; encrypted-media";
    yt = { e, frame: f, start, ready: false, play: false };
    f.addEventListener("load", () => f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1 }), "*"));
    ytHost.appendChild(f);
    const mine = yt;   // precargada pero sin abrir: se descarga a los 15 s
    setTimeout(() => { if (yt === mine && !yt.play) ytDestroy(); }, 15000);
  }
  function ytApply() {
    if (!yt?.ready || !yt.play) return;
    ytCmd("seekTo", [yt.start, true]); ytCmd("setVolume", [ytVolume(yt.e.ost)]);
    ytCmd(muted ? "mute" : "unMute"); ytCmd("playVideo");
  }
  function ytDestroy() { clearTimeout(ytTimer); yt?.frame.remove(); yt = null; }
  addEventListener("message", ev => {
    if (!yt || ev.source !== yt.frame.contentWindow) return;
    let d; try { d = JSON.parse(ev.data); } catch { return; }
    if (!yt.ready && (d.event === "onReady" || d.event === "initialDelivery")) { yt.ready = true; ytApply(); }
  });
  const hasOst = e => e?.kind === "anime" && e.ost?.youtube;
  const cardEntry = t => { const c = t.closest?.(".hx-card"); return c ? all[+c.dataset.idx] : null; };
  const warm = (ev, delay) => {
    const e = cardEntry(ev.target);
    if (!hasOst(e) || !lb.hidden || Date.now() < noWarmUntil) return;
    clearTimeout(ytTimer); ytTimer = setTimeout(() => ytPrepare(e), delay);
  };
  yearsEl.addEventListener("pointerover", ev => warm(ev, 120));
  yearsEl.addEventListener("focusin", ev => warm(ev, 0));
  yearsEl.addEventListener("pointerdown", ev => warm(ev, 0));
  const cool = ev => {
    if (!lb.hidden || !cardEntry(ev.target) || cardEntry(ev.relatedTarget || document.body)) return;
    clearTimeout(ytTimer); ytTimer = setTimeout(() => { if (lb.hidden) ytDestroy(); }, 2500);
  };
  yearsEl.addEventListener("pointerout", cool);
  yearsEl.addEventListener("focusout", cool);

  function startAudio(e) {
    stopAudio();
    let label = "";
    if (hasOst(e)) {
      ytPrepare(e); yt.play = true; ytApply();
      label = `<span class="hx-audio-k">OST</span><span class="hx-audio-t">${esc(e.ost.title || "Soundtrack")}</span>`;
    } else if (e.kind === "manga" && window.Melody) {
      const p = Melody.forEntry(e);
      Melody.play(p, { level: MELODY_LEVEL }); if (muted) Melody.setMuted(true);
      label = `<span class="hx-audio-k">Melody</span><span class="hx-audio-t">An original ${esc(MOOD_TEXT(p.mood))} tune for this manga</span>`;
    }
    if (!label) { audioEl.hidden = true; return; }
    audioEl.innerHTML = `<span class="hx-eq" aria-hidden="true"><i></i><i></i><i></i></span>${label}
      <button type="button" class="hx-mute" aria-pressed="${muted}">${muted ? "Unmute" : "Mute"}</button>`;
    audioEl.classList.toggle("muted", muted);
    audioEl.hidden = false;
  }
  function stopAudio() {
    window.Melody?.stop();
    ytDestroy();
    audioEl.innerHTML = ""; audioEl.hidden = true;
  }
  audioEl.addEventListener("click", ev => {
    const b = ev.target.closest(".hx-mute");
    if (!b) return;
    muted = !muted;
    try { localStorage.setItem("hx-muted", muted ? "1" : "0"); } catch {}
    b.textContent = muted ? "Unmute" : "Mute"; b.setAttribute("aria-pressed", muted);
    audioEl.classList.toggle("muted", muted);
    if (yt) ytCmd(muted ? "mute" : "unMute");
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
