import type { SubmitFunction } from '$app/forms';
import { tick } from 'svelte';
import { toast } from '#lib/ui/toast.svelte.ts';
import { confirmed } from './manifest.ts';

type Opts = {
	/** Toast title on success (omit for silent). */
	success?: string | ((data: Record<string, unknown>) => string | undefined);
	onSuccess?: (data: Record<string, unknown>) => void;
	onError?: (message: string, data: Record<string, unknown>) => void;
	/** Reset the form after success (default false — dialogs usually close instead). */
	reset?: boolean;
	pending?: (busy: boolean) => void;
	/**
	 * Ask before submitting; "Cancel" aborts. Must go through here: an `onsubmit` handler calling
	 * `preventDefault()` does NOT stop `use:enhance`, which had already sent the request.
	 */
	confirm?: string | (() => string);
};

/**
 * Put keyboard focus back after an enhanced submit when the re-render dropped it to `<body>` (e.g.
 * the submit button turned disabled because the form cleared its selection). Only acts when focus
 * was inside the form at submit time: back on the submitter if it is still usable, else on the
 * first usable control inside the form's `[data-refocus]` element (a checkbox list: no phone
 * keyboard pops up).
 */
export function restoreFocus(form: HTMLFormElement, submitter: HTMLElement | null, doc: Document = form.ownerDocument): void {
	const active = doc.activeElement;
	if (active && active !== doc.body && active.isConnected) return;
	if (!form.isConnected) return;
	const usable = (el: Element | null): el is HTMLElement => !!el && el.isConnected && !(el as HTMLButtonElement).disabled;
	if (usable(submitter) && form.contains(submitter)) return submitter.focus({ preventScroll: true });
	const box = form.querySelector<HTMLElement>('[data-refocus]');
	const next = box?.querySelector(':is(input, button, select, textarea, a[href]):not(:disabled)') ?? null;
	if (usable(next)) next.focus({ preventScroll: true });
	// nobody left to pick: the list itself (tabindex=-1) keeps focus in the panel
	else if (box?.hasAttribute('tabindex')) box.focus({ preventScroll: true });
}

/**
 * `use:enhance={act({...})}` — progressive enhancement for manifest forms: toasts friendly domain
 * errors, keeps the page in place and re-runs load functions after success.
 */
export function act(opts: Opts = {}): SubmitFunction {
	return ({ cancel, formData, formElement, submitter }) => {
		if (!confirmed(opts.confirm)) return cancel();
		// the server refuses destructive actions without it (no-JS posts get a confirmation step)
		if (opts.confirm) formData.set('confirmed', '1');
		const hadFocus = formElement.contains(formElement.ownerDocument.activeElement);
		const refocus = async () => {
			if (!hadFocus) return;
			await tick();
			restoreFocus(formElement, submitter as HTMLElement | null);
		};
		opts.pending?.(true);
		return async ({ result, update }) => {
			opts.pending?.(false);
			if (result.type === 'failure') {
				const data = (result.data ?? {}) as Record<string, unknown>;
				const message = String(data.message ?? 'Something went wrong');
				toast.error(message);
				opts.onError?.(message, data);
				await refocus();
				return;
			}
			if (result.type === 'error') {
				toast.error(result.error?.message ?? 'Something went wrong');
				await refocus();
				return;
			}
			if (result.type === 'success') {
				const data = (result.data ?? {}) as Record<string, unknown>;
				const t = typeof opts.success === 'function' ? opts.success(data) : opts.success;
				if (t) toast.success(t);
				opts.onSuccess?.(data);
				await update({ reset: opts.reset ?? false });
				await refocus();
				return;
			}
			await update();
		};
	};
}
