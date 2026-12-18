import { expect, test } from 'bun:test';
import { headingShort, sectionShort } from './short.ts';

test('sectionShort uses the names people say', () => {
	expect(sectionShort('Formation Skydiving')).toBe('FS');
	expect(sectionShort('Accelerated Freefall')).toBe('AFF');
	expect(sectionShort('Wingsuits')).toBe('Wingsuits');
	expect(sectionShort('A Very Long Section Title That Goes On and On')).toBe('A Very Long Section Title…');
});

test('headingShort', () => {
	expect(headingShort('Category II Jump Programme')).toBe('Cat II');
	expect(headingShort('Category III')).toBe('Cat III');
	expect(headingShort('Jump 4')).toBe('Jump 4');
	expect(headingShort('Level Seven Skydive')).toBe('Level 7');
	expect(headingShort('Level Nine Skydive – Solo Skydive – Spin Test')).toBe('Level 9');
	expect(headingShort('Jump 3 - Sashay Wing Rotations - No Grip')).toBe('Jump 3');
	expect(headingShort('Objectives:')).toBe('Objectives');
	expect(headingShort('Formation Skydiving (FS)')).toBe('FS');
	expect(headingShort('Freefall Style & Accuracy Landing and Para-Ski (SAP)')).toBe('SAP');
});
