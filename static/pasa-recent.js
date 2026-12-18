// "Recently viewed" for the /pasa pages, kept in this browser only (localStorage, never sent to
// the server). Section pages record where you are as you scroll; /pasa and /pasa/<doc> show the
// list in #pasa-recent. Without JS (or storage) nothing shows and nothing breaks.
(function () {
	const KEY = 'pasa-recent';
	const MAX = 8;

	/** @returns {{ path: string, hash: string, doc: string, section: string, where: string, t: number }[]} */
	const load = () => {
		try {
			const list = JSON.parse(localStorage.getItem(KEY) || '[]');
			return Array.isArray(list) ? list.filter((e) => e && typeof e.path === 'string' && e.path.startsWith('/pasa/')) : [];
		} catch {
			return [];
		}
	};
	/** @param {ReturnType<typeof load>} list */
	const save = (list) => {
		try {
			localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
		} catch {
			/* storage full or blocked: just don't remember */
		}
	};

	// ---- record (section pages) -----------------------------------------------------------
	/** @type {HTMLElement | null} */
	const article = document.querySelector('[data-pasa-recent-section]');
	if (article) {
		const marks = () => /** @type {HTMLElement[]} */ ([...article.querySelectorAll('.pasa-h[id], .pasa-clause[id]')]);
		const label = (/** @type {HTMLElement} */ el) => {
			const text = (el.textContent || '').replace(/#\s*$/, '').replace(/\s+/g, ' ').trim();
			return text.length > 70 ? `${text.slice(0, 67).replace(/\s\S*$/, '')}…` : text;
		};
		/** The heading or clause you are reading: the last one in the top third of the screen. */
		const current = () => {
			const line = Math.max(220, innerHeight * 0.33);
			let here = null;
			for (const el of marks()) {
				if (el.getBoundingClientRect().top > line) break;
				here = el;
			}
			return here;
		};
		const record = (/** @type {HTMLElement | null} */ here = current()) => {
			const list = load().filter((e) => e.path !== location.pathname);
			list.unshift({
				path: location.pathname,
				hash: here ? here.id : '',
				doc: article.dataset.pasaDoc || '',
				section: article.dataset.pasaRecentSection || document.title,
				where: here ? label(here) : '',
				t: Date.now()
			});
			save(list);
		};
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let timer;
		const loaded = Date.now();
		let scrolled = false;
		const later = () => {
			if (Date.now() - loaded < 1000) return; // the browser's own jump to #clause, not the reader
			scrolled = true;
			clearTimeout(timer);
			timer = setTimeout(record, 500);
		};
		addEventListener('scroll', later, { passive: true });
		addEventListener('pagehide', () => {
			if (scrolled) record();
		});
		// Arriving on a #clause link: that clause (it may sit too low on the page to scroll to the top).
		const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
		record(target && marks().includes(target) ? target : current());
	}

	// ---- show (index pages) ----------------------------------------------------------------
	const box = document.getElementById('pasa-recent');
	if (!box) return;
	const only = box.dataset.doc || '';
	const ago = (/** @type {number} */ t) => {
		const days = Math.floor((Date.now() - t) / 86400000);
		const mins = Math.floor((Date.now() - t) / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		if (days < 1) return `${Math.floor(mins / 60)} h ago`;
		if (days === 1) return 'yesterday';
		return `${days} days ago`;
	};
	const render = () => {
		const list = load().filter((e) => !only || e.path.startsWith(`/pasa/${only}/`));
		box.hidden = list.length === 0;
		const ol = box.querySelector('ol');
		/** @type {HTMLTemplateElement | null} */
		const tpl = box.querySelector('template');
		if (!ol || !tpl) return;
		ol.replaceChildren(
			...list.slice(0, 5).map((e) => {
				const li = /** @type {HTMLElement} */ (tpl.content.firstElementChild?.cloneNode(true));
				const a = /** @type {HTMLAnchorElement} */ (li.querySelector('a'));
				a.href = e.path + (e.hash ? `#${encodeURIComponent(e.hash)}` : '');
				const set = (/** @type {string} */ f, /** @type {string} */ v) => {
					const el = li.querySelector(`[data-f="${f}"]`);
					if (el) el.textContent = v;
				};
				set('section', e.section);
				set('where', [only ? '' : e.doc, e.where].filter(Boolean).join(' · ') || 'Top of the section');
				set('when', ago(e.t));
				return li;
			})
		);
	};
	box.querySelector('[data-pasa-recent-clear]')?.addEventListener('click', () => {
		try {
			localStorage.removeItem(KEY);
		} catch {
			/* ignore */
		}
		render();
	});
	render();
	// Coming back with the back button restores the page from the bfcache: refresh the list.
	addEventListener('pageshow', render);
})();
