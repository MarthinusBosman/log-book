/**
 * Tagged PDFs: the document's own structure tree (pdf.js `page.getStructTree()`), mapped onto
 * text runs through their marked-content ids. Pure functions, unit-tested in tags.test.ts.
 *
 * What the tags are trusted for (Word's export gets these right):
 * - block boundaries: every paragraph, heading, list item and table cell is its own element, so
 *   lines are never glued to the wrong paragraph;
 * - list items: `LI` = `Lbl` (the bullet or number, "•", "a.", "1.2.3") + `LBody`;
 * - tables: `Table` › (`THead`|`TBody`) › `TR` › `TH`|`TD`, header rows from `THead`;
 * - artifacts: running headers/footers, page numbers and header logos sit outside the tree;
 * - table-of-contents blocks (`TOC`/`TOCI`).
 * What they are NOT trusted for (see structure.ts): reading order (Word moves list items that
 * continue a numbered list to where the list started, even pages away) and heading levels (the
 * SOP uses H1–H6 more or less at random and leaves most headings as bold `P`).
 */

/** pdf.js struct tree node (only the fields we use). */
export type StructNode = { role?: string; type?: string; id?: string; children?: StructNode[] };

export type RunTag = {
	/** Page-unique id of the block element the run belongs to (a paragraph, heading, list item or cell). */
	key: number;
	/** `H` (with `level`), `LI`, `P` (paragraphs, captions, anything else), `Cell` (text right in a TD). */
	role: 'H' | 'LI' | 'P' | 'Cell';
	level?: number;
	/** Part of a list item's label (bullet / number). */
	lbl?: true;
	/** Inside a tagged table: which cell. */
	cell?: { table: number; row: number; col: number };
	/** Inside a TOC block (the PDF's own table of contents). */
	toc?: true;
};

/** A tagged table's shape: rows (cells per row) and how many leading rows are in THead. */
export type TagTable = { id: number; headRows: number; rows: number[] };

/** Roles that only group blocks (pass through). */
const GROUPING = new Set(['Root', 'Document', 'DocumentFragment', 'Part', 'Art', 'Sect', 'Div', 'NonStruct', 'Private', 'L', 'TBody', 'TFoot', 'Aside', 'Index']);
/** Roles that live inside a block (their text belongs to the enclosing block). */
const INLINE = new Set(['Span', 'Link', 'Annot', 'Quote', 'Note', 'Reference', 'BibEntry', 'Code', 'Ruby', 'RB', 'RT', 'RP', 'Warichu', 'WT', 'WP', 'Em', 'Strong', 'Sub', 'Form', 'Lbl', 'LBody', 'Title']);

type Ctx = {
	block: { key: number; role: RunTag['role']; level?: number } | null;
	/** Inside an LI (and not inside a nested L): child blocks don't start a new block. */
	inLi: boolean;
	lbl: boolean;
	cell: RunTag['cell'] | null;
	toc: boolean;
};

/**
 * Walk a page's struct tree: returns the tag of every marked-content id that holds content, plus
 * the page's tables. `id` = pdf.js content id ("p23R_mc5").
 */
export function tagContent(tree: StructNode | null | undefined): { byId: Map<string, RunTag>; tables: TagTable[] } {
	const byId = new Map<string, RunTag>();
	const tables: TagTable[] = [];
	let next = 0;
	const walk = (n: StructNode, ctx: Ctx, table: { t: TagTable; inHead: boolean } | null) => {
		if (n.type === 'content') {
			if (!n.id || !ctx.block) return;
			byId.set(n.id, {
				key: ctx.block.key,
				role: ctx.block.role,
				...(ctx.block.level ? { level: ctx.block.level } : {}),
				...(ctx.lbl ? { lbl: true as const } : {}),
				...(ctx.cell ? { cell: ctx.cell } : {}),
				...(ctx.toc ? { toc: true as const } : {})
			});
			return;
		}
		if (n.type) return; // object / annotation references
		const role = n.role ?? '';
		const kids = n.children ?? [];
		let c: Ctx = ctx;
		let t = table;
		const heading = /^H([1-6])?$/.exec(role);
		if (role === 'Table') {
			const tt: TagTable = { id: next++, headRows: 0, rows: [] };
			tables.push(tt);
			t = { t: tt, inHead: false };
			c = { ...ctx, block: null, inLi: false };
		} else if (role === 'THead' && t) t = { ...t, inHead: true };
		else if (role === 'TR' && t) {
			t.t.rows.push(0);
			if (t.inHead) t.t.headRows++;
		} else if ((role === 'TD' || role === 'TH') && t && t.t.rows.length) {
			const row = t.t.rows.length - 1;
			const col = t.t.rows[row]++;
			c = { ...ctx, block: { key: next++, role: 'Cell' }, inLi: false, cell: { table: t.t.id, row, col } };
		} else if (role === 'TOC' || role === 'TOCI') c = { ...ctx, toc: true, block: ctx.block ?? { key: next++, role: 'P' } };
		else if (role === 'L') c = { ...ctx, inLi: false };
		else if (role === 'LI') c = { ...ctx, block: { key: next++, role: 'LI' }, inLi: true, lbl: false };
		else if (role === 'Lbl') c = { ...ctx, lbl: true };
		else if (role === 'LBody') c = { ...ctx, lbl: false };
		else if (GROUPING.has(role) || INLINE.has(role)) c = ctx;
		else if (!ctx.inLi) {
			// A block of its own: P, H1–H6, Caption, BlockQuote, Figure, Formula, …
			c = { ...ctx, block: heading ? { key: next++, role: 'H', level: Number(heading[1] ?? 1) } : { key: next++, role: 'P' } };
		}
		for (const k of kids) walk(k, c, t);
	};
	if (tree) walk(tree, { block: null, inLi: false, lbl: false, cell: null, toc: false }, null);
	return { byId, tables };
}
