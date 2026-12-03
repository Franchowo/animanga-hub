// Fondo animado de todo el hub: la rejilla de puntos de siempre, deslizándose despacio en diagonal.
// Se carga con <script src="assets/bg.js" defer></script> en cada página.
// Respeta "reducir movimiento" (fondo quieto) y se pausa cuando la pestaña no está visible.
(function () {
  const GREY = "#cfc8cc";
  const PINK = "rgba(212, 8, 79, .35)";
  const GAP = 14;                 // rejilla gris
  const ACC_X = 97, ACC_Y = 89;   // rejilla rosa, más abierta
  const SPEED_X = 0.012, SPEED_Y = 0.008; // px por milisegundo (la rosa va 1,6 veces más rápida)

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:block";
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const t0 = performance.now();
  let W = 0, H = 0, DPR = 1, raf = 0, last = 0, greyPattern = null, pinkSprite = null;
  const mod = (a, n) => ((a % n) + n) % n;

  function build() {
    // Patrón con un punto gris: toda la rejilla se pinta de una vez
    const s = Math.round(GAP * DPR), c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d");
    g.fillStyle = GREY; g.beginPath(); g.arc(s / 2, s / 2, 1.4 * DPR, 0, Math.PI * 2); g.fill();
    greyPattern = ctx.createPattern(c, "repeat");
    // Punto rosa pre-renderizado
    const p = Math.ceil(4 * DPR), q = document.createElement("canvas");
    q.width = q.height = p;
    const h = q.getContext("2d");
    h.fillStyle = PINK; h.beginPath(); h.arc(p / 2, p / 2, 1.6 * DPR, 0, Math.PI * 2); h.fill();
    pinkSprite = q;
  }

  function draw(now) {
    const t = reduce.matches ? 0 : now - t0;
    const gs = GAP * DPR;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(mod(t * SPEED_X * DPR - gs / 2, gs), mod(t * SPEED_Y * DPR - gs / 2, gs));
    ctx.fillStyle = greyPattern;
    ctx.fillRect(-gs, -gs, canvas.width + gs * 2, canvas.height + gs * 2);
    ctx.restore();
    const sx = mod(t * SPEED_X * 1.6 + 7, ACC_X) - ACC_X, sy = mod(t * SPEED_Y * 1.6 + 3, ACC_Y) - ACC_Y;
    const half = pinkSprite.width / 2;
    for (let y = sy; y < H + ACC_Y; y += ACC_Y)
      for (let x = sx; x < W + ACC_X; x += ACC_X) ctx.drawImage(pinkSprite, x * DPR - half, y * DPR - half);
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = document.documentElement.clientWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    build(); draw(performance.now());
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ~30 fps: de sobra para un movimiento tan lento
    last = now; draw(now);
  }
  function start() {
    cancelAnimationFrame(raf);
    if (!reduce.matches && !document.hidden) raf = requestAnimationFrame(loop);
    else draw(performance.now());
  }

  function init() {
    document.body.prepend(canvas);
    document.documentElement.classList.add("has-bg");
    resize(); start();
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", start);
    reduce.addEventListener?.("change", start);
  }
  if (document.body) init(); else addEventListener("DOMContentLoaded", init);
})();
