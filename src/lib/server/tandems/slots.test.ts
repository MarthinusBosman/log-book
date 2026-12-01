import { describe, expect, test } from 'bun:test';
import { slotsAddedMessage } from './slots.ts';

const today = '2026-12-02';

describe('slotsAddedMessage', () => {
	test('a single date says just the count', () => {
		expect(slotsAddedMessage({ added: 1, existing: 0, past: 0, first: '2026-12-05', last: '2026-12-05' }, { date: '2026-12-05', time: '09:00', repeat: 'none', today })).toBe(
			'1 slot added.'
		);
	});

	test('a daily repeat names the dates it covers, with the year once it crosses into the next', () => {
		expect(slotsAddedMessage({ added: 30, existing: 0, past: 0, first: '2026-12-03', last: '2027-01-01' }, { date: '2026-12-03', time: '09:00', repeat: 'daily', today })).toBe(
			'30 slots added. Every day from Thu 3 Dec to Fri 1 Jan 2027.'
		);
	});

	test('a weekly repeat names the weekday', () => {
		expect(slotsAddedMessage({ added: 3, existing: 2, past: 0, first: '2026-12-05', last: '2027-01-02' }, { date: '2026-12-05', time: '09:00', repeat: 'weekly', today })).toBe(
			'3 more slots added, 2 already existed. Every Sat from 5 Dec to 2 Jan 2027.'
		);
	});

	test('a repeat starting on a time already gone today says why it starts later', () => {
		expect(slotsAddedMessage({ added: 4, existing: 0, past: 1, first: '2026-12-09', last: '2026-12-30' }, { date: today, time: '00:00', repeat: 'weekly', today })).toBe(
			'4 slots added. Every Wed from 9 Dec to 30 Dec (today’s 00:00 has already passed).'
		);
		expect(slotsAddedMessage({ added: 28, existing: 0, past: 2, first: '2026-12-02', last: '2026-12-29' }, { date: '2026-11-30', time: '18:00', repeat: 'daily', today })).toBe(
			'28 slots added. Every day from Wed 2 Dec to Tue 29 Dec (2 of the dates had already passed).'
		);
	});

	test('far-off slots say when they open for booking', () => {
		expect(slotsAddedMessage({ added: 1, existing: 0, past: 0, first: '2027-04-01', last: '2027-04-01' }, { date: '2027-04-01', time: '09:00', repeat: 'none', today })).toBe(
			'1 slot added. It opens for booking on Fri 1 Jan 2027 (customers book up to 90 days ahead).'
		);
	});
});
