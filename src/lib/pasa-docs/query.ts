/**
 * Search queries for the PASA documents, parsed into units a passage must match. Client-safe
 * (the pages use `highlightTerms` too).
 *
 * Understands how people type: "cat 2 jump 4" finds the heading trail "Category II Jump
 * Programme › Jump 4". A word followed by a number becomes one unit ("cat 2" = "category 2",
 * "category ii" or "category two"); common abbreviations expand ("lvl" → level, "jm" →
 * jumpmaster); other words match as prefixes ("licen" → licence).
 */
import { normalise } from './inline.ts';

export type Unit = {
	/** As typed, for messages. */
	raw: string;
	/** Does `hay` (normalised text) contain this unit? */
	test: (hay: string) => boolean;
	count: (hay: string) => number;
	/** Strings to highlight / centre snippets on. */
	marks: string[];
	/** A word + number pair ("jump 4"): these name headings. */
	pair: boolean;
};

/** Abbreviations → what the manuals write. The typed word stays an alternative when it is ≥3 letters. */
const ALIASES: Record<string, string[]> = {
	cat: ['category'],
	cats: ['category'],
	lvl: ['level'],
	lev: ['level'],
	ex: ['exercise'],
	req: ['requirement'],
	reqs: ['requirement'],
	lic: ['licence'],
	license: ['licence'],
	licenses: ['licence'],
	jm: ['jumpmaster', 'jump master', 'jm'],
	tm: ['tandem master', 'tm'],
	sl: ['static line', 's/l'],
	ff: ['freefall', 'free fall'],
	cp: ['canopy piloting', 'cp'],
	ws: ['wingsuit'],
	pc: ['pilot chute', 'pilot-chute'],
	ci: ['chief instructor', 'ci'],
	so: ['safety officer'],
	dzo: ['drop zone operator', 'dzo'],
	alti: ['altimeter', 'alti'],
	sec: ['section'],
	cutaway: ['cutaway', 'cut-away', 'cut away'],
	tandems: ['tandem'],
	aff: ['aff', 'accelerated freefall', 'accelerated free fall'],
	isp: ['isp', 'intermediate skills programme'],
	fs: ['formation skydiving', 'fs'],
	cf: ['canopy formation', 'cf'],
	ae: ['artistic events', 'ae'],
	sap: ['sap', 'style', 'accuracy'],
	crw: ['canopy formation', 'crw'],
	rw: ['formation skydiving', 'rw']
};

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'];

/** "2", "ii", "two", "6a" → every way the manuals write it; null when not a number. */
export function numberForms(token: string): string[] | null {
	let n = -1;
	if (/^\d{1,3}$/.test(token)) n = Number(token);
	else if (/^\d{1,2}[a-z]$/.test(token)) return [token];
	else if (ROMAN.includes(token) && token) n = ROMAN.indexOf(token);
	else if (WORDS.includes(token)) n = WORDS.indexOf(token);
	if (n < 0) return null;
	return [...new Set([String(n), ROMAN[n], WORDS[n]].filter(Boolean))];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');

function countRe(re: RegExp, hay: string): number {
	return hay.match(re)?.length ?? 0;
}

function wordAlts(token: string): string[] {
	const alias = ALIASES[token];
	if (!alias) return [token];
	return [...new Set([...alias, ...(token.length >= 3 ? [token] : [])])];
}

/** Regex for one word alternative: short tokens need whole words, longer ones match as prefixes. */
function wordPattern(alt: string): string {
	return alt.length <= 2 ? `${esc(alt)}(?![a-z0-9])` : `${esc(alt)}[a-z]*`;
}

export function parseQuery(q: string): Unit[] {
	const tokens = normalise(q)
		.replace(/[^a-z0-9.'/ -]+/g, ' ')
		.replace(/(\d)([a-z]{3,})/g, '$1 $2') // "jump4" stays, "4jumps" splits
		.replace(/([a-z]{2,})(\d)/g, '$1 $2') // "jump4" → "jump 4"
		.split(/[\s-]+/)
		.map((t) => t.replace(/^['./]+|['./]+$/g, ''))
		.filter(Boolean);
	const units: Unit[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		const next = tokens[i + 1];
		const nums = next ? numberForms(next) : null;
		if (!numberForms(t) && nums) {
			const alts = wordAlts(t);
			const re = new RegExp(
				`(?:^|[^a-z0-9])(?:${alts.map(wordPattern).join('|')})\\s*[-:#.]?\\s*(?:${nums.map(esc).join('|')})(?![a-z0-9])`,
				'g'
			);
			units.push({
				raw: `${t} ${next}`,
				test: (h) => countRe(re, h) > 0,
				count: (h) => countRe(re, h),
				marks: alts.flatMap((a) => nums.map((n) => `${a} ${n}`)),
				pair: true
			});
			i++;
			continue;
		}
		// "c licence", "b licence": a letter naming the next word.
		if (/^[a-e]$/.test(t) && next && /^[a-z]{3,}$/.test(next) && !numberForms(next)) {
			const alts = wordAlts(next);
			const re = new RegExp(`(?:^|[^a-z0-9])${t}\\s+(?:${alts.map(wordPattern).join('|')})`, 'g');
			units.push({ raw: `${t} ${next}`, test: (h) => countRe(re, h) > 0, count: (h) => countRe(re, h), marks: alts.map((a) => `${t} ${a}`), pair: true });
			i++;
			continue;
		}
		if (t.length < 2 && !/\d/.test(t)) continue; // stray letters
		const forms = numberForms(t);
		if (forms || t.length <= 2) {
			// A lone number or two-letter word: whole words only, or "4" would match everything.
			const alts = forms ?? wordAlts(t);
			const re = new RegExp(`(?:^|[^a-z0-9])(?:${alts.map(esc).join('|')})(?![a-z0-9])`, 'g');
			units.push({ raw: t, test: (h) => countRe(re, h) > 0, count: (h) => countRe(re, h), marks: forms ? [] : alts, pair: false });
			continue;
		}
		const alts = wordAlts(t);
		units.push({
			raw: t,
			test: (h) => alts.some((a) => h.includes(a)),
			count: (h) => alts.reduce((n, a) => n + countOf(h, a), 0),
			marks: alts,
			pair: false
		});
	}
	return units;
}

function countOf(hay: string, t: string): number {
	let n = 0;
	for (let at = hay.indexOf(t); at >= 0; at = hay.indexOf(t, at + t.length)) n++;
	return n;
}

/** What to highlight for a query, longest first. */
export function highlightTerms(q: string): string[] {
	return [...new Set(parseQuery(q).flatMap((u) => u.marks))].filter((m) => m.length >= 2).sort((a, b) => b.length - a.length);
}
