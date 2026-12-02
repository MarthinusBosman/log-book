import { describe, expect, test } from 'bun:test';
import { fieldMessage, sectionOf, waiverProblems, type FieldState } from './sign-check.ts';

const sections = [
	{ title: 'Intro', type: 'text' as const },
	{ title: 'Risks', type: 'acknowledgement' as const },
	{ title: 'Medical', type: 'initials' as const },
	{ title: 'Release', type: 'signature' as const }
];

/** Lookup over a plain record: missing names are fields that aren't on the page. */
function fields(state: Record<string, Partial<FieldState>>) {
	return (name: string): FieldState | null => (name in state ? { filled: false, valid: true, ...state[name] } : null);
}

const blank = {
	ack_1: { valid: false },
	initials_2: { valid: false },
	sig_3: { filled: false },
	signature: { filled: false },
	guardian_signature: { filled: false },
	guardian_name: { valid: false }
};

describe('waiverProblems', () => {
	test('lists every unfinished item in page order, with guardian fields last', () => {
		expect(waiverProblems(sections, true, fields(blank))).toEqual([
			['ack_1', 'Tick the box to accept this section.'],
			['initials_2', 'Type your initials to confirm this section.'],
			['sig_3', 'Please sign “Release”.'],
			['signature', 'The jumper needs to sign in the box.'],
			['guardian_signature', 'The parent / guardian needs to sign too.'],
			['guardian_name', 'Enter the parent / guardian’s full name.']
		]);
	});

	test('without a guardian the guardian fields are ignored and the wording is for the signer', () => {
		expect(waiverProblems(sections, false, fields(blank)).map(([n]) => n)).toEqual(['ack_1', 'initials_2', 'sig_3', 'signature']);
		expect(waiverProblems(sections, false, fields(blank)).at(-1)?.[1]).toBe('Please sign in the signature box.');
	});

	test('finished form has no problems', () => {
		const done = fields({
			ack_1: { valid: true, filled: true },
			initials_2: { valid: true, filled: true },
			sig_3: { filled: true },
			signature: { filled: true },
			guardian_signature: { filled: true },
			guardian_name: { valid: true, filled: true }
		});
		expect(waiverProblems(sections, true, done)).toEqual([]);
	});

	test('fields missing from the page are skipped', () => {
		expect(waiverProblems(sections, false, fields({ signature: { filled: false } }))).toEqual([['signature', 'Please sign in the signature box.']]);
	});
});

test('fieldMessage only claims the fields the waiver form marks itself', () => {
	expect(fieldMessage('ack_0')).toBe('Tick the box to accept this section.');
	expect(fieldMessage('initials_12')).toBe('Type your initials to confirm this section.');
	expect(fieldMessage('guardian_name')).toBe('Enter the parent / guardian’s full name.');
	expect(fieldMessage('signer_name')).toBeNull();
	expect(fieldMessage('ack_')).toBeNull();
});

test('sectionOf maps per-section fields to their index', () => {
	expect(sectionOf('ack_3')).toBe(3);
	expect(sectionOf('initials_0')).toBe(0);
	expect(sectionOf('sig_10')).toBe(10);
	expect(sectionOf('signature')).toBeNull();
	expect(sectionOf('guardian_name')).toBeNull();
});
