(async function () {
  const { esc, colorFor, msColor } = Hub;
  const K = Hub.K(), N = K.noun;
  Hub.kindSwitch(document.getElementById("kind"), "Anime or manga");
  document.getElementById("journey-title").textContent = `My ${N} journey`;
  document.getElementById("journey-legend").textContent = `${N} completed over time · dots = milestones`;
  document.getElementById("ms-journey").setAttribute("aria-label", `${N} completed over time`);
  document.getElementById("foot-noun").textContent = N;
  document.getElementById("mal-link").href = `https://myanimelist.net/${K.list}/Franchowo`;
  let data;
  try { data = await Hub.loadMilestones(K.kind); } catch {
    document.getElementById("main").innerHTML = '<p class="error">Could not load the data.</p>';
    return;
  }
  const { ms, list, entries, total } = data;
  const STEP = 50;
  const DAY = 86400000;
  const toDate = s => s ? new Date(s + "T12:00:00") : null;
  const fmtDate = s => s ? toDate(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Date unknown";
  const span = days => {
    if (days == null) return "";
    if (days < 14) return `${days} day${days === 1 ? "" : "s"}`;
    if (days < 60) return `${Math.round(days / 7)} weeks`;
    if (days < 730) return `${Math.round(days / 30.4)} months`;
    return `${(days / 365.25).toFixed(1)} years`;
  };

  // Cabecera: tu imagen o un cielo nocturno con estrellas
  if (ms.banner) {
    const img = document.createElement("img");
    img.src = ms.banner; img.alt = "";
    img.style.objectPosition = `50% ${ms.bannerY ?? 50}%`;
    document.getElementById("ms-sky").append(img);
  } else {
    document.getElementById("ms-header").classList.add("starry");
  }

  // Ritmo entre hitos
  list.forEach((m, i) => {
    const prev = list[i - 1];
    m.gap = prev && m.date && prev.date && m.n - prev.n === STEP
      ? Math.round((toDate(m.date) - toDate(prev.date)) / DAY) : null;
  });

  // Siguiente hito y estimación según los últimos 180 días
  const next = (Math.floor(total / STEP) + 1) * STEP;
  const prevMs = next - STEP;
  const since = Date.now() - 180 * DAY;
  const recent = entries.filter(e => e.finished && toDate(e.finished) >= since).length;
  const perDay = recent / 180;
  const eta = perDay > 0 ? new Date(Date.now() + (next - total) / perDay * DAY) : null;
  const pct = ((total - prevMs) / STEP) * 100;
  document.getElementById("ms-next").innerHTML = `
    <div class="ms-next-num" style="--mc:${msColor(next)}"><span>Next</span><b>${next}</b></div>
    <div class="ms-next-body">
      <div class="ms-next-line"><b>${total}</b> completed · <b>${next - total}</b> to go</div>
      <div class="ms-bar" role="progressbar" aria-valuemin="${prevMs}" aria-valuemax="${next}" aria-valuenow="${total}" aria-label="Progress to milestone ${next}">
        <i style="width:${pct}%;background:${msColor(next)}"></i>
      </div>
      <div class="ms-next-eta">${eta ? `At my recent pace (${(perDay * 30.4).toFixed(1)} ${N}/month) I'll reach it around <b>${eta.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b>` : "No recent activity to estimate a date"}</div>
    </div>`;

  // Estadísticas
  const gaps = list.filter(m => m.gap != null && m.n > STEP); // el 1→50 no es un tramo de 50
  const fastest = gaps.reduce((a, b) => (b.gap < a.gap ? b : a), gaps[0]);
  const slowest = gaps.reduce((a, b) => (b.gap > a.gap ? b : a), gaps[0]);
  const first = list.find(m => m.date);
  const years = first ? (Date.now() - toDate(first.date)) / (365.25 * DAY) : 0;
  document.getElementById("ms-stats").innerHTML = `
    <div class="ov"><b>${list.length}</b><span>milestones reached</span></div>
    <div class="ov"><b>${years ? years.toFixed(0) : "–"}</b><span>years since #1</span></div>
    ${fastest ? `<div class="ov"><b style="color:${msColor(fastest.n)}">${span(fastest.gap)}</b><span>fastest 50 · ${fastest.n - STEP}→${fastest.n}</span></div>` : ""}
    ${slowest ? `<div class="ov"><b style="color:${msColor(slowest.n)}">${span(slowest.gap)}</b><span>slowest 50 · ${slowest.n - STEP}→${slowest.n}</span></div>` : ""}`;

  // Gráfica acumulada: los completados sin fecha (sobre todo los antiguos) se suman al principio
  (function chart() {
    const dated = entries.filter(e => e.finished).map(e => toDate(e.finished).getTime()).sort((a, b) => a - b);
    if (dated.length < 2) return;
    const offset = total - dated.length;
    const x0 = dated[0], x1 = Date.now();
    const W = 1000, H = 220, P = { l: 44, r: 16, t: 14, b: 26 };
    const X = t => P.l + (t - x0) / (x1 - x0) * (W - P.l - P.r);
    const Y = v => H - P.b - v / Math.max(total, next) * (H - P.t - P.b);
    let d = `M${X(x0).toFixed(1)},${Y(offset).toFixed(1)}`;
    dated.forEach((t, i) => { d += `L${X(t).toFixed(1)},${Y(offset + i + 1).toFixed(1)}`; });
    d += `L${X(x1).toFixed(1)},${Y(total).toFixed(1)}`;
    const area = `${d}L${X(x1).toFixed(1)},${Y(0)}L${X(x0).toFixed(1)},${Y(0)}Z`;
    let grid = "";
    const top = Math.max(total, next), gstep = top > 600 ? 250 : top > 200 ? 50 : 25;
    for (let v = 0; v <= top; v += gstep) {
      grid += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${P.l - 8}" y="${Y(v) + 4}" class="yl">${v}</text>`;
    }
    const y0 = new Date(x0).getFullYear(), y1 = new Date(x1).getFullYear();
    const stepY = y1 - y0 > 12 ? 4 : 2;
    for (let y = Math.ceil(y0 / stepY) * stepY; y <= y1; y += stepY) {
      const t = new Date(y, 0, 1).getTime();
      if (t > x0) grid += `<text x="${X(t)}" y="${H - 6}" class="xl">${y}</text>`;
    }
    const dots = list.filter(m => m.date).map(m =>
      `<circle cx="${X(toDate(m.date).getTime()).toFixed(1)}" cy="${Y(m.n).toFixed(1)}" r="5" fill="${msColor(m.n)}"><title>#${m.n} · ${esc(m.title)} · ${fmtDate(m.date)}</title></circle>`).join("");
    document.getElementById("ms-chart").innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative ${N} completed, reaching ${total}">
        ${grid}<path d="${area}" class="area"/><path d="${d}" class="line"/>${dots}
      </svg>`;
  })();

  // Tiras de hitos, de dos en dos (más el próximo, pendiente)
  const tile = (m, side) => {
    const c = msColor(m.n);
    const img = m.img.src ? `<img src="${esc(m.img.src)}" alt="" loading="lazy" style="${Hub.frameStyle(m.img.x, m.img.y, m.img.zoom)}">` : "";
    return `<a class="ms-tile ${side}" href="${Hub.malUrl(m.malId, K.kind)}" target="_blank" rel="noopener" style="--mc:${c}"
        aria-label="Milestone ${m.n}: ${esc(m.title)}">
      <span class="ms-img">${img}</span>
      <span class="ms-badge"><b>${m.n}</b></span>
      <span class="ms-info">
        <b>${esc(m.title)}</b>
        <span>${fmtDate(m.date)}${m.score ? ` · <i style="background:${colorFor(m.score)}">${m.score}</i>` : ""}</span>
        ${m.gap != null ? `<small>+${STEP} in ${span(m.gap)}</small>` : ""}
      </span>
    </a>`;
  };
  const pending = side => `<div class="ms-tile ${side} pending" style="--mc:${msColor(next)}">
      <span class="ms-img"><span class="ms-pending-text">${next - total} to go</span></span>
      <span class="ms-badge"><b>${next}</b></span>
    </div>`;

  const items = [...list.map(m => ({ m })), { pending: true }];
  let html = "";
  for (let i = 0; i < items.length; i += 2) {
    const pair = items.slice(i, i + 2);
    const rowColor = pair[0].pending ? msColor(next) : msColor(pair[0].m.n);
    html += `<div class="ms-row${pair.length === 1 ? " single" : ""}" style="--mc:${rowColor}">` +
      pair.map((it, k) => it.pending ? pending(k ? "right" : "left") : tile(it.m, k ? "right" : "left")).join("") +
      `</div>`;
  }
  document.getElementById("ms-rows").innerHTML = html;
})();
