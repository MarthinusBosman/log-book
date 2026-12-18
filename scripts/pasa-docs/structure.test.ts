import { describe, expect, test } from 'bun:test';
import type { PageModel, Rule, TextRun } from './model.ts';
import { buildLines, convert, findGrids, nestUnnumbered, titleCase, toInline, type DocConfig } from './structure.ts';
import { describeChanges } from './update.ts';
import { cleanText } from './extract.ts';
import type { PasaDoc } from '../../src/lib/pasa-docs/types.ts';

// Synthetic A4 pages: y counts down from the top margin, one line every 14 pt.
const run = (s: string, x: number, y: number, o: Partial<TextRun> = {}): TextRun => ({
	s,
	x,
	y,
	w: s.length * 5,
	size: 10,
	bold: false,
	italic: false,
	...o
});
const page = (n: number, runs: TextRun[], rules: Rule[] = []): PageModel => ({ n, width: 595, height: 842, runs, rules, images: [] });
const footer = (n: number) => [run(`- ${n} -`, 280, 804), run('PASA is a registered ARO - ARO 004', 75, 30, { size: 9 })];

const SOP: DocConfig = { id: 't', title: 'Test', short: 'T', url: 'https://example.com/t.pdf', sections: 'label' };

function sectionPage(n: number, num: number, title: string, body: TextRun[]): PageModel {
	return page(n, [
		...footer(n),
		run(`SECTION ${num}`, 230, 760, { size: 18, bold: true }),
		run(title, 200, 730, { size: 18, bold: true }),
		...body
	]);
}

describe('convert', () => {
	test('sections, numbered headings, clauses, bullets and wrapped lines', () => {
		const pages = [1, 2, 3, 4].map((n) =>
			n === 1
				? sectionPage(1, 1, 'BASIC SAFETY', [
						run('1 DZ OPERATIONS', 43, 690, { bold: true, size: 11 }),
						run('1.1 ADMINISTRATION', 43, 670, { bold: true }),
						run('1.1.1', 43, 650),
						run('All parachuting shall be done under the supervision of a', 85, 650),
						run('Chief Instructor.', 85, 636),
						run('1.1.2', 43, 614),
						run('Maximum wind conditions:', 85, 614),
						run('•', 100, 600),
						run('Student 15 knots', 120, 600),
						run('•', 100, 586),
						run('Tandem 20 knots', 120, 586)
					])
				: page(n, [...footer(n), run(`Filler text on page ${n}.`, 43, 700)])
		);
		const { doc, stats } = convert(pages, SOP);
		const s = doc.sections[0];
		expect(s).toMatchObject({ id: '1', num: '1', title: 'Basic Safety' });
		const kinds = s.blocks.map((b) => (b.t === 'h' ? `h${b.level}:${b.num}` : b.t === 'p' ? `p:${b.num ?? ''}` : b.t));
		expect(kinds.slice(0, 6)).toEqual(['h2:1', 'h3:1.1', 'p:1.1.1', 'p:1.1.2', 'li', 'li']);
		const clause = s.blocks[2] as Extract<(typeof s.blocks)[number], { t: 'p' }>;
		expect(clause.text).toBe('All parachuting shall be done under the supervision of a Chief Instructor.');
		expect(clause.id).toBe('1.1.1');
		expect(s.blocks[4]).toMatchObject({ t: 'li', marker: '•', text: 'Student 15 knots' });
		// Running header/footer gone, nothing else lost.
		expect(JSON.stringify(doc)).not.toContain('ARO 004');
		expect(stats.input).toBeGreaterThan(0);
	});

	test('a sentence cut by a page break continues on the next page', () => {
		const pages = [
			sectionPage(1, 1, 'INTRO', [run('This sentence runs over the', 43, 100)]),
			page(2, [...footer(2), run('page break and ends here.', 43, 770)]),
			page(3, [...footer(3)]),
			page(4, [...footer(4)])
		];
		const { doc } = convert(pages, SOP);
		expect(doc.sections[0].blocks).toHaveLength(1);
		expect(doc.sections[0].blocks[0]).toMatchObject({ t: 'p', text: 'This sentence runs over the page break and ends here.' });
	});

	test('ruled grid becomes a table with a bold header row', () => {
		const xs = [40, 200, 400];
		const ys = [700, 680, 660];
		const rules: Rule[] = [
			...ys.map((at) => ({ dir: 'h' as const, a: 40, b: 400, at })),
			...xs.map((at) => ({ dir: 'v' as const, a: 660, b: 700, at }))
		];
		const runs = [
			run('Licence', 45, 686, { bold: true }),
			run('Jumps', 205, 686, { bold: true }),
			run('A', 45, 666),
			run('25', 205, 666)
		];
		const pages = [sectionPage(1, 1, 'TABLES', runs), page(2, footer(2)), page(3, footer(3)), page(4, footer(4))];
		pages[0].rules = rules;
		const { doc } = convert(pages, SOP);
		const table = doc.sections[0].blocks.find((b) => b.t === 'table');
		expect(table).toEqual({ t: 'table', head: true, p: 1, rows: [[[{ s: 'Licence', b: 1 }], [{ s: 'Jumps', b: 1 }]], ['A', '25']] });
	});

	test('dot leaders split a glossary line into columns', () => {
		const lines = buildLines([run('AAD', 43, 500), run('........', 70, 500), run('Automatic Activation Device', 160, 500)], 1);
		expect(lines[0].cells.map((c) => c.text)).toEqual(['AAD', 'Automatic Activation Device']);
		expect(lines[0].leader).toBe(true);
	});
});

describe('findGrids', () => {
	test('a lone box is not a table', () => {
		const box: Rule[] = [
			{ dir: 'h', a: 0, b: 100, at: 0 },
			{ dir: 'h', a: 0, b: 100, at: 50 },
			{ dir: 'v', a: 0, b: 50, at: 0 },
			{ dir: 'v', a: 0, b: 50, at: 100 }
		];
		expect(findGrids(box)).toHaveLength(0);
	});
});

describe('text helpers', () => {
	test('titleCase keeps acronyms and lowercases small words', () => {
		expect(titleCase('TRANSITION TO HIGH PERFORMANCE PARACHUTES')).toBe('Transition to High Performance Parachutes');
		expect(titleCase('FREEFALL STYLE & ACCURACY (SAP) FOR AFF')).toBe('Freefall Style & Accuracy (SAP) for AFF');
		expect(titleCase('Already mixed Case')).toBe('Already mixed Case');
	});

	test('toInline keeps bold runs and collapses spaces', () => {
		expect(toInline([[run('Note:', 0, 0, { bold: true }), run('  read  this', 30, 0)]])).toEqual([{ s: 'Note:', b: 1 }, { s: ' read this' }]);
		expect(toInline([[run('plain', 0, 0)], [run('text', 0, -12)]])).toBe('plain text');
	});
});

describe('describeChanges', () => {
	const doc = (blocks: string[], revision = 'Revision 7'): PasaDoc => ({
		id: 'x',
		title: 'X',
		short: 'X',
		revision,
		converter: 1,
		source: { url: '', lastModified: null, sha256: '', bytes: 0, pages: 1 },
		sections: [{ id: '2', num: '2', title: 'Safety', pages: [1, 1], blocks: blocks.map((t, i) => ({ t: 'p', num: `2.${i + 1}`, id: `2.${i + 1}`, text: t, indent: 0, p: 1 })) }]
	});

	test('names the changed clauses and the revision', () => {
		const out = describeChanges(doc(['a', 'b']), doc(['a', 'B changed'], 'Revision 8'));
		expect(out).toEqual(['revision: Revision 7 → Revision 8', 'Section 2 Safety: 1 new/changed, 1 removed/changed (clauses 2.2)']);
	});

	test('identical text reports layout-only', () => {
		expect(describeChanges(doc(['a']), doc(['a']))).toEqual(['layout-only changes (no text differences)']);
	});
});

test('nestUnnumbered: steps go under "C Licence:", labels under their heading', () => {
	const h = (text: string, level: 2 | 3 | 4 = 4, num?: string) => ({ t: 'h' as const, level, text, id: text, p: 1, ...(num ? { num } : {}) });
	const blocks = [h('Licence Requirements', 2, '5'), h('B Licence:'), h('C Licence:'), h('Jump 1: Proximity'), h('Objectives:'), h('Jump 2: Docking'), h('D Licence:'), h('Coaches', 2, '6'), h('Jump 1')];
	nestUnnumbered(blocks);
	expect(blocks.map((b) => `${b.level} ${b.text}`)).toEqual([
		'2 Licence Requirements',
		'4 B Licence:',
		'4 C Licence:',
		'5 Jump 1: Proximity',
		'6 Objectives:',
		'5 Jump 2: Docking',
		'4 D Licence:',
		'2 Coaches',
		'4 Jump 1'
	]);
});

test('cleanText keeps degrees and superscripts, unfolds ligatures', () => {
	expect(cleanText('do a 90º turn, 360 º')).toBe('do a 90° turn, 360 °');
	expect(cleanText('area in m²')).toBe('area in m²');
	expect(cleanText('ﬁrst ﬂight')).toBe('first flight');
	expect(cleanText('Nº 5')).toBe('Nº 5');
});
