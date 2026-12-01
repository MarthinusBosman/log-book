/** Wording for the booking-slots page (kept out of the route so it can be unit tested). */
import { fmtDay } from '../../components/tandems/model.ts';
import { BOOKING_HORIZON_DAYS, bookingOpensOn } from './public.ts';

export type SlotsAdded = { added: number; existing: number; past: number; first: string; last: string };

/**
 * Toast after "Add slots": how many were added, which dates a repeat covers ("Every day from
 * Thu 3 Dec to Fri 1 Jan 2027"), why it starts later than asked, and when far-off slots open.
 */
export function slotsAddedMessage(r: SlotsAdded, input: { date: string; time: string; repeat: 'none' | 'daily' | 'weekly'; today: string }): string {
	const year = input.today.slice(0, 4);
	const day = (d: string, weekday = true) =>
		fmtDay(d, { ...(weekday && { weekday: 'short' }), day: 'numeric', month: 'short', ...(d.slice(0, 4) !== year && { year: 'numeric' }) });
	const count = r.existing ? `${r.added} more slots added, ${r.existing} already existed.` : `${r.added} slot${r.added === 1 ? '' : 's'} added.`;
	let range = '';
	if (input.repeat !== 'none' && r.first !== r.last) {
		const span =
			input.repeat === 'daily'
				? `Every day from ${day(r.first)} to ${day(r.last)}`
				: `Every ${fmtDay(r.first, { weekday: 'short' })} from ${day(r.first, false)} to ${day(r.last, false)}`;
		// A repeat that starts on a time already gone today begins on the next date instead.
		const why = r.past ? ` (${r.past === 1 && input.date === input.today ? `today’s ${input.time} has` : `${r.past} of the dates had`} already passed)` : '';
		range = ` ${span}${why}.`;
	} else if (r.past) {
		const why = r.past === 1 && input.date === input.today ? `Today’s ${input.time} has` : `${r.past} of the dates had`;
		range = ` ${why} already passed, so it’s on ${day(r.first)}.`;
	}
	// Customers see slots up to BOOKING_HORIZON_DAYS ahead: say when a far-off one opens.
	const opens = bookingOpensOn(r.first);
	const later =
		opens > input.today
			? ` ${r.first !== r.last ? 'The first opens' : 'It opens'} for booking on ${fmtDay(opens, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} (customers book up to ${BOOKING_HORIZON_DAYS} days ahead).`
			: '';
	return `${count}${range}${later}`;
}
