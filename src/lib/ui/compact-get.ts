/**
 * Svelte action for GET filter forms: empty fields stay out of the URL, so filtering by type
 * alone gives `?type=freefly` instead of `?q=&type=freefly&year=`.
 *
 * Empty fields are disabled for the moment of the submit (disabled fields are not part of the
 * form data SvelteKit turns into the URL) and re-enabled right after. Without JS the browser
 * submits every field; loads already treat empty params as "not set".
 */
export function compactGet(form: HTMLFormElement) {
	const onSubmit = () => {
		const off: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] = [];
		for (const el of Array.from(form.elements)) {
			if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
			if (!el.name || el.disabled || el.value !== '') continue;
			el.disabled = true;
			off.push(el);
		}
		if (off.length) setTimeout(() => off.forEach((el) => (el.disabled = false)));
	};
	form.addEventListener('submit', onSubmit);
	return { destroy: () => form.removeEventListener('submit', onSubmit) };
}
