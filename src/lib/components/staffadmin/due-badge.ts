import type { DueStatus } from '#lib/domain/constants.ts';
import { fmtDate } from '#lib/components/jumper/format.ts';

export type DueBadgeInput = {
	status: DueStatus;
	dueOn: string | null;
	daysLeft: number | null;
	/** AAD only: which date drives the status (end of life can't be fixed by a service). */
	cause?: 'service' | 'end_of_life' | null;
};

/**
 * Pure: badge text + optional sub line for the staff gear tables (DZ rigs + Members' gear).
 * Dates read like the jumper's rig card ("30 Jan 2027"), not ISO.
 */
export function dueBadgeText(d: DueBadgeInput, empty = 'Not set'): { text: string; sub: string | null } {
	if (d.daysLeft == null) return { text: empty, sub: null };
	const eol = d.cause === 'end_of_life';
	const day = d.dueOn ? fmtDate(d.dueOn) : '';
	const text =
		d.daysLeft < 0
			? eol
				? 'Past end of life'
				: `${-d.daysLeft}d overdue`
			: d.daysLeft === 0
				? eol
					? 'Ends today'
					: 'Due today'
				: d.status === 'due_soon'
					? `${d.daysLeft}d left`
					: day;
	if (eol) return { text, sub: d.status === 'ok' ? 'End of life' : `End of life ${day}` };
	return { text, sub: day && d.status !== 'ok' ? day : null };
}
