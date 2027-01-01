// Iconos propios de cada género (SVG de 64×64 dibujados para el hub): insignia de color + dibujo en blanco.
// Clases: w = relleno blanco, l = línea blanca, k = línea del color oscuro, d = relleno oscuro, y = acento.
window.GenreIcons = (function () {
  const heart = (x, y, s, c = "y") => `<path class="${c}" transform="translate(${x} ${y}) scale(${s})" d="M0 9C-12 1-10-8-5-8c3 0 5 3 5 4 0-1 2-4 5-4 5 0 7 9-5 17z"/>`;
  const star = (x, y, s, c = "y") => `<path class="${c}" transform="translate(${x} ${y}) scale(${s})" d="M0-10l2.9 6.6 7.1.7-5.4 4.7 1.7 7L0 5.3l-6.3 3.7 1.7-7L-10-2.7l7.1-.7z"/>`;
  const spark = (x, y, s, c = "y") => `<path class="${c}" transform="translate(${x} ${y}) scale(${s})" d="M0-10C1-2 2-1 10 0 2 1 1 2 0 10-1 2-2 1-10 0-2-1-1-2 0-10z"/>`;
  const sword = `<path class="w" d="M51 12l-1 9-23 23-7-7 23-23z"/><path class="l" d="M16 34l14 14M22 42l-8 8"/><path class="k thin" d="M46 18L26 38"/>`;

  const ICONS = {
    "Action": ["#ff6a3d", "#c81d25", `${sword}<g transform="matrix(-1 0 0 1 64 0)">${sword}</g>`],
    "Adventure": ["#3ecf8e", "#0b7a5b", `<circle class="l" cx="32" cy="32" r="20"/><path class="w" d="M43 21l-7 15-8-8z"/><path class="y" d="M21 43l7-15 8 8z"/><circle class="d" cx="32" cy="32" r="2.5"/><path class="l thin" d="M32 12v4M32 48v4M12 32h4M48 32h4"/>`],
    "Avant Garde": ["#3a3a55", "#14141f", `<circle fill="#ff4b6e" cx="25" cy="25" r="12"/><path fill="#ffd43b" d="M38 18l14 26H26z" opacity=".95"/><path fill="#38b6ff" d="M12 52a14 14 0 0 1 28 0z"/><path class="l" d="M43 13l8-3M14 42l36-22"/>`],
    "Award Winning": ["#ffcf3f", "#d98a00", `<path class="l" d="M22 17h-8c0 9 4 13 10 13M42 17h8c0 9-4 13-10 13"/><path class="w" d="M21 12h22v14c0 7-5 11-11 11s-11-4-11-11zM29 36h6v8h-6zM21 52c0-5 4-8 8-8h6c4 0 8 3 8 8z"/>${star(32, 23, .7, "d")}`],
    "Boys Love": ["#4f9dff", "#2b4fc4", `<circle class="l" cx="25" cy="40" r="9"/><circle class="l" cx="39" cy="40" r="9"/><path class="l" d="M19 33l-7-8M12 33v-8h8M45 33l7-8M52 33v-8h-8"/>${heart(32, 19, .95, "w")}`],
    "Comedy": ["#ffd43b", "#f08c00", `<circle class="w" cx="32" cy="32" r="20"/><path class="k" d="M20 28q4-6 8 0M36 28q4-6 8 0"/><path class="d" d="M20 34h24c0 8-5 13-12 13s-12-5-12-13z"/><path fill="#ff7b7b" d="M25 44c2-4 12-4 14 0-4 4-10 4-14 0z"/><path fill="#45b8ff" d="M15 30c-5 5-6 10-2 11s5-4 2-11zM49 30c5 5 6 10 2 11s-5-4-2-11z"/>`],
    "Drama": ["#a66bff", "#5a2ca0", `<g transform="rotate(12 42 36)"><path class="y" d="M31 20q11 5 22 0v16c0 9-6 15-11 15s-11-6-11-15z"/><path class="k" d="M43 31h5M38 45q5-6 9 0"/></g><g transform="rotate(-8 24 28)"><path class="w" d="M12 13q12 5 24 0v17c0 10-6 16-12 16s-12-6-12-16z"/><path class="k" d="M16 25q2.5-4 5 0M27 25q2.5-4 5 0"/><path class="d" d="M17 32h14c0 5-3 8-7 8s-7-3-7-8z"/></g>`],
    "Ecchi": ["#ff8fc0", "#e0387f", `<circle class="w" cx="31" cy="34" r="19"/><path class="k" d="M18 31q4-5 8 0M36 31h8"/><path fill="#ff8fb5" d="M16 37h8v4h-8zM38 37h8v4h-8z"/><path class="k" d="M26 43q5 5 10 0"/>${heart(48, 17, .9)}`],
    "Erotica": ["#d6336c", "#6a0f35", `<path class="w" d="M10 31c8-4 12-12 17-12 3 0 4 2 5 2s2-2 5-2c5 0 9 8 17 12-5 9-13 16-22 16S15 40 10 31z"/><path class="k" d="M12 31c8 1 13-2 20 0 7-2 12 1 20 0"/>${spark(49, 15, .7)}`],
    "Fantasy": ["#7a6bff", "#3b2a9e", `<ellipse class="w" cx="32" cy="46" rx="21" ry="6"/><path class="w" d="M38 10c-9 5-14 18-18 34 7 4 17 4 24 0-2-10-5-16-9-22l8-3c0-4-2-7-5-9z"/><path class="y" d="M21.5 38c6 3 14 3 21 0l1.5 6c-7 4-17 4-24 0z"/>${spark(15, 21, .8)}${spark(50, 32, .6)}`],
    "Girls Love": ["#ff9ad5", "#c2379a", `<circle class="l" cx="25" cy="31" r="9"/><circle class="l" cx="39" cy="31" r="9"/><path class="l" d="M22 40v13M17 47h10M42 40v13M37 47h10"/>${heart(32, 14, .8, "w")}`],
    "Gourmet": ["#ffa94d", "#d9480f", `<path class="l" d="M36 30l14-19M29 30l12-19"/><path class="y" d="M15 32c0-6 5-8 9-5 3-4 9-4 12 0 5-3 11-1 12 5z"/><path class="w" d="M10 31h44c0 10-5 16-12 19v3H22v-3c-7-3-12-9-12-19z"/><path class="k" d="M18 38q4 4 7 0t7 0 7 0 7 0"/>`],
    "Hentai": ["#8d1b3d", "#3d0a1c", `<circle class="w" cx="32" cy="32" r="21"/><circle fill="none" stroke="#e03131" stroke-width="4" cx="32" cy="32" r="18"/><text x="31" y="38" text-anchor="middle" font-family="Baloo 2,Arial,sans-serif" font-weight="800" font-size="15" fill="#3d0a1c">18+</text>`],
    "Horror": ["#5c6370", "#17191f", `<path class="w" d="M32 11c-12 0-20 8-20 19 0 7 3 11 8 13v9h24v-9c5-2 8-6 8-13 0-11-8-19-20-19z"/><circle class="d" cx="24" cy="31" r="5.5"/><circle class="d" cx="40" cy="31" r="5.5"/><circle fill="#ff3b3b" cx="24" cy="31" r="2"/><circle fill="#ff3b3b" cx="40" cy="31" r="2"/><path class="d" d="M32 36l3 6h-6z"/><path class="k" d="M27 46v6M32 46v6M37 46v6"/>`],
    "Josei": ["#e07a9b", "#8c2f5b", `<path class="y" d="M26 26V16l12-6v16z"/><path class="w" d="M24 26h16v9H24zM21 35h22v17H21z"/><path class="k" d="M21 41h22"/>${spark(48, 20, .7, "w")}`],
    "Kids": ["#5fd3f3", "#1b84c4", `<circle class="w" cx="17" cy="19" r="7"/><circle class="w" cx="47" cy="19" r="7"/><circle class="y" cx="17" cy="19" r="3"/><circle class="y" cx="47" cy="19" r="3"/><circle class="w" cx="32" cy="33" r="19"/><ellipse class="y" cx="32" cy="40" rx="9" ry="7"/><circle class="d" cx="24" cy="29" r="2.7"/><circle class="d" cx="40" cy="29" r="2.7"/><ellipse class="d" cx="32" cy="37" rx="3.2" ry="2.2"/><path class="k thin" d="M32 39v3M28 43q4 3 8 0"/>`],
    "Mystery": ["#4c6ef5", "#1b2a6b", `<circle class="w" cx="28" cy="27" r="16"/><path class="l fat" d="M40 40l11 11"/><path class="k" d="M23 24c0-7 11-7 11 0 0 4-5 4-5 8"/><circle class="d" cx="29" cy="37" r="2"/>`],
    "Romance": ["#ff6b8f", "#d4084f", `${heart(30, 32, 2.1, "w")}${heart(48, 18, .8)}<path class="k thin" d="M17 27c0-5 3-7 6-7"/>`],
    "Sci-Fi": ["#22b8cf", "#1d3f8f", `<g transform="rotate(40 32 32)"><path class="y" d="M27 46h10l-5 11z"/><path class="w" d="M32 7c8 7 10 16 10 23v15H22V30c0-7 2-16 10-23z"/><path class="w" d="M22 32l-8 9v8l8-5zM42 32l8 9v8l-8-5z"/><circle class="d" cx="32" cy="27" r="5"/><path class="k" d="M22 39h20"/></g>${spark(15, 18, .6, "w")}`],
    "Seinen": ["#5a7184", "#22313f", `<path class="w" d="M14 13l18 7 18-7v9L37 33l-5-9-5 9-13-11z"/><path class="y" d="M27 23h10l-2 7 5 17-8 7-8-7 5-17z"/><path class="k thin" d="M27 41l10-7M26 47l12-8"/>`],
    "Shoujo": ["#ffa8cf", "#e8559a", `<path class="w" d="M30 29C22 16 11 15 11 21v16c0 6 11 5 19-4zM34 29c8-13 19-14 19-8v16c0 6-11 5-19-4z"/><path class="w" d="M29 34l-8 18 7-2 4-12 4 12 7 2-8-18z"/><rect class="y" x="26" y="24" width="12" height="13" rx="4"/>${spark(32, 13, .6, "w")}`],
    "Shounen": ["#ff9f1c", "#e03616", `<path class="w" d="M33 8c2 9 15 14 15 29 0 10-7 17-16 17s-16-7-16-16c0-7 4-11 6-17 3 2 4 5 4 8 5-5 8-12 7-21z"/><path class="y" d="M33 29c1 5 8 8 8 15 0 6-4 10-9 10s-9-4-9-9c0-4 2-6 4-9 1 1 2 3 2 4 3-3 4-7 4-11z"/>`],
    "Slice of Life": ["#9bd770", "#4a9c3f", `<path class="l" d="M25 10q-4 4 0 8t0 7M35 10q-4 4 0 8t0 7"/><path class="l" d="M44 32c10-2 10 12-2 12"/><path class="w" d="M14 29h32v9c0 8-6 13-13 13h-6c-7 0-13-5-13-13z"/><path class="l" d="M12 54h36"/>${heart(30, 39, .7, "d")}`],
    "Sports": ["#ff922b", "#b8480b", `<circle class="w" cx="32" cy="32" r="20"/><path class="k" d="M12 32h40M32 12v40M18 18c9 8 9 20 0 28M46 18c-9 8-9 20 0 28"/>`],
    "Supernatural": ["#8ea2ff", "#4b3fb0", `<path class="w" d="M32 10c-11 0-17 8-17 18v25l6-5 5.5 5 5.5-5 5.5 5 5.5-5 6 5V28c0-10-6-18-17-18z"/><ellipse class="d" cx="26" cy="28" rx="3" ry="4.5"/><ellipse class="d" cx="38" cy="28" rx="3" ry="4.5"/><ellipse class="d" cx="32" cy="38" rx="3" ry="4"/>${spark(51, 17, .6)}`],
    "Suspense": ["#e8590c", "#5f1a0a", `<circle class="w" cx="29" cy="38" r="16"/><path class="w" d="M34 18l10 7-5 7-10-7z"/><path class="l" d="M40 20c3-8 8-7 10-4"/>${star(51, 17, .75)}<path class="k" d="M29 28v10l6 5"/>`]
  };
  const OTHER = ["#9aa0a6", "#5f6368", star(32, 32, 1.9, "w")];   // género nuevo de MAL sin dibujo todavía

  let n = 0;
  function svg(name) {
    const [a, b, art] = Object.hasOwn(ICONS, name) ? ICONS[name] : OTHER;
    const id = "gi" + (++n);
    return `<svg class="gi" viewBox="0 0 64 64" aria-hidden="true" style="--gd:${b}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#${id})"/>${art}</svg>`;
  }
  const colors = name => (Object.hasOwn(ICONS, name) ? ICONS[name] : OTHER).slice(0, 2);
  return { svg, colors, names: Object.keys(ICONS) };
})();
