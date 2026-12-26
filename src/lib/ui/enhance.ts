import { enhance as kitEnhance, type SubmitFunction } from '$app/forms';

/**
 * Kit's `use:enhance`, minus the double submit: use this one in every form.
 *
 * On a slow connection nothing visible happens after a tap, so people tap again, and Kit sends the
 * form again: two teams, or a rig retired and put straight back. Here a form that is still waiting
 * for its response ignores another submit. While the page data then refreshes it ignores the same
 * submission (the page still shows the old state), but takes a changed one (the next jumper's name).
 * The pressed button shows as busy until then.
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
			try {
				await (callback ? callback(outcome) : outcome.update());
			} finally {
				if (sent === key) sent = null;
				input.submitter?.removeAttribute('aria-busy');
			}
		};
	});
}
