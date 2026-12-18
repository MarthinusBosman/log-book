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
		slot.replaceChildren(
			...items.map((h, i) => {
				const li = /** @type {HTMLElement} */ (tpl.content.firstElementChild?.cloneNode(true));
				const a = /** @type {HTMLAnchorElement} */ (li.querySelector('a'));
				a.href = `#${encodeURIComponent(h.id)}`;
				a.textContent = h.dataset.short || h.id;
				a.title = (h.textContent || '').replace(/#\s*$/, '').replace(/\s+/g, ' ').trim();
				if (i === items.length - 1) a.setAttribute('aria-current', 'location');
				return li;
			})
		);
		// Keep the deepest crumb visible on narrow screens.
		const ol = slot.closest('ol');
		if (ol) ol.scrollLeft = ol.scrollWidth;
	};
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
