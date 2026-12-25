/**
 * Keyboard focus across enhanced form submits.
 *
 * Kit 3's `applyAction` (run by `update()`) resets focus to `<body>` after every successful
 * action, even when the page stays where it is. A keyboard user then has to tab from the top of
 * the page again after each save. The enhance helpers record whether focus was inside the form
 * at submit time and, after `update()`, call `restoreFocus` to put it back somewhere sensible.
 */
import { tick } from 'svelte';

// The element that had focus when each dialog opened (`Dialog.svelte` records it).
const openers = new WeakMap<HTMLDialogElement, HTMLElement>();

/** Call just before `showModal()`: remembers what to return to when the dialog closes. */
export function rememberOpener(dialog: HTMLDialogElement): void {
	const doc = dialog.ownerDocument;
	const active = doc.activeElement as HTMLElement | null;
	if (active && active !== doc.body && !dialog.contains(active)) openers.set(dialog, active);
	else openers.delete(dialog);
}

/** The element focused when `dialog` was last opened, if any. */
export function dialogOpener(dialog: HTMLDialogElement): HTMLElement | null {
	return openers.get(dialog) ?? null;
}

/** Can a keyboard user land on `el` right now: attached, enabled, rendered, not in a closed dialog. */
export function canFocus(el: Element | null | undefined): el is HTMLElement {
	if (!el || !el.isConnected) return false;
	if ((el as HTMLButtonElement).disabled) return false;
	if (el.closest('dialog:not([open])')) return false;
	return el.getClientRects().length > 0;
}

const CONTROL = ':is(input:not([type=hidden]), button, select, textarea, a[href]):not(:disabled)';
// Tab stops a user can land on next to a removed row (adds <summary>: ConfirmAction triggers).
const STOP = ':is(input:not([type=hidden]), button, select, textarea, a[href], summary):not(:disabled)';

/** Tab stops right after / before the row the form sits in, outside it (recorded at submit time). */
export type Neighbours = { next: HTMLElement | null; prev: HTMLElement | null };

/**
 * The row of `form` (`li`, `tr`, `[data-row]`, else the element itself; a dialog form passes its
 * opener) and the closest usable tab stops after and before it in document order. A delete
 * removes the row (and the form with it) from the page, so these are recorded before the request
 * and tried when nothing in the form is left.
 */
export function neighbours(form: HTMLElement): Neighbours {
	const row = form.closest<HTMLElement>('li, tr, [data-row]') ?? form;
	const doc = form.ownerDocument;
	let next: HTMLElement | null = null;
	let prev: HTMLElement | null = null;
	for (const el of doc.querySelectorAll<HTMLElement>(STOP)) {
		if (row.contains(el) || !canFocus(el)) continue;
		const pos = row.compareDocumentPosition(el);
		if (pos & Node.DOCUMENT_POSITION_PRECEDING) prev = el;
		else if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
			next = el;
			break;
		}
	}
	return { next, prev };
}

/**
 * Candidates in order of preference after a submit from `form`:
 * 1. the submitter (still there, e.g. a "Ground" toggle that kept its button);
 * 2. the first control in the form's `[data-refocus]` element (a list the user picks from);
 * 3. when the form sat in a dialog that has now closed: the element that opened the dialog;
 * 4. the `[data-refocus]` element itself, if it is a tab stop (tabindex=-1): no phone keyboard;
 * 5. the first control left in the form (a row whose button was swapped for another);
 * 6. the first control left in the form's row (a "Move up" that is now disabled at the top);
 * 7. when the form itself is gone (its row was deleted): the next tab stop after the row, then the
 *    one before it, then the page's `<main>` (tabindex=-1), so focus never falls to `<body>`.
 */
export function focusCandidates(
	form: HTMLFormElement,
	submitter: Element | null,
	// read at submit time: dialogs often drop their content on close, taking the form out of the DOM
	dialog: HTMLDialogElement | null = form.closest('dialog'),
	around: Neighbours | null = null
): (Element | null)[] {
	const box = form.querySelector<HTMLElement>('[data-refocus]');
	const gone = !form.isConnected;
	const doc = form.ownerDocument;
	const main = doc.querySelector<HTMLElement>('main[tabindex]');
	return [
		submitter && form.contains(submitter) ? submitter : null,
		box?.querySelector(CONTROL) ?? null,
		dialog && !dialog.open ? dialogOpener(dialog) : null,
		box?.hasAttribute('tabindex') ? box : null,
		form.querySelector(CONTROL),
		gone ? null : (form.closest('li, tr, [data-row]')?.querySelector(CONTROL) ?? null),
		gone ? (around?.next ?? null) : null,
		gone ? (around?.prev ?? null) : null,
		gone ? main : null
	];
}

/**
 * Put focus back after an enhanced submit when the re-render (or Kit's focus reset) dropped it
 * to `<body>`. Does nothing when focus already sits on a real element (the user moved on, or a
 * page put it somewhere on purpose). Returns the element it focused, if any.
 */
export function restoreFocus(
	form: HTMLFormElement,
	submitter: Element | null,
	doc: Document = form.ownerDocument,
	dialog: HTMLDialogElement | null = form.closest('dialog'),
	around: Neighbours | null = null
): HTMLElement | null {
	const active = doc.activeElement;
	if (active && active !== doc.body && active.isConnected) return null;
	const target = focusCandidates(form, submitter, dialog, around).find(canFocus) ?? null;
	target?.focus({ preventScroll: true });
	return target;
}

/** Runs `onRemoved` if `el` leaves the page while it still has focus; stops once focus moves on. */
function whenRemoved(el: HTMLElement, onRemoved: () => void): void {
	const observer = new MutationObserver(() => {
		if (el.isConnected) return;
		stop();
		onRemoved();
	});
	const stop = () => {
		observer.disconnect();
		el.removeEventListener('blur', onBlur);
	};
	// Chromium also fires blur while it removes the focused element: only a real move counts
	const onBlur = () => queueMicrotask(() => el.isConnected && stop());
	el.addEventListener('blur', onBlur);
	observer.observe(el.ownerDocument.body, { childList: true, subtree: true });
}

/**
 * Call at submit time; returns the function to call after `update()`. It only acts when focus
 * was inside the form (Enter or a click on its button) when the user submitted.
 */
export function focusKeeper(form: HTMLFormElement, submitter: Element | null | undefined): () => Promise<void> {
	const doc = form.ownerDocument;
	const hadFocus = form.contains(doc.activeElement);
	const dialog = form.closest('dialog');
	// A form in a dialog (e.g. "Delete plane?") sits apart from the row it acts on: when the row
	// goes, focus belongs next to the button that opened the dialog, not after the dialog element.
	const opener = dialog ? dialogOpener(dialog) : null;
	const around = hadFocus ? neighbours(opener?.isConnected ? opener : form) : null;
	return async () => {
		if (!hadFocus) return;
		await tick(); // let Svelte flush the re-render (and a dialog closing) first
		const restore = () => restoreFocus(form, submitter ?? null, doc, dialog, around);
		const target = restore();
		// `update()` can resolve before the new data is on the page: a navigation or poll that starts
		// meanwhile (e.g. the URL dropping ?delete=) cancels its refresh and loads the data itself.
		// A deleted row then goes after focus was put back on it, so move on to its neighbour.
		if (target) whenRemoved(target, restore);
	};
}
