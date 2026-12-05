// All-Time Top: agrupa tus animes por franquicia y calcula el ranking. Lo usan la web pública y el editor,
// así los dos ven exactamente los mismos grupos.
//
// data/alltime.json
//   order    ["g123", …]          tu ranking de la edición en curso (claves de grupo, mejor primero)
//   known    {malId: clave}       último grupo de cada anime: mantiene las claves estables cuando una franquicia crece
//   groups   {clave: {name, cover}}  nombre y portada (malId) elegidos a mano
//   pins     {malId: clave}       anime movido o separado a mano (sus relaciones de AniList se ignoran)
//   merges   {claveA: claveB}     grupo A unido a mano dentro de B
//   include  {malId: true}        excepciones: películas, OVA, specials… que sí cuentan en la nota de su franquicia
//   exclude  {malId: true}        al revés: entries que no cuentan aunque les tocara (spin-offs, temporadas sueltas…)
//   versions [{n, closedAt, items: [{key, name, malId, cover, crop, mean, score, members: [[malId, nota(, 0 = no cuenta en la media)], …]}]}]  ediciones cerradas
window.AllTime = (function () {
  const COUNTED = new Set(["TV"]);
  // Nota publicada: media ponderada hacia las mejores temporadas. Se ordenan de mejor a peor y la mejor pesa n,
  // la siguiente n-1… y la peor 1. Un anime suelto queda igual; una franquicia con todas las temporadas iguales,
  // también (no hay premio por tener muchas). Solo sube la franquicia irregular: sus temporadas flojas pesan menos.
  function weighted(scores) {
    const s = [...scores].sort((a, b) => b - a), n = s.length;
    let num = 0, den = 0;
    s.forEach((x, i) => { num += x * (n - i); den += n - i; });
    return den ? num / den : 0;
  }
  const EMPTY = () => ({ order: [], known: {}, groups: {}, pins: {}, merges: {}, include: {}, exclude: {}, versions: [] });

  async function load() {
    const [hub, rel, data] = await Promise.all([
      Hub.load(),
      Hub.getJson("data/relations.json", { relations: {} }),
      Hub.getJson("data/alltime.json", EMPTY())
    ]);
    return { entries: hub.entries.filter(e => !e.hidden), relations: rel.relations || {}, data: { ...EMPTY(), ...data } };
  }

  const resolve = (merges, k) => { const seen = new Set(); while (merges[k] && !seen.has(k)) { seen.add(k); k = merges[k]; } return k; };
  const airKey = e => e.aired || (e.year ? e.year + "-12-31" : "9999");

  // Devuelve {groups: Map(clave -> grupo), known: {malId: clave}}
  function build(entries, relations, data) {
    const pins = data.pins || {}, known = data.known || {}, merges = data.merges || {};
    const parent = new Map();
    const find = x => { if (!parent.has(x)) parent.set(x, x); while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const free = entries.filter(e => !pins[e.malId]);
    for (const e of free) {
      find(e.malId);
      for (const r of relations[e.malId] || []) if (!pins[r]) parent.set(find(r), find(e.malId));
    }
    // Animes que AniList no conoce: se unen al anime cuyo título es el comienzo del suyo
    // ("Re:Zero kara Hajimeru Isekai Seikatsu - Hyouketsu no Kizuna" -> "Re:Zero kara Hajimeru Isekai Seikatsu")
    const titles = free.map(e => [(e.malTitle || e.title).toLowerCase(), e.malId]).sort((a, b) => b[0].length - a[0].length);
    for (const e of free) {
      if (relations[e.malId]) continue;
      const t = (e.malTitle || e.title).toLowerCase();
      const hit = titles.find(([p, id]) => id !== e.malId && p.length >= 5 && t.length > p.length && t.startsWith(p) && /^[\s:\-–!(]/.test(t.slice(p.length)));
      if (hit) parent.set(find(e.malId), find(hit[1]));
    }
    const comps = new Map();
    for (const e of free) { const r = find(e.malId); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(e); }

    // Cada componente se queda con la clave que ya tenían la mayoría de sus animes; los grandes eligen primero
    const keyOf = {}, taken = new Set();
    for (const list of [...comps.values()].sort((a, b) => b.length - a.length)) {
      const votes = new Map();
      for (const e of list) { const k = known[e.malId]; if (k) votes.set(k, (votes.get(k) || 0) + 1); }
      let key = [...votes.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(v => v[0]).find(k => !taken.has(k));
      if (!key) {
        const min = Math.min(...list.map(e => e.malId));
        key = "g" + min;
        for (let i = 2; taken.has(key); i++) key = `g${min}-${i}`;
      }
      taken.add(key);
      for (const e of list) keyOf[e.malId] = key;
    }
    for (const e of entries) if (pins[e.malId]) keyOf[e.malId] = pins[e.malId];

    const groups = new Map();
    for (const e of entries) {
      const key = resolve(merges, keyOf[e.malId]);
      if (!groups.has(key)) groups.set(key, { key, members: [] });
      groups.get(key).members.push(e);
    }
    for (const g of groups.values()) finish(g, data.groups?.[g.key], data.include || {}, data.exclude || {});
    for (const g of groups.values()) g.score = weighted(g.members.filter(e => e.counted).map(e => e.score));
    return { groups, known: keyOf };
  }

  // Nombre, portada y media de un grupo
  function finish(g, custom = {}, include = {}, exclude = {}) {
    g.members.sort((a, b) => airKey(a).localeCompare(airKey(b)) || a.malId - b.malId);
    const main = g.members.find(e => e.type === "TV") || g.members[0];
    const coverE = g.members.find(e => e.malId === custom?.cover) || main;
    g.name = custom?.name || main.title;
    g.autoName = main.title;
    g.malId = main.malId;
    g.cover = coverE.cover;
    g.crop = coverE.crop;
    g.coverId = coverE.malId;
    // Si la franquicia tiene temporadas TV, la media solo usa las temporadas TV: películas, OVA, ONA, Specials…
    // son extras que alterarían la nota, salvo las excepciones que actives a mano. Sin ninguna TV, cuentan todas.
    g.hasTV = g.members.some(e => e.type === "TV");
    const base = g.hasTV ? g.members.filter(e => COUNTED.has(e.type) || include[e.malId]) : g.members;
    // Lo que quitas a mano (un spin-off que no es secuela directa…). Siempre queda al menos una entry contando.
    let counted = base.filter(e => !exclude[e.malId]);
    if (!counted.length) counted = base;
    for (const e of g.members) {
      e.counted = counted.includes(e);
      e.byDefault = g.hasTV ? COUNTED.has(e.type) : true;   // si contaría sin excepciones
      e.exception = e.counted !== e.byDefault;               // lo cambiaste tú (contar o no contar)
    }
    g.mean = counted.reduce((s, e) => s + e.score, 0) / counted.length;
    g.counted = counted.length;
    g.count = g.members.length;
  }

  // Ranking de la edición en curso: [ranked] según tu orden, y los grupos que aún no has colocado
  function rank(groups, order) {
    const seen = new Set();
    const ranked = [];
    for (const k of order || []) if (groups.has(k) && !seen.has(k)) { seen.add(k); ranked.push(groups.get(k)); }
    const unranked = [...groups.values()].filter(g => !seen.has(g.key)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return { ranked, unranked };
  }

  // Puesto sugerido (índice 0) para un grupo nuevo según su nota ponderada: justo después de los que tienen igual o más
  function suggest(ranked, g) {
    const i = ranked.findIndex(r => r.score < g.score);
    return i < 0 ? ranked.length : i;
  }

  // Foto de una edición cerrada
  function snapshot(ranked) {
    return ranked.map(g => ({
      key: g.key, name: g.name, malId: g.malId, cover: g.cover, crop: g.crop || undefined,
      mean: Math.round(g.mean * 100) / 100, score: Math.round(g.score * 100) / 100, members: g.members.map(e => e.counted ? [e.malId, e.score] : [e.malId, e.score, 0])
    }));
  }

  // Movimiento de cada puesto respecto a la edición anterior: {type: "new"|"up"|"down"|"same", n}
  // Un grupo cuenta como el mismo si tiene la misma clave o comparte algún anime (franquicias que crecen).
  function movement(items, prev) {
    const out = new Map();
    if (!prev) return out;
    const pos = new Map(prev.items.map((p, i) => [p.key, i]));
    const byMember = new Map();
    prev.items.forEach((p, i) => (p.members || []).forEach(([id]) => byMember.set(id, i)));
    items.forEach((g, i) => {
      let was = pos.get(g.key);
      if (was === undefined) {
        const ids = g.members.map(m => Array.isArray(m) ? m[0] : m.malId);
        const hits = ids.map(id => byMember.get(id)).filter(x => x !== undefined);
        if (hits.length) was = Math.min(...hits);
      }
      if (was === undefined) out.set(g.key, { type: "new" });
      else if (was > i) out.set(g.key, { type: "up", n: was - i });
      else if (was < i) out.set(g.key, { type: "down", n: i - was });
      else out.set(g.key, { type: "same" });
    });
    return out;
  }

  function moveHtml(m) {
    if (!m) return "";
    if (m.type === "new") return '<span class="mv new">NEW!</span>';
    if (m.type === "up") return `<span class="mv up" title="Up ${m.n}">▲${m.n}</span>`;
    if (m.type === "down") return `<span class="mv down" title="Down ${m.n}">▼${m.n}</span>`;
    return '<span class="mv same" title="Same position">=</span>';
  }

  return { load, build, rank, suggest, snapshot, movement, moveHtml, finish, weighted, EMPTY };
})();
