/**
 * The PASA documents mirrored at /pasa: loading and search. Data comes from
 * src/lib/pasa-docs/data/*.json, written by `bun run pasa:update` (scripts/pasa-docs/).
 */
import { inlineText, type Block, type PasaDoc, type Section } from '#lib/pasa-docs/types.ts';
import { normalise, queryTerms } from '#lib/pasa-docs/inline.ts';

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
	/** Anchor on the section page. */
	anchor: string | null;
	num: string | null;
	/** Heading trail: "1 DZ Operations › 1.2 General Activities". */
	trail: string;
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
		const trail: { level: number; text: string }[] = [];
		let cur: Passage | null = null;
		let lastAnchor: string | null = null;
		const start = (anchor: string | null, num: string | null, lead: string, page: number) => {
			cur = {
				section,
				anchor,
				num,
				trail: trail.map((t) => t.text).join(' › '),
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
				trail.push({ level: b.level, text: b.num ? `${b.num} ${text}` : text });
				lastAnchor = b.id;
				start(b.id, b.num ?? null, text, b.p);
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
	snippet: string;
	page: number;
	score: number;
};

const SNIPPET = 220;

/** Find passages containing every query word (prefixes count: "licen" finds "licence"). */
export function searchPasaDoc(doc: PasaDoc, q: string, limit = 60): { hits: SearchHit[]; total: number; partial?: boolean } {
	const query = q.trim();
	if (!query) return { hits: [], total: 0 };
	const all = passages(doc);
	// A clause number on its own ("2.2.3") jumps to that clause in every section that has it.
	if (/^\d{1,2}(\.\d{1,2}){1,4}\.?$/.test(query)) {
		const num = query.replace(/\.$/, '');
		const exact = all.filter((p) => p.num === num);
		return { hits: exact.slice(0, limit).map((p) => toHit(p, [], 100)), total: exact.length };
	}
	const terms = queryTerms(query);
	if (!terms.length) return { hits: [], total: 0 };
	const phrase = normalise(query.replace(/^"|"$/g, ''));
	const strict = rank(all, terms, phrase, terms.length);
	if (strict.length || terms.length < 2) return { hits: strict.slice(0, limit).map(({ p, score }) => toHit(p, terms, score)), total: strict.length };
	// No passage has every word: show the ones with the most of them ("wind limits" → "wind").
	for (let need = terms.length - 1; need >= Math.ceil(terms.length / 2); need--) {
		const loose = rank(all, terms, phrase, need);
		if (loose.length) return { hits: loose.slice(0, limit).map(({ p, score }) => toHit(p, terms, score)), total: loose.length, partial: true };
	}
	return { hits: [], total: 0 };
}

function rank(all: Passage[], terms: string[], phrase: string, need: number): { p: Passage; score: number }[] {
	const scored: { p: Passage; score: number }[] = [];
	for (const p of all) {
		const context = normalise(`${p.trail} ${p.section.title}`);
		const matched = terms.filter((t) => p.norm.includes(t) || context.includes(t)).length;
		if (matched < need) continue;
		let score = 0;
		const lead = normalise(p.lead);
		for (const t of terms) {
			const n = count(p.norm, t);
			// Saturating: mentioning "wind" ten times doesn't make a passage ten times better.
			score += n ? 2 + Math.min(n - 1, 3) * 0.5 : 0.5; // 0.5 = only in the heading trail
			if (lead.includes(t)) score += 3;
			if (wordStart(p.norm, t)) score += 1;
		}
		if (terms.length > 1 && p.norm.includes(phrase)) score += 6;
		// Numbered clauses are the rules people look for.
		if (p.num && !p.section.blocks.some((b) => b.t === 'h' && b.id === p.anchor)) score += 1.5;
		// Short, focused passages beat long ones that mention the words in passing.
		score -= Math.min(4, p.text.length / 600);
		scored.push({ p, score: score + matched * 10 });
	}
	return scored.sort((a, b) => b.score - a.score);
}

function count(hay: string, t: string): number {
	let n = 0;
	for (let at = hay.indexOf(t); at >= 0; at = hay.indexOf(t, at + t.length)) n++;
	return n;
}

function wordStart(hay: string, t: string): boolean {
	return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(hay);
}

function toHit(p: Passage, terms: string[], score: number): SearchHit {
	return {
		sectionId: p.section.id,
		sectionTitle: p.section.title,
		sectionNum: p.section.num ?? null,
		anchor: p.anchor,
		num: p.num,
		trail: p.trail,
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
