// Añade a todas las páginas del editor la pestaña Templates y la vuelta a la zona privada.
(function () {
  const bar = document.querySelector(".ed-bar .wrap"), tabs = [...document.querySelectorAll(".ed-bar .tab")];
  if (!bar || !tabs.length) return;
  const link = (cls, href, text) => Object.assign(document.createElement("a"), { className: cls, href, textContent: text });
  const on = /\/editor-templates(\.html)?$/.test(location.pathname);
  const t = link("tab" + (on ? " on" : ""), "editor-templates.html", "Templates");
  if (on) t.setAttribute("aria-current", "page");
  tabs.at(-1).after(t);
  // En el móvil las pestañas van en una fila que se desliza
  const nav = document.createElement("nav");
  nav.className = "ed-tabs"; nav.setAttribute("aria-label", "Editor");
  tabs[0].before(nav); nav.append(...tabs, t);
  nav.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "center" });
  const cloud = window.EditorCloud && !EditorCloud.isLocal;
  if (cloud) bar.prepend(link("ed-back", "private.html#/editor", "← Privada"));
})();
