import { describe, expect, test } from 'bun:test';
import { addOnsSuffix, calendarDayLabel, extraToggleLabel, fmtDay, isFullyPaid, isUnpriced, stageCounts, stripDayLabel, tandemStage, toggleExtra } from './model.ts';

describe('stageCounts', () => {
	test('counts in journey order with the tandem list labels, cancelled last, empty stages skipped', () => {
		const b = { paymentStatus: 'unpaid' as const, manifested: false, indemnitySignedAt: null, totalMinor: 320000, amountPaidMinor: 0 };
		const rows = stageCounts([
			{ ...b, status: 'completed' },
			{ ...b, status: 'cancelled' },
			{ ...b, status: 'registered', indemnitySignedAt: '2026-11-14T08:00:00Z' },
			{ ...b, status: 'completed' },
			{ ...b, status: 'booked', manifested: true },
			{ ...b, status: 'booked' }
		]);
		expect(rows.map((r) => [r.label, r.count])).toEqual([
			['Booked', 1],
			['Indemnity signed', 1],
			['Manifested', 1],
			['Jumped', 2],
			['Cancelled', 1]
		]);
		expect(stageCounts([])).toEqual([]);
	});
});

describe('fmtDay', () => {
	test('reads the same with or without a year (no comma after the weekday)', () => {
		expect(fmtDay('2027-04-18')).toBe('Sun 18 Apr');
		expect(fmtDay('2027-04-18', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })).toBe('Sun 18 Apr 2027');
		expect(fmtDay('2027-04-18', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })).toBe('Sunday 18 April 2027');
		expect(fmtDay('2027-04-18', { day: 'numeric', month: 'short', year: 'numeric' })).toBe('18 Apr 2027');
		expect(fmtDay('2027-04-18', { month: 'long', year: 'numeric' })).toBe('April 2027');
	});
});

describe('booking accessible names', () => {
	test('calendar days are spoken as dates, with singular/plural places', () => {
		expect(calendarDayLabel('2026-11-14', 1)).toBe('Saturday 14 November, 1 place left');
		expect(calendarDayLabel('2026-11-14', 12)).toBe('Saturday 14 November, 12 places left');
		expect(calendarDayLabel('2026-11-15', 0)).toBe('Sunday 15 November, unavailable');
	});

	test('staff day-strip links say how many tandems, not a bare number or dot', () => {
		expect(stripDayLabel('2026-12-12', 6)).toBe('Saturday 12 December, 6 tandems');
		expect(stripDayLabel('2026-12-12', 1)).toBe('Saturday 12 December, 1 tandem');
		expect(stripDayLabel('2026-12-13', 0)).toBe('Sunday 13 December, no tandems');
	});

	test('extras toggles name the extra and, in a group, the jumper', () => {
		expect(extraToggleLabel('Handcam video', 'Max Mate')).toBe('Add Handcam video for Max Mate');
		expect(extraToggleLabel('Handcam video', null)).toBe('Add Handcam video');
	});

	test('booking summary names add-ons instead of a bare "+ N"', () => {
		expect(addOnsSuffix(0)).toBe('');
		expect(addOnsSuffix(1)).toBe(' + 1 add-on');
		expect(addOnsSuffix(3)).toBe(' + 3 add-ons');
	});
});

describe('booking add-on toggles', () => {
	test('adds and removes an add-on', () => {
		expect(toggleExtra([], 'handcam')).toEqual(['handcam']);
		expect(toggleExtra(['handcam', 'beach_landing'], 'handcam')).toEqual(['beach_landing']);
	});

	test('the altitude upgrades replace each other instead of both being charged', () => {
		expect(toggleExtra(['handcam', 'extra_altitude'], 'max_altitude')).toEqual(['handcam', 'max_altitude']);
		expect(toggleExtra(['max_altitude', 'handcam'], 'extra_altitude')).toEqual(['handcam', 'extra_altitude']);
		expect(toggleExtra(['max_altitude'], 'max_altitude')).toEqual([]);
		expect(toggleExtra(['extra_altitude'], 'outside_video')).toEqual(['extra_altitude', 'outside_video']);
	});
});

describe('unpriced bookings', () => {
	const base = { status: 'booked' as const, manifested: false, indemnitySignedAt: null };
	test('a booking with no price and no money taken is not shown as deposit paid', () => {
		// rows stored before the fix carry paymentStatus 'paid' for 0 of 0
		expect(isUnpriced({ totalMinor: 0, amountPaidMinor: 0 })).toBe(true);
		expect(tandemStage({ ...base, paymentStatus: 'paid', totalMinor: 0, amountPaidMinor: 0 })).toBe('booked');
	});
	test('money taken or a price set means it is priced', () => {
		expect(isUnpriced({ totalMinor: 0, amountPaidMinor: 320000 })).toBe(false);
		expect(isUnpriced({ totalMinor: 320000, amountPaidMinor: 0 })).toBe(false);
		expect(tandemStage({ ...base, paymentStatus: 'deposit_paid', totalMinor: 320000, amountPaidMinor: 50000 })).toBe('deposit_paid');
	});
	test('legacy unpriced rows stored as paid are not counted as paid', () => {
		expect(isFullyPaid({ paymentStatus: 'paid', totalMinor: 0, amountPaidMinor: 0 })).toBe(false);
		expect(isFullyPaid({ paymentStatus: 'paid', totalMinor: 320000, amountPaidMinor: 320000 })).toBe(true);
		expect(isFullyPaid({ paymentStatus: 'partially_paid', totalMinor: 320000, amountPaidMinor: 100 })).toBe(false);
	});
});
