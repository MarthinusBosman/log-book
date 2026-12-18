import { describe, expect, test } from 'bun:test';
import { highlightTerms, numberForms, parseQuery } from './query.ts';

const matches = (q: string, hay: string) => parseQuery(q).every((u) => u.test(hay.toLowerCase()));

describe('parseQuery', () => {
	test('word + number pairs match digits, roman numerals and words', () => {
		expect(matches('cat 2 jump 4', '4 category ii jump programme › jump 4')).toBe(true);
		expect(matches('category two', 'category ii')).toBe(true);
		expect(matches('level 2', 'level two skydive')).toBe(true);
		expect(matches('jump4', 'jump 4 - sashay')).toBe(true);
		expect(matches('period 6a', 'period 6a malfunction theory')).toBe(true);
	});

	test('numbers are whole: jump 4 is not jump 40, cat 2 is not cat iii', () => {
		expect(matches('jump 4', 'jump 40')).toBe(false);
		expect(matches('cat 2', 'category iii')).toBe(false);
		expect(matches('4', 'section 14')).toBe(false);
	});

	test('abbreviations expand, other words match as prefixes', () => {
		expect(matches('lvl 9', 'level nine skydive')).toBe(true);
		expect(matches('aff', 'accelerated freefall')).toBe(true);
		expect(matches('jm renewal', 'jumpmaster ratings renewal')).toBe(true);
		expect(matches('licen', 'b licence')).toBe(true);
		expect(matches('license', 'b licence')).toBe(true);
		expect(matches('c licence', 'c licence:')).toBe(true);
		expect(matches('c licence', 'b licence')).toBe(false);
	});

	test('pairs are flagged; stray letters are ignored', () => {
		expect(parseQuery('q cat 2').map((u) => [u.raw, u.pair])).toEqual([['cat 2', true]]);
	});
});

test('numberForms', () => {
	expect(numberForms('3')).toEqual(['3', 'iii', 'three']);
	expect(numberForms('ii')).toEqual(['2', 'ii', 'two']);
	expect(numberForms('jump')).toBeNull();
});

test('highlightTerms covers the forms the manual uses', () => {
	expect(highlightTerms('cat 2')).toContain('category ii');
	expect(highlightTerms('wind')).toEqual(['wind']);
});
