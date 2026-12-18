/**
 * PDF → page models: positioned text runs (bold/italic from the font name), ruling lines (table
 * borders) and figures. Figures (embedded pictures, vector drawings) are rendered to WebP from the
 * PDF itself, cropped to the figure, so clipping and labels come out exactly as printed.
 * Tagged PDFs: each run also carries its structure element (tags.ts, via marked-content ids), and
 * artifacts (running headers/footers, header logos) are marked.
 * No document structure here: that is structure.ts, unit-tested on synthetic pages.
 */
import { createHash } from 'node:crypto';
import type { Box, PageImage, PageModel, Rule, TextRun } from './model.ts';
import { findGrids } from './structure.ts';
import { tagContent, type RunTag, type StructNode, type TagTable } from './tags.ts';

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (a: Matrix, b: Matrix): Matrix => [
	a[0] * b[0] + a[2] * b[1],
	a[1] * b[0] + a[3] * b[1],
	a[0] * b[2] + a[2] * b[3],
	a[1] * b[2] + a[3] * b[3],
	a[0] * b[4] + a[2] * b[5] + a[4],
	a[1] * b[4] + a[3] * b[5] + a[5]
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Rules thinner than this (pt) count as lines; anything fatter is shading or a box fill. */
const RULE_MAX = 2.5;
/** Figures are rendered at this many pixels per PDF point. */
const SCALE = 2;
/** Smaller pictures are Word debris (empty anchors, bullets). */
const MIN_FIGURE = 24;

type Raw = {
	n: number;
	width: number;
	height: number;
	runs: TextRun[];
	rules: Rule[];
	/** Curves and diagonals: always part of a drawing. */
	drawings: Box[];
	/** Straight stroked lines (connectors in charts; tables use filled rectangles instead). */
	strokes: Box[];
	rasters: Box[];
	tables?: TagTable[];
};

export async function extractPdf(
	data: Uint8Array,
	opts: { noFigures?: number[] } = {}
): Promise<{ pages: PageModel[]; info: Record<string, unknown> }> {
	const pdfjs: Pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const doc = await pdfjs.getDocument({ data, verbosity: 0, useSystemFonts: false, isEvalSupported: false }).promise;
	const meta = await doc.getMetadata().catch(() => ({ info: {} }));
	const raws: Raw[] = [];
	for (let n = 1; n <= doc.numPages; n++) raws.push(await readPage(pdfjs, await doc.getPage(n), n));

	// Pictures repeated on many pages (logos) are page furniture, not figures.
	const seen = new Map<string, number>();
	const key = (b: Box) => `${Math.round(b.x1)},${Math.round(b.y1)},${Math.round(b.x2)},${Math.round(b.y2)}`;
	for (const r of raws) for (const k of new Set(r.rasters.map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
	const repeated = (b: Box) => (seen.get(key(b)) ?? 0) >= 3;

	const pages: PageModel[] = [];
	for (const r of raws) {
		const page = await doc.getPage(r.n);
		const regions = opts.noFigures?.includes(r.n) ? [] : figureRegions(r, repeated);
		const images: PageImage[] = [];
		for (const box of regions) {
			const png = await renderRegion(page, box);
			if (!png) continue;
			images.push({
				x: box.x1,
				y: box.y2,
				w: box.x2 - box.x1,
				h: box.y2 - box.y1,
				pxWidth: Math.round((box.x2 - box.x1) * SCALE),
				pxHeight: Math.round((box.y2 - box.y1) * SCALE),
				png,
				sha: createHash('sha256').update(png).digest('hex')
			});
		}
		// Ruling lines inside a figure belong to the drawing, not to a table.
		const inFigure = (x: number, y: number) => images.some((i) => x >= i.x && x <= i.x + i.w && y <= i.y && y >= i.y - i.h);
		const rules = r.rules.filter((l) => (l.dir === 'h' ? !inFigure((l.a + l.b) / 2, l.at) : !inFigure(l.at, (l.a + l.b) / 2)));
		pages.push({ n: r.n, width: r.width, height: r.height, runs: r.runs, rules, images, ...(r.tables ? { tables: r.tables } : {}) });
		page.cleanup();
	}
	await doc.destroy();
	return { pages, info: (meta.info ?? {}) as Record<string, unknown> };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readPage(pdfjs: Pdfjs, page: any, n: number): Promise<Raw> {
	const { OPS } = pdfjs;
	const [, , width, height] = page.view as number[];
	const ops = await page.getOperatorList();
	const rules: Rule[] = [];
	const drawings: Box[] = [];
	const strokes: Box[] = [];
	const rasters: Box[] = [];
	let ctm: Matrix = IDENTITY;
	const stack: Matrix[] = [];
	let lineWidth = 1;
	const lwStack: number[] = [];
	/** Marked-content tags around the current operator ("Artifact" = page furniture). */
	const marks: string[] = [];
	for (let i = 0; i < ops.fnArray.length; i++) {
		const fn = ops.fnArray[i];
		const args = ops.argsArray[i];
		if (fn === OPS.beginMarkedContentProps || fn === OPS.beginMarkedContent) marks.push(String(args?.[0]?.name ?? args?.[0] ?? ''));
		else if (fn === OPS.endMarkedContent) marks.pop();
		else if (fn === OPS.save) {
			stack.push(ctm);
			lwStack.push(lineWidth);
		} else if (fn === OPS.restore) {
			ctm = stack.pop() ?? ctm;
			lineWidth = lwStack.pop() ?? lineWidth;
		} else if (fn === OPS.transform) ctm = mul(ctm, args as Matrix);
		else if (fn === OPS.paintFormXObjectBegin && args?.[0]) {
			stack.push(ctm);
			lwStack.push(lineWidth);
			ctm = mul(ctm, args[0] as Matrix);
		} else if (fn === OPS.paintFormXObjectEnd) {
			ctm = stack.pop() ?? ctm;
			lineWidth = lwStack.pop() ?? lineWidth;
		} else if (fn === OPS.setLineWidth) lineWidth = args[0];
		else if (fn === OPS.constructPath) {
			const paint = ops.fnArray[i + 1];
			const filled = paint === OPS.fill || paint === OPS.eoFill || paint === OPS.fillStroke || paint === OPS.eoFillStroke;
			const stroked = paint === OPS.stroke || paint === OPS.closeStroke || paint === OPS.fillStroke || paint === OPS.eoFillStroke;
			if (!filled && !stroked) continue; // clip paths, endPath
			const [subOps, coords] = args as [number[], number[]];
			let k = 0;
			let cur: [number, number] | null = null;
			const pts: [number, number][] = [];
			let drawing = false;
			for (const op of subOps) {
				if (op === OPS.rectangle) {
					const [x, y, w, h] = coords.slice(k, k + 4);
					k += 4;
					const [x1, y1] = apply(ctm, x, y);
					const [x2, y2] = apply(ctm, x + w, y + h);
					pushRule(rules, x1, y1, x2, y2, stroked && !filled ? lineWidth : 0);
				} else if (op === OPS.moveTo) {
					cur = apply(ctm, coords[k], coords[k + 1]);
					pts.push(cur);
					k += 2;
				} else if (op === OPS.lineTo) {
					const next = apply(ctm, coords[k], coords[k + 1]);
					k += 2;
					if (cur) {
						const dx = Math.abs(next[0] - cur[0]);
						const dy = Math.abs(next[1] - cur[1]);
						if (dx > 2 && dy > 2) drawing = true; // diagonal: part of a drawing
						else if (stroked) {
							pushRule(rules, cur[0], cur[1], next[0], next[1], lineWidth || 0.5);
							strokes.push(boxOf([cur, next]));
						}
					}
					pts.push(next);
					cur = next;
				} else if (op === OPS.curveTo || op === OPS.curveTo2 || op === OPS.curveTo3) {
					const nArgs = op === OPS.curveTo ? 6 : 4;
					for (let c = 0; c < nArgs; c += 2) pts.push(apply(ctm, coords[k + c], coords[k + c + 1]));
					cur = pts.at(-1)!;
					k += nArgs;
					drawing = true;
				}
			}
			if (drawing && pts.length) drawings.push(boxOf(pts));
		} else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
			const box = boxOf([apply(ctm, 0, 0), apply(ctm, 1, 1), apply(ctm, 0, 1), apply(ctm, 1, 0)]);
			// Tagged PDFs mark header logos and other decoration as artifacts: not figures.
			if (marks.includes('Artifact')) continue;
			// Word leaves fully transparent pictures around: only keep ones with visible pixels.
			if (fn === OPS.paintImageMaskXObject || (await visibleImage(page, args[0]))) rasters.push(box);
		}
	}

	// Tagged PDFs: the structure tree, keyed by marked-content id.
	const tree: StructNode | null = await page.getStructTree().catch(() => null);
	const { byId, tables } = tagContent(tree);
	const tagged = byId.size > 0;
	const tc = await page.getTextContent({ includeMarkedContent: true });
	const fontInfo = new Map<string, { bold: boolean; italic: boolean }>();
	const runs: TextRun[] = [];
	const mc: { tag: string | null; id: string | null }[] = [];
	type Item = { type?: string; tag?: string | null; id?: string | null; str?: string; transform: number[]; width: number; fontName: string };
	for (const it of tc.items as Item[]) {
		if (it.type === 'beginMarkedContent' || it.type === 'beginMarkedContentProps') {
			mc.push({ tag: it.tag ?? null, id: it.id ?? null });
			continue;
		}
		if (it.type === 'endMarkedContent') {
			mc.pop();
			continue;
		}
		if (!it.str) continue;
		const [a, b, , , e, f] = it.transform;
		if (Math.abs(b) > 0.01 || a <= 0) continue; // rotated text (none in the PASA manuals)
		let fi = fontInfo.get(it.fontName);
		if (!fi) {
			let name = '';
			try {
				name = page.commonObjs.has(it.fontName) ? String(page.commonObjs.get(it.fontName)?.name ?? '') : '';
			} catch {
				name = '';
			}
			fi = { bold: /bold|black|heavy|semibold/i.test(name), italic: /italic|oblique/i.test(name) };
			fontInfo.set(it.fontName, fi);
		}
		runs.push({
			s: cleanText(it.str),
			x: e,
			y: f,
			w: it.width,
			size: Math.round(Math.hypot(a, b) * 10) / 10,
			bold: fi.bold,
			italic: fi.italic,
			...markedContent(mc, byId)
		});
	}
	return { n, width, height, runs, rules, drawings, strokes, rasters, ...(tagged ? { tables } : {}) };
}

/** A run's tag from the marked-content sequences around it (innermost id wins). */
function markedContent(stack: { tag: string | null; id: string | null }[], byId: Map<string, RunTag>): Partial<TextRun> {
	if (stack.some((m) => m.tag === 'Artifact')) return { artifact: true };
	for (let k = stack.length - 1; k >= 0; k--) {
		const tag = stack[k].id ? byId.get(stack[k].id!) : undefined;
		if (tag) return { tag };
	}
	return {};
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function visibleImage(page: any, ref: unknown): Promise<boolean> {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let img: any = ref;
	if (typeof ref === 'string') {
		const objs = ref.startsWith('g_') ? page.commonObjs : page.objs;
		img = await new Promise((resolve) => objs.get(ref, resolve));
	}
	const data: Uint8Array | Uint8ClampedArray | undefined = img?.data;
	if (!data || !img.width || !img.height) return true; // bitmap we can't inspect: assume visible
	const channels = data.length / (img.width * img.height);
	if (channels !== 1 && channels !== 3 && channels !== 4) return true;
	for (let i = 0; i < img.width * img.height; i++) {
		const o = i * channels;
		if (channels === 4 && data[o + 3] < 8) continue;
		const lum = channels === 1 ? data[o] : Math.min(data[o], data[o + 1], data[o + 2]);
		if (lum < 245) return true;
	}
	return false;
}

function boxOf(pts: [number, number][]): Box {
	return {
		x1: Math.min(...pts.map((p) => p[0])),
		y1: Math.min(...pts.map((p) => p[1])),
		x2: Math.max(...pts.map((p) => p[0])),
		y2: Math.max(...pts.map((p) => p[1]))
	};
}

/**
 * Where to cut figures out of a page: pictures (clipped to the page) and clusters of vector
 * drawing (curves/diagonals), merged when they touch, plus the text labels sitting on them.
 */
export function figureRegions(
	page: Pick<Raw, 'width' | 'height' | 'runs' | 'rules' | 'drawings' | 'strokes' | 'rasters'>,
	repeated: (b: Box) => boolean
): Box[] {
	const clamp = (b: Box): Box => ({
		x1: Math.max(0, b.x1),
		y1: Math.max(0, b.y1),
		x2: Math.min(page.width, b.x2),
		y2: Math.min(page.height, b.y2)
	});
	const big = (b: Box) => b.x2 - b.x1 >= MIN_FIGURE && b.y2 - b.y1 >= MIN_FIGURE;
	const grids = findGrids(page.rules);
	const centre = (b: Box) => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2];
	const gridOf = (b: Box) => {
		const [cx, cy] = centre(b);
		return grids.find((g) => cx > g.left && cx < g.right && cy < g.top && cy > g.bottom);
	};
	const gridLetters = (g: (typeof grids)[number]) =>
		page.runs
			.filter((r) => r.x > g.left && r.x < g.right && r.y < g.top && r.y > g.bottom)
			.reduce((n, r) => n + (r.s.match(/[A-Za-z0-9]/g) ?? []).length, 0);
	// Pictures inside a text table (signatures in approval tables) are left out; a table that is
	// mostly pictures (diagram grids) becomes one figure below.
	const pics = page.rasters
		.filter((b) => !repeated(b))
		.map(clamp)
		.filter(big)
		.filter((b) => {
			const g = gridOf(b);
			return !g || gridLetters(g) <= 30;
		});
	let boxes = [...pics, ...page.drawings.map(clamp)];
	const PAD = 10;
	const touches = (a: Box, b: Box) => a.x1 - PAD <= b.x2 && b.x1 - PAD <= a.x2 && a.y1 - PAD <= b.y2 && b.y1 - PAD <= a.y2;
	const grow = (a: Box, b: Box) => {
		a.x1 = Math.min(a.x1, b.x1);
		a.y1 = Math.min(a.y1, b.y1);
		a.x2 = Math.max(a.x2, b.x2);
		a.y2 = Math.max(a.y2, b.y2);
	};
	const mergeAll = () => {
		let merged = true;
		while (merged) {
			merged = false;
			const out: Box[] = [];
			for (const b of boxes) {
				const hit = out.find((o) => touches(o, b));
				if (hit) {
					grow(hit, b);
					merged = true;
				} else out.push({ ...b });
			}
			boxes = out;
		}
	};
	mergeAll();
	boxes = boxes.filter(big); // stray strokes and Word debris
	// Chart connectors: straight stroked lines that touch a drawing belong to it.
	for (let changed = true; changed; ) {
		changed = false;
		for (const s of page.strokes) {
			const hit = boxes.find((b) => touches(b, s) && (s.x1 < b.x1 || s.x2 > b.x2 || s.y1 < b.y1 || s.y2 > b.y2));
			if (hit) {
				grow(hit, s);
				changed = true;
			}
		}
		mergeAll();
	}
	// A picture laid out in a table (diagram grids): take the whole table.
	for (const g of grids) {
		const inner = boxes.filter((b) => gridOf(b) === g);
		if (!inner.length || gridLetters(g) > 30) continue;
		const box = { x1: g.left, y1: g.bottom, x2: g.right, y2: g.top };
		for (const b of inner) grow(box, b);
		boxes = [...boxes.filter((b) => !inner.includes(b)), box];
	}
	mergeAll();
	// Grow each figure over the labels that sit on or right against it.
	for (const b of boxes) {
		for (const r of page.runs) {
			if (!r.s.trim()) continue;
			const rx2 = r.x + r.w;
			const ry2 = r.y + r.size;
			const overlaps = r.x < b.x2 + 4 && rx2 > b.x1 - 4 && r.y < b.y2 + 4 && ry2 > b.y1 - 4;
			if (overlaps) {
				b.x1 = Math.min(b.x1, r.x - 2);
				b.x2 = Math.max(b.x2, rx2 + 2);
				b.y1 = Math.min(b.y1, r.y - r.size * 0.3);
				b.y2 = Math.max(b.y2, ry2 + 2);
			}
		}
	}
	return boxes.filter(big).map(clamp);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function renderRegion(page: any, box: Box): Promise<Uint8Array | null> {
	const vp = page.getViewport({ scale: SCALE });
	const w = Math.max(1, Math.round((box.x2 - box.x1) * SCALE));
	const h = Math.max(1, Math.round((box.y2 - box.y1) * SCALE));
	const shifted = vp.clone({ offsetX: -box.x1 * SCALE, offsetY: -(page.view[3] - box.y2) * SCALE });
	const factory = page._transport?.canvasFactory ?? page.canvasFactory;
	const { canvas, context } = factory.create(w, h);
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, w, h);
	await page.render({ canvasContext: context, viewport: shifted, background: '#ffffff' }).promise;
	const pixels: Uint8ClampedArray = context.getImageData(0, 0, w, h).data;
	let ink = 0;
	for (let i = 0; i < pixels.length; i += 4) if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 200) ink++;
	if (ink < 40) return null; // blank: transparent Word debris
	// WebP at q90: a third of the PNG size for line art, a tenth for photos.
	return new Uint8Array(canvas.toBuffer('image/webp', 90));
}

function pushRule(rules: Rule[], x1: number, y1: number, x2: number, y2: number, stroke: number) {
	const left = Math.min(x1, x2);
	const right = Math.max(x1, x2);
	const bottom = Math.min(y1, y2);
	const top = Math.max(y1, y2);
	const w = right - left;
	const h = top - bottom;
	if (stroke > RULE_MAX) return;
	if (h <= RULE_MAX && w > 4) rules.push({ dir: 'h', a: left, b: right, at: (top + bottom) / 2 });
	else if (w <= RULE_MAX && h > 4) rules.push({ dir: 'v', a: bottom, b: top, at: (left + right) / 2 });
	else if (stroke > 0 && w > 4 && h > 4) {
		// a stroked rectangle = four borders
		rules.push({ dir: 'h', a: left, b: right, at: top }, { dir: 'h', a: left, b: right, at: bottom });
		rules.push({ dir: 'v', a: bottom, b: top, at: left }, { dir: 'v', a: bottom, b: top, at: right });
	}
}

/**
 * Unicode clean-up for PDF text. Not NFKC: that also turns "90º" into "90o" and "m²" into "m2".
 * Only ligatures (ﬁ, ﬂ, …) are unfolded, and Word's "º" after a number becomes a degree sign.
 */
export function cleanText(s: string): string {
	return s
		.normalize('NFC')
		.replace(/[\uFB00-\uFB06]/g, (c) => c.normalize('NFKC'))
		.replace(/(\d\s?)[º˚]/g, '$1°');
}
