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

/**
 * Candidates in order of preference after a submit from `form`:
 * 1. the submitter (still there, e.g. a "Ground" toggle that kept its button);
 * 2. the first control in the form's `[data-refocus]` element (a list the user picks from);
 * 3. when the form sat in a dialog that has now closed: the element that opened the dialog;
 * 4. the `[data-refocus]` element itself, if it is a tab stop (tabindex=-1): no phone keyboard;
 * 5. the first control left in the form (a row whose button was swapped for another).
 */
export function focusCandidates(
	form: HTMLFormElement,
	submitter: Element | null,
	// read at submit time: dialogs often drop their content on close, taking the form out of the DOM
	dialog: HTMLDialogElement | null = form.closest('dialog')
): (Element | null)[] {
	const box = form.querySelector<HTMLElement>('[data-refocus]');
	return [
		submitter && form.contains(submitter) ? submitter : null,
		box?.querySelector(CONTROL) ?? null,
		dialog && !dialog.open ? dialogOpener(dialog) : null,
		box?.hasAttribute('tabindex') ? box : null,
		form.querySelector(CONTROL)
	];
}

/**
 * Put focus back after an enhanced submit when the re-render (or Kit's focus reset) dropped it
 * to `<body>`. Does nothing when focus already sits on a real element (the user moved on, or a
 * page put it somewhere on purpose).
 */
export function restoreFocus(
	form: HTMLFormElement,
	submitter: Element | null,
	doc: Document = form.ownerDocument,
	dialog: HTMLDialogElement | null = form.closest('dialog')
): void {
	const active = doc.activeElement;
	if (active && active !== doc.body && active.isConnected) return;
	const target = focusCandidates(form, submitter, dialog).find(canFocus);
	target?.focus({ preventScroll: true });
}

/**
 * Call at submit time; returns the function to call after `update()`. It only acts when focus
 * was inside the form (Enter or a click on its button) when the user submitted.
 */
export function focusKeeper(form: HTMLFormElement, submitter: Element | null | undefined): () => Promise<void> {
	const doc = form.ownerDocument;
	const hadFocus = form.contains(doc.activeElement);
	const dialog = form.closest('dialog');
	return async () => {
		if (!hadFocus) return;
		await tick(); // let Svelte flush the re-render (and a dialog closing) first
		restoreFocus(form, submitter ?? null, doc, dialog);
	};
}
