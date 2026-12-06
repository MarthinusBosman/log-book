import { describe, expect, test } from 'bun:test';
import { arriveBy, arriveLabel, tandemArriveMinutes, tandemTimeText, tandemWhenText } from './tandem-arrival.ts';

describe('tandem arrival lead time', () => {
	test('setting: only the offered choices count, default off', () => {
		expect(tandemArriveMinutes(undefined)).toBe(0);
		expect(tandemArriveMinutes({})).toBe(0);
		expect(tandemArriveMinutes({ tandemArriveMinutes: 30 })).toBe(30);
		expect(tandemArriveMinutes({ tandemArriveMinutes: 90 })).toBe(90);
		expect(tandemArriveMinutes({ tandemArriveMinutes: 17 })).toBe(0);
		expect(tandemArriveMinutes({ tandemArriveMinutes: '30' })).toBe(0);
		expect(tandemArriveMinutes({ tandemArriveMinutes: -15 })).toBe(0);
	});

	test('arriveBy subtracts across the hour and clamps at midnight', () => {
		expect(arriveBy('10:00', 30)).toBe('09:30');
		expect(arriveBy('10:15', 45)).toBe('09:30');
		expect(arriveBy('09:00', 90)).toBe('07:30');
		expect(arriveBy('00:30', 60)).toBe('00:00');
		expect(arriveBy('10:00', 0)).toBe('10:00');
		expect(arriveBy('soon', 30)).toBe('soon');
	});

	test('wording: off keeps "at", on names both times', () => {
		expect(tandemTimeText('10:00', 0)).toBe('at 10:00');
		expect(tandemTimeText('10:00', 30)).toBe('Arrive by 09:30 · jump slot 10:00');
		expect(tandemWhenText('Sat 5 Dec', '10:00', 0)).toBe('Sat 5 Dec at 10:00');
		expect(tandemWhenText('Sat 5 Dec', '10:00', 60)).toBe('Sat 5 Dec · Arrive by 09:00 · jump slot 10:00');
		expect(tandemWhenText('Sat 5 Dec', null, 60)).toBe('Sat 5 Dec');
		expect([15, 60, 90].map(arriveLabel)).toEqual(['15 minutes before', '1 hour before', '1½ hours before']);
	});
});
