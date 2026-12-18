import { describe, expect, test } from 'bun:test';
import type { Block } from '../../src/lib/pasa-docs/types.ts';
import type { PageModel, Rule, TextRun } from './model.ts';
import { convert, plausibleHeading, tidyTagHeadings, type DocConfig } from './structure.ts';
import { tagContent, type RunTag, type StructNode, type TagTable } from './tags.ts';

// Synthetic tagged pages: like structure.test.ts, plus the tag each run got from the struct tree.
const run = (s: string, x: number, y: number, tag?: RunTag, o: Partial<TextRun> = {}): TextRun => ({
	s,
	x,
	y,
	w: s.length * 5,
	size: 10,
	bold: false,
	italic: false,
	...(tag ? { tag } : {}),
	...o
});
const P = (key: number): RunTag => ({ key, role: 'P' });
const H = (key: number, level = 2): RunTag => ({ key, role: 'H', level });
const LI = (key: number, lbl = false): RunTag => ({ key, role: 'LI', ...(lbl ? { lbl: true as const } : {}) });
const footer = (n: number) => [run(`- ${n} -`, 280, 804, undefined, { artifact: true }), run('PASA is a registered ARO', 75, 30, undefined, { artifact: true, size: 9 })];
const page = (n: number, runs: TextRun[], extra: Partial<PageModel> = {}): PageModel => ({ n, width: 595, height: 842, runs: [...footer(n), ...runs], rules: [], images: [], ...extra });
const SOP: DocConfig = { id: 't', title: 'Test', short: 'T', url: 'https://example.com/t.pdf', sections: 'label' };
const title = (num: number, text: string) => [run(`SECTION ${num}`, 230, 760, P(900), { size: 18, bold: true }), run(text, 200, 730, P(901), { size: 18, bold: true })];
const filler = (n: number) => page(n, []);
const doc = (first: TextRun[], extra: Partial<PageModel> = {}) => convert([page(1, [...title(1, 'BASIC SAFETY'), ...first], extra), filler(2), filler(3), filler(4)], SOP);
const kinds = (blocks: Block[]) =>
	blocks.map((b) => (b.t === 'h' ? `h${b.level}:${b.num ?? ''}${typeof b.text === 'string' ? b.text : ''}` : b.t === 'p' ? `p:${b.num ?? ''}` : b.t === 'li' ? `li:${b.marker}` : b.t));

describe('tagContent', () => {
	const c = (id: string): StructNode => ({ type: 'content', id });
	const tree: StructNode = {
		role: 'Root',
		children: [
			{
				role: 'Document',
				children: [
					{ role: 'H2', children: [c('m0')] },
					{ role: 'P', children: [{ role: 'Span', children: [c('m1')] }, { role: 'Link', children: [{ type: 'object' }, c('m1b')] }] },
					{
						role: 'L',
						children: [
							{
								role: 'LI',
								children: [
									{ role: 'Lbl', children: [c('m2')] },
									{ role: 'LBody', children: [{ role: 'P', children: [c('m3')] }, { role: 'L', children: [{ role: 'LI', children: [{ role: 'Lbl', children: [c('m4')] }, { role: 'LBody', children: [c('m5')] }] }] }] }
								]
							}
						]
					},
					{
						role: 'Table',
						children: [
							{ role: 'THead', children: [{ role: 'TR', children: [{ role: 'TH', children: [{ role: 'P', children: [c('m6')] }] }, { role: 'TH', children: [c('m7')] }] }] },
							{ role: 'TBody', children: [{ role: 'TR', children: [{ role: 'TD', children: [c('m8')] }, { role: 'TD', children: [] }] }] }
						]
					},
					{ role: 'TOC', children: [{ role: 'TOCI', children: [{ role: 'Link', children: [c('m9')] }] }] }
				]
			}
		]
	};
	const { byId, tables } = tagContent(tree);

	test('headings, paragraphs and inline elements', () => {
		expect(byId.get('m0')).toMatchObject({ role: 'H', level: 2 });
		expect(byId.get('m1')).toMatchObject({ role: 'P' });
		expect(byId.get('m1b')!.key).toBe(byId.get('m1')!.key); // a link inside the paragraph
		expect(byId.get('m1')!.key).not.toBe(byId.get('m0')!.key);
	});

	test('a list item is one block: label + body, nested lists are their own items', () => {
		expect(byId.get('m2')).toMatchObject({ role: 'LI', lbl: true });
		expect(byId.get('m3')).toMatchObject({ role: 'LI', key: byId.get('m2')!.key });
		expect(byId.get('m3')!.lbl).toBeUndefined();
		expect(byId.get('m4')).toMatchObject({ role: 'LI', lbl: true });
		expect(byId.get('m4')!.key).not.toBe(byId.get('m2')!.key);
		expect(byId.get('m5')!.key).toBe(byId.get('m4')!.key);
	});

	test('tables: cells and THead rows, empty cells counted', () => {
		expect(tables).toEqual([{ id: tables[0].id, headRows: 1, rows: [2, 2] }]);
		expect(byId.get('m6')!.cell).toEqual({ table: tables[0].id, row: 0, col: 0 });
		expect(byId.get('m7')!.cell).toEqual({ table: tables[0].id, row: 0, col: 1 });
		expect(byId.get('m8')!.cell).toEqual({ table: tables[0].id, row: 1, col: 0 });
	});

	test('TOC entries are flagged', () => {
		expect(byId.get('m9')!.toc).toBe(true);
		expect(tagContent(null).byId.size).toBe(0);
	});
});

describe('convert (tagged)', () => {
	test('list labels: clause numbers become clauses, dashes and bullets become list items', () => {
		// Word puts "1.1.3" in a list element (it continues a numbered list), "1.1.2" is a plain P.
		const { doc: d } = doc([
			run('1.1.2', 43, 650, P(10)),
			run('A sport parachutist shall be at least 18.', 85, 650, P(10)),
			run('1.1.3', 43, 636, LI(11, true)),
			run('Maximum wind conditions shall be:', 85, 636, LI(11)),
			run('−', 100, 622, LI(12, true)),
			run('Student 15 knots', 120, 622, LI(12)),
			run('•', 100, 608, LI(13, true)),
			run('Tandem 20 knots', 120, 608, LI(13))
		]);
		const b = d.sections[0].blocks;
		expect(kinds(b)).toEqual(['p:1.1.2', 'p:1.1.3', 'li:–', 'li:•']);
		expect(b[1]).toMatchObject({ id: '1.1.3', text: 'Maximum wind conditions shall be:' });
		expect(b[2]).toMatchObject({ text: 'Student 15 knots' });
	});

	test('one element is one block; the next element starts a new one', () => {
		const { doc: d } = doc([
			// Two paragraphs set tight: the layout alone would glue them together.
			run('The seven cell is more likely to open on heading,', 43, 650, P(20)),
			run('and is less vulnerable to line-overs.', 43, 638, P(20)),
			run('A nine cell will have a flatter glide.', 43, 626, P(21)),
			// A wrapped line starting with a clause-like number is still the same paragraph.
			run('Categories are described in points', 43, 600, P(22)),
			run('4.1 to 4.4 of this section.', 43, 588, P(22))
		]);
		expect(d.sections[0].blocks.map((b) => (b as { text: string }).text)).toEqual([
			'The seven cell is more likely to open on heading, and is less vulnerable to line-overs.',
			'A nine cell will have a flatter glide.',
			'Categories are described in points 4.1 to 4.4 of this section.'
		]);
	});

	test('two elements on one baseline stay apart, left to right', () => {
		const { doc: d } = doc([run('Right column text', 300, 650, P(31)), run('Left', 43, 650.4, P(30))]);
		expect(d.sections[0].blocks.map((b) => (b as { text: string }).text)).toEqual(['Left', 'Right column text']);
	});

	test('artifacts are furniture even on a single page; TOC entries are dropped and counted', () => {
		const once = run('Unique running header', 43, 815, undefined, { artifact: true });
		const toc = { ...P(40), toc: true as const };
		const { doc: d, stats } = doc([once, run('INTRODUCTION', 43, 650, toc), run('Body text.', 43, 620, P(41))]);
		const text = JSON.stringify(d);
		expect(text).not.toContain('Unique running header');
		expect(text).not.toContain('INTRODUCTION');
		expect(stats.dropped).toBeGreaterThanOrEqual('INTRODUCTION'.length);
	});

	test('tagged headings: body-weight heading is a heading, a whole sentence is not', () => {
		const { doc: d } = doc([
			run('A Licence', 43, 650, H(50, 6)),
			run('An applicant for an A licence shall:', 43, 630, P(51)),
			run('The level of quality PASA is committed to includes the following:', 43, 610, H(52, 3)),
			run('12.6.1 Data accumulated during an internal review period will be discussed and analysed at a meeting.', 43, 590, H(53, 3))
		]);
		expect(kinds(d.sections[0].blocks)).toEqual(['h4:A Licence', 'p:', 'p:', 'p:12.6.1']);
	});

	test('tagged table: THead row, wrapped cells joined, stamp text placed by the ruled grid', () => {
		const cell = (row: number, col: number, key: number): RunTag => ({ key, role: 'Cell', cell: { table: 0, row, col } });
		const tables: TagTable[] = [{ id: 0, headRows: 1, rows: [2, 2, 2] }];
		const xs = [40, 200, 400];
		const ys = [700, 680, 640, 620];
		const rules: Rule[] = [...ys.map((at) => ({ dir: 'h' as const, a: 40, b: 400, at })), ...xs.map((at) => ({ dir: 'v' as const, a: 620, b: 700, at }))];
		const { doc: d } = doc(
			[
				run('Process', 45, 686, cell(0, 0, 60), { bold: true }),
				run('Name', 205, 686, cell(0, 1, 61), { bold: true }),
				run('Prepared and reviewed', 45, 666, cell(1, 0, 62)),
				run('by the QA Manager', 45, 654, cell(1, 0, 62)),
				run('Candice', 205, 666, cell(1, 1, 63)),
				run('Approved by SACAA', 45, 626, cell(2, 0, 64)),
				run('N de Lange', 205, 626) // stamped after export: no tag
			],
			{ rules, tables }
		);
		expect(d.sections[0].blocks).toEqual([
			{
				t: 'table',
				head: true,
				p: 1,
				rows: [
					[[{ s: 'Process', b: 1 }], [{ s: 'Name', b: 1 }]],
					['Prepared and reviewed by the QA Manager', 'Candice'],
					['Approved by SACAA', 'N de Lange']
				]
			}
		]);
	});

	test('a one-column tagged table is a box: its text stays in the flow', () => {
		const { doc: d } = doc([run('NB: Test reserve drills again.', 45, 650, { key: 70, role: 'Cell', cell: { table: 0, row: 0, col: 0 } })], {
			tables: [{ id: 0, headRows: 0, rows: [1] }]
		});
		expect(d.sections[0].blocks).toMatchObject([{ t: 'p', text: 'NB: Test reserve drills again.' }]);
	});
});

describe('tag heading cleanup', () => {
	const h = (text: string, level: 2 | 3 | 4 | 5 | 6, num?: string): Block => ({ t: 'h', level, text, id: '', p: 1, ...(num ? { num } : {}) });
	const p = (text: string): Block => ({ t: 'p', text, indent: 0, p: 1 });

	test('siblings of a tag-only heading become headings; tag-only headings nest under a bold one', () => {
		const tagOnly = new WeakSet<object>();
		const cat3 = h('Cat III', 4);
		const rp = h('Reserve Packer (RP)', 4);
		const rs = h('Rigger - Senior (RS)', 4);
		tagOnly.add(cat3).add(rp).add(rs);
		const blocks = [
			h('Category Tests', 2, '6'),
			p('CAT I'),
			p('The student shall have completed the ISP.'),
			p('CAT II'),
			p('Two pre-declared series.'),
			cat3,
			p('Category III is the last test, see the CAT table.'),
			h('Renewal and Revalidation', 4),
			p('All'),
			rp,
			p('Shall have packed 15 reserves.'),
			rs
		];
		tidyTagHeadings(blocks, tagOnly);
		expect(blocks.filter((b) => b.t === 'h').map((b) => `${(b as { level: number }).level} ${(b as { text: string }).text}`)).toEqual([
			'2 Category Tests',
			'4 Cat I',
			'4 Cat II',
			'4 Cat III',
			'4 Renewal and Revalidation',
			'5 Reserve Packer (RP)',
			'5 Rigger - Senior (RS)'
		]);
	});

	test('plausibleHeading', () => {
		expect(plausibleHeading('JUMP 1')).toBe(true);
		expect(plausibleHeading('Canopy Collision')).toBe(true);
		expect(plausibleHeading('')).toBe(false);
		expect(plausibleHeading('All')).toBe(false);
		expect(plausibleHeading('1 INTRODUCTION ........................ 5')).toBe(false);
		expect(plausibleHeading('A competent person will be responsible for quality control and will report.')).toBe(false);
	});
});
