/**
 * What a waiver signer still has to do before the form can be sent, in page order, so the
 * signing form can mark everything in one round (instead of the browser's one-at-a-time
 * validation bubble) and move focus to the first item. Client-safe, no DOM: the caller
 * passes a lookup for the form's fields.
 */
import type { IndemnitySectionType } from '#lib/domain/constants.ts';

/** `filled`: the field has a value (signature pads are hidden inputs); `valid`: native validity. */
export type FieldState = { filled: boolean; valid: boolean };

const ACK = 'Tick the box to accept this section.';
const INITIALS = 'Type your initials to confirm this section.';
const GUARDIAN_NAME = 'Enter the parent / guardian’s full name.';

/**
 * Message for a natively validated field this form marks itself (acknowledgement boxes,
 * initials, guardian name); null for anything else (e.g. a page's own header fields).
 */
export function fieldMessage(name: string): string | null {
	if (/^ack_\d+$/.test(name)) return ACK;
	if (/^initials_\d+$/.test(name)) return INITIALS;
	if (name === 'guardian_name') return GUARDIAN_NAME;
	return null;
}

/** Section index a field belongs to (ack_2, initials_2, sig_2 → 2), null for footer fields. */
export function sectionOf(name: string): number | null {
	const m = /^(?:ack|initials|sig)_(\d+)$/.exec(name);
	return m ? Number(m[1]) : null;
}

/** [field name, message] for every unfinished item, in the order they appear on the page. */
export function waiverProblems(
	sections: readonly { title: string; type: IndemnitySectionType }[],
	guardian: boolean,
	field: (name: string) => FieldState | null
): [string, string][] {
	const out: [string, string][] = [];
	const invalid = (name: string) => {
		const f = field(name);
		return f !== null && !f.valid;
	};
	const empty = (name: string) => {
		const f = field(name);
		return f !== null && !f.filled;
	};
	for (const [i, s] of sections.entries()) {
		if (s.type === 'acknowledgement' && invalid(`ack_${i}`)) out.push([`ack_${i}`, ACK]);
		else if (s.type === 'initials' && invalid(`initials_${i}`)) out.push([`initials_${i}`, INITIALS]);
		else if (s.type === 'signature' && empty(`sig_${i}`)) out.push([`sig_${i}`, `Please sign “${s.title}”.`]);
	}
	if (empty('signature')) out.push(['signature', guardian ? 'The jumper needs to sign in the box.' : 'Please sign in the signature box.']);
	if (guardian && empty('guardian_signature')) out.push(['guardian_signature', 'The parent / guardian needs to sign too.']);
	if (guardian && invalid('guardian_name')) out.push(['guardian_name', GUARDIAN_NAME]);
	return out;
}

/** `field` lookup over a real form (checkbox `filled` = checked). */
export function formFields(form: HTMLFormElement): (name: string) => FieldState | null {
	return (name) => {
		const el = form.elements.namedItem(name);
		if (!(el instanceof HTMLInputElement)) return null;
		return { filled: el.type === 'checkbox' ? el.checked : el.value.trim() !== '', valid: el.validity.valid };
	};
}
