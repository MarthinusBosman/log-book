/**
 * Page models → PasaDoc. All layout heuristics live here so they can be unit-tested on synthetic
 * pages (structure.test.ts) without the real PDFs.
 *
 * Steps per page: drop running headers/footers → pull out ruled tables (grids of border lines) →
 * build text lines → spot borderless tables (rows of tab-separated cells) → walk lines, tables and
 * images top to bottom into sections, headings, numbered clauses, list items and paragraphs.
 *
 * Tagged PDFs (runs carry `tag`, see tags.ts) use the PDF's own structure where it is reliable:
 * artifacts are furniture, TOC blocks are dropped, tables come from Table/TR/TD (header row from
 * THead), lines never mix two elements and one element is one block (no guessing whether the next
 * line continues the paragraph), list items take their marker from `Lbl`, and `H1`–`H6` elements
 * are headings. Everything else falls back to the heuristics, which also stay in charge of:
 * - reading order (top to bottom per page): Word moves list items that continue a numbered list
 *   ("1.1.3" after "1.1.2") to where the list started in the tree;
 * - heading levels (numbering depth, size, `nestUnnumbered`): the SOP uses H1–H6 at random
 *   (FS "JUMP 1" is H6 while Jumps 2–7 are plain bold P) and most headings are bold `P`s;
 * - cleanup of wrong heading tags: whole sentences tagged as headings stay paragraphs.
 */
import type { Block, Inline, PasaDoc, Run, Section } from '../../src/lib/pasa-docs/types.ts';
import { LABEL_HEADING } from '../../src/lib/pasa-docs/short.ts';
import type { PageImage, PageModel, Rule, TextRun } from './model.ts';
import type { RunTag, TagTable } from './tags.ts';

export type DocConfig = {
	id: string;
	title: string;
	short: string;
	url: string;
	/** Pages to ignore entirely (e.g. the cover). */
	skipPages?: number[];
	/**
	 * How top-level sections start: `label` = a big "SECTION 3" line followed by the title (SOP);
	 * `numbered` = a big bold "6. PERSONNEL" heading (MOP).
	 */
	sections: 'label' | 'numbered';
	/** Content before the first section (amendment record, notices) goes in this section. */
	front?: { id: string; title: string };
	/** Pages whose pictures are signatures/stamps: keep their text, skip the pictures. */
	noFigures?: number[];
	/** Sections to leave out (the PDF's own table of contents). */
	dropSections?: RegExp;
	/** Finds "Rev. 004 · effective 4 September 2025"-style text in the converted document. */
	revision?: (text: string) => string | null;
};

export type Converted = {
	doc: Omit<PasaDoc, 'source' | 'converter'>;
	images: Map<string, Uint8Array>;
	/** Letters of body text on the pages (headers/footers excluded) and how many were left out on purpose. */
	stats: { input: number; dropped: number };
};

type Line = {
	page: number;
	y: number;
	x: number;
	x2: number;
	size: number;
	runs: TextRun[];
	text: string;
	bold: boolean;
	cells: { x: number; x2: number; runs: TextRun[]; text: string }[];
	/** Had a dot leader (contents lists, glossaries). */
	leader?: boolean;
	/** Tagged PDFs: the structure element this line belongs to (page-unique) and its role. */
	key?: number;
	role?: RunTag['role'];
};

type FlowItem =
	| { kind: 'line'; y: number; line: Line }
	| { kind: 'table'; y: number; rows: Inline[][]; head: boolean; page: number }
	| { kind: 'img'; y: number; img: PageImage; page: number };

const BULLET = /^([•●▪◦○■□➢►✓√·\u2212\u2013\u2014\-\uF000-\uF0FF])\s*/;
/** A first cell holding only a bullet glyph (Word's "o" / "§" bullets come from Courier/Wingdings). */
const LONE_BULLET = /^([•●▪◦○■□➢►✓√·\u2212\u2013\u2014\-\uF000-\uF0FFo§])$/;
const CLAUSE = /^(\d{1,2}(?:\.\d{1,2}){1,4})\.?\s+(?=\S)/;
const ORDERED = /^((?:\d{1,2}|[a-z]|[ivx]{1,4})[.)]|\((?:\d{1,2}|[a-z]|[ivx]{1,4})\)|[ivx]{1,6}(?=\s+[A-Z]))\s+(?=\S)/i;
/** A first cell holding only a list marker ("i", "xvi", "a.", "3)") before a tab. */
const LONE_MARKER = /^((?:\d{1,2}|[a-z]|[ivx]{1,6})[.)]?|\((?:\d{1,2}|[a-z]|[ivx]{1,6})\))$/;
const NUMBERED_HEADING = /^(\d{1,2}(?:\.\d{1,2}){0,4})\.?\s+(?=\S)/;
const DOT_LEADER = /\.{6,}\s*\d*\s*$|(?:\. ){5,}/;
const PAGE_NUMBER = /^(?:[-–\s]*\d+[-–\s]*|page \d+( of \d+)?)$/i;
const TERMINAL = /[.:;!?)"”’]$/;
const CONTENTS = /^(table of )?contents$/i;
/** A list label that is a clause number ("1.2.8"): the item is a numbered clause. */
const CLAUSE_NUMBER = /^\d{1,2}(?:\.\d{1,2}){1,4}\.?$/;

/**
 * A tagged heading that reads like one. Word exports some whole sentences with a heading style
 * (MOP "12.6.1 Data accumulated during … will be discussed …", "The level of quality PASA is
 * committed to includes the following:"): those stay paragraphs.
 */
export function plausibleHeading(text: string): boolean {
	const t = text.replace(/\s+/g, ' ').trim();
	// Three letters or fewer ("All", "OR") is emphasis, as for bold lines (see finishSection).
	if (!/[A-Za-z]/.test(t) || t.length <= 3 || t.length > 85 || DOT_LEADER.test(t)) return false;
	const words = t.split(' ').length;
	return !(words >= 8 && /[.:;,]$/.test(t));
}

export function convert(pages: PageModel[], config: DocConfig): Converted {
	const skip = new Set(config.skipPages ?? []);
	const furnitureOf = runningFurniture(pages.filter((p) => !skip.has(p.n)));
	const usable = alignMirroredMargins(
		pages.filter((p) => !skip.has(p.n)),
		furnitureOf
	);
	const body = bodySize(usable);
	const furniture = runningFurniture(usable);
	const images = new Map<string, Uint8Array>();
	const stats = { input: 0, dropped: 0 };
	const figureCount = new Map<string, number>();
	for (const p of usable) for (const i of p.images) figureCount.set(i.sha, (figureCount.get(i.sha) ?? 0) + 1);
	const repeatedFigures = new Set([...figureCount].filter(([, n]) => n >= 3).map(([sha]) => sha));

	// 1. Each page → ordered flow of lines, tables and images.
	const flow: FlowItem[][] = usable.map((page) => {
		// Running headers/footers go first: some footers sit in a bordered box that looks like a table.
		const furnitureRuns = new Set(buildLines(page.runs, page.n).filter((l) => furniture(page, l)).flatMap((l) => l.runs));
		// Tagged PDFs mark running headers/footers as artifacts.
		for (const r of page.runs) if (r.artifact) furnitureRuns.add(r);
		const grids = findGrids(page.rules);
		const items: FlowItem[] = [];
		// Figures (rendered with their labels): their text is part of the picture.
		const inGridBox = (cx: number, cy: number) => grids.some((g) => cx > g.left && cx < g.right && cy < g.top && cy > g.bottom);
		// Signatures in approval tables and logos repeated on title pages are not content.
		const figures = page.images.filter((img) => !inGridBox(img.x + img.w / 2, img.y - img.h / 2) && !repeatedFigures.has(img.sha));
		for (const img of figures) items.push({ kind: 'img', y: img.y, img, page: page.n });
		const inFigure = (r: TextRun) => {
			const cx = r.x + r.w / 2;
			const cy = r.y + r.size * 0.3;
			return figures.some((i) => cx >= i.x && cx <= i.x + i.w && cy <= i.y && cy >= i.y - i.h);
		};
		const pageRuns = page.runs.filter((r) => !furnitureRuns.has(r));
		stats.input += letters(pageRuns.map((r) => r.s).join(''));
		stats.dropped += letters(pageRuns.filter(inFigure).map((r) => r.s).join(''));
		// The PDF's own table of contents (tagged TOC): we build our own navigation.
		stats.dropped += letters(pageRuns.filter((r) => r.tag?.toc && !inFigure(r)).map((r) => r.s).join(''));
		const flowRuns = pageRuns.filter((r) => !inFigure(r) && !r.tag?.toc);
		const inGrid = new Set<TextRun>();
		for (const t of taggedTables(page, flowRuns, grids)) {
			t.runs.forEach((r) => inGrid.add(r));
			items.push({ kind: 'table', y: t.y, rows: t.rows, head: t.head, page: page.n });
		}
		for (const g of grids) {
			const runs = flowRuns.filter((r) => inside(g, r) && !inGrid.has(r));
			if (!runs.some((r) => r.s.trim())) continue;
			runs.forEach((r) => inGrid.add(r));
			const rows = gridRows(g, runs);
			if (rows.length) items.push({ kind: 'table', y: g.top, rows, head: headRow(g, runs), page: page.n });
		}
		// Contents lists ("3 STUDENT TRAINING ...... 23"): we build our own navigation.
		const lines = blockLines(
			flowRuns.filter((r) => !inGrid.has(r)),
			page.n
		).filter((l) => {
			const toc = l.leader && /^\d{1,3}$/.test(l.cells.at(-1)?.text ?? '');
			if (toc) stats.dropped += letters(l.text);
			return !toc;
		});
		items.push(...textTables(lines, body));
		for (const l of lines) if (!(l as Line & { used?: boolean }).used) items.push({ kind: 'line', y: l.y, line: l });
		// Stable sort: lines sharing a baseline keep blockLines' left-to-right order.
		return items.sort((a, b) => b.y - a.y);
	});
	/** Tagged PDFs: full text of each element and whether all of it is bold (page:key → info). */
	const elements = new Map<string, { text: string; bold: boolean }>();
	for (const items of flow)
		for (const it of items) {
			if (it.kind !== 'line' || it.line.key === undefined) continue;
			const k = `${it.line.page}:${it.line.key}`;
			const e = elements.get(k);
			if (e) {
				e.text += ` ${it.line.text}`;
				e.bold &&= it.line.bold;
			} else elements.set(k, { text: it.line.text, bold: it.line.bold });
		}

	// 2. Walk the flow into sections and blocks.
	type Building = Section & { drop?: boolean; contents?: FlowItem[] };
	const sections: Building[] = [];
	let section: Building | null = null;
	let open: { block: Extract<Block, { t: 'p' | 'li' | 'h' }>; line: Line; contX: number; runs: TextRun[][] } | null = null;
	let skipRestOfPage = -1;

	const ensureSection = (page: number) => {
		if (section) return section;
		const front = config.front ?? { id: 'front', title: 'Front matter' };
		section = { id: front.id, title: front.title, pages: [page, page], blocks: [] };
		sections.push(section);
		return section;
	};
	const close = () => {
		if (open) {
			const heading = open.block.t === 'h';
			const text = toInline(heading ? open.runs.map((l) => l.map((r) => ({ ...r, bold: false }))) : open.runs);
			if (heading && typeof text === 'string') RAW_HEADING.set(open.block, text);
			open.block.text = heading && typeof text === 'string' ? titleCase(text) : text;
		}
		open = null;
	};
	const push = (b: Block, page: number) => {
		const s = ensureSection(page);
		s.pages[1] = Math.max(s.pages[1], page);
		if (!s.drop) s.blocks.push(b);
		else droppedBlocks.push(b);
	};
	const droppedBlocks: Block[] = [];
	/** Text we leave out on purpose (contents lists, dot leaders): counted for the coverage check. */
	const skipped = (item: FlowItem) => {
		if (item.kind === 'line') stats.dropped += letters(item.line.text);
		else if (item.kind === 'table') stats.dropped += letters(item.rows.flat().map(inlineString).join(' '));
	};

	for (const items of flow) {
		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			const page = item.kind === 'line' ? item.line.page : item.page;
			if (page === skipRestOfPage) {
				skipped(item);
				continue;
			}
			if (item.kind === 'table') {
				close();
				push({ t: 'table', rows: item.rows, head: item.head, p: page }, page);
				continue;
			}
			if (item.kind === 'img') {
				close();
				const name = `p${page}-${item.img.sha.slice(0, 10)}.webp`;
				images.set(name, item.img.png);
				push({ t: 'img', src: name, w: item.img.pxWidth, h: item.img.pxHeight, p: page }, page);
				continue;
			}
			const line = item.line;
			const text = line.text.trim();
			if (!text || DOT_LEADER.test(text)) {
				skipped(item);
				continue;
			}

			// Section starts.
			const start = sectionStart(line, items, i, body, config);
			if (start) {
				close();
				for (const it of items.slice(i, i + 1 + start.consumed)) skipped(it);
				i += start.consumed;
				section = { id: start.num, num: start.num, title: start.title, pages: [page, page], blocks: [], contents: start.contents };
				if (config.dropSections?.test(start.title)) section.drop = true;
				sections.push(section);
				continue;
			}
			// A section's own "CONTENTS" list (SOP title pages): we build our own navigation.
			if (line.bold && line.size >= body * 1.25 && CONTENTS.test(text)) {
				close();
				skipped(item);
				skipRestOfPage = page;
				continue;
			}

			// Continuation of the open paragraph / list item / heading? Tagged lines on the same page:
			// the same element continues, another element starts a new block.
			const tagged = open && line.key !== undefined && open.line.key !== undefined && line.page === open.line.page;
			if (open && (tagged ? line.key === open.line.key : continues(open, line, text, body))) {
				open.runs.push(line.runs);
				open.line = line;
				continue;
			}
			close();

			const s = ensureSection(page);
			// "2 EQUIPMENT (Full lecture as for first jump course)": bold numbered heading + plain remark.
			const boldLead = leadingBold(line.runs);
			if (!line.bold && boldLead && HEADING_CAPS.test(boldLead.text)) {
				const m = NUMBERED_HEADING.exec(boldLead.text)!;
				const depth = m[1].split('.').length - (config.sections === 'numbered' ? 1 : 0);
				const level = Math.min(4, Math.max(2, depth + 1)) as 2 | 3 | 4;
				const block: Block = { t: 'h', level, num: m[1], text: '', id: '', p: page };
				open = { block, line, contX: line.x, runs: [dropPrefix(boldLead.runs, m[0].length)] };
				push(block, page);
				close();
				const rest: Block = { t: 'p', text: '', indent: line.x, p: page };
				open = { block: rest, line, contX: line.x, runs: [line.runs.slice(boldLead.runs.length)] };
				push(rest, page);
				continue;
			}
			const element = line.key !== undefined ? elements.get(`${page}:${line.key}`) : undefined;
			const whole = element?.text ?? text;
			// A whole bold element is a heading when short; a numbered one may wrap ("5.3 SPECIALISED
			// CAMERA (AFF AND TANDEM CAMERA) – a camera used or worn to film …").
			const longNumbered = !!element && NUMBERED_HEADING.test(whole) && whole.length <= 160 && !/[.;,]$/.test(whole);
			const boldHeading = (element?.bold ?? line.bold) && (whole.length < 85 || longNumbered) && !BULLET.test(text);
			const taggedHeading = line.role === 'H' && plausibleHeading(whole);
			if (boldHeading || taggedHeading) {
				const m = NUMBERED_HEADING.exec(text);
				const num = m?.[1];
				const depth = num ? num.split('.').length - (config.sections === 'numbered' ? 1 : 0) : 0;
				const level = (num ? Math.min(4, Math.max(2, depth + 1)) : line.size >= body * 1.08 ? 3 : 4) as 2 | 3 | 4;
				const runs = (m ? dropPrefix(line.runs, m[0].length) : line.runs).map((r) => ({ ...r, bold: false }));
				const block: Block = { t: 'h', level, text: '', id: '', p: page, ...(num ? { num } : {}) };
				if (!boldHeading) TAG_ONLY.add(block);
				open = { block, line, contX: line.x, runs: [runs] };
				push(block, page);
				continue;
			}
			// Tagged list item: the marker is the Lbl element ("•", "a.", or a clause number "1.1.3").
			const lbl = line.role === 'LI' ? line.runs.filter((r) => r.tag?.lbl).map((r) => r.s).join('').trim() : '';
			const lblAt = lbl ? line.text.indexOf(lbl) : -1;
			if (lbl && lblAt === 0 && line.text.length > lbl.length) {
				const prefix = lbl.length;
				if (CLAUSE_NUMBER.test(lbl)) {
					const num = lbl.replace(/\.$/, '');
					const block: Block = { t: 'p', text: '', num, id: num, indent: line.x, p: page };
					open = { block, line, contX: line.x, runs: [dropPrefix(line.runs, prefix)] };
					push(block, page);
					continue;
				}
				const marker = LONE_BULLET.test(lbl) ? (/[\u2212\u2013\u2014-]/.test(lbl) ? '–' : lbl === 'o' ? '◦' : '•') : lbl;
				const block: Block = { t: 'li', text: '', marker, indent: line.x, p: page };
				open = { block, line, contX: Number.NaN, runs: [dropPrefix(line.runs, prefix)] };
				push(block, page);
				continue;
			}
			const clause = CLAUSE.exec(text);
			if (clause) {
				const block: Block = { t: 'p', text: '', num: clause[1], id: clause[1], indent: line.x, p: page };
				open = { block, line, contX: line.cells[1]?.x ?? line.x, runs: [dropPrefix(line.runs, clause[0].length)] };
				push(block, page);
				continue;
			}
			const lone = line.cells.length >= 2 && LONE_BULLET.exec(line.cells[0].text);
			const bullet = lone || BULLET.exec(text);
			const ordered = bullet ? null : ORDERED.exec(text);
			if (bullet || ordered) {
				const raw = (bullet ?? ordered)![1];
				const marker = bullet ? (/[\u2212\u2013\u2014-]/.test(raw) ? '–' : raw === 'o' ? '◦' : '•') : raw;
				const block: Block = { t: 'li', text: '', marker, indent: line.x, p: page };
				const prefix = lone ? line.text.indexOf(line.cells[1].text) : (bullet ?? ordered)![0].length;
				open = { block, line, contX: line.cells[1]?.x ?? Number.NaN, runs: [dropPrefix(line.runs, prefix)] };
				push(block, page);
				continue;
			}
			const block: Block = { t: 'p', text: '', indent: line.x, p: page };
			open = { block, line, contX: line.x, runs: [line.runs] };
			push(block, page);
			void s;
		}
	}
	close();

	// A section that is only its contents list (SOP Section 20: the forms aren't in the PDF): keep the list.
	for (const s of sections) {
		if (s.drop || s.blocks.length || !s.contents?.length) continue;
		s.blocks = s.contents.flatMap((it): Block[] =>
			it.kind === 'table'
				? [{ t: 'table', rows: it.rows, head: it.head, p: it.page }]
				: it.kind === 'line'
					? [{ t: 'li', marker: '•', text: toInline([it.line.runs]), indent: 0, p: it.line.page }]
					: []
		);
		// A wrapped entry: "…ADDITIONAL INFORMATION (replaced" + "by SACAA Form …".
		s.blocks = s.blocks.reduce<Block[]>((out, b) => {
			const prev = out.at(-1);
			if (b.t === 'li' && prev?.t === 'li' && /^[a-z(]/.test(inlineString(b.text))) {
				prev.text = `${inlineString(prev.text)} ${inlineString(b.text)}`;
				return out;
			}
			out.push(b);
			return out;
		}, []);
	}
	const kept = sections.filter((s) => !s.drop && s.blocks.length);
	for (const s of kept) finishSection(s, config.sections === 'numbered' ? 1 : 0);
	for (const b of droppedBlocks) stats.dropped += letters(blockText(b));
	const allText = kept.flatMap((s) => s.blocks.map(blockText)).join('\n');
	return {
		doc: {
			id: config.id,
			title: config.title,
			short: config.short,
			revision: config.revision?.(allText) ?? null,
			sections: kept.map(({ id, num, title, pages, blocks }) => ({ id, ...(num ? { num } : {}), title, pages, blocks }))
		},
		images,
		stats
	};
}

// ---------------------------------------------------------------------------------------------
// Lines

/** Group runs into lines (same baseline), left to right, with tab-gaps split into cells. */
export function buildLines(runs: TextRun[], page: number): Line[] {
	const sorted = runs.filter((r) => r.s.length).sort((a, b) => b.y - a.y || a.x - b.x);
	const groups: TextRun[][] = [];
	for (const r of sorted) {
		const tol = Math.max(1.5, r.size * 0.25);
		const g = groups.find((g) => Math.abs(g[0].y - r.y) <= tol);
		if (g) g.push(r);
		else groups.push([r]);
	}
	const lines: Line[] = [];
	for (const g of groups) {
		g.sort((a, b) => a.x - b.x);
		const visible = g.filter((r) => r.s.trim());
		if (!visible.length) continue;
		const size = mode(visible.map((r) => [r.size, r.s.length]));
		const cells: Line['cells'] = [];
		let text = '';
		let last: TextRun | null = null;
		let pendingSpace = false;
		const outRuns: TextRun[] = [];
		const space = (r: TextRun, cell: boolean) => {
			const sp = { ...r, s: ' ', w: 0, bold: false, italic: false };
			outRuns.push(sp);
			text += ' ';
			if (cell) {
				cells.at(-1)!.runs.push(sp);
				cells.at(-1)!.text += ' ';
			}
		};
		let leader = false;
		let forceCell = false;
		for (const r of splitLeaders(g)) {
			if (!r.s.trim()) {
				pendingSpace = last !== null;
				continue;
			}
			// Dot leaders ("AAD ........ Automatic Activation Device"): a column break, not text.
			if (/^\s*\.{3,}\s*$/.test(r.s)) {
				leader = true;
				forceCell = last !== null;
				continue;
			}
			const gap: number = last ? r.x - (last.x + last.w) : 0;
			const tab = last !== null && (forceCell || gap > Math.max(9, size * 1.1));
			forceCell = false;
			if (!last || tab) {
				if (last) space(r, false);
				cells.push({ x: r.x, x2: r.x + r.w, runs: [], text: '' });
			} else if ((pendingSpace || gap > size * 0.12) && !/\s$/.test(last.s) && !/^\s/.test(r.s)) space(r, true);
			pendingSpace = false;
			const cell = cells.at(-1)!;
			cell.runs.push(r);
			cell.text += r.s;
			cell.x2 = Math.max(cell.x2, r.x + r.w);
			outRuns.push(r);
			text += r.s;
			last = r;
		}
		for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
		const nonEmpty = cells.filter((c) => c.text);
		lines.push({
			page,
			y: g[0].y,
			x: visible[0].x,
			x2: Math.max(...visible.map((r) => r.x + r.w)),
			size,
			runs: outRuns,
			text: text.replace(/\s+/g, ' ').trim(),
			bold: visible.every((r) => r.bold),
			cells: nonEmpty,
			leader
		});
	}
	return lines.sort((a, b) => b.y - a.y);
}

/**
 * Lines for a tagged page: one line per element per baseline (two elements sharing a baseline
 * stay apart), in reading order. Untagged runs (and untagged PDFs) go through `buildLines`.
 */
export function blockLines(runs: TextRun[], page: number): Line[] {
	if (!runs.some((r) => r.tag)) return buildLines(runs, page);
	const groups = new Map<number, TextRun[]>();
	for (const r of runs) {
		const k = r.tag?.key ?? -1;
		(groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
	}
	const lines: Line[] = [];
	for (const [key, rs] of groups) {
		const role = rs.find((r) => r.tag)?.tag?.role;
		for (const l of buildLines(rs, page)) lines.push(key < 0 ? l : { ...l, key, role });
	}
	return readingOrder(lines);
}

/** Top to bottom; lines on the same baseline (within a quarter line) left to right. */
function readingOrder(lines: Line[]): Line[] {
	const sorted = [...lines].sort((a, b) => b.y - a.y);
	const out: Line[] = [];
	let row: Line[] = [];
	const flush = () => out.push(...row.sort((a, b) => a.x - b.x));
	for (const l of sorted) {
		if (row.length && row[0].y - l.y > Math.max(1.5, l.size * 0.25)) {
			flush();
			row = [];
		}
		row.push(l);
	}
	flush();
	// Same baseline: give them one y so the page sort keeps this order.
	for (let k = 1; k < out.length; k++) if (out[k - 1].y - out[k].y <= Math.max(1.5, out[k].size * 0.25) && out[k].x > out[k - 1].x) out[k] = { ...out[k], y: out[k - 1].y };
	return out;
}

/**
 * Tables from the tag tree: rows and cells as tagged, header row from THead. Text the tags left
 * out but that sits inside the table's ruled grid (a stamp added after export: "N de Lange")
 * goes into the cell at the same grid position. Single-column tables are boxes, not tables:
 * their text stays in the flow.
 */
export function taggedTables(
	page: Pick<PageModel, 'tables'>,
	runs: TextRun[],
	grids: Grid[]
): { y: number; rows: Inline[][]; head: boolean; runs: TextRun[] }[] {
	const out: { y: number; rows: Inline[][]; head: boolean; runs: TextRun[] }[] = [];
	for (const t of page.tables ?? []) {
		if (Math.max(0, ...t.rows) < 2) continue;
		const own = runs.filter((r) => r.tag?.cell?.table === t.id);
		if (!own.some((r) => r.s.trim())) continue;
		const cellOf = new Map<TextRun, { row: number; col: number }>(own.map((r) => [r, r.tag!.cell!]));
		const grid = grids.find((g) => own.some((r) => inside(g, r)));
		if (grid) placeUntagged(grid, t, own, runs.filter((r) => !r.tag && inside(grid, r)), cellOf);
		const rows: Inline[][] = [];
		let head = false;
		let firstKept = -1;
		t.rows.forEach((n, row) => {
			const cells = Array.from({ length: n }, (_, col) => tagCellText([...cellOf].filter(([, c]) => c.row === row && c.col === col).map(([r]) => r)));
			if (!cells.some((c) => inlineLength(c))) return;
			if (!rows.length) firstKept = row;
			if (!rows.length && row < t.headRows) head = true;
			rows.push(cells);
		});
		if (!rows.length) continue;
		const used = [...cellOf.keys()];
		// No THead: a bold first row is still the header (same rule as ruled grids).
		const firstRow = [...cellOf].filter(([r, c]) => c.row === firstKept && r.s.trim()).map(([r]) => r);
		if (!head && rows.length > 2 && firstRow.length && firstRow.every((r) => r.bold)) head = true;
		out.push({ y: grid?.top ?? Math.max(...used.map((r) => r.y + r.size)), rows, head: head && rows.length >= 2, runs: used });
	}
	return out;
}

/** Untagged runs inside a tagged table's grid: map grid row/column to tagged row/column. */
function placeUntagged(g: Grid, t: TagTable, own: TextRun[], loose: TextRun[], cellOf: Map<TextRun, { row: number; col: number }>) {
	if (!loose.length) return;
	const pos = (r: TextRun) => {
		const cx = r.x + r.w / 2;
		const cy = r.y + r.size * 0.3;
		return { gr: g.rows.findIndex((y, i) => i < g.rows.length - 1 && cy < y && cy >= g.rows[i + 1]), gc: g.cols.findIndex((x, i) => i < g.cols.length - 1 && cx >= x && cx < g.cols[i + 1]) };
	};
	const rowMap = new Map<number, number>();
	const colMap = new Map<number, number>();
	for (const r of own) {
		const { gr, gc } = pos(r);
		const c = r.tag!.cell!;
		if (gr >= 0 && !rowMap.has(gr)) rowMap.set(gr, c.row);
		if (gc >= 0 && !colMap.has(gc)) colMap.set(gc, c.col);
	}
	const sameShape = t.rows.length === g.rows.length - 1;
	for (const r of loose) {
		const { gr, gc } = pos(r);
		const row = rowMap.get(gr) ?? (sameShape && gr >= 0 ? gr : undefined);
		const col = colMap.get(gc) ?? (row !== undefined && t.rows[row] === g.cols.length - 1 && gc >= 0 ? gc : undefined);
		if (row !== undefined && col !== undefined && col < t.rows[row]) cellOf.set(r, { row, col });
	}
}

/** A tagged cell: each paragraph / list item on its own line, wrapped lines joined. */
function tagCellText(runs: TextRun[]): Inline {
	const parts: TextRun[][] = [];
	let prev: Line | null = null;
	for (const l of blockLines(runs, 0)) {
		if (prev && l.key !== prev.key) parts.push([{ ...l.runs[0], s: '\n', w: 0 }]);
		parts.push(l.runs);
		prev = l;
	}
	return toInline(parts, true);
}

/** Split runs like "INTRODUCTION ........ 5" so the dots stand alone. */
function splitLeaders(runs: TextRun[]): TextRun[] {
	const out: TextRun[] = [];
	for (const r of runs) {
		const m = /^(.*?)(\s*\.{3,}\s*)(.*)$/.exec(r.s);
		if (!m || (!m[1].trim() && !m[3].trim())) {
			out.push(r);
			continue;
		}
		const per = r.w / Math.max(1, r.s.length);
		const a = m[1].length;
		const b = a + m[2].length;
		if (m[1]) out.push({ ...r, s: m[1], w: a * per });
		out.push({ ...r, s: m[2].trim(), x: r.x + a * per, w: m[2].length * per });
		if (m[3]) out.push(...splitLeaders([{ ...r, s: m[3], x: r.x + b * per, w: (r.s.length - b) * per }]));
	}
	return out;
}

/** Most common value, weighted. */
function mode(pairs: [number, number][]): number {
	const m = new Map<number, number>();
	for (const [v, w] of pairs) m.set(v, (m.get(v) ?? 0) + w);
	return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
}

function bodySize(pages: PageModel[]): number {
	return mode(pages.flatMap((p) => p.runs.map((r) => [Math.round(r.size), r.s.trim().length] as [number, number])));
}

/** Running headers/footers: the same text (digits ignored) in the top or bottom margin of many pages. */
function runningFurniture(pages: PageModel[]): (page: PageModel, line: Line) => boolean {
	const key = (l: Line) => l.text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
	const zone = (p: PageModel, l: Line) => l.y > p.height * 0.88 || l.y < p.height * 0.08;
	const counts = new Map<string, Set<number>>();
	for (const p of pages)
		for (const l of buildLines(p.runs, p.n))
			if (zone(p, l)) {
				const k = key(l);
				if (!counts.has(k)) counts.set(k, new Set());
				counts.get(k)!.add(p.n);
			}
	const threshold = Math.max(3, pages.length * 0.25);
	return (p, l) => zone(p, l) && ((counts.get(key(l))?.size ?? 0) >= threshold || PAGE_NUMBER.test(l.text));
}

/**
 * Word "mirror margins": odd and even pages have different left margins, so the same indent
 * level sits at different x. Shift every page so its parity group's left margin lines up.
 */
function alignMirroredMargins(pages: PageModel[], furniture: (p: PageModel, l: Line) => boolean): PageModel[] {
	const margin = (parity: number) => {
		const xs = pages
			.filter((p) => p.n % 2 === parity)
			.flatMap((p) => buildLines(p.runs, p.n).filter((l) => !furniture(p, l)).map((l) => l.x))
			.sort((a, b) => a - b);
		return xs.length ? xs[Math.floor(xs.length * 0.02)] : 0;
	};
	const odd = margin(1);
	const even = margin(0);
	if (Math.abs(odd - even) < 3) return pages;
	const target = Math.min(odd, even);
	return pages.map((p) => {
		const dx = (p.n % 2 ? odd : even) - target;
		if (!dx) return p;
		return {
			...p,
			runs: p.runs.map((r) => ({ ...r, x: r.x - dx })),
			images: p.images.map((i) => ({ ...i, x: i.x - dx })),
			rules: p.rules.map((r) => (r.dir === 'h' ? { ...r, a: r.a - dx, b: r.b - dx } : { ...r, at: r.at - dx }))
		};
	});
}

export const letters = (s: string) => (s.match(/[A-Za-z0-9]/g) ?? []).length;

// ---------------------------------------------------------------------------------------------
// Ruled tables

type Grid = { top: number; bottom: number; left: number; right: number; rows: number[]; cols: number[]; v: Rule[]; h: Rule[] };

/** Join collinear touching segments (Word draws a border as one segment per cell). */
function mergeRules(rules: Rule[]): Rule[] {
	const out: Rule[] = [];
	for (const r of [...rules].sort((a, b) => a.at - b.at || a.a - b.a)) {
		const last = out.at(-1);
		if (last && last.dir === r.dir && Math.abs(last.at - r.at) <= 1 && r.a <= last.b + 2) last.b = Math.max(last.b, r.b);
		else out.push({ ...r });
	}
	return out;
}

function distinct(values: number[], tol: number): number[] {
	const out: number[] = [];
	for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out.at(-1)! > tol) out.push(v);
	return out;
}

export function findGrids(rules: Rule[]): Grid[] {
	const h = mergeRules(rules.filter((r) => r.dir === 'h'));
	const v = mergeRules(rules.filter((r) => r.dir === 'v'));
	const all = [...h, ...v];
	const parent = all.map((_, i) => i);
	const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
	const touch = (hr: Rule, vr: Rule) => vr.at >= hr.a - 2 && vr.at <= hr.b + 2 && hr.at >= vr.a - 2 && hr.at <= vr.b + 2;
	for (let i = 0; i < h.length; i++)
		for (let j = 0; j < v.length; j++) if (touch(h[i], v[j])) parent[find(i)] = find(h.length + j);
	const comps = new Map<number, Rule[]>();
	all.forEach((r, i) => (comps.get(find(i)) ?? comps.set(find(i), []).get(find(i))!).push(r));
	const grids: Grid[] = [];
	for (const rs of comps.values()) {
		const hs = rs.filter((r) => r.dir === 'h');
		const vs = rs.filter((r) => r.dir === 'v');
		const rows = distinct(
			hs.map((r) => r.at),
			2
		).reverse();
		const cols = distinct(
			vs.map((r) => r.at),
			3
		);
		if (rows.length < 2 || cols.length < 3) continue; // a box or a single column is not a table
		grids.push({ top: rows[0], bottom: rows.at(-1)!, left: cols[0], right: cols.at(-1)!, rows, cols, h: hs, v: vs });
	}
	return grids;
}

const inside = (g: Grid, r: TextRun) => {
	const cx = r.x + r.w / 2;
	const cy = r.y + r.size * 0.3;
	return cx > g.left && cx < g.right && cy < g.top && cy > g.bottom;
};

function gridRows(g: Grid, runs: TextRun[]): Inline[][] {
	const rows: Inline[][] = [];
	for (let ri = 0; ri < g.rows.length - 1; ri++) {
		const top = g.rows[ri];
		const bottom = g.rows[ri + 1];
		const mid = (top + bottom) / 2;
		// Column borders that exist in this row (merged cells drop some).
		const bounds = g.cols.filter(
			(x, i) => i === 0 || i === g.cols.length - 1 || g.v.some((r) => Math.abs(r.at - x) <= 3 && r.a <= mid && r.b >= mid)
		);
		const row: Inline[] = [];
		for (let ci = 0; ci < bounds.length - 1; ci++) {
			const cellRuns = runs.filter((r) => {
				const cx = r.x + r.w / 2;
				const cy = r.y + r.size * 0.3;
				return cy < top && cy >= bottom && cx >= bounds[ci] && cx < bounds[ci + 1];
			});
			row.push(cellText(cellRuns));
		}
		if (row.some((c) => inlineLength(c))) rows.push(row);
	}
	// Word tables whose column borders don't line up row to row produce scattered empty cells.
	// If dropping the empty cells leaves every row the same width, that was the real table.
	const widths = new Set(rows.map((r) => r.filter((c) => inlineLength(c)).length));
	const max = Math.max(...rows.map((r) => r.length));
	if (widths.size === 1 && [...widths][0] >= 2 && [...widths][0] < max && rows.length >= 2)
		return rows.map((r) => r.filter((c) => inlineLength(c)));
	return rows;
}

function headRow(g: Grid, runs: TextRun[]): boolean {
	const first = runs.filter((r) => r.s.trim() && r.y + r.size * 0.3 < g.rows[0] && r.y + r.size * 0.3 >= g.rows[1]);
	return first.length > 0 && first.every((r) => r.bold) && g.rows.length > 2;
}

function cellText(runs: TextRun[]): Inline {
	const lines = buildLines(runs, 0);
	const parts: TextRun[][] = [];
	lines.forEach((l, i) => {
		if (i > 0) parts.push([{ ...l.runs[0], s: '\n', w: 0 }]);
		parts.push(l.runs);
	});
	return toInline(parts, true);
}

// ---------------------------------------------------------------------------------------------
// Borderless tables: consecutive lines split into aligned cells by tab-sized gaps.

function textTables(lines: Line[], body: number): FlowItem[] {
	const isRow = (l: Line) =>
		l.cells.length >= 2 && !LONE_BULLET.test(l.cells[0].text) && !(l.cells.length === 2 && LONE_MARKER.test(l.cells[0].text)) && !(l.cells.length === 2 && (CLAUSE.test(l.cells[0].text + ' x') || BULLET.test(l.cells[0].text) || ORDERED.test(l.cells[0].text + ' x') || NUMBERED_HEADING.test(l.cells[0].text + ' x') && l.bold));
	const out: FlowItem[] = [];
	let i = 0;
	while (i < lines.length) {
		if (!isRow(lines[i])) {
			i++;
			continue;
		}
		// Grow the region: row lines plus wrapped single-cell lines that sit in a non-first column.
		const region: Line[] = [lines[i]];
		let j = i + 1;
		while (j < lines.length) {
			const l = lines[j];
			const prev = region.at(-1)!;
			if (prev.y - l.y > Math.max(body, l.size) * 2.6) break;
			const colStarts = region.flatMap((r) => r.cells.map((c) => c.x));
			if (isRow(l)) region.push(l);
			else if (l.cells.length === 1 && colStarts.some((x) => Math.abs(x - l.x) < 6) && Math.abs(l.x - region[0].x) > 6)
				region.push(l);
			else break;
			j++;
		}
		while (region.length && !isRow(region.at(-1)!)) region.pop();
		const rowsCount = region.filter(isRow).length;
		if (rowsCount < 2) {
			i++;
			continue;
		}
		const cols = distinct(
			region.flatMap((l) => l.cells.map((c) => c.x)),
			8
		);
		const col = (x: number) => cols.reduce((best, c, k) => (Math.abs(c - x) < Math.abs(cols[best] - x) ? k : best), 0);
		const rows: TextRun[][][][] = [];
		for (const l of region) {
			if (isRow(l) || !rows.length) rows.push(cols.map(() => []));
			const row = rows.at(-1)!;
			for (const c of l.cells) row[col(c.x)].push(c.runs);
		}
		// Columns that never hold text in the same row are one column with ragged starts.
		for (let k = cols.length - 2; k >= 0; k--) {
			if (rows.some((r) => r[k].length && r[k + 1].length)) continue;
			for (const r of rows) r.splice(k, 2, [...r[k], ...r[k + 1]]);
			cols.splice(k + 1, 1);
		}
		const head = region[0].bold && rowsCount > 2;
		out.push({
			kind: 'table',
			y: region[0].y,
			page: region[0].page,
			head,
			rows: rows.map((r) =>
				r.map((parts) => toInline(parts.flatMap((p, k) => (k ? [[{ ...p[0], s: '\n', w: 0 }], p] : [p])), true))
			)
		});
		for (const l of region) (l as Line & { used?: boolean }).used = true;
		i = lines.indexOf(region.at(-1)!) + 1;
	}
	return out;
}

// ---------------------------------------------------------------------------------------------
// Sections, continuation, finishing

function sectionStart(
	line: Line,
	items: FlowItem[],
	i: number,
	body: number,
	config: DocConfig
): { num: string; title: string; consumed: number; contents?: FlowItem[] } | null {
	const text = line.text.trim();
	if (config.sections === 'label') {
		const m = /^SECTION\s+(\d{1,2})$/i.exec(text);
		if (!m || line.size < body * 1.4) return null;
		const title: string[] = [];
		let consumed = 0;
		for (let k = i + 1; k < items.length; k++) {
			const it = items[k];
			if (it.kind !== 'line' || Math.abs(it.line.size - line.size) > 1) break;
			title.push(it.line.text.trim());
			consumed++;
		}
		// A title page with its own CONTENTS list: drop everything after the title on that page.
		const rest = items.slice(i + 1 + consumed);
		let contents: FlowItem[] | undefined;
		if (rest.some((it) => it.kind === 'line' && CONTENTS.test(it.line.text.trim()))) {
			consumed = items.length;
			contents = rest.filter((it) => it.kind === 'table' || (it.kind === 'line' && !CONTENTS.test(it.line.text.trim())));
		}
		return { num: m[1], title: titleCase(title.join(' ') || `Section ${m[1]}`), consumed, ...(contents ? { contents } : {}) };
	}
	const m = /^(\d{1,2})\.\s*(\S.*)$/.exec(text);
	if (!m || !line.bold || line.size < body * 1.15) return null;
	return { num: m[1], title: titleCase(m[2]), consumed: 0 };
}

function continues(
	open: { block: Block; line: Line; contX: number },
	line: Line,
	text: string,
	body: number
): boolean {
	const prev = open.line;
	// "…but do not take a grip" / "- just fly relative).": a dash that continues an unfinished
	// sentence in lower case is punctuation, not a new bullet.
	const dashAside = /^[-–—]\s+[a-z]/.test(text) && open.block.t !== 'h' && !TERMINAL.test(open.line.text) && line.page === open.line.page;
	const startsNew =
		!dashAside &&
		(CLAUSE.test(text) || BULLET.test(text) || ORDERED.test(text) || (line.cells.length >= 2 && LONE_BULLET.test(line.cells[0].text)));
	if (startsNew) return false;
	if (open.block.t === 'h') {
		return (
			line.page === prev.page &&
			prev.text.length >= 50 &&
			line.bold &&
			Math.abs(line.size - prev.size) < 0.6 &&
			prev.y - line.y <= line.size * 1.5 &&
			!NUMBERED_HEADING.test(text) &&
			!/:$/.test(prev.text)
		);
	}
	if (line.bold !== prev.bold && line.bold && text.length < 100 && !/[a-z]/.test(text.slice(0, 1))) return false;
	const startX = open.block.t === 'p' || open.block.t === 'li' ? (open.block.indent as number) : prev.x;
	const alignedX = Math.abs(line.x - open.contX) < 4 || (line.x > startX + 2 && line.x < startX + 80) || Math.abs(line.x - startX) < 2.5;
	if (line.page === prev.page) {
		const dy = prev.y - line.y;
		return dy > 0 && dy <= Math.max(line.size, body) * 1.5 && alignedX && Math.abs(line.size - prev.size) < 1.5;
	}
	// First line of a new page continuing a sentence cut by the page break.
	return line.page === prev.page + 1 && !TERMINAL.test(prev.text) && alignedX && /^[a-z(,;]/.test(text);
}

/** Heading text before title-casing (for headings later demoted to bold paragraphs). */
const RAW_HEADING = new WeakMap<object, string>();
const HEADING_CAPS = /^\d{1,2}(?:\.\d{1,2}){0,3}\.?\s+[A-Z][A-Z0-9 ,&\-–/()']+$/;

/** The bold runs a line starts with (null when there are none or the whole line is bold). */
function leadingBold(runs: TextRun[]): { runs: TextRun[]; text: string } | null {
	let k = 0;
	while (k < runs.length && (runs[k].bold || !runs[k].s.trim())) k++;
	if (k === 0 || k === runs.length) return null;
	const lead = runs.slice(0, k);
	return { runs: lead, text: lead.map((r) => r.s).join('').replace(/\s+/g, ' ').trim() };
}

/** Relative indents, unique anchors, heading ids. */
function finishSection(s: Section, depthOffset: number) {
	// "2.1 INSTRUCTION" set in body type is still a heading: short, no sentence punctuation.
	s.blocks = s.blocks.map((b) => {
		if (b.t !== 'p' || !b.num) return b;
		const text = inlineString(b.text).trim();
		const caps = /[A-Z]/.test(text) && text === text.toUpperCase();
		if (text.length > 70 || /[.;:,]$/.test(text) || !(caps || text.length <= 40)) return b;
		const level = Math.min(4, Math.max(2, b.num.split('.').length - depthOffset + 1)) as 2 | 3 | 4;
		const h: Block = { t: 'h', level, num: b.num, text: caps ? titleCase(text) : text, id: '', p: b.p };
		return h;
	});
	tidyTagHeadings(s.blocks);
	const starts = s.blocks.filter((b) => b.t === 'p' || b.t === 'li').map((b) => Math.round((b as { indent: number }).indent));
	const freq = new Map<number, number>();
	for (const x of starts) freq.set(x, (freq.get(x) ?? 0) + 1);
	const common = [...freq].filter(([, n]) => n >= 2).map(([x]) => x);
	const base = common.length ? Math.min(...common) : Math.min(...starts, Infinity);
	const used = new Map<string, number>();
	const unique = (id: string) => {
		const n = (used.get(id) ?? 0) + 1;
		used.set(id, n);
		return n === 1 ? id : `${id}-${n}`;
	};
	for (const b of s.blocks) {
		if (b.t === 'p' || b.t === 'li') b.indent = Number.isFinite(base) ? Math.max(0, Math.min(5, Math.round((b.indent - base) / 16))) : 0;
		if (b.t === 'h') b.id = unique(b.num ?? (slug(inlineString(b.text)) || 'heading'));
		else if (b.t === 'p' && b.id) b.id = unique(b.id);
	}
	s.blocks = s.blocks.filter((b) => b.t === 'img' || b.t === 'table' || inlineLength(b.text) > 0);
	// Stacked short bold lines ("PULL" / "PULL AT THE CORRECT ALTITUDE" / …) are emphasis, not headings.
	for (let k = 0; k < s.blocks.length; k++) {
		let end = k;
		// "Objectives:"-style labels under a heading don't make it part of a stack.
		const isLoose = (b: Block | undefined) => b?.t === 'h' && !b.num && !/:$/.test(inlineString(b.text).trim());
		while (isLoose(s.blocks[end]) && isLoose(s.blocks[end + 1]) && s.blocks[end + 1].p === s.blocks[end].p) end++;
		const tiny = isLoose(s.blocks[k]) && inlineString((s.blocks[k] as { text: Inline }).text).length <= 3; // "OR"
		if (end === k && !tiny) continue;
		for (let j = k; j <= end; j++) {
			const h = s.blocks[j] as Extract<Block, { t: 'h' }>;
			s.blocks[j] = { t: 'p', text: [{ s: RAW_HEADING.get(h) ?? inlineString(h.text), b: 1 }], indent: 0, p: h.p };
		}
		k = end;
	}
	nestUnnumbered(s.blocks);
}

/** Headings only the tags call headings: body-weight text that Word exported with a heading style. */
const TAG_ONLY = new WeakSet<object>();

/**
 * Word tags are inconsistent among siblings: Style & Accuracy's "CAT III" is a heading, "CAT I" and
 * "CAT II" two lines up are plain paragraphs. A short paragraph starting with the same word as a
 * nearby tag-only heading (no other heading between) becomes a heading at the same level. And a
 * tag-only heading right after a bold unnumbered heading of the same level nests under it (SOP
 * 2.3.9 "Renewal and Revalidation" › "Reserve Packer (RP)").
 */
export function tidyTagHeadings(blocks: Block[], tagOnly: WeakSet<object> = TAG_ONLY) {
	const first = (t: string) => t.trim().split(/\s+/)[0].toLowerCase();
	const sibling = (b: Block | undefined, word: string) => {
		if (b?.t !== 'p' || b.num) return false;
		const t = inlineString(b.text).trim();
		return t.length <= 25 && t.split(/\s+/).length <= 4 && !TERMINAL.test(t) && first(t) === word;
	};
	for (let i = 0; i < blocks.length; i++) {
		const h = blocks[i];
		if (h.t !== 'h' || h.num || !tagOnly.has(h)) continue;
		const word = first(inlineString(h.text));
		if (word.length < 3) continue;
		for (const dir of [-1, 1]) {
			for (let j = i + dir, seen = 0; j >= 0 && j < blocks.length && seen < 12; j += dir, seen++) {
				const b = blocks[j];
				if (b.t === 'h') break;
				if (!sibling(b, word)) continue;
				const raw = inlineString((b as { text: Inline }).text).trim();
				blocks[j] = { t: 'h', level: h.level, text: titleCase(raw), id: '', p: b.p };
				tagOnly.add(blocks[j]);
			}
		}
	}
	let anchor: Extract<Block, { t: 'h' }> | null = null;
	for (const b of blocks) {
		if (b.t !== 'h') continue;
		if (!tagOnly.has(b)) anchor = b;
		else if (anchor && !anchor.num && anchor.level >= b.level && !LABEL_HEADING.test(inlineString(anchor.text).trim())) b.level = Math.min(6, anchor.level + 1) as 2 | 3 | 4 | 5 | 6;
	}
}

/** Numbered steps that belong under a "C Licence:"-style heading. */
const STEP = /^(?:jump|level|exercise|period|day|dive|lesson)\s+\w/i;

/**
 * Unnumbered bold headings all come out at one level (the PDF gives no other clue), which makes
 * breadcrumbs lie: AE's "Jump 1: Proximity" is part of "C Licence:", not a sibling. Nest:
 * labels one level under the heading above them, and steps under a preceding "X:" heading.
 */
export function nestUnnumbered(blocks: Block[]) {
	let anchor: Extract<Block, { t: 'h' }> | null = null; // last heading that isn't a label
	let colon: Extract<Block, { t: 'h' }> | null = null; // open "C Licence:" heading
	for (const b of blocks) {
		if (b.t !== 'h') continue;
		const text = inlineString(b.text).trim();
		if (b.num) {
			anchor = b;
			colon = null;
			continue;
		}
		if (LABEL_HEADING.test(text)) {
			if (anchor) b.level = Math.min(6, anchor.level + 1) as 2 | 3 | 4 | 5 | 6;
			continue;
		}
		if (STEP.test(text) && colon && b.level <= colon.level) b.level = Math.min(6, colon.level + 1) as 2 | 3 | 4 | 5 | 6;
		else if (/:$/.test(text)) colon = b;
		else if (!STEP.test(text)) colon = null;
		anchor = b;
	}
}

// ---------------------------------------------------------------------------------------------
// Inline text helpers

/** Lines of runs → Inline (bold/italic kept, whitespace collapsed). `keepBreaks` keeps "\n" runs. */
export function toInline(lines: TextRun[][], keepBreaks = false): Inline {
	const runs: Run[] = [];
	const add = (s: string, b: boolean, i: boolean) => {
		const last = runs.at(-1);
		if (last && !!last.b === b && !!last.i === i) last.s += s;
		else runs.push({ s, ...(b ? { b: 1 as const } : {}), ...(i ? { i: 1 as const } : {}) });
	};
	lines.forEach((line, k) => {
		if (k > 0 && line[0]?.s !== '\n') add(' ', false, false);
		for (const r of line) {
			if (r.s === '\n') {
				add(keepBreaks ? '\n' : ' ', false, false);
				continue;
			}
			const blank = !r.s.trim();
			add(r.s, !blank && r.bold, !blank && r.italic);
		}
	});
	// Collapse whitespace across run borders, trim the ends.
	let prevSpace = true;
	for (const r of runs) {
		r.s = r.s.replace(keepBreaks ? /[^\S\n]+/g : /\s+/g, ' ').replace(/ ?\n ?/g, '\n');
		if (prevSpace) r.s = r.s.replace(/^[ \n]+/, '');
		if (r.s) prevSpace = /[ \n]$/.test(r.s);
	}
	for (let k = runs.length - 1; k >= 0; k--) {
		runs[k].s = runs[k].s.replace(/[ \n]+$/, '');
		if (runs[k].s) break;
	}
	const merged: Run[] = [];
	for (const r of runs) {
		if (!r.s) continue;
		const last = merged.at(-1);
		// A space between two bold runs belongs to the bold text.
		if (last && !!last.b === !!r.b && !!last.i === !!r.i) last.s += r.s;
		else if (last && !r.s.trim()) last.s += r.s;
		else merged.push({ ...r });
	}
	if (merged.every((r) => !r.b && !r.i)) return merged.map((r) => r.s).join('');
	return merged;
}

/** Remove the first `n` characters (a "1.2.3 " / "• " prefix) from a line's runs. */
export function dropPrefix(runs: TextRun[], n: number): TextRun[] {
	const out: TextRun[] = [];
	let left = n;
	// line.text collapsed whitespace; walk the runs the same way
	let started = false;
	for (const r of runs) {
		if (left <= 0) {
			out.push(r);
			continue;
		}
		let s = r.s;
		if (!started) s = s.replace(/^\s+/, '');
		if (s) started = true;
		if (s.length <= left) {
			left -= s.length;
			continue;
		}
		out.push({ ...r, s: s.slice(left) });
		left = 0;
	}
	return out;
}

const inlineString = (t: Inline) => (typeof t === 'string' ? t : t.map((r) => r.s).join(''));
const inlineLength = (t: Inline) => inlineString(t).trim().length;

function blockText(b: Block): string {
	if (b.t === 'img') return '';
	if (b.t === 'table') return b.rows.map((r) => r.map(inlineString).join(' ')).join('\n');
	return inlineString(b.text);
}

export function slug(s: string): string {
	return s
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 48)
		.replace(/-$/, '');
}

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
const SMALL_CAPS = new Set(['AN', 'AS', 'AT', 'BE', 'BY', 'DO', 'GO', 'IF', 'IN', 'IS', 'IT', 'NO', 'OF', 'ON', 'OR', 'TO', 'UP', 'WE', 'MY', 'ME', 'OK']);
const ACRONYMS = new Set(
	'PASA DZ DZO DZOs AFF SOP SOPs MOP CAA SACAA FAI ADZO SSA NSTO CI SO JM AE CF CP CPSP ISP PRO ARO QAS SASCOC AAD RSL AGL SAP FS VFS CRW HP HPP MSL ATC II III IV VI VII VIII IX XI XII TM AFFI JMC SJO RW XRW'.split(' ')
);
/** "BASIC SAFETY REQUIREMENTS" → "Basic Safety Requirements" (acronyms like PASA/DZ/AFF kept). */
export function titleCase(s: string): string {
	if (/[a-z]/.test(s)) return s.replace(/\s+/g, ' ').trim();
	return s
		.replace(/\s+/g, ' ')
		.trim()
		.split(' ')
		.map((w, i) => {
			const bare = w.replace(/[(),.:'’]/g, '');
			// Acronyms: known ones, anything in brackets, and two-letter words that aren't English.
			if (ACRONYMS.has(bare) || /^\(.+\)$/.test(w) || (/^[A-Z]{2}$/.test(bare) && !SMALL_CAPS.has(bare))) return w;
			const lower = w.toLowerCase();
			if (i > 0 && SMALL.has(lower)) return lower;
			return lower.replace(/(^|[-(/])([a-z])/g, (_, p, c) => p + c.toUpperCase());
		})
		.join(' ');
}
