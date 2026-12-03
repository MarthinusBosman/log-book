import { describe, expect, test } from 'bun:test';
import type { Database } from '../db/index.ts';
import { DAY, NOW, freshDb, makeDropzone, makeMember, makeUser } from '../domain/testing.ts';
import { addSlot, addSlots, addTandemGroup, boardLoad, cancelLoad, completeLoad, createLoads, departLoad, listLoadsForDay } from '../domain/loads.ts';
import { markSlotsPaid } from '../domain/payments.ts';
import { createPassenger } from '../domain/tandems.ts';
import { createRig } from '../domain/gear.ts';
import { flagMembershipWarnings, slotPeople } from '../memberships/service.ts';
import { avatarsOf, boardLoads, otherLoadsByUser, staffToday } from './board.ts';
import { AAD_OVERDUE, RESERVE_OVERDUE } from '../domain/gear.ts';
import { checkIn, checkOut, listCheckedIn } from '../domain/checkins.ts';
import { alsoOnLabel } from '../../components/manifest/manifest.ts';

describe('manifest board view-models', () => {
	test('staffToday counts paying slots from the board loads; slots carry avatar + membership warning', async () => {
		const db = freshDb();
		const { dz } = await makeDropzone(db);
		const ti = await makeMember(db, dz.id, ['tandem_instructor']);
		const lapsed = await makeUser(db, { avatar: '/files/a.webp', association: 'pasa', associationExpiry: '2026-03-31' });
		const fine = await makeUser(db, { association: 'pasa', associationExpiry: '2027-03-31' });
		const [load] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 10, aircraftName: 'Caravan' });
		await addSlots(db, load.id, [
			{ userId: lapsed.id, jumpType: 'belly' },
			{ userId: fine.id, jumpType: 'belly' }
		], { allowExpired: true });
		const pax = await createPassenger(db, dz.id, { name: 'Pax', weightKg: 70 });
		await addTandemGroup(db, { loadId: load.id, passengerId: pax.id, instructorUserId: ti.id });

		const today = await staffToday(db, dz, NOW);
		// 2 fun jumpers + the passenger; the TI's staff slot isn't sold
		expect(today).toMatchObject({ day: DAY, loadsPlanned: 1, slotsSold: 3 });

		const [vm] = await boardLoads(db, dz, DAY);
		const byUser = Object.fromEntries(vm.slots.filter((s) => s.userId).map((s) => [s.userId, s]));
		expect(byUser[lapsed.id]).toMatchObject({ avatar: '/files/a.webp', membershipWarning: 'PASA expired' });
		expect(byUser[fine.id]).toMatchObject({ avatar: null, membershipWarning: null });
	});

	test('staffToday: next load carries avatars + membership warnings; checked-in count excludes checked-out', async () => {
		const db = freshDb();
		const { dz } = await makeDropzone(db);
		const ti = await makeMember(db, dz.id, ['tandem_instructor']);
		const lapsed = await makeUser(db, { avatar: '/files/a.webp', association: 'pasa', associationExpiry: '2026-03-31' });
		const flown = await makeUser(db, { avatar: '/files/f.webp' });
		const away = await makeUser(db);
		const [done, next] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 10, aircraftName: 'Caravan', count: 2 });
		await addSlot(db, done.id, { userId: flown.id, jumpType: 'belly' }, { now: NOW });
		await completeLoad(db, done.id, { now: NOW });
		await addSlots(db, next.id, [{ userId: lapsed.id, jumpType: 'belly' }], { allowExpired: true, now: NOW });
		const pax = await createPassenger(db, dz.id, { name: 'Pax', weightKg: 70 });
		await addTandemGroup(db, { loadId: next.id, passengerId: pax.id, instructorUserId: ti.id }, { now: NOW });
		for (const u of [lapsed, flown, away]) await checkIn(db, { dropzoneId: dz.id, userId: u.id, now: NOW });
		await checkOut(db, { dropzoneId: dz.id, userId: away.id, now: NOW });

		const today = await staffToday(db, dz, NOW);
		expect(today).toMatchObject({ loadsPlanned: 2, loadsFlown: 1, slotsSold: 3, checkedIn: (await listCheckedIn(db, dz.id)).length });
		expect(today.checkedIn).toBe(2);
		expect(today.nextLoad?.id).toBe(next.id);
		const byUser = Object.fromEntries(today.nextLoad!.slots.filter((s) => s.userId).map((s) => [s.userId, s]));
		expect(byUser[lapsed.id]).toMatchObject({ avatar: '/files/a.webp', membershipWarning: 'PASA expired' });
		expect(byUser[ti.id]).toMatchObject({ avatar: null, membershipWarning: null });
	});

	test('staffToday sums money still to collect on completed loads only', async () => {
		const db = freshDb();
		const { dz } = await makeDropzone(db);
		const [done, open] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 8, aircraftName: 'Caravan', count: 2 });
		await addSlots(db, done.id, [
			{ displayName: 'Una', weightKg: 70, jumpType: 'belly', baseOverrideMinor: 45000 },
			{ displayName: 'Pia', weightKg: 70, jumpType: 'belly', baseOverrideMinor: 45000 },
			{ displayName: 'Fay', weightKg: 70, jumpType: 'belly', baseOverrideMinor: 0 }
		]);
		await addSlot(db, open.id, { displayName: 'Ola', weightKg: 70, jumpType: 'belly', baseOverrideMinor: 45000 });
		const pia = (await boardLoads(db, dz, DAY)).find((l) => l.id === done.id)!.slots.find((s) => s.displayName === 'Pia')!;
		const desk = await makeUser(db);
		await markSlotsPaid(db, { dropzoneId: dz.id, slotIds: [pia.id], provider: 'cash', by: desk.id, now: NOW });
		expect((await staffToday(db, dz, NOW)).toCollect).toEqual({ count: 0, minor: 0 });

		await completeLoad(db, done.id, { now: NOW });
		const today = await staffToday(db, dz, NOW);
		// Una only: Pia paid, Fay free, Ola's load hasn't flown yet
		expect(today.toCollect.count).toBe(1);
		expect(today.toCollect.minor).toBeGreaterThanOrEqual(45000);
		expect(today.currency).toBe(dz.currency);
	});

	test('boardLoads flags "Reserve overdue" on own-gear slots only (not rentals or TIs); gearWarnings: false skips it', async () => {
		const db = freshDb();
		const { dz } = await makeDropzone(db);
		const ti = await makeMember(db, dz.id, ['tandem_instructor']);
		const [own, renter, current, aad] = await Promise.all([makeUser(db), makeUser(db), makeUser(db), makeUser(db)]);
		for (const u of [own, renter, ti]) await createRig(db, { userId: u.id }, { container: 'Javelin', reserveRepackedOn: '2026-05-01' }, NOW);
		await createRig(db, { userId: current.id }, { container: 'Vector', reserveRepackedOn: '2026-10-01' }, NOW);
		await createRig(db, { userId: aad.id }, { container: 'Vector', reserveRepackedOn: '2026-10-01', aadServiceDueOn: '2026-11-01' }, NOW);
		const [load] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 10, aircraftName: 'Caravan' });
		await addSlots(db, load.id, [
			{ userId: own.id, jumpType: 'belly' },
			{ userId: renter.id, jumpType: 'belly', extras: ['gear_rental'] },
			{ userId: current.id, jumpType: 'belly' },
			{ userId: aad.id, jumpType: 'belly' }
		]);
		const pax = await createPassenger(db, dz.id, { name: 'Pax', weightKg: 70 });
		await addTandemGroup(db, { loadId: load.id, passengerId: pax.id, instructorUserId: ti.id });

		const [vm] = await boardLoads(db, dz, DAY);
		const warn = Object.fromEntries(vm.slots.map((s) => [s.userId ?? s.displayName, s.gearWarning]));
		expect(warn).toEqual({ [own.id]: RESERVE_OVERDUE, [renter.id]: null, [current.id]: null, [aad.id]: AAD_OVERDUE, [ti.id]: null, Pax: null });
		const [quiet] = await boardLoads(db, dz, DAY, { gearWarnings: false });
		expect(quiet.slots.every((s) => s.gearWarning === null)).toBe(true);
	});

	test('flagMembershipWarnings uses the passed people (no query) and judges each load on its own day', async () => {
		const db = freshDb();
		const u = await makeUser(db, { avatar: '/files/u.webp', association: 'uspa', associationExpiry: '2026-11-10' });
		const people = await slotPeople(db, [u.id, null, u.id]);
		expect([...people.keys()]).toEqual([u.id]);
		expect(avatarsOf(people)).toEqual({ [u.id]: '/files/u.webp' });

		const loads = [
			{ day: '2026-11-09', slots: [{ userId: u.id } as { userId: string | null; membershipWarning?: string | null }] },
			{ day: '2026-11-14', slots: [{ userId: u.id }, { userId: null }] as { userId: string | null; membershipWarning?: string | null }[] }
		];
		const noDb = null as unknown as Database; // would throw if queried
		await flagMembershipWarnings(noDb, loads, people);
		expect(loads[0].slots[0].membershipWarning).toBeNull();
		expect(loads[1].slots.map((s) => s.membershipWarning)).toEqual(['USPA expired', null]);
	});

	test('otherLoadsByUser lists the other still-open loads per jumper (departed/cancelled are free again)', async () => {
		const db = freshDb();
		const { dz } = await makeDropzone(db);
		const a = await makeUser(db);
		const b = await makeUser(db);
		const c = await makeUser(db);
		const [l1, l2, l3, l4, l5] = await createLoads(db, { dropzoneId: dz.id, day: DAY, capacity: 10, aircraftName: 'Caravan', count: 5 });
		await addSlots(db, l1.id, [{ userId: a.id, jumpType: 'belly' }, { userId: b.id, jumpType: 'belly' }]);
		await addSlots(db, l2.id, [{ userId: a.id, jumpType: 'belly' }]);
		await addSlots(db, l3.id, [{ userId: a.id, jumpType: 'belly' }, { userId: c.id, jumpType: 'belly' }]);
		await addSlots(db, l4.id, [{ userId: c.id, jumpType: 'belly' }]);
		await addSlots(db, l5.id, [{ userId: b.id, jumpType: 'belly' }]);
		await boardLoad(db, l4.id, { now: NOW });
		await departLoad(db, l4.id, NOW);
		await cancelLoad(db, l5.id, { now: NOW });

		const day = await listLoadsForDay(db, dz.id, DAY, { includeCancelled: true });
		const others = otherLoadsByUser(day.reverse(), l2.id);
		expect(others).toEqual({ [a.id]: [1, 3], [b.id]: [1], [c.id]: [3] });
		expect(alsoOnLabel(others[a.id])).toBe('on loads 1, 3');
		expect(alsoOnLabel(others[b.id], true)).toBe('On load 1');
	});
});
