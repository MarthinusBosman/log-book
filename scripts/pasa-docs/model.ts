import type { RunTag, TagTable } from './tags.ts';

/** Layout facts pulled out of one PDF page (PDF user space: origin bottom-left, y grows upwards). */
export type TextRun = {
	s: string;
	x: number;
	y: number;
	w: number;
	size: number;
	bold: boolean;
	italic: boolean;
	/** Tagged PDFs: the structure element the run belongs to (tags.ts). */
	tag?: RunTag;
	/** Tagged PDFs: marked as an artifact (running header/footer, page number). */
	artifact?: true;
};
/** A ruling line: horizontal (`a`..`b` along x at height `at`) or vertical (`a`..`b` along y at x `at`). */
export type Rule = { dir: 'h' | 'v'; a: number; b: number; at: number };
export type Box = { x1: number; y1: number; x2: number; y2: number };
/** A figure cut out of the page (rendered to WebP). Text inside its box is part of the picture. */
export type PageImage = {
	x: number;
	/** top edge */
	y: number;
	w: number;
	h: number;
	pxWidth: number;
	pxHeight: number;
	png: Uint8Array;
	sha: string;
};
export type PageModel = {
	n: number;
	width: number;
	height: number;
	runs: TextRun[];
	rules: Rule[];
	images: PageImage[];
	/** Tagged PDFs: the page's tables from the structure tree (runs point at their cells). */
	tables?: TagTable[];
};
