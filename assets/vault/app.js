// =====================================================================
// ZONA PRIVADA · rutas, navegación, portada e instalación
// ---------------------------------------------------------------------
// Cada sección tiene su ruta (private.html#/calificador): el botón "atrás"
// funciona y se puede abrir una sección directamente desde el icono del
// móvil. Quien no tenga la clave solo ve la pantalla de bloqueo; los datos
// los protege el servidor (Apps Script), no esta página.
// =====================================================================

const VIEW_META = {
    hubView: { slug: '', label: 'Inicio', icon: '🏠' },
    calificadorView: { slug: 'calificador', label: 'Calificador', icon: '🎯', desc: 'Puntúa un anime por bloques de episodios.' },
    planificadorView: { slug: 'planificador', label: 'Planificador', icon: '📅', desc: 'Qué quieres ver de cada temporada.' },
    libraryView: { slug: 'registro', label: 'Registro', icon: '🗂️', desc: 'Toda tu lista, con copia de seguridad.' },
    rankerView: { slug: 'opening-ranker', label: 'OP y ED', icon: '⚔️', desc: 'Ordena openings y endings a duelos.' },
    plantillasView: { slug: 'plantillas', label: 'Plantillas', icon: '🎬', desc: 'Imágenes y montaje para tus vídeos.' },
    topGlobalView: { slug: 'top-global', label: 'Top global', icon: '📈', desc: 'Tu top 200 de anime, listo para vídeo.' },
    editorView: { slug: 'editor', label: 'Editor', icon: '✏️', desc: 'Edita y publica la web pública.' }
};

function buildHash(viewId, params = {}) {
    const slug = (VIEW_META[viewId] || VIEW_META.hubView).slug;
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
    return `#/${slug}${query ? '?' + query : ''}`;
}

function parseHash(hash = location.hash) {
    const [path, query] = hash.replace(/^#\/?/, '').split('?');
    const viewId = Object.keys(VIEW_META).find(id => VIEW_META[id].slug === path) || 'hubView';
    return { viewId, params: Object.fromEntries(new URLSearchParams(query || '')) };
}

// --- Avisos de cambios sin guardar: LEAVE_GUARDS[viewId] = { isDirty(), message, discard() }
const LEAVE_GUARDS = {};
function registerLeaveGuard(viewId, guard) {
    LEAVE_GUARDS[viewId] = guard;
}
function hasUnsavedChanges() {
    return Object.values(LEAVE_GUARDS).some(g => g.isDirty());
}
window.addEventListener('beforeunload', e => {
    if (hasUnsavedChanges()) {
        e.preventDefault();
        e.returnValue = '';
    }
});

// --- Navegación ---
let _currentView = null,
    _currentParams = {},
    _restoringHash = false;

function switchView(viewId, params = {}) {
    const hash = buildHash(viewId, params);
    if (location.hash === hash || (hash === '#/' && !location.hash)) showView(viewId, params);
    else location.hash = hash; // el resto lo hace onRouteChange
}

async function onRouteChange() {
    if (_restoringHash) {
        _restoringHash = false;
        return;
    }
    const { viewId, params } = parseHash();
    const guard = LEAVE_GUARDS[_currentView];
    if (_currentView && _currentView !== viewId && guard && guard.isDirty()) {
        const leave = await confirmDialog({
            title: 'Cambios sin guardar',
            message: guard.message,
            confirmText: 'Salir sin guardar',
            cancelText: 'Seguir editando',
            danger: true
        });
        if (!leave) {
            _restoringHash = true;
            location.hash = buildHash(_currentView, _currentParams);
            return;
        }
        if (guard.discard) guard.discard();
    }
    showView(viewId, params);
}
window.addEventListener('hashchange', onRouteChange);

function showView(viewId, params = {}) {
    _currentView = viewId;
    _currentParams = params;
    clearViewErrors();
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === viewId));
    document.querySelectorAll('#privNav a').forEach(a => {
        if (a.dataset.view === viewId) {
            a.setAttribute('aria-current', 'page');
            a.scrollIntoView({ block: 'nearest', inline: 'center' });
        } else a.removeAttribute('aria-current');
    });
    document.title = viewId === 'hubView' ? 'Zona privada · AniManga Hub' : `${VIEW_META[viewId].label} · AniManga Hub`;
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (!getAccessKey()) return; // bloqueado: al entrar se vuelve a llamar

    if (viewId === 'hubView') renderUpcomingEpisodes();
    else if (viewId === 'calificadorView') initMasterDataFetch(() => initCalificadorFetch());
    else if (viewId === 'planificadorView') initMasterDataFetch(() => initPlanificadorFetch());
    else if (viewId === 'libraryView') initMasterDataFetch(() => renderLibrary());
    else if (viewId === 'rankerView') initMasterDataFetch(() => fillRankerYears());
    else if (viewId === 'editorView') renderEditorAccess();
    else if (viewId === 'plantillasView') renderPlantillas();
    else if (viewId === 'topGlobalView') {
        renderTopGlobal();
        topgFillSongs(true);
    }
}

function refreshCurrentView() {
    if (_currentView) showView(_currentView, _currentParams);
}

function buildNavigation() {
    const ids = Object.keys(VIEW_META);
    document.getElementById('privNav').innerHTML = ids
        .map(
            id =>
                `<a href="${buildHash(id)}" data-view="${id}"><span aria-hidden="true">${VIEW_META[id].icon}</span>${VIEW_META[id].label}</a>`
        )
        .join('');
    document.getElementById('hubTiles').innerHTML = ids
        .slice(1)
        .map(
            id => `<a class="tile tile--${VIEW_META[id].slug}" href="${buildHash(id)}">
                <span class="tile-icon" aria-hidden="true">${VIEW_META[id].icon}</span>
                <span class="tile-name">${VIEW_META[id].label}</span>
                <span class="tile-desc">${VIEW_META[id].desc}</span>
            </a>`
        )
        .join('');
}

// --- Instalar como aplicación ---
let _installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    _installPrompt = e;
    document.getElementById('installBox').hidden = false;
});
window.addEventListener('appinstalled', () => {
    document.getElementById('installBox').hidden = true;
});
async function installApp() {
    if (!_installPrompt) return;
    _installPrompt.prompt();
    await _installPrompt.userChoice;
    _installPrompt = null;
    document.getElementById('installBox').hidden = true;
}

document.addEventListener('DOMContentLoaded', () => {
    buildNavigation();
    // El ranker guarda por dónde ibas: abrirlo en ese paso.
    const { viewId, params } = parseHash();
    showView(viewId, params);
    updateOutboxBadge();
    flushOutbox(); // cambios que quedaron en cola sin conexión
});
