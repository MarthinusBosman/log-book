import { describe, expect, test } from 'bun:test';
import type { PasaDoc } from '#lib/pasa-docs/types.ts';
import { pieces } from '#lib/pasa-docs/inline.ts';
import { highlightTerms } from '#lib/pasa-docs/query.ts';
import { groupBlocks } from '#lib/pasa-docs/render.ts';
import { getPasaDoc, outline, searchPasaDoc, snippet } from './index.ts';

const doc: PasaDoc = {
	id: 'sop',
	title: 'SOPs',
	short: 'SOPs',
	revision: null,
	converter: 1,
	source: { url: 'https://example.com/sop.pdf', lastModified: null, sha256: '', bytes: 0, pages: 3 },
	sections: [
		{
			id: '2',
			num: '2',
			title: 'Basic Safety Requirements',
			pages: [1, 2],
			blocks: [
				{ t: 'h', level: 2, num: '1', id: '1', text: 'DZ Operations', p: 1 },
				{ t: 'p', num: '1.2.8', id: '1.2.8', text: 'Maximum wind conditions for canopies shall be:', indent: 0, p: 1 },
				{ t: 'li', marker: '•', text: 'Student 15 knots', indent: 1, p: 1 },
				{ t: 'p', num: '1.2.9', id: '1.2.9', text: 'Night jumps need approval, see Section 15.', indent: 0, p: 2 }
			]
		},
		{
			id: '15',
			num: '15',
			title: 'Night Jumps',
			pages: [3, 3],
			blocks: [{ t: 'p', text: 'Wind at night is hard to judge.', indent: 0, p: 3 }]
		}
	]
};

describe('searchPasaDoc', () => {
	test('a clause and its list are one passage', () => {
		const r = searchPasaDoc(doc, 'student wind');
		expect(r.total).toBe(1);
		expect(r.hits[0]).toMatchObject({ sectionId: '2', anchor: '1.2.8', num: '1.2.8', trail: '1 DZ Operations' });
	});

	test('prefixes match and every word is required', () => {
		expect(searchPasaDoc(doc, 'knot').total).toBe(1);
		expect(searchPasaDoc(doc, 'wind').total).toBe(2);
	});

	test('falls back to most of the words when no passage has them all', () => {
		const r = searchPasaDoc(doc, 'wind limits');
		expect(r.partial).toBe(true);
		expect(r.total).toBe(2);
	});

	test('a clause number jumps to that clause', () => {
		const r = searchPasaDoc(doc, '1.2.9');
		expect(r.hits.map((h) => h.anchor)).toEqual(['1.2.9']);
	});

	test('empty query', () => {
		expect(searchPasaDoc(doc, '  ')).toEqual({ hits: [], total: 0 });
	});
});

test('outline lists sections and their headings', () => {
	expect(outline(doc)[0]).toMatchObject({ id: '2', headings: [{ id: '1', num: '1', text: 'DZ Operations', level: 2 }] });
});

test('snippet centres on the first match', () => {
	const text = `${'filler '.repeat(60)}the reserve must be repacked every 180 days ${'more '.repeat(40)}`;
	const s = snippet(text, text.toLowerCase(), ['reserve']);
	expect(s.startsWith('…')).toBe(true);
	expect(s).toContain('reserve must be repacked');
	expect(s.length).toBeLessThan(240);
});

describe('pieces', () => {
	test('links URLs, emails and existing sections; highlights terms', () => {
		const out = pieces('Mail safety@para.co.za, see Section 15 or Section 99 at www.para.co.za.', {
			terms: highlightTerms('safety'),
			sectionHref: (n) => (n === '15' ? '/pasa/sop/15' : null)
		});
		expect(out.filter((p) => p.href).map((p) => [p.s, p.href])).toEqual([
			['safety', 'mailto:safety@para.co.za'],
			['@para.co.za', 'mailto:safety@para.co.za'],
			['Section 15', '/pasa/sop/15'],
			['www.para.co.za', 'https://www.para.co.za']
		]);
		expect(out.find((p) => p.mark)?.s).toBe('safety');
	});

	test('keeps bold runs', () => {
		expect(pieces([{ s: 'NOTE', b: 1 }, { s: ': read' }])).toEqual([{ s: 'NOTE', b: true }, { s: ': read' }]);
	});
});

test('groupBlocks merges list items and marks PDF page starts', () => {
	const items = groupBlocks(doc.sections[0].blocks);
	expect(items.map((i) => [i.kind, i.page ?? null])).toEqual([
		['block', 1],
		['block', null],
		['list', null],
		['block', 2]
	]);
});

test('the committed documents load and are searchable', async () => {
	for (const id of ['sop', 'mop']) {
		const d = await getPasaDoc(id)!;
		expect(d.sections.length).toBeGreaterThan(5);
		expect(d.source.url).toStartWith('https://www.para.co.za/Files/');
	}
	const sop = await getPasaDoc('sop')!;
	expect(searchPasaDoc(sop, 'wind limits').hits[0].num).toBe('1.2.8');
	expect(getPasaDoc('nope')).toBeNull();
});

test('"cat 2 jump 4" goes to that jump; ambiguous queries get no "Go to"', async () => {
	const sop = await getPasaDoc('sop')!;
	const r = searchPasaDoc(sop, 'cat 2 jump 4');
	expect(r.places).toHaveLength(1);
	expect(r.places?.[0]).toMatchObject({ sectionNum: '6', anchor: 'jump-4', path: ['FS', 'Cat II', 'Jump 4'] });
	expect(searchPasaDoc(sop, 'aff level 7').places?.[0]).toMatchObject({ sectionNum: '4', anchor: 'level-seven-skydive' });
	expect(searchPasaDoc(sop, 'section 15').places?.[0]).toMatchObject({ sectionId: '15', anchor: null });
	// Several places: every Category II heading, not the jumps under them.
	const cat2 = searchPasaDoc(sop, 'cat 2').places ?? [];
	expect(cat2.length).toBeGreaterThan(4);
	expect(cat2.map((p) => p.path.join(' › '))).toContain('FS › Cat II');
	expect(cat2.every((p) => p.path.at(-1) === 'Cat II')).toBe(true);
	expect(cat2.map((p) => p.path.join(' › '))).toContain('Style & Accuracy › Cat Tests › Cat II');
	expect(searchPasaDoc(sop, 'c licence').places?.map((p) => p.path.join(' › '))).toEqual([
		'AE › Licence Requirements › C Licence',
		'CF › Licence Requirements › C Licence',
		'FS › Licence Requirements › C Licence',
		'Style & Accuracy › Licence Requirements › C Licence'
	]);
	expect(searchPasaDoc(sop, 'wind').places).toBeUndefined();
});
