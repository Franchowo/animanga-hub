// Sin zoom en la web ni en la app: pellizco, doble toque (touch-action en base.css), Ctrl + rueda y Ctrl + "+" / "-".
// Ctrl+0 se deja libre a propósito: es la forma de volver al 100 % si el navegador ya estaba ampliado.
(function () {
  const stop = e => e.preventDefault(), on = (t, f) => document.addEventListener(t, f, { passive: false });
  ["gesturestart", "gesturechange"].forEach(t => on(t, stop));            // iPhone
  on("touchmove", e => { if (e.touches.length > 1 && e.cancelable) stop(e); });
  on("wheel", e => { if (e.ctrlKey || e.metaKey) stop(e); });
  on("keydown", e => { if ((e.ctrlKey || e.metaKey) && (["+", "-", "=", "_"].includes(e.key) || /^Numpad(Add|Subtract)$/.test(e.code))) stop(e); });
})();
