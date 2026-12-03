/** Server-side view-model builders for the manifest board, detail, display and staff dashboard. */
import { and, eq, ne } from 'drizzle-orm';
import type { Database } from '../db/index.ts';
import { tandemPassengers, type Dropzone } from '../db/schema.ts';
import { listLoadsForDay, type LoadWithSlots } from '../domain/loads.ts';
import { listUsersWithRole } from '../domain/permissions.ts';
import { countCheckedIn } from '../domain/checkins.ts';
import { localDate } from '../domain/time.ts';
import { gearOverdueUsers } from '../domain/gear.ts';
import { flagMembershipWarnings, slotPeople, type SlotPerson } from '../memberships/service.ts';
import { EDITABLE_LOAD_STATUSES, type JumpType } from '../../domain/constants.ts';
import type { DisplayLoadVM, LoadVM, SlotVM, StaffTodayVM } from '../../components/manifest/types.ts';
import { ACTIVE_STATUSES, toCollect } from '../../components/manifest/manifest.ts';

const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);

/** TI colour per user (from the tandem_instructor role) so TI slots are colour coded. */
export async function tiColours(db: Database, dropzoneId: string): Promise<Record<string, string>> {
	const tis = await listUsersWithRole(db, dropzoneId, 'tandem_instructor');
	return Object.fromEntries(tis.filter((t) => t.colour).map((t) => [t.id, t.colour as string]));
}

export function toLoadVM(l: LoadWithSlots, colours: Record<string, string> = {}, avatars: Record<string, string> = {}): LoadVM {
	return {
		id: l.id,
		day: l.day,
		loadNumber: l.loadNumber,
		status: l.status,
		isOpen: l.isOpen,
		aircraftId: l.aircraftId,
		aircraftName: l.aircraftName,
		capacity: l.capacity,
		weightLimitKg: l.weightLimitKg,
		pilotUserId: l.pilotUserId,
		pilotName: l.pilotName,
		pilotWeightKg: l.pilotWeightKg,
		requirements: l.requirements,
		scheduledAt: ms(l.scheduledAt),
		callStartedAt: ms(l.callStartedAt),
		callDueAt: ms(l.callDueAt),
		completedAt: ms(l.completedAt),
		refuel: l.refuel,
		shutdownMinutes: l.shutdownMinutes,
		stats: l.stats,
		slots: l.slots.map(
			(s): SlotVM => ({
				id: s.id,
				userId: s.userId,
				displayName: s.displayName,
				avatar: s.userId ? (avatars[s.userId] ?? null) : null,
				licence: s.licence,
				weightKg: s.weightKg,
				jumpType: s.jumpType as JumpType,
				staffRole: s.staffRole,
				isLoadMaster: s.isLoadMaster,
				extras: s.extras,
				groupId: s.groupId,
				teamName: s.teamName,
				tandemPassengerId: s.tandemPassengerId,
				colour: s.colour,
				tiColour: s.staffRole === 'tandem_instructor' && s.userId ? (colours[s.userId] ?? null) : null,
				note: s.note,
				totalMinor: s.totalMinor,
				depositMinor: s.depositMinor,
				baseOverrideMinor: s.baseOverrideMinor,
				priceBreakdown: s.priceBreakdown,
				paid: s.paid,
				paidVia: s.paidVia,
				held: !!s.walletHoldId
			})
		)
	};
}

export async function boardLoads(db: Database, dz: Dropzone, day: string, opts: { includeCancelled?: boolean; gearWarnings?: boolean } = {}): Promise<LoadVM[]> {
	const [list, colours] = await Promise.all([
		listLoadsForDay(db, dz.id, day, { includeCancelled: opts.includeCancelled ?? true }),
		tiColours(db, dz.id)
	]);
	const userIds = list.flatMap((l) => l.slots.map((s) => s.userId));
	const [people, overdue] = await Promise.all([slotPeople(db, userIds), opts.gearWarnings === false ? new Map<string, string>() : gearOverdueUsers(db, dz, userIds, day)]);
	const loads = await flagMembershipWarnings(db, list.map((l) => toLoadVM(l, colours, avatarsOf(people))), people);
	return flagGearWarnings(loads, overdue);
}

/**
 * Stamp `gearWarning` on slots of jumpers in `overdue` (user → label, from `gearOverdueUsers`) who
 * jump their own gear: not when the slot rents DZ gear, and not for tandem instructors (DZ tandem
 * rigs, which the gear register grounds when due). Mutates and returns `loads`.
 */
export function flagGearWarnings<L extends { slots: Pick<SlotVM, 'userId' | 'extras' | 'staffRole' | 'gearWarning'>[] }>(loads: L[], overdue: Map<string, string>): L[] {
	for (const l of loads)
		for (const s of l.slots)
			s.gearWarning =
				(s.userId && !s.extras.includes('gear_rental') && s.staffRole !== 'tandem_instructor' ? overdue.get(s.userId) : null) ?? null;
	return loads;
}

/** id → avatar URL (users without a photo left out), from `slotPeople`. */
export function avatarsOf(people: Map<string, SlotPerson>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [id, p] of people) if (p.avatar) out[id] = p.avatar;
	return out;
}

/**
 * user id → numbers of the OTHER loads that day they are still manifested on
 * (planned → boarding, ascending), so the add-to-load picker can say "On load 3".
 * Departed/completed/cancelled loads don't count: those jumpers are free again.
 */
export function otherLoadsByUser(dayLoads: LoadWithSlots[], exceptLoadId: string): Record<string, number[]> {
	const out: Record<string, number[]> = {};
	for (const l of [...dayLoads].sort((a, b) => a.loadNumber - b.loadNumber)) {
		if (l.id === exceptLoadId || !EDITABLE_LOAD_STATUSES.includes(l.status)) continue;
		for (const s of l.slots) {
			if (!s.userId) continue;
			const list = (out[s.userId] ??= []);
			if (!list.includes(l.loadNumber)) list.push(l.loadNumber);
		}
	}
	return out;
}

/** Hangar display: loads that haven't finished yet (planned → departed), no money. */
export async function displayLoads(db: Database, dz: Dropzone, day: string): Promise<DisplayLoadVM[]> {
	const all = await boardLoads(db, dz, day, { includeCancelled: false, gearWarnings: false });
	return all
		.filter((l) => [...ACTIVE_STATUSES, 'departed'].includes(l.status))
		.map((l) => ({
			id: l.id,
			day: l.day,
			loadNumber: l.loadNumber,
			status: l.status,
			isOpen: l.isOpen,
			aircraftName: l.aircraftName,
			capacity: l.capacity,
			weightLimitKg: l.weightLimitKg,
			pilotName: l.pilotName,
			requirements: l.requirements,
			scheduledAt: l.scheduledAt,
			callStartedAt: l.callStartedAt,
			callDueAt: l.callDueAt,
			completedAt: l.completedAt,
			refuel: l.refuel,
			shutdownMinutes: l.shutdownMinutes,
			stats: l.stats,
			slots: l.slots.map((s) => ({
				id: s.id,
				displayName: s.displayName,
				jumpType: s.jumpType,
				staffRole: s.staffRole,
				isLoadMaster: s.isLoadMaster,
				groupId: s.groupId,
				teamName: s.teamName,
				colour: s.colour,
				tiColour: s.tiColour,
				tandemPassengerId: s.tandemPassengerId,
				extras: s.extras
			}))
		}));
}


/** Staff dashboard numbers for "today" in the DZ timezone. */
export async function staffToday(db: Database, dz: Dropzone, now = Date.now()): Promise<StaffTodayVM> {
	const day = localDate(now, dz.timezone);
	// Polled every 15 s by each staff dashboard: counts come from the day's loads + slots, and only
	// the next load (the one card that shows people) gets avatars + membership facts.
	const [raw, colours, checkedIn, tandemRows] = await Promise.all([
		listLoadsForDay(db, dz.id, day, { includeCancelled: false }),
		tiColours(db, dz.id),
		countCheckedIn(db, dz.id),
		db
			.select({ status: tandemPassengers.status })
			.from(tandemPassengers)
			.where(and(eq(tandemPassengers.dropzoneId, dz.id), eq(tandemPassengers.jumpDate, day), ne(tandemPassengers.status, 'cancelled')))
	]);
	const list = raw.map((l) => toLoadVM(l, colours));
	const sold = list.reduce((n, l) => n + l.slots.filter((s) => !s.staffRole).length, 0);
	const next = raw.find((l) => ACTIVE_STATUSES.includes(l.status));
	let nextLoad: LoadVM | null = null;
	if (next) {
		const people = await slotPeople(db, next.slots.map((s) => s.userId));
		[nextLoad] = await flagMembershipWarnings(db, [toLoadVM(next, colours, avatarsOf(people))], people);
	}
	return {
		day,
		loadsFlown: list.filter((l) => l.status === 'completed').length,
		loadsPlanned: list.length,
		checkedIn,
		slotsSold: sold,
		tandems: tandemRows.length,
		tandemsDone: tandemRows.filter((t) => t.status === 'completed').length,
		toCollect: toCollect(list),
		currency: dz.currency,
		nextLoad
	};
}
