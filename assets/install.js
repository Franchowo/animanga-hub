// Hace que el hub se pueda instalar como app y abrir sin conexión (sw.js).
// Solo en la web publicada: en tu ordenador el editor debe ver siempre los archivos recién guardados.
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
