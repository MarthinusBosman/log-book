import type { SubmitFunction } from '$app/forms';
import { toast } from '#lib/ui/index.ts';
import { tick } from 'svelte';
import { followsActionUrl } from './action-url.ts';
import { focusKeeper } from '#lib/ui/keep-focus.ts';

/** Focus (and scroll to) the first `aria-invalid="true"` control inside `root`; returns it, or null when none. */
export function focusFirstInvalid(root: ParentNode | null | undefined): HTMLElement | null {
	const el = root?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
	if (!el) return null;
	// Centre it: plain focus() scrolls just enough, leaving it under the sticky top bar / mobile tabs.
	el.scrollIntoView?.({ block: 'center' });
	el.focus({ preventScroll: true });
	return el;
}

type Opts = {
	/** Toast title on success; defaults to `result.data.message` or "Saved". */
	success?: string;
	reset?: boolean;
	onSuccess?: (data: Record<string, unknown> | undefined) => void;
	/** Track pending state (e.g. to disable a button). */
	pending?: (v: boolean) => void;
};

/** `use:enhance={toastEnhance({...})}`: toast the outcome, keep form values, refresh data. */
export function toastEnhance(opts: Opts = {}): SubmitFunction {
	return ({ action, formElement, submitter }) => {
		opts.pending?.(true);
		// Kit's update() drops focus to <body> after a success: put it back (submitter, dialog opener…)
		const refocus = focusKeeper(formElement, submitter);
		return async ({ result, update }) => {
			opts.pending?.(false);
			if (result.type === 'success') {
				const data = result.data as Record<string, unknown> | undefined;
				toast.success(opts.success ?? (typeof data?.message === 'string' ? data.message : 'Saved'));
				opts.onSuccess?.(data);
			} else if (result.type === 'failure') {
				const msg = (result.data as { message?: string } | undefined)?.message;
				toast.error(msg ?? 'Please check the form and try again.');
			} else if (result.type === 'error') {
				toast.error('Something went wrong', result.error?.message);
			}
			const navigate = followsActionUrl(action, new URL(location.href));
			await update({ reset: opts.reset ?? false, navigate });
			// Take the user to the first field the server marked (on a long form it may be off screen).
			if (result.type === 'failure') {
				await tick();
				if (focusFirstInvalid(formElement)) return;
			}
			// a navigation to another page owns focus (Kit resets it there on purpose)
			if (!navigate) await refocus();
		};
	};
}
