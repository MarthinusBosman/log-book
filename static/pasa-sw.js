// Service worker for /pasa: keeps the PASA manuals readable without internet (dropzone WiFi).
// - Pages: network first (3.5 s), saved copy when offline or slow.
// - Everything under /pasa is downloaded in the background once, and again only when PASA
//   publishes a new version (/pasa/offline.json "version").
// - Search needs the server; offline it shows the manual's contents with a note instead.
// Scope is /pasa (registered by /pasa-offline.js); the rest of Log-Book is untouched.
const PAGES = 'pasa-pages-v1';
// Bump to make phones pick up a changed worker immediately (browsers also re-check daily).
const WORKER = 2;
const ASSETS = 'pasa-assets-v1';
const META = 'pasa-meta-v1';
const TIMEOUT = 3500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keep = [PAGES, ASSETS, META];
			for (const k of await caches.keys()) if (k.startsWith('pasa-') && !keep.includes(k)) await caches.delete(k);
			await self.clients.claim();
		})()
	);
});

// ---- saving everything ------------------------------------------------------------------------

let syncing = null;
let progress = { state: 'idle', done: 0, total: 0 };

const broadcast = async () => {
	for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ type: 'pasa-offline', ...progress });
};

/** Same-origin assets a page needs: CSS/JS/fonts under /_app, figures, the /pasa scripts. */
const assetsIn = (html) =>
	[...html.matchAll(/(?:href|src)="(\/(?:_app\/immutable\/[^"]+|pasa-docs\/[^"]+|pasa-[a-z]+\.js|favicon[^"]*|apple-touch-icon[^"]*))"/g)].map(
		(m) => m[1]
	);

async function sync(force) {
	const meta = await caches.open(META);
	let manifest;
	try {
		const res = await fetch('/pasa/offline.json', { cache: 'no-store' });
		if (!res.ok) throw new Error(String(res.status));
		manifest = await res.json();
	} catch {
		progress = { ...progress, state: (await meta.match('version')) ? 'ready' : 'idle' };
		return broadcast();
	}
	const have = await meta.match('version');
	if (!force && have && (await have.text()) === manifest.version) {
		progress = { state: 'ready', done: manifest.pages.length, total: manifest.pages.length };
		return broadcast();
	}
	const pages = await caches.open(PAGES);
	const assets = await caches.open(ASSETS);
	progress = { state: 'saving', done: 0, total: manifest.pages.length };
	await broadcast();
	const wanted = new Set(manifest.assets);
	let failed = 0;
	const queue = [...manifest.pages];
	const worker = async () => {
		while (queue.length) {
			const url = queue.shift();
			try {
				const res = await fetch(url, { credentials: 'same-origin' });
				if (!res.ok) throw new Error(String(res.status));
				const html = await res.clone().text();
				await pages.put(url, res);
				for (const a of assetsIn(html)) wanted.add(a);
			} catch {
				failed++;
			}
			progress.done++;
			if (progress.done % 3 === 0) broadcast();
		}
	};
	await Promise.all([worker(), worker(), worker()]);
	for (const a of wanted) {
		if (await assets.match(a)) continue;
		try {
			const res = await fetch(a);
			if (res.ok) await assets.put(a, res);
		} catch {
			failed++;
		}
	}
	if (!failed) await meta.put('version', new Response(manifest.version));
	progress = { state: failed ? 'partial' : 'ready', done: progress.done, total: progress.total };
	await broadcast();
}

self.addEventListener('message', (event) => {
	if (event.data?.type !== 'pasa-sync') return;
	if (!syncing) syncing = sync(event.data.force).finally(() => (syncing = null));
	else broadcast();
	event.waitUntil(syncing);
});

// ---- serving ----------------------------------------------------------------------------------

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

/** Saved page + a note at the top of the page saying it's the offline copy. */
async function offlineCopy(res, note) {
	const html = await res.text();
	const banner = `<div role="status" style="position:sticky;top:0;z-index:60;padding:.6rem 1.25rem;background:#8a4b08;color:#fff;font:500 14px/1.4 system-ui,sans-serif;text-align:center">${note}</div>`;
	return new Response(html.replace(/<body([^>]*)>/, `<body$1>${banner}`), {
		headers: { 'content-type': 'text/html; charset=utf-8' }
	});
}

async function page(request) {
	const url = new URL(request.url);
	const key = url.pathname + url.search;
	const pages = await caches.open(PAGES);
	const navigate = request.mode === 'navigate';
	const network = fetch(request).then((res) => {
		if (res.ok && !url.search) pages.put(key, res.clone());
		return res;
	});
	try {
		// Searches always wait for the server (a saved copy can't answer them). Pages wait
		// 3.5 s, then show the saved copy while the download carries on and refreshes it.
		if (url.searchParams.has('q')) return await network;
		const saved = await pages.match(key);
		if (!saved) return await network;
		return await Promise.race([network, timeout(TIMEOUT).catch(() => saved)]);
	} catch {
		const saved = await pages.match(key);
		if (saved) return saved;
		if (url.searchParams.has('q')) {
			const base = await pages.match(url.pathname);
			if (base && navigate)
				return offlineCopy(base, 'No connection: search needs internet. The sections below are saved on this phone, or use Find in page.');
			if (!navigate) return new Response('', { status: 503 }); // live search: keep the old results
		}
		const home = navigate && ((await pages.match(url.pathname.split('/').slice(0, 3).join('/'))) || (await pages.match('/pasa')));
		if (home) return offlineCopy(home, 'No connection, and this page isn’t saved yet. Here is what is.');
		return new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
	}
}

async function asset(request) {
	const assets = await caches.open(ASSETS);
	const saved = await assets.match(request.url);
	const immutable = /\/_app\/immutable\/|\/pasa-docs\//.test(request.url);
	if (saved && immutable) return saved;
	try {
		const res = await fetch(request);
		if (res.ok) assets.put(request.url, res.clone());
		return res;
	} catch {
		return saved || new Response('', { status: 503 });
	}
}

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== location.origin) return;
	if (url.pathname === '/pasa/offline.json') return;
	const isPage = (url.pathname === '/pasa' || url.pathname.startsWith('/pasa/')) && (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html'));
	if (isPage) return event.respondWith(page(request));
	if (/^\/(?:_app\/|pasa-docs\/|pasa-[a-z]+\.js$|favicon|apple-touch-icon)/.test(url.pathname)) event.respondWith(asset(request));
});
