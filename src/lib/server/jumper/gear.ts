import { eq } from 'drizzle-orm';
import { users, type Rig } from '../db/schema.ts';
import { requestDropzone } from '../request-cache.ts';
import { aadStatus, repackIntervalDays, repackStatus, wingLoading, type RigInput } from '../domain/gear.ts';
import { DomainError } from '../domain/errors.ts';
import { int, num, opt, todayAt } from './forms.ts';

/** Repack interval, warn window, today and exit weight for a jumper's gear pages. */
export async function gearContext(locals: Pick<App.Locals, 'db' | 'cache'>, userId: string, dropzoneId: string | null | undefined) {
	// The dropzone row comes from the per-request cache (the /app layout already read it).
	const [d, u, today] = await Promise.all([
		dropzoneId ? requestDropzone(locals, dropzoneId) : Promise.resolve(undefined),
		locals.db.select({ w: users.loadingWeightKg, w2: users.weightKg }).from(users).where(eq(users.id, userId)).limit(1),
		todayAt(locals, dropzoneId)
	]);
	return {
		today,
		intervalDays: repackIntervalDays({ dropzoneDays: d?.repackIntervalDays, country: d?.country }),
		intervalSource: d ? d.name : null,
		warnDays: d?.settings.gearWarnDays ?? 30,
		exitWeightKg: u[0]?.w ?? u[0]?.w2 ?? null
	};
}
export type GearContext = Awaited<ReturnType<typeof gearContext>>;

export function rigView(rig: Rig, ctx: GearContext) {
	const repack = repackStatus(rig, { today: ctx.today, intervalDays: ctx.intervalDays, warnDays: ctx.warnDays });
	const aad = aadStatus(rig, { today: ctx.today, warnDays: ctx.warnDays });
	return {
		id: rig.id,
		name: rig.name,
		title: rig.name || rig.container || 'My rig',
		container: rig.container,
		mainCanopy: rig.mainCanopy,
		mainSizeSqft: rig.mainSizeSqft,
		wingLoading: wingLoading(ctx.exitWeightKg, rig.mainSizeSqft) ?? rig.wingLoading,
		reserveCanopy: rig.reserveCanopy,
		reserveSizeSqft: rig.reserveSizeSqft,
		reserveRepackedOn: rig.reserveRepackedOn,
		repackIntervalDays: rig.repackIntervalDays,
		aad: rig.aad,
		aadSerial: rig.aadSerial,
		aadServiceDueOn: rig.aadServiceDueOn,
		aadExpiresOn: rig.aadExpiresOn,
		wingsuit: rig.wingsuit,
		notes: rig.notes,
		active: rig.active,
		repack,
		aadDue: aad
	};
}
export type RigView = ReturnType<typeof rigView>;

/**
 * The submitted rig form, for re-rendering after a failed no-JS POST so the
 * jumper keeps what they typed. Numbers that don't parse are kept as text.
 */
export function rigFormEcho(form: FormData) {
	const raw = (k: string) => {
		const v = form.get(k);
		return typeof v === 'string' ? v.slice(0, 4000) : '';
	};
	const text = (k: string) => raw(k) || null;
	const num = (k: string) => {
		const v = raw(k).trim();
		if (!v) return null;
		return /^\d+$/.test(v) ? Number(v) : v;
	};
	return {
		name: text('name'),
		container: text('container'),
		mainCanopy: text('mainCanopy'),
		mainSizeSqft: num('mainSizeSqft'),
		exitWeightKg: num('exitWeightKg'),
		reserveCanopy: text('reserveCanopy'),
		reserveSizeSqft: num('reserveSizeSqft'),
		reserveRepackedOn: text('reserveRepackedOn'),
		repackIntervalDays: num('repackIntervalDays'),
		aad: text('aad'),
		aadSerial: text('aadSerial'),
		aadServiceDueOn: text('aadServiceDueOn'),
		aadExpiresOn: text('aadExpiresOn'),
		wingsuit: text('wingsuit'),
		notes: text('notes'),
		saveWeight: form.get('saveWeight') === 'on'
	};
}

/** A plausible exit weight typed on the rig form (kg), or null. */
function typedWeight(form: FormData): number | null {
	const typed = num(form, 'exitWeightKg');
	return typed !== null && Number.isFinite(typed) && typed >= 30 && typed <= 250 ? typed : null;
}

/**
 * The exit weight to copy into the jumper's profile when they ticked "Save to my profile"
 * (profile has none yet) or "Update my profile weight" (typed a different one). Manifest then
 * uses it as their slot weight. Null = leave the profile alone.
 */
export function weightForProfile(form: FormData, profileWeightKg: number | null): number | null {
	if (form.get('saveWeight') !== 'on') return null;
	const typed = typedWeight(form);
	return typed !== null && typed !== profileWeightKg ? typed : null;
}

export type RigFormEcho = ReturnType<typeof rigFormEcho>;

const size = (form: FormData, key: string, label: string) => {
	const v = num(form, key);
	if (v === null) return null;
	if (!Number.isFinite(v) || v < 20 || v > 500) throw new DomainError('invalid', `${label} size must be in sq ft (20–500)`);
	return Math.round(v);
};

export function parseRigForm(form: FormData, exitWeightKg: number | null): RigInput {
	const container = opt(form, 'container');
	if (!container) throw new DomainError('invalid', 'Container make is required');
	if (!opt(form, 'mainCanopy')) throw new DomainError('invalid', 'Main canopy is required');
	if (!opt(form, 'reserveCanopy')) throw new DomainError('invalid', 'Reserve canopy is required');
	const main = size(form, 'mainSizeSqft', 'Main');
	// The profile weight wins (the rig list recomputes from it); the weight typed on the form only
	// counts when the profile has none, so the wing loading the jumper saw is kept with the rig.
	const weight = exitWeightKg ?? typedWeight(form);
	const interval = int(form, 'repackIntervalDays');
	if (interval !== null && (!Number.isFinite(interval) || interval < 30 || interval > 400)) throw new DomainError('invalid', 'Repack interval must be 30–400 days');
	const repacked = opt(form, 'reserveRepackedOn');
	if (!repacked) throw new DomainError('invalid', 'Please set the reserve repack date');
	return {
		kind: 'personal',
		name: opt(form, 'name'),
		container,
		mainCanopy: opt(form, 'mainCanopy'),
		mainSizeSqft: main,
		wingLoading: wingLoading(weight, main),
		reserveCanopy: opt(form, 'reserveCanopy'),
		reserveSizeSqft: size(form, 'reserveSizeSqft', 'Reserve'),
		reserveRepackedOn: repacked,
		repackIntervalDays: interval,
		aad: opt(form, 'aad'),
		aadSerial: opt(form, 'aadSerial'),
		aadServiceDueOn: opt(form, 'aadServiceDueOn'),
		aadExpiresOn: opt(form, 'aadExpiresOn'),
		wingsuit: opt(form, 'wingsuit'),
		notes: opt(form, 'notes')
	};
}
