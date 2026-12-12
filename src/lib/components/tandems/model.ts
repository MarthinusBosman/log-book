/** Client-safe tandem/waiver vocabulary for the UI (no server imports). */
import type { BadgeTone } from '#lib/ui/Badge.svelte';
import type { IndemnitySectionType, PaymentStatus, SlotExtra, TandemStatus } from '#lib/domain/constants.ts';
import { EXCLUSIVE_EXTRAS } from '#lib/domain/constants.ts';

/** Display stage derived from status + payment + indemnity (the booking's journey). */
export type TandemStage = 'booked' | 'deposit_paid' | 'signed' | 'manifested' | 'jumped' | 'cancelled';

export const STAGE_LABELS: Record<TandemStage, string> = {
	booked: 'Booked',
	deposit_paid: 'Deposit paid',
	signed: 'Indemnity signed',
	manifested: 'Manifested',
	jumped: 'Jumped',
	cancelled: 'Cancelled'
};

export const STAGE_TONES: Record<TandemStage, BadgeTone> = {
	booked: 'neutral',
	deposit_paid: 'warning',
	signed: 'brand',
	manifested: 'brand',
	jumped: 'success',
	cancelled: 'danger'
};

export const STAGE_ORDER: TandemStage[] = ['booked', 'deposit_paid', 'signed', 'manifested', 'jumped'];

type StageInput = {
	status: TandemStatus;
	paymentStatus: PaymentStatus;
	manifested: boolean;
	indemnitySignedAt: Date | string | null;
	totalMinor?: number;
	amountPaidMinor?: number;
};

/**
 * Booked before the DZ set a tandem price: no total and nothing paid. (Older rows were stored as
 * 'paid' because 0 of 0 was outstanding; this keeps them from looking paid.)
 */
export function isUnpriced(p: { totalMinor?: number; amountPaidMinor?: number }): boolean {
	return p.totalMinor === 0 && !p.amountPaidMinor;
}

/** Fully paid with a real price (legacy unpriced rows stored as 'paid' don't count). */
export function isFullyPaid(p: { paymentStatus: PaymentStatus; totalMinor?: number; amountPaidMinor?: number }): boolean {
	return p.paymentStatus === 'paid' && !isUnpriced(p);
}

export function tandemStage(p: StageInput): TandemStage {
	if (p.status === 'cancelled') return 'cancelled';
	if (p.status === 'completed') return 'jumped';
	if (p.manifested || p.status === 'manifested') return 'manifested';
	if (p.indemnitySignedAt) return 'signed';
	if (p.paymentStatus !== 'unpaid' && !isUnpriced(p)) return 'deposit_paid';
	return 'booked';
}

/**
 * Bookings per stage in journey order (cancelled last), skipping empty stages: the same
 * vocabulary the tandem list uses, so reports don't show raw statuses like "Registered".
 */
export function stageCounts(list: StageInput[]): { stage: TandemStage; label: string; count: number }[] {
	const counts = new Map<TandemStage, number>();
	for (const p of list) {
		const s = tandemStage(p);
		counts.set(s, (counts.get(s) ?? 0) + 1);
	}
	return [...STAGE_ORDER, 'cancelled' as const].filter((s) => counts.has(s)).map((s) => ({ stage: s, label: STAGE_LABELS[s], count: counts.get(s)! }));
}

export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
	unpaid: 'Unpaid',
	deposit_paid: 'Deposit paid',
	partially_paid: 'Part paid',
	paid: 'Paid',
	refunded: 'Refunded'
};
export const PAYMENT_TONES: Record<PaymentStatus, BadgeTone> = {
	unpaid: 'danger',
	deposit_paid: 'warning',
	partially_paid: 'warning',
	paid: 'success',
	refunded: 'neutral'
};

export const MANUAL_METHODS = [
	{ value: 'cash', label: 'Cash' },
	{ value: 'card', label: 'Card' },
	{ value: 'eft', label: 'EFT' },
	{ value: 'manual', label: 'Other / manual' }
];
/** How a tandem refund was paid back (TANDEM_REFUND_METHODS). */
export const REFUND_METHODS = [
	{ value: 'cash', label: 'Cash' },
	{ value: 'card', label: 'Card' },
	{ value: 'eft', label: 'EFT' },
	{ value: 'online', label: 'Online (provider dashboard)' }
];

/** Customer-facing add-on copy (original "Jump Info" step). */
export const EXTRA_COPY: Record<SlotExtra, { title: string; blurb: string }> = {
	handcam: { title: 'Handcam video & photos', blurb: 'Your instructor films the whole skydive from a wrist camera.' },
	outside_video: { title: 'Outside video', blurb: 'Another skydiver jumps with you and films from the outside.' },
	extreme_ride: { title: 'Extreme canopy ride', blurb: 'Spirals and turns under the parachute — for thrill seekers.' },
	beach_landing: { title: 'Beach landing', blurb: 'Land on the beach instead of the dropzone.' },
	extra_altitude: { title: 'Extra altitude', blurb: 'Longer freefall time.' },
	max_altitude: { title: 'Max altitude', blurb: 'The highest jump we offer!' },
	gear_rental: { title: 'Gear rental', blurb: '' },
	special_event: { title: 'Special event', blurb: '' }
};

/** Price-list code for a tandem extra. */
export const TANDEM_EXTRA_PRICE_CODE: Partial<Record<SlotExtra, string>> = {
	handcam: 'tandem_handcam',
	outside_video: 'tandem_outside_video',
	extreme_ride: 'tandem_extreme_ride',
	beach_landing: 'tandem_beach_landing',
	extra_altitude: 'tandem_extra_altitude',
	max_altitude: 'tandem_max_altitude'
};

/** The booking-slot add forms' starting time. */
export const DEFAULT_SLOT_TIME = '09:00';

export const SECTION_TYPE_LABELS: Record<IndemnitySectionType, string> = {
	text: 'Text (read only)',
	acknowledgement: 'Checkbox — must accept',
	initials: 'Initials',
	signature: 'Extra signature'
};

/** Default tandem limits; a DZ can override via settings.tandemMaxWeightKg / tandemMaxHeightCm. */
export const DEFAULT_TANDEM_LIMITS = { maxWeightKg: 100, warnWeightKg: 95, minHeightCm: 140, maxHeightCm: 200 };
export type TandemLimits = typeof DEFAULT_TANDEM_LIMITS;

export function limitWarnings(p: { weightKg?: number | null; heightCm?: number | null }, l: TandemLimits = DEFAULT_TANDEM_LIMITS): string[] {
	const out: string[] = [];
	if (p.weightKg != null && p.weightKg > l.maxWeightKg) out.push(`Weight ${p.weightKg} kg is over the ${l.maxWeightKg} kg tandem limit`);
	else if (p.weightKg != null && p.weightKg > l.warnWeightKg) out.push(`Weight ${p.weightKg} kg is close to the ${l.maxWeightKg} kg limit`);
	if (p.heightCm != null && (p.heightCm < l.minHeightCm || p.heightCm > l.maxHeightCm)) {
		out.push(`Height ${p.heightCm} cm is outside ${l.minHeightCm}–${l.maxHeightCm} cm`);
	}
	return out;
}

export function ageOn(dob: string, on: string): number {
	const [y1, m1, d1] = dob.split('-').map(Number);
	const [y2, m2, d2] = on.split('-').map(Number);
	return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

/**
 * Calendar day in the app's style: "Tue 15 Dec", "Sun 18 Apr 2027". en-GB puts a comma after the
 * weekday once a year is included ("Sun, 18 Apr 2027"); drop it so dates read the same everywhere.
 */
export function fmtDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
	return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(`${date}T00:00:00Z`)).replace(/^(\p{L}+), /u, '$1 ');
}

/** Spoken name for a booking-calendar day: "Saturday 14 November, 1 place left" (not the ISO date). */
export function calendarDayLabel(date: string, placesLeft: number): string {
	const day = fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' });
	return placesLeft > 0 ? `${day}, ${placesLeft} ${placesLeft === 1 ? 'place' : 'places'} left` : `${day}, unavailable`;
}

/** Spoken name for a staff day-strip link: "Saturday 12 December, 6 tandems" (not "Sat 12 6"). */
export function stripDayLabel(date: string, count: number): string {
	const day = fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' });
	return `${day}, ${count ? `${count} ${count === 1 ? 'tandem' : 'tandems'}` : 'no tandems'}`;
}

/** Accessible name for an extras toggle: "Add Video for Thandi Nkosi" (single jumper: "Add Video"). */
export function extraToggleLabel(extraTitle: string, jumperName: string | null): string {
	return jumperName ? `Add ${extraTitle} for ${jumperName}` : `Add ${extraTitle}`;
}

/**
 * A booking's add-on toggle: removes `code` if chosen, otherwise adds it and drops any add-on it
 * excludes (picking Max altitude replaces Extra altitude, so a customer never pays for both).
 */
export function toggleExtra(extras: readonly SlotExtra[], code: SlotExtra): SlotExtra[] {
	if (extras.includes(code)) return extras.filter((e) => e !== code);
	const excluded = EXCLUSIVE_EXTRAS.find((g) => g.includes(code))?.filter((e) => e !== code) ?? [];
	return [...extras.filter((e) => !excluded.includes(e)), code];
}

/** Booking-summary suffix for a jumper's add-ons: " + 1 add-on", " + 2 add-ons", "" for none. */
export function addOnsSuffix(count: number): string {
	return count > 0 ? ` + ${count} add-on${count === 1 ? '' : 's'}` : '';
}

export function addDaysIso(date: string, days: number): string {
	return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export const WEEKDAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
