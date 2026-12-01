/**
 * Client-safe manifest helpers: friendly copy for domain error codes, load-status flow,
 * call-timer phases and formatting. No server imports.
 */
import { formatMoney, paymentMethodLabel, type JumpType, type LoadStatus, type SlotExtra } from '../../domain/constants.ts';
import { parseMoney } from '../staffadmin/money.ts';

export function friendlyError(code: string, message: string, details?: Record<string, unknown>, currency = 'USD'): string {
	switch (code) {
		case 'load_full':
			return details && typeof details.free === 'number'
				? `Not enough space — only ${details.free} slot${details.free === 1 ? '' : 's'} left on this load.`
				: 'Sorry, there are no more slots available on this load.';
		case 'overweight':
			return details && typeof details.weightKg === 'number'
				? `Too heavy — that would put the load at ${details.weightKg} kg (limit ${details.weightLimitKg} kg, pilot included).`
				: 'That would exceed the aircraft weight limit.';
		case 'already_on_load':
			return message === 'Already on load' ? 'Already on load — that jumper is already on this load.' : message;
		case 'load_locked':
			return message.endsWith('.') ? message : `${message}.`;
		case 'insufficient_funds': {
			const a = Number(details?.availableMinor ?? NaN);
			const r = Number(details?.requiredMinor ?? NaN);
			const cur = String(details?.currency ?? currency);
			const who = typeof details?.name === 'string' && details.name ? `${details.name}: ` : '';
			const nobody = who ? ' Nobody was added.' : '';
			return Number.isFinite(a) && Number.isFinite(r)
				? `${who}Insufficient wallet funds — available ${formatMoney(a, cur)}, slot costs ${formatMoney(r, cur)}.${nobody} Tick “Pay at manifest” to skip the wallet.`
				: `${who}Insufficient wallet funds.${nobody} Tick “Pay at manifest” to skip the wallet.`;
		}
		case 'membership_expired':
			return `${message}. Tick “Allow expired membership” to manifest anyway.`;
		case 'not_checked_in':
			return `${message}. Check them in first.`;
		case 'invalid_transition':
			return message;
		case 'forbidden':
			return 'You do not have permission to do that.';
		case 'not_found':
			return message || 'Not found.';
		default:
			return message || 'Something went wrong.';
	}
}

/**
 * Warning for the add-to-load picker when more people are ticked than the load has free
 * slots (the server would refuse the whole batch). Null while the selection fits.
 */
export function pickedOverFree(picked: number, free: number): string | null {
	if (picked <= free || picked === 0) return null;
	if (free <= 0) return 'This load is full. Pick another load or make space first.';
	const extra = picked - free;
	return `${picked} picked, but only ${free} slot${free === 1 ? '' : 's'} left. Untick ${extra} so the rest fit.`;
}

/** Same check for the Tandem tab: a group takes the passenger + TI (+ outside video) seats. */
export function tandemOverFree(withVideo: boolean, free: number): string | null {
	const needed = withVideo ? 3 : 2;
	if (free >= needed) return null;
	if (free <= 0) return 'This load is full. Pick another load or make space first.';
	const left = `only ${free} slot${free === 1 ? ' is' : 's are'} left`;
	if (withVideo && free >= 2) return `A tandem with outside video needs 3 slots, but ${left}. Drop the video or pick another load.`;
	return `A tandem needs ${needed} slots, but ${left}. Pick another load or make space first.`;
}

/**
 * Tandem tab: the passenger's booked outside video and the picked videographer should agree.
 * Only a hint (a camera flyer may be swapped in later, or film for free), never a block.
 */
export function tandemVideoHint(name: string, extras: readonly string[], withVideo: boolean): string | null {
	const booked = extras.includes('outside_video');
	if (booked && !withVideo) return `${name} booked outside video: pick who films them under 3. Outside video.`;
	if (!booked && withVideo) return `${name} didn't book outside video, so it isn't charged. Add the extra in their slot afterwards if they want it.`;
	return null;
}

/**
 * Options for a load's Pilot select. Someone already manifested on the load can't fly it
 * (updateLoad refuses), so they're listed but disabled with the reason. The current pilot is
 * never disabled, so the select keeps its value.
 */
export function pilotOptions(
	pilots: readonly { id: string; name: string }[],
	slots: readonly { userId: string | null }[],
	current: { pilotUserId: string | null; pilotName: string | null }
): { value: string; label: string; disabled?: boolean }[] {
	const onLoad = new Set(slots.map((s) => s.userId).filter((id): id is string => !!id));
	return [
		{ value: '', label: current.pilotUserId ? 'Other / none' : (current.pilotName ?? 'Other / none') },
		...pilots.map((p) =>
			onLoad.has(p.id) && p.id !== current.pilotUserId
				? { value: p.id, label: `${p.name} · jumping on this load`, disabled: true }
				: { value: p.id, label: p.name }
		)
	];
}

/** The single "next step" button on a load card. */
export type NextStep = { action: string; label: string; tone: 'primary' | 'warning' | 'success' };
export function nextStep(status: LoadStatus): NextStep | null {
	switch (status) {
		case 'planned':
		case 'open':
			return { action: 'call', label: '20 min call', tone: 'primary' };
		case 'called':
			return { action: 'board', label: 'Gear up & go', tone: 'warning' };
		case 'boarding':
			return { action: 'depart', label: 'Departed', tone: 'primary' };
		case 'departed':
			return { action: 'land', label: 'Landed', tone: 'primary' };
		case 'landed':
			return { action: 'complete', label: 'Complete load', tone: 'success' };
		default:
			return null;
	}
}

export const ACTIVE_STATUSES: readonly LoadStatus[] = ['planned', 'open', 'called', 'boarding'];

/** Hangar display phase from the call timer. */
export type CallPhase = 'none' | 'call20' | 'call10' | 'call5' | 'gearup' | 'boarding' | 'airborne';
export function callPhase(status: LoadStatus, callDueAt: number | null, now: number): CallPhase {
	if (status === 'boarding') return 'boarding';
	if (status === 'departed' || status === 'landed') return 'airborne';
	if (status !== 'called' || callDueAt == null) return 'none';
	const left = callDueAt - now;
	if (left <= 0) return 'gearup';
	if (left <= 5 * 60_000) return 'call5';
	if (left <= 10 * 60_000) return 'call10';
	return 'call20';
}
export const CALL_PHASE_LABELS: Record<CallPhase, string> = {
	none: '',
	call20: '20 min call',
	call10: '10 min call',
	call5: '5 min call',
	gearup: 'Gear up',
	boarding: 'Gear up & go',
	airborne: 'In the air'
};

/** "12:34" countdown (negative → "+0:12" overdue). */
export function formatCountdown(ms: number): string {
	const neg = ms < 0;
	const s = Math.floor(Math.abs(ms) / 1000);
	const m = Math.floor(s / 60);
	const r = String(s % 60).padStart(2, '0');
	return `${neg ? '+' : ''}${m}:${r}`;
}

/** `HH:MM` in a timezone (client + server render identically). */
export function clockTime(at: number | null | undefined, timeZone: string): string {
	if (at == null) return '';
	try {
		return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
	} catch {
		return new Date(at).toISOString().slice(11, 16);
	}
}

export function prettyDay(day: string, today: string): string {
	if (day === today) return 'Today';
	const d = new Date(`${day}T12:00:00Z`);
	return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
}

export function shiftDay(day: string, days: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The page's query string minus any `/action` key a native form POST left in it. */
function queryWithoutAction(search: string): string {
	const q = new URLSearchParams(search);
	for (const k of [...q.keys()]) if (k.startsWith('/')) q.delete(k);
	// `?new=1` only opens the "New load" dialog and `?slot=` the slot editor: a no-JS post must
	// not land with them open again.
	q.delete('new');
	q.delete('slot');
	return q.toString();
}

/**
 * Form `action` for a named action that keeps the page's own query (e.g. the board's `?day=`),
 * so a no-JS POST re-renders the same day instead of jumping back to today.
 */
export function formAction(url: { search: string }, name: string): string {
	const s = queryWithoutAction(url.search);
	return `?/${name}${s ? `&${s}` : ''}`;
}

export type LoadTimesPreview =
	| { kind: 'none' }
	| { kind: 'times'; times: string[]; text: string }
	| { kind: 'needsTime' }
	| { kind: 'pastMidnight'; count: number; spacing: number };

/**
 * What the New load dialog says about the loads it will create, mirroring createLoads():
 * "13:30, 13:50, 14:10", "All at 13:30", or the two cases the server refuses
 * (a gap without a first time, a run past midnight). Inputs are the raw form values.
 */
export function loadTimesPreview(time: string, countIn: number | string | null | undefined, spacingIn: number | string | null | undefined): LoadTimesPreview {
	const count = Math.max(1, Math.floor(Number(countIn) || 1));
	const spacing = Math.max(0, Math.floor(Number(spacingIn) || 0));
	const m = /^(\d{2}):(\d{2})$/.exec(time ?? '');
	if (count < 2) return { kind: 'none' };
	if (!m) return spacing > 0 ? { kind: 'needsTime' } : { kind: 'none' };
	const start = Number(m[1]) * 60 + Number(m[2]);
	if (spacing === 0) return { kind: 'times', times: [time], text: `All at ${time}` };
	if (start + (count - 1) * spacing >= 24 * 60) return { kind: 'pastMidnight', count, spacing };
	const at = (i: number) => {
		const t = start + i * spacing;
		return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
	};
	const times = Array.from({ length: count }, (_, i) => at(i));
	const text = count <= 5 ? times.join(', ') : `${times.slice(0, 3).join(', ')} … ${times[count - 1]}`;
	return { kind: 'times', times, text };
}

/** Link back to the current page without the `?/action` of a native POST. */
export function pageWithoutAction(url: { pathname: string; search: string }): string {
	const s = queryWithoutAction(url.search);
	return url.pathname + (s ? `?${s}` : '');
}

/** Stable hue for a jump group so grouped slots share a colour stripe. */
export function groupHue(id: string): number {
	return [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
}

/**
 * Slots of a completed load that still have money to collect (completion charges wallet holds, so
 * whatever is left unpaid was not covered by a wallet). Free slots are skipped; biggest amount first.
 */
export function unpaidSlots(slots: readonly { displayName: string; totalMinor: number; paid: boolean }[]) {
	return slots
		.filter((s) => !s.paid && s.totalMinor > 0)
		.map((s) => ({ name: s.displayName, amountMinor: s.totalMinor }))
		.sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name));
}

/**
 * Short payment state under a slot's amount on the board: "paid · Cash", "paid · Wallet",
 * "reserved" (held in the jumper's wallet, charged when the load completes) or "unpaid".
 */
export function slotPayState(s: { paid: boolean; paidVia: string | null; held: boolean }): string {
	if (s.paid) return s.paidVia ? `paid · ${paymentMethodLabel(s.paidVia)}` : 'paid';
	return s.held ? 'reserved' : 'unpaid';
}

/**
 * Money summary for a load's slots. Wallet-held slots are charged automatically when the load
 * completes, so they are NOT outstanding: only unpaid slots without a hold are. Paid, held and
 * outstanding add up to the total (free slots count in none of them).
 */
export function slotMoney(slots: readonly { totalMinor: number; paid: boolean; held: boolean }[]) {
	let totalMinor = 0;
	let paidMinor = 0;
	let heldMinor = 0;
	let outstandingMinor = 0;
	for (const s of slots) {
		totalMinor += s.totalMinor;
		if (s.totalMinor <= 0) continue;
		if (s.paid) paidMinor += s.totalMinor;
		else if (s.held) heldMinor += s.totalMinor;
		else outstandingMinor += s.totalMinor;
	}
	return { totalMinor, paidMinor, heldMinor, outstandingMinor };
}

/**
 * Money still to collect on the day's COMPLETED loads (cancelled loads owe nothing): how many
 * slots and how much. Shown on finished load cards and the "Completed & cancelled" header so the
 * desk sees open money without expanding every card.
 */
export function toCollect(loads: readonly { status: LoadStatus; slots: readonly { totalMinor: number; paid: boolean; held: boolean }[] }[]) {
	let count = 0;
	let minor = 0;
	for (const l of loads) {
		if (l.status !== 'completed') continue;
		for (const s of l.slots) {
			if (s.paid || s.held || s.totalMinor <= 0) continue;
			count++;
			minor += s.totalMinor;
		}
	}
	return { count, minor };
}

/**
 * Ask `message` via `ask` (window.confirm in the browser); true when the user agreed or there's
 * nothing to ask. Used by `act({ confirm })` so "Cancel" really cancels the enhanced submit.
 */
export function confirmed(message: string | (() => string) | undefined, ask: (m: string) => boolean = (m) => window.confirm(m)): boolean {
	const m = typeof message === 'function' ? message() : message;
	return !m || ask(m);
}

/** Confirmation copy shared by the JS dialog and the no-JS confirmation step. */
export const completeConfirm = (n: number) => `Mark load ${n} as completed? Wallets are charged and logbooks written.`;
export const cancelConfirm = (n: number) => `Cancel load ${n}? Wallet holds are released.`;
export const deleteConfirm = (n: number) => `Delete load ${n}?`;
export const removeSlotConfirm = (name: string, withGroup = false) =>
	withGroup ? `Remove ${name} and their whole group from the load?` : `Remove ${name} from the load?`;

/** "on load 3" / "on loads 3, 5": other loads that day a person is already manifested on. */
export const alsoOnLabel = (loads: readonly number[], capital = false) =>
	`${capital ? 'On' : 'on'} ${loads.length === 1 ? `load ${loads[0]}` : `loads ${loads.join(', ')}`}`;

/** Jump types whose price already covers the gear (tandem, student training): never add gear rental. */
const GEAR_INCLUDED: readonly JumpType[] = ['tandem', 'aff_1_3', 'aff_4_7', 'aff_8_10', 'static_line', 'isp'];

/** Whether a slot of this kind can carry the sport "Gear rental" extra. */
export const rentalApplies = (jumpType: JumpType, staffRole: string | null = null) => !staffRole && !GEAR_INCLUDED.includes(jumpType);

/**
 * Extras for one jumper's slot: the extras picked for everyone, plus gear rental when the jumper
 * checked in with rental gear (and the slot is a sport jump). Without this the DZ silently lost the
 * rental fee on every slot manifest added from the "Checked in" list.
 */
export function slotExtrasFor(shared: readonly SlotExtra[], jumpType: JumpType, staffRole: string | null, rents: boolean): SlotExtra[] {
	if (!rents || !rentalApplies(jumpType, staffRole) || shared.includes('gear_rental')) return [...shared];
	return [...shared, 'gear_rental'];
}

/** "Add gear rental for Johan (checked in with rental gear)" / "… for Johan and Mia (…)". */
export function rentalLabel(names: readonly string[]): string {
	const who = names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
	return `Add gear rental for ${who} (checked in with rental gear)`;
}

/**
 * Manifest Team picker label: "Cape Sharks · 4 way FS" for a DZ team; a jumper's own team says so
 * and how many of its members are checked in (only they jump): "Zoo Crew · Freefly · jumper's team, 2 of 3 here".
 */
export function teamOptionLabel(t: { name: string; discipline: string | null; personal?: boolean; jumping?: number; size?: number }): string {
	const base = t.discipline ? `${t.name} · ${t.discipline}` : t.name;
	if (!t.personal) return base;
	return `${base} · jumper's team, ${t.jumping ?? 0} of ${t.size ?? 0} here`;
}

/** Price preview line for the per-jumper rental: "Gear rental × 2". */
export const rentalLine = (n: number) => (n > 1 ? `Gear rental × ${n}` : 'Gear rental');

/**
 * Preview total label: "Slot price", "Total × 3" (same price each), "Total for 3 jumpers" (renters pay more).
 * With a deposit already paid the figure is what is still owed: "Total", like the slot's own price card.
 */
export const totalLabel = (count: number, mixed = false, deposit = false) =>
	count <= 1 ? (deposit ? 'Total' : 'Slot price') : mixed ? `Total for ${count} jumpers` : `Total × ${count}`;

/**
 * Query string for the live price preview (`/app/manifest/quote`). The slot editor passes the
 * custom base price as typed (sent only when it parses as money, the way the save action reads it)
 * and the deposit already paid, so the preview matches what saving would charge.
 */
export function quoteQuery(o: {
	jumpType: string;
	extras: readonly string[];
	staffRole?: string | null;
	baseOverride?: string | number | null;
	depositMinor?: number;
}): string {
	const qs = new URLSearchParams({ jumpType: o.jumpType });
	for (const e of o.extras) qs.append('extras', e);
	if (o.staffRole) qs.set('staffRole', o.staffRole);
	const ov = o.baseOverride == null ? '' : String(o.baseOverride).trim();
	if (ov && parseMoney(ov) != null) qs.set('override', ov);
	if (o.depositMinor && o.depositMinor > 0) qs.set('deposit', String(Math.round(o.depositMinor)));
	return qs.toString();
}
