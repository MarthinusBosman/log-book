// Offline use for /pasa: registers /pasa-sw.js (scope /pasa only) and shows its progress in
// [data-pasa-offline]. The service worker saves every PASA page once, then only re-downloads
// when PASA publishes a new version.
(function () {
	if (!('serviceWorker' in navigator) || !('caches' in window)) return;
	/** @type {HTMLElement | null} */
	const status = document.querySelector('[data-pasa-offline]');
	const text = (/** @type {string} */ s, /** @type {string} */ state) => {
		if (!status) return;
		status.textContent = s;
		status.dataset.state = state;
		status.hidden = false;
	};
	/** @param {{ state: string, done: number, total: number }} p */
	const show = (p) => {
		if (!navigator.onLine) return text('No connection: you’re reading the copy saved on this device.', 'offline');
		if (p.state === 'saving') text(`Saving the manuals on this device for use without internet… ${p.done} of ${p.total} pages`, 'saving');
		else if (p.state === 'ready') text('Saved on this device: works without internet.', 'ready');
		else if (p.state === 'partial') text('Some pages could not be saved for offline use; they will be retried on your next visit.', 'partial');
	};
	navigator.serviceWorker.addEventListener('message', (e) => {
		if (e.data?.type === 'pasa-offline') show(e.data);
	});
	addEventListener('offline', () => show({ state: 'offline', done: 0, total: 0 }));
	addEventListener('online', () => navigator.serviceWorker.controller?.postMessage({ type: 'pasa-sync' }));
	if (!navigator.onLine) show({ state: 'offline', done: 0, total: 0 });
	navigator.serviceWorker
		.register('/pasa-sw.js', { scope: '/pasa' })
		.then(() => navigator.serviceWorker.ready)
		.then((reg) => reg.active?.postMessage({ type: 'pasa-sync' }))
		.catch(() => {});
})();
