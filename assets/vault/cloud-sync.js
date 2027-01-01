// --- LECTURA DE LAS EVALUACIONES GUARDADAS EN SHEETS ---
function initCalificadorFetch() {
    document.getElementById('calificadorLoader').style.display = 'block';

    sheetsReadOnce('calificador', 'CALIFICADOR_STATE')
        .then(data => {
            document.getElementById('calificadorLoader').style.display = 'none';
            _calificadorSavedProgress = data;
            renderCalificadorSavedGrid();
        })
        .catch(err => {
            document.getElementById('calificadorLoader').style.display = 'none';
            showViewError(`No se pudieron cargar tus evaluaciones. ${err.message}`);
        });
}
