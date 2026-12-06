/**
 * Optional per-DZ tandem arrival lead time (`dropzones.settings.tandemArriveMinutes`).
 * Client-safe: the booking ticket, the confirmation email and the PDF all word the time the same way.
 * Off (0 / unset) keeps "at 10:00"; on says "Arrive by 09:30 · jump slot 10:00".
 */

/** Choices on the booking slots page; 0 = off (the default, so existing dropzones don't change). */
export const TANDEM_ARRIVE_CHOICES = [0, 15, 30, 45, 60, 90] as const;

/** "30 minutes before" / "1 hour before" / "1½ hours before" (setting labels and the save toast). */
export function arriveLabel(minutes: number): string {
	if (minutes === 60) return '1 hour before';
	if (minutes === 90) return '1½ hours before';
	return `${minutes} minutes before`;
}

/** The DZ's lead time in minutes; anything that isn't one of the choices counts as off. */
export function tandemArriveMinutes(settings: { [key: string]: unknown } | null | undefined): number {
	const v = settings?.tandemArriveMinutes;
	return typeof v === 'number' && (TANDEM_ARRIVE_CHOICES as readonly number[]).includes(v) ? v : 0;
}

/** `HH:MM` minus `minutes`, clamped at 00:00 (an early slot never wraps to the day before). */
export function arriveBy(time: string, minutes: number): string {
	const m = /^(\d{1,2}):(\d{2})/.exec(time);
	if (!m) return time;
	const total = Math.max(0, Number(m[1]) * 60 + Number(m[2]) - minutes);
	return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** "at 10:00", or "Arrive by 09:30 · jump slot 10:00" when the DZ asks customers to come early. */
export function tandemTimeText(time: string, minutes: number): string {
	return minutes > 0 ? `Arrive by ${arriveBy(time, minutes)} · jump slot ${time}` : `at ${time}`;
}

/** The day + time as one phrase: "Sat 5 Dec at 10:00" / "Sat 5 Dec · Arrive by 09:30 · jump slot 10:00". */
export function tandemWhenText(day: string, time: string | null | undefined, minutes: number): string {
	if (!time) return day;
	return minutes > 0 ? `${day} · ${tandemTimeText(time, minutes)}` : `${day} ${tandemTimeText(time, minutes)}`;
}
