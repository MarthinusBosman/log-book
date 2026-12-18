/**
 * The PASA documents mirrored at /pasa: loading and search. Data comes from
 * src/lib/pasa-docs/data/*.json, written by `bun run pasa:update` (scripts/pasa-docs/).
 */
import { inlineText, type Block, type PasaDoc, type Section } from '#lib/pasa-docs/types.ts';
import { normalise } from '#lib/pasa-docs/inline.ts';
import { highlightTerms, parseQuery, type Unit } from '#lib/pasa-docs/query.ts';
import { headingShort, sectionShort } from '#lib/pasa-docs/short.ts';

/** URL id → loader. Lazy so the 1 MB of SOP text is only parsed when someone opens it. */
const LOADERS: Record<string, () => Promise<{ default: unknown }>> = {
	sop: () => import('#lib/pasa-docs/data/sop.json'),
	mop: () => import('#lib/pasa-docs/data/mop.json')
};

export const PASA_DOC_IDS = Object.keys(LOADERS);

const cache = new Map<string, Promise<PasaDoc>>();

export function getPasaDoc(id: string): Promise<PasaDoc> | null {
	const load = LOADERS[id];
	if (!load) return null;
	let doc = cache.get(id);
	if (!doc) {
		doc = load().then((m) => m.default as PasaDoc);
		cache.set(id, doc);
	}
	return doc;
}

/** Section list for navigation: ids, titles and their top-level headings. */
export function outline(doc: PasaDoc) {
	return doc.sections.map((s) => ({
		id: s.id,
		num: s.num ?? null,
		title: s.title,
		pages: s.pages,
		headings: s.blocks
			.filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && b.level <= 3)
			.map((h) => ({ id: h.id, num: h.num ?? null, text: inlineText(h.text), level: h.level }))
	}));
}

// ---------------------------------------------------------------------------------------------
// Search

/**
 * A searchable passage: a heading or numbered clause plus the paragraphs, lists and tables that
 * follow it, so "student wind limit" finds clause 1.2.8 even though the limits sit in its list.
 */
type Passage = {
	section: Section;
	/** Starts at a heading (vs. a numbered clause or loose text). */
	isHeading: boolean;
	/** Anchor on the section page. */
	anchor: string | null;
	num: string | null;
	/** Heading trail: "1 DZ Operations › 1.2 General Activities". */
	trail: string;
	/** Short breadcrumb: ["FS", "Cat II", "Jump 4"]. */
	path: string[];
	/** The passage's own first line (heading text or clause text). */
	lead: string;
	text: string;
	norm: string;
	page: number;
};

const indexCache = new WeakMap<PasaDoc, Passage[]>();

function passages(doc: PasaDoc): Passage[] {
	const hit = indexCache.get(doc);
	if (hit) return hit;
	const out: Passage[] = [];
	for (const section of doc.sections) {
		const trail: { level: number; text: string; short: string }[] = [];
		const top = sectionShort(section.title);
		let cur: Passage | null = null;
		let lastAnchor: string | null = null;
		const start = (anchor: string | null, num: string | null, lead: string, page: number, isHeading = false) => {
			cur = {
				section,
				isHeading,
				anchor,
				num,
				trail: trail.map((t) => t.text).join(' › '),
				path: [top, ...trail.map((t) => t.short)],
				lead,
				text: lead,
				norm: '',
				page
			};
			out.push(cur);
		};
		for (const b of section.blocks) {
			if (b.t === 'h') {
				while (trail.length && trail.at(-1)!.level >= b.level) trail.pop();
				const text = inlineText(b.text);
				trail.push({ level: b.level, text: b.num ? `${b.num} ${text}` : text, short: headingShort(text) });
				lastAnchor = b.id;
				start(b.id, b.num ?? null, text, b.p, true);
				continue;
			}
			if (b.t === 'p' && b.num) {
				lastAnchor = b.id ?? lastAnchor;
				start(b.id ?? lastAnchor, b.num, inlineText(b.text), b.p);
				continue;
			}
			const text = b.t === 'img' ? '' : b.t === 'table' ? b.rows.map((r) => r.map(inlineText).join(' · ')).join(' / ') : inlineText(b.text);
			if (!text) continue;
			if (!cur) start(lastAnchor, null, '', b.p);
			const p = cur as unknown as Passage;
			p.text = p.text ? `${p.text} ${text}` : text;
		}
	}
	for (const p of out) p.norm = normalise(`${p.text}`);
	indexCache.set(doc, out);
	return out;
}

export type SearchHit = {
	sectionId: string;
	sectionTitle: string;
	sectionNum: string | null;
	anchor: string | null;
	num: string | null;
	trail: string;
	path: string[];
	snippet: string;
	page: number;
	score: number;
};

const SNIPPET = 220;

/**
 * Find passages matching every query unit (see #lib/pasa-docs/query.ts: "cat 2 jump 4",
 * abbreviations, prefixes). `places` = headings that name the whole query:
 * the page shows it as "Go to" above the list.
 */
export function searchPasaDoc(
	doc: PasaDoc,
	q: string,
	limit = 60
): { hits: SearchHit[]; total: number; partial?: boolean; places?: SearchHit[] } {
	const query = q.trim();
	if (!query) return { hits: [], total: 0 };
	const all = passages(doc);
	// A clause number on its own ("2.2.3") jumps to that clause in every section that has it.
	if (/^\d{1,2}(\.\d{1,2}){1,4}\.?$/.test(query)) {
		const num = query.replace(/\.$/, '');
		const exact = all.filter((p) => p.num === num);
		const hits = exact.slice(0, limit).map((p) => toHit(p, [], 100));
		return { hits, total: exact.length, ...(exact.length >= 1 && exact.length <= 8 ? { places: hits } : {}) };
	}
	const units = parseQuery(query);
	if (!units.length) return { hits: [], total: 0 };
	const marks = highlightTerms(query);
	const phrase = normalise(query.replace(/^"|"$/g, ''));
	const finish = (ranked: Ranked[], partial: boolean) => {
		const hits = ranked.slice(0, limit).map(({ p, score }) => toHit(p, marks, score));
		// "Go to": exactly one heading whose own trail names everything that was typed.
		// "Go to": headings that name what was typed ("cat 2" → every Category II heading), not
		// the passages under them. Only for place-like queries (a word + number, or several words).
		const placeLike = units.some((u) => u.pair) || units.length > 1;
		const named = partial || !placeLike ? [] : ranked.filter((r) => r.p.isHeading && r.own && r.heading === units.length);
		// The 10 best, listed in reading order (A–Z by path, the general rules in Basic Safety last).
		const general = (r: Ranked) => (r.p.section.title === 'Basic Safety Requirements' ? 1 : 0);
		const ordered = named
			.slice(0, 10)
			.sort((a, b) => general(a) - general(b) || a.p.path.join(' ').localeCompare(b.p.path.join(' ')));
		let places = ordered.map((r) => toHit(r.p, marks, r.score));
		// "section 15" / "sec 15": the section itself.
		const sec = /^(?:section|sec|s)\s*(\d{1,2})$/i.exec(query);
		const target = sec && doc.sections.find((x) => x.num === sec[1]);
		if (target) places = [{ sectionId: target.id, sectionTitle: target.title, sectionNum: target.num ?? null, anchor: null, num: null, trail: '', path: [sectionShort(target.title)], snippet: '', page: target.pages[0], score: 100 }];
		return { hits, total: ranked.length, ...(partial ? { partial } : {}), ...(places.length ? { places } : {}) };
	};
	const strict = rank(all, units, phrase, units.length);
	if (strict.length || units.length < 2) return finish(strict, false);
	// No passage has every word: show the ones with the most of them ("wind limits" → "wind").
	for (let need = units.length - 1; need >= Math.ceil(units.length / 2); need--) {
		const loose = rank(all, units, phrase, need);
		if (loose.length) return finish(loose, true);
	}
	return { hits: [], total: 0 };
}

type Ranked = { p: Passage; score: number; heading: number; own: boolean };

function rank(all: Passage[], units: Unit[], phrase: string, need: number): Ranked[] {
	const scored: Ranked[] = [];
	for (const p of all) {
		const context = normalise(`${p.trail} › section ${p.section.num ?? ''} ${p.section.title}`);
		const lead = normalise(p.lead);
		const matched = units.filter((u) => u.test(p.norm) || u.test(context)).length;
		if (matched < need) continue;
		let score = 0;
		// Units found in the headings above this passage (incl. its own): naming the place.
		const heading = units.filter((u) => u.test(context) || u.test(lead)).length;
		for (const u of units) {
			const n = u.count(p.norm);
			// Saturating: mentioning "wind" ten times doesn't make a passage ten times better.
			score += n ? 2 + Math.min(n - 1, 3) * 0.5 : 0.5; // 0.5 = only in the heading trail
			if (u.test(lead)) score += u.pair ? 6 : 3;
			else if (u.pair && u.test(context)) score += 4;
		}
		if (heading === units.length) score += 8;
		if (units.length > 1 && p.norm.includes(phrase)) score += 6;
		// Numbered clauses are the rules people look for.
		if (p.num && !p.section.blocks.some((b) => b.t === 'h' && b.id === p.anchor)) score += 1.5;
		// Short, focused passages beat long ones that mention the words in passing.
		score -= Math.min(4, p.text.length / 600);
		scored.push({ p, score: score + matched * 10, heading, own: units.some((u) => u.test(lead)) });
	}
	return scored.sort((a, b) => b.score - a.score);
}

function toHit(p: Passage, terms: string[], score: number): SearchHit {
	return {
		sectionId: p.section.id,
		sectionTitle: p.section.title,
		sectionNum: p.section.num ?? null,
		anchor: p.anchor,
		num: p.num,
		trail: p.trail,
		path: p.path,
		snippet: snippet(p.text, p.norm, terms),
		page: p.page,
		score
	};
}

/** ~220 characters around the first matched word, cut at word boundaries. */
export function snippet(text: string, norm: string, terms: string[]): string {
	if (text.length <= SNIPPET) return text;
	const first = Math.min(...terms.map((t) => norm.indexOf(t)).filter((i) => i >= 0), Infinity);
	if (!Number.isFinite(first) || first < SNIPPET * 0.6) return `${cut(text, SNIPPET)}…`;
	let start = Math.max(0, first - 60);
	start = text.lastIndexOf(' ', start) + 1;
	const body = cut(text.slice(start), SNIPPET);
	return `…${body}${start + body.length < text.length ? '…' : ''}`;
}

function cut(s: string, n: number): string {
	if (s.length <= n) return s;
	const at = s.lastIndexOf(' ', n);
	return s.slice(0, at > n * 0.6 ? at : n);
}
