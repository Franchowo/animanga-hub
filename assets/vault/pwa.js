// Aviso de versión nueva en la zona privada (el registro del Service Worker está en ../install.js).
if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let notified = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || notified) return;
        notified = true;
        toast('AniManga Hub se ha actualizado.', {
            type: 'info',
            duration: 15000,
            action: {
                label: 'Recargar',
                onClick: () => {
                    if (!hasUnsavedChanges()) location.reload();
                    else toast('Guarda tus cambios antes de recargar.', { type: 'error' });
                }
            }
        });
    });
}
