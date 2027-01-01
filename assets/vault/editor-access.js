// =====================================================================
// EDITOR · conexión con GitHub, pestañas y borradores pendientes
// El guardado y la publicación están en ../editor-cloud.js.
// =====================================================================
const EDITOR_PAGES = [
    ['editor.html', 'Yearly Ranks'],
    ['editor-milestones.html', 'Milestones'],
    ['editor-years.html', 'Past Years'],
    ['editor-challenges.html', 'Challenges'],
    ['editor-alltime.html', 'All-Time Top'],
    ['editor-history.html', 'History'],
    ['editor-templates.html', 'Templates']
];
// GitHub rellena el nombre, la caducidad y los permisos; el repositorio hay que elegirlo a mano.
const EDITOR_TOKEN_URL =
    'https://github.com/settings/personal-access-tokens/new?name=AniManga+Hub+editor&expires_in=365&contents=write&actions=write';

async function renderEditorAccess() {
    const box = document.getElementById('editorAccess');
    const links = `<nav class="ed-links" aria-label="Secciones del editor">${EDITOR_PAGES.map(([href, name]) => `<a href="${href}">${name}</a>`).join('')}</nav>`;
    if (EditorCloud.isLocal) {
        box.innerHTML = `<p class="ranker-help">En este ordenador el editor guarda en la carpeta del proyecto. Ábrelo con «Open AniManga Editor».</p>${links}`;
        return;
    }
    if (!EditorCloud.hasToken()) {
        box.innerHTML = `
            <section class="ed-box">
                <h3 class="vault-h3">Conectar con GitHub</h3>
                <p>Para publicar desde aquí hace falta un token de GitHub. Se pone una vez en cada dispositivo.</p>
                <ol>
                    <li><a href="${EDITOR_TOKEN_URL}" target="_blank" rel="noopener">Crea el token en GitHub</a>. El nombre y los permisos ya vienen puestos.</li>
                    <li>En <b>Repository access</b>, elige <b>Only select repositories</b> y marca solo <b>animanga-hub</b>.</li>
                    <li>Comprueba que los permisos son <b>Contents</b> y <b>Actions</b>, en <b>Read and write</b>.</li>
                    <li>Pulsa <b>Generate token</b>, cópialo y pégalo aquí.</li>
                </ol>
                <form id="editorTokenForm" autocomplete="off">
                    <input type="password" id="editorToken" placeholder="github_pat_…" aria-label="Token de GitHub" autocomplete="off" required>
                    <button type="submit" class="btn btn--primary">Conectar</button>
                </form>
                <p class="ed-msg" id="editorTokenMsg" role="alert"></p>
                <p class="ranker-help ranker-help--small">Se guarda solo en este dispositivo. Si lo pierdes, bórralo en GitHub y deja de funcionar al momento.</p>
            </section>`;
        document.getElementById('editorTokenForm').addEventListener('submit', async ev => {
            ev.preventDefault();
            const btn = ev.target.querySelector('button'),
                msg = document.getElementById('editorTokenMsg');
            btn.disabled = true;
            msg.textContent = '';
            try {
                await EditorCloud.connect(document.getElementById('editorToken').value.trim());
                toast('Conectado con GitHub.', { type: 'success' });
                renderEditorAccess();
            } catch (e) {
                btn.disabled = false;
                msg.textContent =
                    e.status === 401
                        ? 'GitHub no reconoce ese token. Cópialo entero otra vez.'
                        : e.status === 0
                          ? 'No hay conexión con GitHub. Inténtalo de nuevo.'
                          : 'El token no puede escribir en animanga-hub. Revisa el repositorio elegido y el permiso Contents.';
            }
        });
        return;
    }
    const list = await EditorCloud.drafts.all().catch(() => []);
    box.innerHTML = `${links}
        ${
            list.length
                ? `<section class="ed-box">
            <h3 class="vault-h3">Sin publicar</h3>
            <p>${list.length === 1 ? 'Hay 1 archivo guardado' : `Hay ${list.length} archivos guardados`} en este dispositivo que aún no ${list.length === 1 ? 'está' : 'están'} en la web.</p>
            <div class="ed-actions">
                <button type="button" class="btn btn--primary" onclick="publishEditorDrafts(this)">Publicar</button>
                <button type="button" class="btn btn--ghost" onclick="discardEditorDrafts()">Descartar</button>
            </div>
        </section>`
                : ''
        }
        <p class="ranker-help ranker-help--small">Conectado con GitHub en este dispositivo.
            <button type="button" class="link-btn" onclick="disconnectEditor()">Desconectar</button></p>`;
}

async function publishEditorDrafts(btn) {
    btn.disabled = true;
    try {
        const r = await EditorCloud.publish();
        toast(r === 'Published' ? 'Publicado: la web se actualiza en 1–2 min.' : 'No había nada nuevo que publicar.', { type: 'success' });
    } catch (e) {
        toast(`No se pudo publicar: ${e.message}`, { type: 'error' });
    }
    renderEditorAccess();
}

async function discardEditorDrafts() {
    const ok = await confirmDialog({
        title: 'Descartar cambios',
        message: 'Se borrarán los cambios del editor que no has publicado. No se pueden recuperar.',
        confirmText: 'Descartar',
        danger: true
    });
    if (!ok) return;
    await EditorCloud.drafts.clear();
    renderEditorAccess();
}

async function disconnectEditor() {
    const ok = await confirmDialog({
        title: 'Desconectar GitHub',
        message: 'Se borrará el token de este dispositivo. Los cambios sin publicar se conservan.',
        confirmText: 'Desconectar'
    });
    if (!ok) return;
    EditorCloud.disconnect();
    renderEditorAccess();
}
