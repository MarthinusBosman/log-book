/**
 * Turning converted PASA text into renderable pieces: bold/italic runs, links (URLs, email
 * addresses, "Section 15" cross references) and search-term highlights. Client-safe and pure,
 * so the Svelte component stays a dumb loop and this logic is unit-tested.
 */
import type { Inline } from './types.ts';

export type Piece = { s: string; b?: boolean; i?: boolean; href?: string; mark?: boolean };

const LINK = /\b(https?:\/\/[^\s)]+[^\s).,;:]|www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s)]*[^\s).,;:])?|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|\bSection (\d{1,2})\b/g;

/** Words to highlight: lower-cased query terms, longest first. */
export function queryTerms(q: string): string[] {
	return [
		...new Set(
			normalise(q)
				.split(/\s+/)
				.map((t) => t.replace(/^["'(]+|["'),.:;]+$/g, ''))
				.filter((t) => t.length >= 2)
		)
	].sort((a, b) => b.length - a.length);
}

/** Lower case, accents off, curly quotes straight: what search and highlighting compare. */
export function normalise(s: string): string {
	return s
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.toLowerCase();
}

/**
 * Inline → pieces. `sectionHref(n)` turns "Section 15" into a link when that section exists;
 * `terms` get `mark`.
 */
export function pieces(text: Inline, opts: { terms?: string[]; sectionHref?: (n: string) => string | null } = {}): Piece[] {
	const runs = typeof text === 'string' ? [{ s: text }] : text;
	const out: Piece[] = [];
	for (const run of runs) {
		const style = { ...(run.b ? { b: true } : {}), ...(run.i ? { i: true } : {}) };
		let last = 0;
		for (const m of run.s.matchAll(LINK)) {
			const at = m.index ?? 0;
			let href: string | null = null;
			if (m[2]) href = opts.sectionHref?.(m[2]) ?? null;
			else if (m[1].includes('@') && !m[1].includes('/')) href = `mailto:${m[1]}`;
			else href = m[1].startsWith('http') ? m[1] : `https://${m[1]}`;
			if (!href) continue;
			if (at > last) out.push(...marked(run.s.slice(last, at), style, opts.terms));
			out.push(...marked(m[0], { ...style, href }, opts.terms));
			last = at + m[0].length;
		}
		if (last < run.s.length) out.push(...marked(run.s.slice(last), style, opts.terms));
	}
	return out;
}

function marked(s: string, style: Omit<Piece, 's'>, terms: string[] | undefined): Piece[] {
	if (!terms?.length) return [{ s, ...style }];
	const lower = normalise(s);
	// normalise() keeps string length for the characters PASA uses (NFKD of é etc. would not;
	// fall back to no highlighting rather than mis-highlight).
	if (lower.length !== s.length) return [{ s, ...style }];
	const hits: [number, number][] = [];
	for (const t of terms) {
		let from = 0;
		for (let at = lower.indexOf(t, from); at >= 0; at = lower.indexOf(t, from)) {
			if (!hits.some(([a, b]) => at < b && at + t.length > a)) hits.push([at, at + t.length]);
			from = at + t.length;
		}
	}
	if (!hits.length) return [{ s, ...style }];
	hits.sort((a, b) => a[0] - b[0]);
	const out: Piece[] = [];
	let last = 0;
	for (const [a, b] of hits) {
		if (a > last) out.push({ s: s.slice(last, a), ...style });
		out.push({ s: s.slice(a, b), ...style, mark: true });
		last = b;
	}
	if (last < s.length) out.push({ s: s.slice(last), ...style });
	return out;
}
