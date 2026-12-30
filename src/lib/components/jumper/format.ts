/** Client-safe display helpers for the jumper area. */
import {
	JUMP_TYPE_LABELS,
	LOAD_STATUS_LABELS,
	normalizeExtras,
	type DueStatus,
	type JumpType,
	type LoadStatus,
	type SlotExtra
} from '#lib/domain/constants.ts';
import { CALL_PHASE_LABELS, callPhase } from '#lib/components/manifest/manifest.ts';
import type { BadgeTone } from '#lib/ui/Badge.svelte';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' → '14 Nov 2026' (no timezone shifts: it's a calendar date). */
export function fmtDate(iso: string | null | undefined, opts: { year?: boolean } = {}): string {
	if (!iso) return '—';
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
	if (!m) return iso;
	const s = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
	return opts.year === false ? s : `${s} ${m[1]}`;
}

/** Instant → '14 Nov 2026, 09:05' in the given timezone (defaults to the runtime's). */
export function fmtDateTime(d: Date | string | number | null | undefined, timeZone?: string): string {
	if (d === null || d === undefined) return '—';
	const date = d instanceof Date ? d : new Date(d);
	return new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(date);
}

export function fmtTime(d: Date | string | number | null | undefined, timeZone?: string): string {
	if (d === null || d === undefined) return '';
	const date = d instanceof Date ? d : new Date(d);
	return new Intl.DateTimeFormat('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(date);
}

/** Calendar day (`YYYY-MM-DD`) of an instant in a timezone (the runtime's when unset/invalid). */
function dayIn(t: number, timeZone?: string): string {
	try {
		return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(t);
	} catch {
		return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
	}
}

/**
 * '3 min ago', 'yesterday', '12 Nov'. Older instants print the calendar day in `timeZone`
 * (pass the dropzone's: a 23:30Z event is the next day in Johannesburg).
 */
export function relativeTime(d: Date | string | number, now = Date.now(), timeZone?: string): string {
	const t = (d instanceof Date ? d : new Date(d)).getTime();
	const s = Math.round((now - t) / 1000);
	if (s < 45) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h} h ago`;
	const days = Math.round(h / 24);
	if (days === 1) return 'yesterday';
	if (days < 7) return `${days} days ago`;
	return fmtDate(dayIn(t, timeZone), { year: days > 300 });
}

export type DayGroup<T> = { day: string; label: string; items: T[] };

/**
 * Split newest-first items into calendar days in `timeZone`: 'Today', 'Yesterday', then
 * 'Wed 18 Nov' (with the year once it isn't this year). Keeps the input order.
 */
export function groupByDay<T extends { createdAt: number }>(items: T[], now = Date.now(), timeZone?: string): DayGroup<T>[] {
	const today = dayIn(now, timeZone);
	const yesterday = shiftDay(today, -1);
	const groups: DayGroup<T>[] = [];
	for (const item of items) {
		const day = dayIn(item.createdAt, timeZone);
		let group = groups.at(-1);
		if (group?.day !== day) {
			group = { day, label: day === today ? 'Today' : day === yesterday ? 'Yesterday' : dayLabel(day, day.slice(0, 4) !== today.slice(0, 4)), items: [] };
			groups.push(group);
		}
		group.items.push(item);
	}
	return groups;
}

function shiftDay(day: string, by: number): string {
	const d = new Date(`${day}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + by);
	return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → 'Wed 18 Nov' (+ ' 2025' when `year`). */
function dayLabel(day: string, year: boolean): string {
	const weekday = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
	return `${weekday} ${fmtDate(day, { year })}`;
}

/** Freefall seconds → '45s', '12m 05s', '3h 02m'. */
export function fmtFreefall(sec: number | null | undefined): string {
	if (!sec) return '0s';
	if (sec < 60) return `${sec}s`;
	const h = Math.floor(sec / 3600);
	const m = Math.floor((sec % 3600) / 60);
	const s = sec % 60;
	return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s).padStart(2, '0')}s`;
}

export function fmtNumber(n: number | null | undefined): string {
	return n === null || n === undefined ? '—' : new Intl.NumberFormat('en-ZA').format(n);
}

/** Query string for the logbook's CSV/Print links: the filters only (no page or breakdown tab). */
export function exportQuery(search: string): string {
	const p = new URLSearchParams(search);
	p.delete('page');
	p.delete('by');
	return p.toString();
}

/**
 * When a jumper's total (highest jump number / declared count) is above the jumps
 * actually logged here, freefall and the breakdown only cover the logged ones: say so.
 * Returns undefined when every jump is logged.
 */
export function loggedScope(t: { logged: number; totalJumps: number }): { short: string; long: string } | undefined {
	if (t.logged >= t.totalJumps) return undefined;
	const n = fmtNumber(t.logged);
	const noun = t.logged === 1 ? 'jump' : 'jumps';
	return { short: `${n} logged ${noun}`, long: `Covers the ${n} ${noun} logged here, not all ${fmtNumber(t.totalJumps)}.` };
}

/** Freefall total + what it covers: jumps without a time are left out, so a partial total says so. */
export function freefallStat(t: { logged: number; totalJumps: number; timedJumps: number; totalFreefallSeconds: number }): { value: string; hint: string } {
	if (!t.logged) return { value: '—', hint: 'No jumps logged yet' };
	if (!t.timedJumps) return { value: '—', hint: 'No freefall times yet' };
	const hint = t.timedJumps < t.logged ? `from ${fmtNumber(t.timedJumps)} of ${fmtNumber(t.logged)} jumps` : (loggedScope(t)?.short ?? 'total time');
	return { value: fmtFreefall(t.totalFreefallSeconds), hint };
}

export const DUE_TONES: Record<DueStatus, BadgeTone> = { ok: 'success', due_soon: 'warning', overdue: 'danger', unknown: 'neutral' };

/** 'Due in 12 days' / 'Overdue by 3 days' / 'Valid · 120 days'. */
export function dueLabel(info: { status: DueStatus; daysLeft: number | null }, words: { ok?: string; soon?: string } = {}): string {
	const d = info.daysLeft;
	switch (info.status) {
		case 'overdue':
			return d === null ? 'Overdue' : `Overdue by ${-d} day${d === -1 ? '' : 's'}`;
		case 'due_soon':
			return d === 0 ? `${words.soon ?? 'Due'} today` : `${words.soon ?? 'Due'} in ${d} day${d === 1 ? '' : 's'}`;
		case 'ok':
			return `${words.ok ?? 'OK'} · ${d} days`;
		default:
			return 'Not set';
	}
}

/**
 * Badge + date line for an AAD. Its status follows whichever date comes first, the next service or
 * the unit's end of life; when end of life drives it, say so (a service can't fix that).
 */
export function aadDueText(aad: { status: DueStatus; daysLeft: number | null; dueOn: string | null; cause?: 'service' | 'end_of_life' | null }): {
	badge: string;
	sub: string;
} {
	if (!aad.dueOn) return { badge: dueLabel(aad, { ok: 'OK' }), sub: 'No dates set' };
	if (aad.cause === 'end_of_life') {
		const badge = aad.status === 'overdue' ? 'Past end of life' : dueLabel(aad, { ok: 'OK', soon: 'Ends' });
		return { badge, sub: `End of life ${fmtDate(aad.dueOn)}` };
	}
	return { badge: dueLabel(aad, { ok: 'OK' }), sub: `Service due ${fmtDate(aad.dueOn)}` };
}

/**
 * Status label a jumper sees for a load. A called load follows the call timer like the hangar
 * board ('20 min call' → '10 min call' → '5 min call' → 'Gear up' once the call time is up)
 * instead of a fixed '20 min call'.
 */
export function jumperLoadStatusLabel(status: LoadStatus, callDueAt: number | null | undefined, now: number): string {
	if (status === 'called' && callDueAt != null) return CALL_PHASE_LABELS[callPhase(status, callDueAt, now)];
	return LOAD_STATUS_LABELS[status];
}

/**
 * Countdown text for a future instant: '12m 04s', '45s' or '1h 05m'; null when past. Units on
 * purpose: a bare '11:29' next to a load's scheduled time ('Cessna Caravan · 11:00') reads as a
 * clock time.
 */
export function countdown(target: number, now: number): string | null {
	const s = Math.floor((target - now) / 1000);
	if (s <= 0) return null;
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
	if (!m) return `${s}s`;
	return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

/** Loads a jumper can still join (self-service status, not full, not already on it); matches the dashboard's "N open now". */
export function joinableCount(loads: { status: string; full: boolean; mine: unknown }[], selfService: readonly string[]): number {
	return loads.filter((l) => selfService.includes(l.status) && !l.full && !l.mine).length;
}

/**
 * Toast after a jumper's Change: says what actually changed ('Jump type changed to Freeflying',
 * 'Add-ons updated', both, or 'Nothing changed') instead of always claiming a new jump type.
 */
export function slotChangeMessage(
	before: { jumpType: string; extras: readonly SlotExtra[] },
	after: { jumpType: JumpType; extras: readonly SlotExtra[] }
): string {
	const typeChanged = before.jumpType !== after.jumpType;
	const a = normalizeExtras(before.extras).sort().join();
	const b = normalizeExtras(after.extras).sort().join();
	const extrasChanged = a !== b;
	if (typeChanged && extrasChanged) return `Changed to ${JUMP_TYPE_LABELS[after.jumpType]} and updated your add-ons`;
	if (typeChanged) return `Jump type changed to ${JUMP_TYPE_LABELS[after.jumpType]}`;
	if (extrasChanged) return 'Add-ons updated';
	return 'Nothing changed';
}

/** How a wing loading reads: colour tone plus words, so the colour is never the only cue. */
export type WingLoadingBand = { tone: 'success' | 'warning' | 'danger'; label: string; hint: string };

const DOWNSIZE_ADVICE = "Check your federation's canopy downsizing rules for your licence and jump numbers.";

/** Pure: band for a wing loading in lb/ft² (null when unknown). Bands: ≤ 1.2, ≤ 1.6, above. */
export function wingLoadingBand(wl: number | null | undefined): WingLoadingBand | null {
	if (wl === null || wl === undefined || !(wl > 0)) return null;
	if (wl > 1.6) return { tone: 'danger', label: 'High', hint: `Above 1.6 lb/ft² is high-performance loading. ${DOWNSIZE_ADVICE}` };
	if (wl > 1.2) return { tone: 'warning', label: 'Elevated', hint: `Above 1.2 lb/ft². ${DOWNSIZE_ADVICE}` };
	return { tone: 'success', label: 'Moderate', hint: 'Up to 1.2 lb/ft².' };
}

/** Jumper's wallet as the self-manifest join form sees it. */
export type JoinWallet = {
	availableMinor: number;
	currency: string;
	/** The DZ lets the balance go below zero (the server then accepts the slot anyway). */
	allowNegative?: boolean;
	/** Where to top up (the DZ wallet page). */
	topUpHref?: string;
};

/**
 * Does this slot cost more than the wallet holds? `cost` is the extra amount the slot needs
 * (new total minus the current hold when changing a slot). Never "short" at a DZ that allows a
 * negative balance: the server accepts the slot there, so the form must not say "not enough".
 */
export function walletShortfall(wallet: JoinWallet | null | undefined, cost: number): { short: boolean; overdraw: boolean } {
	if (!wallet || cost <= wallet.availableMinor) return { short: false, overdraw: false };
	return wallet.allowNegative ? { short: false, overdraw: true } : { short: true, overdraw: false };
}
