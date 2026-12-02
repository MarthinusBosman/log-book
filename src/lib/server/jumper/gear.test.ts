import { describe, expect, test } from 'bun:test';
import { parseRigForm, rigFormEcho, weightForProfile } from './gear.ts';

const rigForm = (extra: Record<string, string> = {}) => {
	const f = new FormData();
	for (const [k, v] of Object.entries({ container: 'Javelin', mainCanopy: 'Sabre3', mainSizeSqft: '170', reserveCanopy: 'PD 160', reserveRepackedOn: '2026-01-01', ...extra })) f.set(k, v);
	return f;
};

describe('parseRigForm wing loading', () => {
	test('uses the profile weight when there is one (the typed weight is a what-if)', () => {
		expect(parseRigForm(rigForm({ exitWeightKg: '100' }), 88).wingLoading).toBe(1.14);
	});
	test('keeps the weight typed on the form when the profile has none', () => {
		expect(parseRigForm(rigForm({ exitWeightKg: '88' }), null).wingLoading).toBe(1.14);
		expect(parseRigForm(rigForm({ exitWeightKg: '87.5' }), null).wingLoading).toBe(1.13);
	});
	test('ignores a missing or out-of-range typed weight', () => {
		expect(parseRigForm(rigForm(), null).wingLoading).toBeNull();
		expect(parseRigForm(rigForm({ exitWeightKg: '5' }), null).wingLoading).toBeNull();
		expect(parseRigForm(rigForm({ exitWeightKg: 'abc' }), null).wingLoading).toBeNull();
	});
});

describe('weightForProfile', () => {
	test('copies the typed weight only when ticked and the profile has none', () => {
		expect(weightForProfile(rigForm({ exitWeightKg: '82.5', saveWeight: 'on' }), null)).toBe(82.5);
		expect(weightForProfile(rigForm({ exitWeightKg: '82.5' }), null)).toBeNull();
	});
	test('updates a different profile weight only when ticked', () => {
		expect(weightForProfile(rigForm({ exitWeightKg: '82.5', saveWeight: 'on' }), 90)).toBe(82.5);
		expect(weightForProfile(rigForm({ exitWeightKg: '82.5' }), 90)).toBeNull();
		// Same as the profile: nothing to change
		expect(weightForProfile(rigForm({ exitWeightKg: '90', saveWeight: 'on' }), 90)).toBeNull();
	});
	test('never saves a missing or implausible weight', () => {
		expect(weightForProfile(rigForm({ saveWeight: 'on' }), null)).toBeNull();
		expect(weightForProfile(rigForm({ exitWeightKg: '5', saveWeight: 'on' }), null)).toBeNull();
		expect(weightForProfile(rigForm({ exitWeightKg: 'abc', saveWeight: 'on' }), null)).toBeNull();
	});
	test('the echo keeps the tick after a failed post', () => {
		expect(rigFormEcho(rigForm({ saveWeight: 'on' })).saveWeight).toBe(true);
		expect(rigFormEcho(rigForm()).saveWeight).toBe(false);
	});
});
