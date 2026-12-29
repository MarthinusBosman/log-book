import { enhance as kitEnhance, type SubmitFunction } from '$app/forms';
import { toast } from './toast.svelte.ts';

export const NO_ANSWER = 'No answer from the server. Check your connection and try again.';

/**
 * Kit's `use:enhance`, made for bad connections: use this one in every form.
 *
 * On a slow connection nothing visible happens after a tap, so people tap again, and Kit sends the
 * form again: two teams, or a rig retired and put straight back. Here a form that is still waiting
 * for its response ignores another submit. While the page data then refreshes it ignores the same
 * submission (the page still shows the old state), but takes a changed one (the next jumper's name).
 * The pressed button shows as busy until then.
 *
 * When the connection drops, Kit's `update()` swaps the page for the error page and everything typed
 * is gone. Here the page stays as it is and `update()` shows a toast instead.
 */
export function enhance(form: HTMLFormElement, submit?: SubmitFunction) {
	let waiting = false;
	let sent: string | null = null;

	return kitEnhance(form, async (input) => {
		const fields = [...input.formData].map(([k, v]) => [k, typeof v === 'string' ? v : [v.name, v.size]]);
		const key = JSON.stringify([input.action.href, fields]);
		if (waiting || key === sent) return input.cancel();

		let cancelled = false;
		const cancel = () => {
			cancelled = true;
			input.cancel();
		};
		const callback = await submit?.({ ...input, cancel });
		if (cancelled) return;

		waiting = true;
		sent = key;
		input.submitter?.setAttribute('aria-busy', 'true');
		return async (outcome) => {
			waiting = false;
			const { result } = outcome;
			// Kit sets `status` only on an answer that came from the action itself; without one the
			// request or its answer got lost, or a proxy answered for a server that is down.
			if (result.type === 'error' && result.status === undefined && result.error.status >= 500) {
				outcome = {
					...outcome,
					result: { ...result, error: { ...result.error, message: NO_ANSWER } },
					update: async () => void toast.error(NO_ANSWER)
				};
			}
			try {
				await (callback ? callback(outcome) : outcome.update());
			} finally {
				if (sent === key) sent = null;
				input.submitter?.removeAttribute('aria-busy');
			}
		};
	});
}
