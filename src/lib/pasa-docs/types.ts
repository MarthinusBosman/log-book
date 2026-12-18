/**
 * Shape of a converted PASA document (written by `bun run pasa:update`, read by the /pasa pages).
 * Client-safe: types only.
 */

/** Inline text: a plain string, or runs when part of it is bold/italic. */
export type Inline = string | Run[];
export type Run = { s: string; b?: 1; i?: 1 };

export type Block =
	/** Heading inside a section. `num` = the manual's own numbering ("1.2"), `id` = anchor. */
	| { t: 'h'; level: 2 | 3 | 4 | 5 | 6; num?: string; text: Inline; id: string; p: number }
	/** Paragraph. Numbered clauses ("1.2.8 …") carry `num` + `id` so they can be linked. */
	| { t: 'p'; text: Inline; num?: string; id?: string; indent: number; p: number }
	/** List item: bullet ("•") or letter/number marker ("a.", "(ii)"). */
	| { t: 'li'; text: Inline; marker: string; indent: number; p: number }
	| { t: 'table'; rows: Inline[][]; head: boolean; p: number }
	| { t: 'img'; src: string; w: number; h: number; p: number };

export type Section = {
	/** URL segment: the manual's section number ("3"), or a slug for front matter. */
	id: string;
	num?: string;
	title: string;
	/** First and last PDF page the section covers. */
	pages: [number, number];
	blocks: Block[];
};

export type PasaDoc = {
	id: string;
	title: string;
	short: string;
	/** Official source: the PDF on para.co.za. */
	source: { url: string; lastModified: string | null; sha256: string; bytes: number; pages: number };
	/** Revision / effective date as printed in the PDF, when the converter can find them. */
	revision: string | null;
	/** Bumped when the converter's output format changes (forces a rebuild of committed output). */
	converter: number;
	sections: Section[];
};

export const inlineText = (t: Inline): string => (typeof t === 'string' ? t : t.map((r) => r.s).join(''));
