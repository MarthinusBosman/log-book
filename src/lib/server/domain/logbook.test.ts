import { beforeEach, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/index.ts';
import { logbookJumps } from '../db/schema.ts';
import { isDomainError } from './errors.ts';
import { addJump, assertJumpDateInRange, deleteJump, duplicateJumpNumbers, getJump, importJumps, jumpSequenceHints, listJumps, logbookTotals, nextJumpNumber, outOfOrderJumpIds, signJump, updateJump } from './logbook.ts';
import { setRatings } from './profile.ts';
import { listNotifications } from './notifications.ts';
import { addSlot, completeLoad, createLoads } from './loads.ts';
import { DAY, freshDb, makeDropzone, makeUser } from './testing.ts';

let db: Database;
beforeEach(() => {
	db = freshDb();
});

describe('numbering', () => {
	test('starts after the declared jump count and increments', async () => {
		const u = await makeUser(db, { declaredJumpCount: 49 });
		expect(await nextJumpNumber(db, u.id)).toBe(50);
		const j = await addJump(db, u.id, { jumpDate: '2026-11-01', location: 'Skydive Demo DZ', freefallSeconds: 55 });
		expect(j.jumpNumber).toBe(50);
		expect(j.source).toBe('manual');
		expect(j.verified).toBe(false);
		await addJump(db, u.id, { jumpDate: '2026-11-02', jumpNumber: 75 });
		expect(await nextJumpNumber(db, u.id)).toBe(76);
	});

	test('load completion continues the manual numbering', async () => {
		const { dz } = await makeDropzone(db);
		const u = await makeUser(db);
		await addJump(db, u.id, { jumpDate: '2026-11-01' });
		await addJump(db, u.id, { jumpDate: '2026-11-02' });
		const [load] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 4 });
		await addSlot(db, load.id, { userId: u.id, jumpType: 'belly' });
		await completeLoad(db, load.id);
		const list = await listJumps(db, u.id);
		expect(list.map((j) => j.jumpNumber)).toEqual([3, 2, 1]);
		expect(list[0]).toMatchObject({ source: 'load', verified: true });
	});

	test('validation', async () => {
		const u = await makeUser(db);
		await expect(addJump(db, u.id, { jumpDate: '' })).rejects.toThrow(/date/);
		await expect(addJump(db, u.id, { jumpDate: DAY, jumpNumber: 0 })).rejects.toThrow(/positive/);
		await expect(addJump(db, u.id, { jumpDate: DAY, freefallSeconds: -1 })).rejects.toThrow("Freefall time can't be negative");
		await expect(addJump(db, u.id, { jumpDate: DAY, altitudeFt: -500 })).rejects.toThrow("Altitude can't be negative");
		await expect(addJump(db, u.id, { jumpDate: '0101-02-03' })).rejects.toThrow(/too far in the past/);
	});

	test('sequence hints: duplicate numbers and out-of-order dates', async () => {
		const u = await makeUser(db);
		const other = await makeUser(db);
		const a = await addJump(db, u.id, { jumpDate: '2026-06-01', jumpNumber: 10 });
		const b = await addJump(db, u.id, { jumpDate: '2026-06-27', jumpNumber: 12 });
		const c = await addJump(db, u.id, { jumpDate: '2026-06-11', jumpNumber: 13 });
		await addJump(db, other.id, { jumpDate: '2026-06-01', jumpNumber: 13 });
		// in order: nothing to say
		expect(await jumpSequenceHints(db, u.id, a)).toEqual({ duplicate: null, earlierNumberLaterDate: null, laterNumberEarlierDate: null });
		// #12 (27 Jun) is dated after #13 (11 Jun): both sides see it; other users' jumps never count
		expect((await jumpSequenceHints(db, u.id, b)).laterNumberEarlierDate).toMatchObject({ id: c.id, jumpNumber: 13 });
		const hc = await jumpSequenceHints(db, u.id, c);
		expect(hc.earlierNumberLaterDate).toMatchObject({ id: b.id, jumpDate: '2026-06-27' });
		expect(hc.duplicate).toBeNull();
		// same date is fine; a second #10 is a duplicate
		const d = await addJump(db, u.id, { jumpDate: '2026-06-01', jumpNumber: 10 });
		expect(await jumpSequenceHints(db, u.id, d)).toMatchObject({ duplicate: { id: a.id }, earlierNumberLaterDate: null });
		expect((await jumpSequenceHints(db, u.id, a)).duplicate).toMatchObject({ id: d.id });
		// the logbook list flags every repeated number (other users' jumps never count)
		expect(await duplicateJumpNumbers(db, u.id)).toEqual([10]);
		await addJump(db, u.id, { jumpDate: '2026-06-11', jumpNumber: 13 });
		expect(await duplicateJumpNumbers(db, u.id)).toEqual([13, 10]);
		expect(await duplicateJumpNumbers(db, other.id)).toEqual([]);
	});

	test('outOfOrderJumpIds flags both sides of a date dip (same rule as the detail hints)', async () => {
		const u = await makeUser(db);
		const other = await makeUser(db);
		const j10 = await addJump(db, u.id, { jumpDate: '2026-06-01', jumpNumber: 10 });
		const j11 = await addJump(db, u.id, { jumpDate: '2026-06-05', jumpNumber: 11 });
		const j12 = await addJump(db, u.id, { jumpDate: '2026-06-27', jumpNumber: 12 });
		const j13 = await addJump(db, u.id, { jumpDate: '2026-06-11', jumpNumber: 13 });
		const j15 = await addJump(db, u.id, { jumpDate: '2026-07-01', jumpNumber: 15 });
		// other users' jumps never count (their #14 dated long ago would otherwise flag #15)
		await addJump(db, other.id, { jumpDate: '2020-01-01', jumpNumber: 14 });
		const all = [j10, j11, j12, j13, j15].map((j) => j.id);
		expect([...(await outOfOrderJumpIds(db, u.id, all))].sort()).toEqual([j12.id, j13.id].sort());
		// only the asked ids come back; ids of other users are ignored
		expect([...(await outOfOrderJumpIds(db, u.id, [j13.id, j10.id]))]).toEqual([j13.id]);
		expect((await outOfOrderJumpIds(db, other.id, all)).size).toBe(0);
		expect((await outOfOrderJumpIds(db, u.id, [])).size).toBe(0);
		// agrees with the detail page hints for every jump
		for (const j of [j10, j11, j12, j13, j15]) {
			const h = await jumpSequenceHints(db, u.id, j);
			const flagged = (await outOfOrderJumpIds(db, u.id, [j.id])).has(j.id);
			expect(flagged).toBe(!!(h.earlierNumberLaterDate || h.laterNumberEarlierDate));
		}
		// a repeated #11 dated after #12 dips against #12 (latest date of the number below)
		const j11b = await addJump(db, u.id, { jumpDate: '2026-06-30', jumpNumber: 11 });
		const set = await outOfOrderJumpIds(db, u.id, [...all, j11b.id]);
		expect(set.has(j11b.id)).toBe(true);
		expect(set.has(j12.id)).toBe(true);
		expect(set.has(j11.id)).toBe(false);
	});

	test('form dates: not in the future (one day of time-zone slack)', () => {
		const now = Date.parse('2026-11-14T08:00:00Z');
		expect(() => assertJumpDateInRange('2026-11-15', now)).not.toThrow();
		expect(() => assertJumpDateInRange('1975-06-01', now)).not.toThrow();
		expect(() => assertJumpDateInRange('2026-11-16', now)).toThrow(/future/);
		expect(() => assertJumpDateInRange('2030-01-01', now)).toThrow(/future/);
		expect(() => assertJumpDateInRange('1899-12-31', now)).toThrow(/past/);
	});
});

describe('sign-off', () => {
	test('needs another, licensed jumper; stores a snapshot and notifies', async () => {
		const owner = await makeUser(db);
		const unlicensed = await makeUser(db);
		const instructor = await makeUser(db, { name: 'Ivan Instructor', licence: 'D-4242' });
		const j = await addJump(db, owner.id, { jumpDate: DAY });
		expect(isDomainError(await signJump(db, { jumpId: j.id, signerUserId: owner.id }).catch((e) => e), 'cannot_sign_own_jump')).toBe(true);
		expect(isDomainError(await signJump(db, { jumpId: j.id, signerUserId: unlicensed.id }).catch((e) => e), 'signer_not_licensed')).toBe(true);
		const signed = await signJump(db, { jumpId: j.id, signerUserId: instructor.id, now: Date.parse('2026-11-14T12:00:00Z') });
		expect(signed).toMatchObject({ signerUserId: instructor.id, signerName: 'Ivan Instructor', signerLicence: 'D-4242' });
		expect(signed.signedAt).toBeInstanceOf(Date);
		const [note] = await listNotifications(db, owner.id);
		expect(note).toMatchObject({ type: 'jump_signed', body: `Ivan Instructor signed your jump #${j.jumpNumber}.`, href: `/app/logbook/${j.id}` });
		// a rating also qualifies
		await setRatings(db, unlicensed.id, 'pasa', [{ rating: 'Coach' }]);
		const j2 = await addJump(db, owner.id, { jumpDate: DAY });
		expect((await signJump(db, { jumpId: j2.id, signerUserId: unlicensed.id })).signerUserId).toBe(unlicensed.id);
	});

	test('a signed jump keeps its first signer; the same signer re-submitting is a no-op', async () => {
		const owner = await makeUser(db);
		const first = await makeUser(db, { name: 'First Signer', licence: 'D-1' });
		const second = await makeUser(db, { name: 'Second Signer', licence: 'D-2' });
		const j = await addJump(db, owner.id, { jumpDate: DAY });
		const signed = await signJump(db, { jumpId: j.id, signerUserId: first.id, now: Date.parse('2026-11-14T12:00:00Z') });
		const err = await signJump(db, { jumpId: j.id, signerUserId: second.id }).catch((e) => e);
		expect(isDomainError(err, 'conflict')).toBe(true);
		expect(err.message).toContain('First Signer');
		const again = await signJump(db, { jumpId: j.id, signerUserId: first.id, now: Date.parse('2026-11-15T12:00:00Z') });
		expect(again.signedAt?.getTime()).toBe(signed.signedAt?.getTime());
		const after = await getJump(db, j.id);
		expect(after).toMatchObject({ signerUserId: first.id, signerName: 'First Signer' });
		// once facts change the signature is cleared and anyone licensed may sign again
		await updateJump(db, owner.id, j.id, { altitudeFt: 4000 });
		expect((await signJump(db, { jumpId: j.id, signerUserId: second.id })).signerName).toBe('Second Signer');
	});

	test('editing jump facts clears the signature; description edits keep it', async () => {
		const owner = await makeUser(db);
		const signer = await makeUser(db, { licence: 'C-1' });
		const j = await addJump(db, owner.id, { jumpDate: DAY, altitudeFt: 12000 });
		await signJump(db, { jumpId: j.id, signerUserId: signer.id });
		const d = await updateJump(db, owner.id, j.id, { description: 'Great sunset jump' });
		expect(d.signedAt).not.toBeNull();
		const a = await updateJump(db, owner.id, j.id, { altitudeFt: 14000 });
		expect(a.signedAt).toBeNull();
		expect(a.signerUserId).toBeNull();
	});

	test('moving a signed jump to another dropzone clears the signature', async () => {
		const { dz: a } = await makeDropzone(db);
		const { dz: b } = await makeDropzone(db);
		const owner = await makeUser(db);
		const signer = await makeUser(db, { licence: 'C-1' });
		const j = await addJump(db, owner.id, { jumpDate: DAY, dropzoneId: a.id });
		await signJump(db, { jumpId: j.id, signerUserId: signer.id });
		// same DZ re-posted with the form (unchanged) keeps it
		expect((await updateJump(db, owner.id, j.id, { dropzoneId: a.id, location: null })).signedAt).not.toBeNull();
		const moved = await updateJump(db, owner.id, j.id, { dropzoneId: b.id, location: null });
		expect(moved).toMatchObject({ dropzoneId: b.id, signedAt: null, signerUserId: null, signerName: null });
	});

	test('an imported sign-off (name, no signature) is cleared by fact edits too', async () => {
		const owner = await makeUser(db);
		const j = await addJump(db, owner.id, { jumpDate: DAY, altitudeFt: 12000 });
		await db.update(logbookJumps).set({ signerName: 'Paper Signer', signerLicence: 'D-9' }).where(eq(logbookJumps.id, j.id));
		const d = await updateJump(db, owner.id, j.id, { description: 'Notes only' });
		expect(d).toMatchObject({ signerName: 'Paper Signer', signerLicence: 'D-9' });
		const a = await updateJump(db, owner.id, j.id, { altitudeFt: 13000 });
		expect(a).toMatchObject({ signerName: null, signerLicence: null, signedAt: null });
	});

	test('only the owner edits/deletes; verified jumps keep date/DZ/aircraft', async () => {
		const { dz } = await makeDropzone(db);
		const u = await makeUser(db);
		const other = await makeUser(db);
		const [load] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 4 });
		await addSlot(db, load.id, { userId: u.id, jumpType: 'belly' });
		await completeLoad(db, load.id);
		const [j] = await listJumps(db, u.id);
		expect(isDomainError(await updateJump(db, other.id, j.id, { description: 'x' }).catch((e) => e), 'forbidden')).toBe(true);
		await expect(updateJump(db, u.id, j.id, { jumpDate: '2020-01-01' })).rejects.toThrow(/verified/);
		await updateJump(db, u.id, j.id, { freefallSeconds: 60, description: 'Belly 2-way' });
		expect(isDomainError(await deleteJump(db, other.id, j.id).catch((e) => e), 'forbidden')).toBe(true);
		await deleteJump(db, u.id, j.id);
		expect(await listJumps(db, u.id)).toHaveLength(0);
	});
});

describe('totals & import', () => {
	test('totals', async () => {
		const u = await makeUser(db, { declaredJumpCount: 10 });
		const signer = await makeUser(db, { licence: 'D-1' });
		await addJump(db, u.id, { jumpDate: '2025-06-01', freefallSeconds: 50 });
		const j = await addJump(db, u.id, { jumpDate: '2026-11-10', freefallSeconds: 60 });
		await signJump(db, { jumpId: j.id, signerUserId: signer.id });
		const t = await logbookTotals(db, u.id, DAY);
		expect(t).toEqual({
			logged: 2,
			totalJumps: 12,
			totalFreefallSeconds: 110,
			timedJumps: 2,
			signed: 1,
			verified: 0,
			signedOff: 1,
			lastJumpDate: '2026-11-10',
			last30Days: 1,
			last12Months: 1
		});
	});

	test('signedOff counts a jump once when it is both signed and DZ verified', async () => {
		const u = await makeUser(db);
		const signer = await makeUser(db, { licence: 'D-1' });
		const both = await addJump(db, u.id, { jumpDate: '2026-11-01' });
		const verifiedOnly = await addJump(db, u.id, { jumpDate: '2026-11-02' });
		await addJump(db, u.id, { jumpDate: '2026-11-03' });
		await db.update(logbookJumps).set({ verified: true }).where(eq(logbookJumps.id, both.id));
		await db.update(logbookJumps).set({ verified: true }).where(eq(logbookJumps.id, verifiedOnly.id));
		await signJump(db, { jumpId: both.id, signerUserId: signer.id });
		const t = await logbookTotals(db, u.id, DAY);
		expect(t).toMatchObject({ logged: 3, timedJumps: 0, signed: 1, verified: 2, signedOff: 2 });
	});

	test('import is idempotent on sourceRef', async () => {
		const u = await makeUser(db);
		const rows = Array.from({ length: 12 }, (_, i) => ({
			jumpNumber: i + 1,
			jumpDate: `2025-01-${String(i + 1).padStart(2, '0')}`,
			sourceRef: `users/x/jumps/${i}`,
			location: 'Old DZ'
		}));
		expect(await importJumps(db, u.id, rows)).toBe(12);
		expect(await importJumps(db, u.id, rows)).toBe(0);
		expect(await nextJumpNumber(db, u.id)).toBe(13);
	});
});
