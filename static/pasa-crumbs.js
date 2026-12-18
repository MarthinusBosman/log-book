// Section page navigation on /pasa: sticky "you are here" bar, step buttons, pull-out menu and
// scrubber. The bar: "SOPs › FS › Cat II › Jump 4". The page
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

	// ---- step buttons: previous / next heading (labels like "Objective" skipped) -------------
	const steps = document.querySelector('[data-pasa-steps]');
	const places = heads.map((h, i) => i).filter((i) => !('label' in heads[i].dataset));
	/** Heading the reader jumped to with a step button: counts as "here" while it is on screen. */
	let pinned = -1;
	const setStep = (/** @type {'prev' | 'next'} */ dir, /** @type {number} */ at) => {
		const a = /** @type {HTMLAnchorElement | null} */ (steps?.querySelector(`[data-step="${dir}"]`));
		if (!a || !steps) return;
		const ds = /** @type {HTMLElement} */ (steps).dataset;
		// The place to go: the heading before/after where you are, else the section before/after.
		const target =
			dir === 'next' ? places.find((i) => i > at) : [...places].reverse().find((i) => i < at);
		const word = dir === 'next' ? 'Next' : 'Previous';
		let href = null;
		let name = null;
		if (target !== undefined) {
			href = `#${encodeURIComponent(heads[target].id)}`;
			name = trails[target].map((h) => h.dataset.short || h.id).join(' › ');
			a.dataset.index = String(target);
		} else if (dir === 'prev' && at >= 0) {
			href = '#top';
			name = 'top of this section';
			a.dataset.index = '-1';
		} else {
			href = dir === 'next' ? ds.sectionNext || null : ds.sectionPrev || null;
			name = dir === 'next' ? ds.nextLabel || null : ds.prevLabel || null;
			delete a.dataset.index;
		}
		a.hidden = !href;
		if (href) {
			a.href = href;
			a.setAttribute('aria-label', `${word}: ${name}`);
			a.title = `${word}: ${name}`;
		}
	};
	steps?.addEventListener('click', (e) => {
		const a = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-step]'));
		if (!a || a.dataset.index === undefined) return;
		pinned = Number(a.dataset.index);
		if (pinned === -1) {
			e.preventDefault();
			scrollTo({ top: 0 });
			history.replaceState(history.state, '', location.pathname + location.search);
		}
		setTimeout(() => {
			shown = -2;
			update();
		}, 60);
	});

	let shown = -2;
	let current = -1;
	const update = () => {
		// The reading line: a heading counts once it is in the top ~30% of the screen.
		const line = Math.max(bar.getBoundingClientRect().bottom + 56, innerHeight * 0.3);
		let at = -1;
		for (let i = 0; i < heads.length; i++) {
			if (heads[i].getBoundingClientRect().top > line) break;
			at = i;
		}
		// After a step jump near the end of the page the heading can't reach the reading line.
		if (pinned >= 0) {
			const r = heads[pinned].getBoundingClientRect();
			if (r.top >= 0 && r.top < innerHeight) at = Math.max(at, pinned);
			else pinned = -1;
		}
		setStep('prev', at);
		setStep('next', at);
		current = at;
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

	// ---- pull-out "In this section" menu ---------------------------------------------------------
	/** @type {HTMLDialogElement | null} */
	const menu = document.querySelector('dialog[data-pasa-menu]');
	const opener = /** @type {HTMLElement | null} */ (document.querySelector('[data-pasa-menu-open]'));
	if (menu && opener && typeof menu.showModal === 'function') {
		opener.hidden = false;
		opener.addEventListener('click', () => {
			// Mark the place you are at (or the heading it sits under, when that is a label).
			let mark = null;
			for (let i = current; i >= 0 && !mark; i--) {
				if ('label' in heads[i].dataset) continue;
				mark = menu.querySelector(`a[href="#${CSS.escape(heads[i].id)}"]`);
			}
			for (const a of menu.querySelectorAll('a[aria-current]')) a.removeAttribute('aria-current');
			mark?.setAttribute('aria-current', 'location');
			menu.showModal();
			(mark || menu.querySelector('a'))?.scrollIntoView({ block: 'center' });
			/** @type {HTMLElement | null} */ (mark || menu.querySelector('a'))?.focus({ preventScroll: true });
		});
		menu.addEventListener('click', (e) => {
			if (e.target === menu) return menu.close(); // backdrop
			const a = /** @type {HTMLAnchorElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('a[href^="#"]'));
			if (!a) return;
			menu.close();
			if (a.hasAttribute('data-menu-top')) {
				e.preventDefault();
				scrollTo({ top: 0 });
				history.replaceState(history.state, '', location.pathname + location.search);
			}
		});
	}

	// ---- scrubber on the right edge ----------------------------------------------------------------
	const rail = /** @type {HTMLElement | null} */ (document.querySelector('[data-pasa-rail]'));
	const thumb = /** @type {HTMLElement | null} */ (rail?.querySelector('[data-thumb]'));
	const bubble = /** @type {HTMLElement | null} */ (rail?.querySelector('[data-bubble]'));
	const ticks = /** @type {HTMLElement | null} */ (rail?.querySelector('[data-ticks]'));
	/** @type {HTMLTemplateElement | null | undefined} */
	const tick = rail?.querySelector('template');
	if (rail && thumb && bubble && ticks && tick && heads.length > 2) {
		rail.hidden = false;
		const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
		const absTop = (/** @type {HTMLElement} */ h) => h.getBoundingClientRect().top + scrollY;
		const line = () => Math.max(bar.getBoundingClientRect().bottom + 56, innerHeight * 0.3);
		/** Scroll position where heading i sits at the reading line. */
		const posOf = (/** @type {number} */ i) => Math.min(maxScroll(), Math.max(0, absTop(heads[i]) - line() + 8));
		const drawTicks = () => {
			const top = Math.min(...heads.map((h) => Number(h.dataset.level)));
			ticks.replaceChildren(
				...heads
					.filter((h) => Number(h.dataset.level) === top)
					.map((h) => {
						const t = /** @type {HTMLElement} */ (tick.content.firstElementChild?.cloneNode(true));
						t.style.top = `${(posOf(heads.indexOf(h)) / maxScroll()) * 100}%`;
						return t;
					})
			);
		};
		const placeThumb = () => {
			const range = rail.clientHeight - thumb.offsetHeight;
			thumb.style.top = `${(scrollY / maxScroll()) * range}px`;
		};
		let dragging = false;
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let hideTimer;
		const at = (/** @type {number} */ y) => {
			// Which heading would be "here" after scrolling to y?
			let found = -1;
			for (let i = 0; i < heads.length; i++) {
				if (posOf(i) > y + 1) break;
				found = i;
			}
			return found;
		};
		const scrub = (/** @type {PointerEvent} */ e) => {
			const r = rail.getBoundingClientRect();
			const f = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
			const y = f * maxScroll();
			scrollTo({ top: y });
			const i = at(y);
			bubble.textContent = i < 0 ? 'Top of the section' : trails[i].map((h) => h.dataset.short || h.id).join(' › ');
			if (e.pointerType === 'mouse') {
				// Next to the pointer.
				Object.assign(bubble.style, { position: '', top: `${e.clientY - r.top}px`, left: '', right: '', transform: '' });
			} else {
				// A thumb covers everything around it: show the label up top, under the "you are here" bar.
				Object.assign(bubble.style, {
					position: 'fixed',
					top: `${bar.getBoundingClientRect().bottom + 12}px`,
					left: '50%',
					right: 'auto',
					transform: 'translateX(-50%)'
				});
			}
			bubble.hidden = false;
		};
		rail.addEventListener('pointerdown', (e) => {
			dragging = true;
			try {
				rail.setPointerCapture(e.pointerId);
			} catch {
				/* pointer already gone */
			}
			thumb.dataset.active = '';
			clearTimeout(hideTimer);
			scrub(e);
		});
		rail.addEventListener('pointermove', (e) => dragging && scrub(e));
		const end = () => {
			if (!dragging) return;
			dragging = false;
			delete thumb.dataset.active;
			hideTimer = setTimeout(() => (bubble.hidden = true), 700);
		};
		rail.addEventListener('pointerup', end);
		rail.addEventListener('pointercancel', end);
		addEventListener('scroll', placeThumb, { passive: true });
		addEventListener('resize', () => {
			drawTicks();
			placeThumb();
		});
		// Figures load lazily and change the page height: redraw once they're in.
		addEventListener('load', drawTicks);
		drawTicks();
		placeThumb();
	}
})();
