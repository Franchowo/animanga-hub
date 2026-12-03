// Añade al editor las pestañas privadas (solo existen en tu ordenador, en la carpeta private/).
// En la web pública no hay servidor local, así que no aparece nada.
(async function () {
  try {
    const r = await fetch("/api/private-tabs").then(r => r.json());
    if (!r.ok || !r.tabs?.length) return;
    const tabs = [...document.querySelectorAll(".ed-bar .tab")];
    const last = tabs[tabs.length - 1];
    if (!last) return;
    for (const t of r.tabs.slice().reverse()) {
      const a = document.createElement("a");
      a.className = "tab" + (location.pathname === t.href ? " on" : "");
      a.href = t.href;
      a.textContent = t.label;
      last.after(a);
    }
  } catch { /* sin servidor local: nada que añadir */ }
})();
