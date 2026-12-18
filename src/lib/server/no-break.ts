import { brand } from '#lib/brand.ts';

/**
 * Browsers may break a line after any hyphen, so "Log-Book" or "manifest.your-dz.co.za" can end up
 * split across two lines ("Log-" / "Book"). This wraps the brand name and hyphenated host names in
 * TEXT nodes of server-rendered HTML in a no-wrap span. Only safe on pages that never hydrate
 * (the marketing pages: csr = false), since the client would otherwise see different markup.
 */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAMES = new RegExp(
	[
		escape(brand.name),
		// e-mail addresses (hello@log-book.app)
		String.raw`[\w.+]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+`,
		// host names with a hyphen in them: log-book.app, manifest.your-dz.co.za, …
		String.raw`(?<![\w./@:-])(?:[a-z0-9]+\.)*[a-z0-9]+-[a-z0-9-]*(?:\.[a-z0-9-]+)+(?![\w-])`
	].join('|'),
	'g'
);
const SKIP = /^<(script|style|title|textarea|pre|code)\b/i;

export function noBreakNames(html: string): string {
	let skipping: string | null = null;
	return html
		.split(/(<[^>]*>)/)
		.map((part) => {
			if (part.startsWith('<')) {
				if (skipping) {
					if (part.toLowerCase().startsWith(`</${skipping}`)) skipping = null;
				} else {
					const m = SKIP.exec(part);
					if (m && !part.endsWith('/>')) skipping = m[1].toLowerCase();
				}
				return part;
			}
			if (skipping || !part.includes('-')) return part;
			return part.replace(NAMES, (n) => `<span class="whitespace-nowrap">${n}</span>`);
		})
		.join('');
}
