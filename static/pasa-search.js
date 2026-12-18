// Live search for the /pasa pages: results update as you type. The pages work without this
// (the search box is a plain GET form); this only fetches the same page and swaps the results.
(function () {
	/** @type {HTMLFormElement | null} */
	const form = document.querySelector('form[data-pasa-search]');
	const results = document.getElementById('pasa-results');
	/** @type {HTMLInputElement | null | undefined} */
	const input = form?.querySelector('input[name=q]');
	if (!form || !results || !input || !window.fetch || !window.DOMParser) return;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	let seq = 0;
	const run = () => {
		const q = input.value.trim();
		const url = new URL(form.getAttribute('action') || location.pathname, location.href);
		if (q) url.searchParams.set('q', q);
		const mine = ++seq;
		fetch(url.href, { headers: { accept: 'text/html' } })
			.then((r) => r.text())
			.then((html) => {
				if (mine !== seq) return;
				const next = new DOMParser().parseFromString(html, 'text/html').getElementById('pasa-results');
				if (!next) return;
				results.innerHTML = next.innerHTML;
				history.replaceState(history.state, '', url.pathname + url.search);
			})
			.catch(() => {});
	};
	input.addEventListener('input', () => {
		clearTimeout(timer);
		timer = setTimeout(run, 220);
	});
})();
