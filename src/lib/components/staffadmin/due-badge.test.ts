import { describe, expect, test } from 'bun:test';
import { dueBadgeText } from './due-badge.ts';

describe('dueBadgeText', () => {
	test('repack / plain dates: wording + readable dates', () => {
		expect(dueBadgeText({ status: 'unknown', dueOn: null, daysLeft: null }, 'No date')).toEqual({ text: 'No date', sub: null });
		expect(dueBadgeText({ status: 'overdue', dueOn: '2026-11-01', daysLeft: -5 })).toEqual({ text: '5d overdue', sub: '1 Nov 2026' });
		expect(dueBadgeText({ status: 'due_soon', dueOn: '2026-11-20', daysLeft: 0 })).toEqual({ text: 'Due today', sub: '20 Nov 2026' });
		expect(dueBadgeText({ status: 'due_soon', dueOn: '2026-11-25', daysLeft: 5 })).toEqual({ text: '5d left', sub: '25 Nov 2026' });
		expect(dueBadgeText({ status: 'ok', dueOn: '2027-06-01', daysLeft: 200 })).toEqual({ text: '1 Jun 2027', sub: null });
	});

	test('no ISO dates leak into the text', () => {
		for (const status of ['overdue', 'due_soon', 'ok'] as const)
			for (const cause of [null, 'service', 'end_of_life'] as const) {
				const r = dueBadgeText({ status, dueOn: '2027-01-30', daysLeft: status === 'overdue' ? -3 : status === 'due_soon' ? 4 : 90, cause });
				expect(`${r.text} ${r.sub ?? ''}`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
			}
	});

	test('AAD service cause reads like a service date', () => {
		expect(dueBadgeText({ status: 'overdue', dueOn: '2026-11-01', daysLeft: -5, cause: 'service' })).toEqual({ text: '5d overdue', sub: '1 Nov 2026' });
	});

	test('AAD end of life says so', () => {
		expect(dueBadgeText({ status: 'overdue', dueOn: '2026-10-01', daysLeft: -45, cause: 'end_of_life' })).toEqual({
			text: 'Past end of life',
			sub: 'End of life 1 Oct 2026'
		});
		expect(dueBadgeText({ status: 'due_soon', dueOn: '2026-11-20', daysLeft: 0, cause: 'end_of_life' }).text).toBe('Ends today');
		expect(dueBadgeText({ status: 'due_soon', dueOn: '2026-12-01', daysLeft: 11, cause: 'end_of_life' })).toEqual({ text: '11d left', sub: 'End of life 1 Dec 2026' });
		expect(dueBadgeText({ status: 'ok', dueOn: '2030-01-01', daysLeft: 1200, cause: 'end_of_life' })).toEqual({ text: '1 Jan 2030', sub: 'End of life' });
	});
});
