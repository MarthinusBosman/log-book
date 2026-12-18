// Sticky "you are here" bar on /pasa section pages: "SOPs › FS › Cat II › Jump 4". The page
// renders the document and section; this adds the headings you have scrolled into. No JS = the
// bar still shows document › section.
(function () {
	const bar = document.querySelector('[data-pasa-crumbs]');
	const slot = bar?.querySelector('[data-crumbs-slot]');
	/** @type {HTMLTemplateElement | null | undefined} */
	const tpl = bar?.querySelector('template');
	const article = document.querySelector('[data-pasa-recent-section]');
	if (!bar || !slot || !tpl || !article) return;

	/** Every heading with its ancestors (by level), computed once. */
	const heads = /** @type {HTMLElement[]} */ ([...article.querySelectorAll('.pasa-h[id][data-level]')]);
	/** @type {HTMLElement[][]} */
	const trails = [];
	/** @type {HTMLElement[]} */
	const stack = [];
	for (const h of heads) {
		const level = Number(h.dataset.level);
		while (stack.length && Number(stack[stack.length - 1].dataset.level) >= level) stack.pop();
		stack.push(h);
		trails.push([...stack]);
	}

	let shown = -2;
	const update = () => {
		// The reading line: a heading counts once it is in the top ~30% of the screen.
		const line = Math.max(bar.getBoundingClientRect().bottom + 56, innerHeight * 0.3);
		let at = -1;
		for (let i = 0; i < heads.length; i++) {
			if (heads[i].getBoundingClientRect().top > line) break;
			at = i;
		}
		if (at === shown) return;
		shown = at;
		const items = at < 0 ? [] : trails[at];
		const make = (/** @type {HTMLElement} */ h, /** @type {boolean} */ last) => {
			const li = /** @type {HTMLElement} */ (tpl.content.firstElementChild?.cloneNode(true));
			const a = /** @type {HTMLAnchorElement} */ (li.querySelector('a'));
			a.href = `#${encodeURIComponent(h.id)}`;
			a.textContent = h.dataset.short || h.id;
			a.title = (h.textContent || '').replace(/#\s*$/, '').replace(/\s+/g, ' ').trim();
			if (last) a.setAttribute('aria-current', 'location');
			return li;
		};
		for (const el of fixed) el.hidden = false;
		if (sep) sep.hidden = false;
		slot.replaceChildren(...items.map((h, i) => make(h, i === items.length - 1)));
		fit(items, make);
	};

	// The front of the trail (PASA › SOPs) matters least; the section ("FS") and where you are
	// ("Cat II › Jump 4") matter most. On a narrow screen drop the front, then fold the middle.
	const ol = /** @type {HTMLElement} */ (slot.closest('ol'));
	const fixed = /** @type {HTMLElement[]} */ ([...bar.querySelectorAll('[data-crumb-optional]')]);
	/** @type {HTMLElement | null} */
	const sep = bar.querySelector('[data-crumb-sep]');
	const over = () => ol.scrollWidth > ol.clientWidth + 1;
	/**
	 * @param {HTMLElement[]} items
	 * @param {(h: HTMLElement, last: boolean) => HTMLElement} make
	 */
	const fit = (items, make) => {
		for (const el of fixed) {
			if (!over()) return;
			el.hidden = true;
		}
		if (sep) sep.hidden = true; // the section is first now

		// Keep the last two headings, then the last one, folding the rest into "…".
		for (const keep of [2, 1]) {
			if (!over() || items.length <= keep) continue;
			const folded = items.slice(0, items.length - keep);
			const more = make(folded[folded.length - 1], false);
			const a = /** @type {HTMLAnchorElement} */ (more.querySelector('a'));
			a.textContent = '…';
			a.title = folded.map((h) => h.dataset.short || h.id).join(' › ');
			a.setAttribute('aria-label', `Up: ${a.title}`);
			slot.replaceChildren(more, ...items.slice(-keep).map((h, i, arr) => make(h, i === arr.length - 1)));
		}
	};
	addEventListener('resize', () => {
		shown = -2;
		update();
	});
	let queued = false;
	addEventListener(
		'scroll',
		() => {
			if (queued) return;
			queued = true;
			requestAnimationFrame(() => {
				queued = false;
				update();
			});
		},
		{ passive: true }
	);
	addEventListener('hashchange', () => setTimeout(update, 50));
	update();
	setTimeout(update, 300); // after the browser's jump to a #clause link
})();
