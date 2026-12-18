/**
 * Download the PASA PDFs, convert them to the JSON + images behind /pasa, and report what changed.
 *
 *   bun run pasa:update                 # fetch from para.co.za, rewrite output only if a PDF changed
 *   bun run pasa:update -- --force      # reconvert even when the PDFs are unchanged
 *   bun run pasa:update -- --pdf-dir d  # use d/<id>.pdf instead of downloading (offline / testing)
 *   bun run pasa:update -- --only sop
 *
 * Prints a short report; the first line is `CHANGED: …` or `UNCHANGED`. Exit code 2 = conversion
 * looks broken (too much text lost), nothing written.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { inlineText, type Block, type PasaDoc } from '../../src/lib/pasa-docs/types.ts';
import { extractPdf } from './extract.ts';
import { SOURCES } from './sources.ts';
import { convert, letters } from './structure.ts';

/** Bump when the converter's output changes, so committed output is regenerated. */
export const CONVERTER_VERSION = 7;

const ROOT = resolve(import.meta.dir, '../..');
const DATA_DIR = join(ROOT, 'src/lib/pasa-docs/data');
const IMG_DIR = join(ROOT, 'static/pasa-docs');

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const opt = (name: string) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};

async function download(url: string): Promise<{ bytes: Uint8Array; lastModified: string | null }> {
	const res = await fetch(url, {
		headers: { 'user-agent': 'Log-Book PASA document mirror (+https://log-book.app/pasa)' },
		signal: AbortSignal.timeout(120_000)
	});
	if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (!/^%PDF-/.test(new TextDecoder().decode(bytes.subarray(0, 5)))) throw new Error(`${url}: not a PDF`);
	const lm = res.headers.get('last-modified');
	return { bytes, lastModified: lm ? new Date(lm).toISOString() : null };
}

function readExisting(id: string): PasaDoc | null {
	const file = join(DATA_DIR, `${id}.json`);
	return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PasaDoc) : null;
}

/** One block per line: keeps git diffs of a PASA amendment readable. */
function serialise(doc: PasaDoc): string {
	const { sections, ...head } = doc;
	const parts = sections.map((s) => {
		const { blocks, ...meta } = s;
		const inner = blocks.map((b) => `\t\t\t${JSON.stringify(b)}`).join(',\n');
		return `\t\t${JSON.stringify(meta).slice(0, -1)},"blocks":[\n${inner}\n\t\t]}`;
	});
	return `${JSON.stringify(head, null, '\t').slice(0, -2)},\n\t"sections": [\n${parts.join(',\n')}\n\t]\n}\n`;
}

const blockKey = (b: Block) => JSON.stringify(b.t === 'img' ? b.src.replace(/^p\d+-/, '') : b.t === 'table' ? b.rows : inlineText(b.text));
const label = (b: Block) => (b.t === 'h' || b.t === 'p' ? (b.num ?? null) : null);

/** Human summary of what changed between two conversions, per section. */
export function describeChanges(before: PasaDoc | null, after: PasaDoc): string[] {
	if (!before) return [`new document: ${after.sections.length} sections`];
	const out: string[] = [];
	if (before.revision !== after.revision) out.push(`revision: ${before.revision ?? '?'} → ${after.revision ?? '?'}`);
	const old = new Map(before.sections.map((s) => [s.id, s]));
	for (const s of after.sections) {
		const prev = old.get(s.id);
		old.delete(s.id);
		const name = s.num ? `Section ${s.num} ${s.title}` : s.title;
		if (!prev) {
			out.push(`${name}: new section`);
			continue;
		}
		const a = new Map<string, number>();
		for (const b of prev.blocks) a.set(blockKey(b), (a.get(blockKey(b)) ?? 0) + 1);
		const added: Block[] = [];
		for (const b of s.blocks) {
			const k = blockKey(b);
			if (a.get(k)) a.set(k, a.get(k)! - 1);
			else added.push(b);
		}
		const removed = [...a.values()].reduce((n, v) => n + v, 0);
		if (!added.length && !removed) continue;
		const nums = added.map(label).filter(Boolean).slice(0, 8);
		out.push(
			`${name}: ${added.length} new/changed, ${removed} removed/changed${nums.length ? ` (clauses ${nums.join(', ')})` : ''}`
		);
	}
	for (const s of old.values()) out.push(`${s.num ? `Section ${s.num} ` : ''}${s.title}: removed`);
	return out.length ? out : ['layout-only changes (no text differences)'];
}


async function main() {
	const pdfDir = opt('--pdf-dir');
	const only = opt('--only');
	const force = flag('--force');
	const report: string[] = [];
	const changed: string[] = [];
	let broken = false;
	for (const src of SOURCES) {
		if (only && src.id !== only) continue;
		const { bytes, lastModified } = pdfDir
			? { bytes: new Uint8Array(readFileSync(join(pdfDir, `${src.id}.pdf`))), lastModified: null }
			: await download(src.url);
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		const before = readExisting(src.id);
		if (before && before.source.sha256 === sha256 && before.converter === CONVERTER_VERSION && !force) {
			report.push(`${src.short}: unchanged (${before.revision ?? 'no revision found'})`);
			continue;
		}
		const { pages } = await extractPdf(bytes, { noFigures: src.noFigures });
		const { doc, images, stats } = convert(pages, src);
		// Tagged PDFs give headings/lists/tables from their structure tree; untagged = layout only.
		const tagged = pages.some((p) => p.runs.some((r) => r.tag));
		const full: PasaDoc = {
			...doc,
			source: {
				url: src.url,
				lastModified: lastModified ?? before?.source.lastModified ?? null,
				sha256,
				bytes: bytes.length,
				pages: pages.length
			},
			converter: CONVERTER_VERSION,
			sections: doc.sections.map((s) => ({
				...s,
				blocks: s.blocks.map((b) => (b.t === 'img' ? { ...b, src: `/pasa-docs/${src.id}/${b.src}` } : b))
			}))
		};

		// Sanity check: every letter of body text must end up in the output, in a figure, or in a part
		// we drop on purpose (contents lists). Headers/footers are not counted.
		const kept = letters(
			full.sections
				.flatMap((s) => [s.num ?? '', s.title, ...s.blocks.map((b) => (b.t === 'img' ? '' : b.t === 'table' ? b.rows.flat().map(inlineText).join(' ') : `${(b as { num?: string }).num ?? ''} ${inlineText(b.text)}`))])
				.join(' ')
		);
		const ratio = (kept + stats.dropped) / Math.max(1, stats.input);
		if (ratio < 0.97 || full.sections.length < 3) {
			broken = true;
			report.push(`${src.short}: CONVERSION LOOKS BROKEN: kept ${(ratio * 100).toFixed(1)}% of the text, ${full.sections.length} sections. Nothing written.`);
			continue;
		}

		const changes = describeChanges(before, full);
		const json = serialise(full);
		if (before && serialise(before) === json) {
			report.push(`${src.short}: unchanged after reconversion`);
			continue;
		}
		mkdirSync(DATA_DIR, { recursive: true });
		writeFileSync(join(DATA_DIR, `${src.id}.json`), json);
		const imgDir = join(IMG_DIR, src.id);
		rmSync(imgDir, { recursive: true, force: true });
		if (images.size) {
			mkdirSync(imgDir, { recursive: true });
			for (const [name, png] of images) writeFileSync(join(imgDir, name), png);
		}
		changed.push(src.short);
		report.push(
			`${src.short}: ${before ? 'updated' : 'converted'}, ${full.sections.length} sections, ${pages.length} PDF pages (${tagged ? 'tagged' : 'untagged: layout heuristics only'}), ${images.size} images, ${(ratio * 100).toFixed(1)}% of text accounted for, ${full.revision ?? 'no revision found'}`,
			...changes.map((c) => `  - ${c}`)
		);
	}
	console.log(broken ? 'BROKEN' : changed.length ? `CHANGED: ${changed.join(', ')}` : 'UNCHANGED');
	console.log(report.join('\n'));
	if (existsSync(IMG_DIR) && !readdirSync(IMG_DIR).length) rmSync(IMG_DIR, { recursive: true });
	process.exit(broken ? 2 : 0);
}

if (import.meta.main) await main();
