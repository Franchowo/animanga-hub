// =====================================================================
// TU LISTA (data/library.json) — registro completo de anime y manga
// ---------------------------------------------------------------------
// La genera tools/sync_mal.py cada 3 horas a partir de MyAnimeList, con
// TODOS los estados (no solo completados). Aquí se usa para:
// - _masterData: lo que el ranker, el planificador y el calificador llaman
//   "mi lista" (solo los completados);
// - la pantalla Registro: buscar, filtrar y exportar en varios formatos;
// - la copia completa: lista + lo guardado en Sheets + lo de este dispositivo.
// =====================================================================

let _library = null;
let _libraryPromise = null;
let _ownedMalIds = new Set();
const ownsMalId = id => !!id && _ownedMalIds.has(id);

function loadLibrary() {
    if (!_libraryPromise) {
        _libraryPromise = fetch('data/library.json', { cache: 'no-cache' })
            .then(r => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then(lib => {
                _library = lib;
                const done = lib.anime.filter(a => a.status === 'completed');
                _ownedMalIds = new Set(done.map(a => a.id));
                _masterData = done.map(a => ({
                    anime: a.title,
                    titleEn: a.titleEn,
                    season: a.season,
                    year: a.year,
                    studio: a.studios.join(', '),
                    score: a.score,
                    malId: a.id,
                    anilistId: null
                }));
                return lib;
            })
            .catch(err => {
                _libraryPromise = null;
                throw err;
            });
    }
    return _libraryPromise;
}

// Mismo nombre que usaban los módulos: ejecuta el callback con la lista cargada.
function initMasterDataFetch(callback = () => {}) {
    loadLibrary()
        .then(() => callback())
        .catch(err => showViewError(`No se pudo cargar tu lista (${err.message}).`));
}

// sheets-api.js la llama al vaciar la cola sin conexión. La lista ya no vive en Sheets.
function invalidateList() {}

// ---------------------------------------------------------------------
// PANTALLA "REGISTRO"
// ---------------------------------------------------------------------
const LIB_STATUS = {
    watching: { anime: 'Viendo', manga: 'Leyendo', mal: ['Watching', 'Reading'] },
    completed: { anime: 'Completado', manga: 'Completado', mal: ['Completed', 'Completed'] },
    on_hold: { anime: 'En pausa', manga: 'En pausa', mal: ['On-Hold', 'On-Hold'] },
    dropped: { anime: 'Abandonado', manga: 'Abandonado', mal: ['Dropped', 'Dropped'] },
    planned: { anime: 'Pendiente de ver', manga: 'Pendiente de leer', mal: ['Plan to Watch', 'Plan to Read'] }
};
const LIB_PAGE = 60;
const LIB_SORTS = {
    title: (a, b) => a.title.localeCompare(b.title),
    score: (a, b) => b.score - a.score || a.title.localeCompare(b.title),
    finished: (a, b) => (b.finished || '').localeCompare(a.finished || '') || a.title.localeCompare(b.title),
    year: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title)
};
const libView = { kind: 'anime', status: 'all', query: '', sort: 'title', shown: LIB_PAGE };

const libStatusLabel = (entry, kind) => (LIB_STATUS[entry.status] || { [kind]: entry.status })[kind];
const libDate = iso => (iso ? iso.split('-').reverse().join('/') : '');
const libPlain = s =>
    String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

function libFiltered() {
    const q = libPlain(libView.query.trim());
    return _library[libView.kind]
        .filter(e => libView.status === 'all' || e.status === libView.status)
        .filter(e => !q || libPlain(`${e.title} ${e.titleEn || ''} ${(e.studios || e.magazines || []).join(' ')}`).includes(q))
        .sort(LIB_SORTS[libView.sort]);
}

function setLibView(change) {
    Object.assign(libView, { shown: LIB_PAGE }, change);
    renderLibrary();
}

function renderLibrary() {
    if (!_library) return;
    const kind = libView.kind,
        all = _library[kind];
    const synced = new Date(_library.syncedAt);
    document.getElementById('libSynced').textContent =
        `${_library.anime.length} animes y ${_library.manga.length} mangas · último cambio en tu lista: ` +
        synced.toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });
    document.querySelectorAll('#libKind button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));

    const counts = all.reduce((m, e) => ({ ...m, [e.status]: (m[e.status] || 0) + 1 }), {});
    document.getElementById('libStatus').innerHTML = [['all', 'Todo', all.length]]
        .concat(Object.keys(LIB_STATUS).map(s => [s, LIB_STATUS[s][kind], counts[s] || 0]))
        .map(
            ([id, label, n]) =>
                `<button type="button" class="lib-chip" aria-pressed="${libView.status === id}" onclick="setLibView({ status: '${id}' })">${label} <b>${n}</b></button>`
        )
        .join('');

    const list = libFiltered();
    const box = document.getElementById('libList');
    if (!list.length) {
        box.innerHTML = emptyStateHTML({ art: 'search', title: 'Nada con ese filtro', text: 'Prueba con otro título u otro estado.' });
    } else {
        box.innerHTML = list
            .slice(0, libView.shown)
            .map(e => {
                const total = kind === 'anime' ? e.episodes : e.chapters;
                const unit = kind === 'anime' ? 'ep.' : 'cap.';
                const progress = total && e.progress === total ? `${total} ${unit}` : `${e.progress}/${total || '?'} ${unit}`;
                const facts = [e.type, e.year, (e.studios || e.magazines || []).join(', ')].filter(Boolean).join(' · ');
                const dates = [libDate(e.started), libDate(e.finished)].some(Boolean)
                    ? `${libDate(e.started) || '¿?'} → ${libDate(e.finished) || '…'}`
                    : '';
                return `<li class="lib-row" data-status="${esc(e.status)}">
                    <img src="${esc(String(e.cover || '').replace(/l(\.\w+)$/, '$1'))}" alt="" loading="lazy" onerror="this.onerror=null; this.src='${FALLBACK_IMG}';">
                    <div class="lib-main">
                        <a href="https://myanimelist.net/${kind}/${Number(e.id)}" target="_blank" rel="noopener">${esc(e.title)}</a>
                        <span class="lib-facts">${esc(facts)}</span>
                        <span class="lib-facts"><i class="lib-dot"></i>${esc(libStatusLabel(e, kind))} · ${esc(progress)}${dates ? ` · ${esc(dates)}` : ''}</span>
                    </div>
                    <strong class="lib-score" aria-label="${e.score ? `Nota ${e.score}` : 'Sin nota'}">${e.score || '–'}</strong>
                </li>`;
            })
            .join('');
    }
    const more = document.getElementById('libMore');
    more.hidden = list.length <= libView.shown;
    more.textContent = `Mostrar más (${list.length - libView.shown} restantes)`;
}

// ---------------------------------------------------------------------
// EXPORTAR
// ---------------------------------------------------------------------
const todayStamp = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const exportName = (what, ext) => `animanga-${what}-${todayStamp()}.${ext}`;
const textBlob = (text, type) => new Blob([text], { type: `${type};charset=utf-8` });

const LIB_COLUMNS = {
    anime: [
        ['Título', e => e.title],
        ['Título en inglés', e => e.titleEn || ''],
        ['Tipo', e => e.type || ''],
        ['Estado', e => libStatusLabel(e, 'anime')],
        ['Nota', e => e.score || ''],
        ['Episodios vistos', e => e.progress],
        ['Episodios', e => e.episodes || ''],
        ['Temporada', e => seasonLabel(e.season)],
        ['Año', e => e.year || ''],
        ['Estudio', e => e.studios.join(', ')],
        ['Géneros', e => e.genres.join(', ')],
        ['Empezado', e => e.started || ''],
        ['Terminado', e => e.finished || ''],
        ['MAL ID', e => e.id],
        ['Enlace', e => `https://myanimelist.net/anime/${e.id}`]
    ],
    manga: [
        ['Título', e => e.title],
        ['Título en inglés', e => e.titleEn || ''],
        ['Tipo', e => e.type || ''],
        ['Estado', e => libStatusLabel(e, 'manga')],
        ['Nota', e => e.score || ''],
        ['Capítulos leídos', e => e.progress],
        ['Capítulos', e => e.chapters || ''],
        ['Tomos leídos', e => e.progressVolumes],
        ['Tomos', e => e.volumes || ''],
        ['Año', e => e.year || ''],
        ['Revista', e => e.magazines.join(', ')],
        ['Géneros', e => e.genres.join(', ')],
        ['Empezado', e => e.started || ''],
        ['Terminado', e => e.finished || ''],
        ['MAL ID', e => e.id],
        ['Enlace', e => `https://myanimelist.net/manga/${e.id}`]
    ]
};
const libTable = kind => [LIB_COLUMNS[kind].map(c => c[0]), ..._library[kind].map(e => LIB_COLUMNS[kind].map(c => c[1](e)))];

// CSV con ";" (lo que espera Excel en español) y BOM para que respete las tildes.
function libraryCsv(kind) {
    const cell = v => {
        let s = String(v ?? '');
        if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`; // que Excel no lo tome por fórmula
        return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return '\uFEFF' + libTable(kind).map(r => r.map(cell).join(';')).join('\r\n');
}

const xmlText = s =>
    String(s ?? '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
        .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Excel de verdad (.xlsx = ZIP de XML): una hoja de anime y otra de manga.
function libraryXlsx() {
    const enc = new TextEncoder(),
        head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const col = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
    const ns = 'http://schemas.openxmlformats.org';
    const sheet = kind => {
        const table = libTable(kind);
        const rows = table
            .map(
                (r, y) =>
                    `<row r="${y + 1}">${r
                        .map((v, x) => {
                            if (v === '') return '';
                            const ref = `r="${col(x)}${y + 1}"${y ? '' : ' s="1"'}`;
                            return typeof v === 'number'
                                ? `<c ${ref}><v>${v}</v></c>`
                                : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>`;
                        })
                        .join('')}</row>`
            )
            .join('');
        const last = `${col(table[0].length - 1)}${table.length}`;
        const widths = table[0].map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i < 2 ? 42 : 15}" customWidth="1"/>`).join('');
        return `${head}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${rows}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
    };
    const files = {
        '[Content_Types].xml': `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
        '_rels/.rels': `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Anime" sheetId="1" r:id="rId1"/><sheet name="Manga" sheetId="2" r:id="rId2"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
        'xl/styles.xml': `${head}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
        'xl/worksheets/sheet1.xml': sheet('anime'),
        'xl/worksheets/sheet2.xml': sheet('manga')
    };
    const zip = makeZip(Object.entries(files).map(([name, text]) => ({ name, data: enc.encode(text) })));
    return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// El formato que importa MyAnimeList (Import → MyAnimeList Import) y que también aceptan AniList y otros.
function libraryMalXml(kind) {
    const isAnime = kind === 'anime';
    const cdata = s => `<![CDATA[${String(s ?? '').replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
    const date = d => d || '0000-00-00';
    const list = _library[kind];
    const count = s => list.filter(e => e.status === s).length;
    const info = isAnime
        ? `<user_export_type>1</user_export_type><user_total_anime>${list.length}</user_total_anime><user_total_watching>${count('watching')}</user_total_watching><user_total_completed>${count('completed')}</user_total_completed><user_total_onhold>${count('on_hold')}</user_total_onhold><user_total_dropped>${count('dropped')}</user_total_dropped><user_total_plantowatch>${count('planned')}</user_total_plantowatch>`
        : `<user_export_type>2</user_export_type><user_total_manga>${list.length}</user_total_manga><user_total_reading>${count('watching')}</user_total_reading><user_total_completed>${count('completed')}</user_total_completed><user_total_onhold>${count('on_hold')}</user_total_onhold><user_total_dropped>${count('dropped')}</user_total_dropped><user_total_plantoread>${count('planned')}</user_total_plantoread>`;
    const items = list
        .map(e => {
            const common = `<my_start_date>${date(e.started)}</my_start_date><my_finish_date>${date(e.finished)}</my_finish_date><my_score>${e.score}</my_score><my_status>${LIB_STATUS[e.status].mal[isAnime ? 0 : 1]}</my_status>`;
            return isAnime
                ? `<anime><series_animedb_id>${e.id}</series_animedb_id><series_title>${cdata(e.title)}</series_title><series_type>${xmlText(e.type)}</series_type><series_episodes>${e.episodes || 0}</series_episodes><my_id>0</my_id><my_watched_episodes>${e.progress}</my_watched_episodes>${common}<update_on_import>1</update_on_import></anime>`
                : `<manga><manga_mangadb_id>${e.id}</manga_mangadb_id><manga_title>${cdata(e.title)}</manga_title><manga_volumes>${e.volumes || 0}</manga_volumes><manga_chapters>${e.chapters || 0}</manga_chapters><my_id>0</my_id><my_read_volumes>${e.progressVolumes}</my_read_volumes><my_read_chapters>${e.progress}</my_read_chapters>${common}<update_on_import>1</update_on_import></manga>`;
        })
        .join('\n');
    return `<?xml version="1.0" encoding="UTF-8" ?>\n<myanimelist>\n<myinfo><user_id></user_id><user_name>${xmlText(_library.user)}</user_name>${info}</myinfo>\n${items}\n</myanimelist>\n`;
}

function libraryText() {
    const block = kind =>
        Object.keys(LIB_STATUS)
            .map(s => {
                const list = _library[kind].filter(e => e.status === s);
                if (!list.length) return '';
                return `## ${LIB_STATUS[s][kind]} (${list.length})\n\n${list.map(e => `- ${e.title}${e.score ? ` — ${e.score}/10` : ''}`).join('\n')}\n`;
            })
            .filter(Boolean)
            .join('\n');
    return `# Anime\n\n${block('anime')}\n# Manga\n\n${block('manga')}`;
}

async function exportLibrary(format) {
    try {
        await loadLibrary();
    } catch (err) {
        return toast(`No se pudo leer tu lista: ${err.message}`, { type: 'error' });
    }
    const make = {
        xlsx: () => [libraryXlsx(), exportName('listas', 'xlsx')],
        'csv-anime': () => [textBlob(libraryCsv('anime'), 'text/csv'), exportName('anime', 'csv')],
        'csv-manga': () => [textBlob(libraryCsv('manga'), 'text/csv'), exportName('manga', 'csv')],
        'mal-anime': () => [textBlob(libraryMalXml('anime'), 'application/xml'), exportName('anime-mal', 'xml')],
        'mal-manga': () => [textBlob(libraryMalXml('manga'), 'application/xml'), exportName('manga-mal', 'xml')],
        json: () => [textBlob(JSON.stringify(_library, null, 1), 'application/json'), exportName('listas', 'json')],
        txt: () => [textBlob(libraryText(), 'text/plain'), exportName('listas', 'txt')]
    }[format];
    const [blob, name] = make();
    downloadBlob(blob, name);
    toast(`Descargado: ${name}`, { type: 'success' });
}

// Copia completa: la lista + todo lo que guardaste en Sheets (también las hojas
// antiguas de OTAKU HUB) + lo que solo existe en este dispositivo.
async function exportFullBackup() {
    const btn = document.getElementById('btnBackup'),
        label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Reuniendo tus datos… ⏳';
    try {
        const sheets = [
            ['calificador', 'calificador', 'CALIFICADOR_STATE'],
            ['planificador', 'planificador', 'PLANIFICADOR_STATE'],
            ['otakuHubAnime', 'master', null],
            ['otakuHubManga', 'manga', 'FULL LIST MANGA'],
            ['otakuHubFavoritos', 'favs', 'FAVS'],
            ['otakuHubTop150', 'top150', 'TOP_150'],
            ['otakuHubRankingAnual', 'annual', 'RANKING_ANUAL']
        ];
        const backup = { app: 'ANIMANGA HUB', version: 1, exportedAt: new Date().toISOString(), library: null, sheets: {}, device: {} };
        const failed = [];
        try {
            backup.library = await loadLibrary();
        } catch (e) {
            failed.push('lista');
        }
        try {
            // Años archivados del ranking anual (pestañas RANKING_ANUAL_<año>).
            const tabs = await postToSheets({ action: 'list_tabs' });
            if (!tabs || tabs.status !== 'success') throw new Error('sin respuesta');
            tabs.data.forEach(t => sheets.push([t, t, t]));
        } catch (e) {
            failed.push('rankings anuales archivados');
        }
        for (const [name, key, sheet] of sheets) {
            try {
                backup.sheets[name] = await sheetsReadOnce(key, sheet);
            } catch (e) {
                backup.sheets[name] = { error: e.message };
                failed.push(name);
            }
        }
        backup.device = {
            [RANKER_KEY]: readStoredJSON(RANKER_KEY, null),
            [PLANTILLAS_KEY]: readStoredJSON(PLANTILLAS_KEY, null),
            [TOPG_KEY]: readStoredJSON(TOPG_KEY, null),
            annual_archive: readStoredJSON('annual_archive', null),
            discover_hidden: readStoredJSON('discover_hidden', null)
        };
        downloadBlob(textBlob(JSON.stringify(backup, null, 1), 'application/json'), exportName('copia-completa', 'json'));
        toast(failed.length ? `Copia descargada, pero falta: ${failed.join(', ')}.` : 'Copia completa descargada.', {
            type: failed.length ? 'error' : 'success'
        });
    } finally {
        btn.disabled = false;
        btn.textContent = label;
    }
}
