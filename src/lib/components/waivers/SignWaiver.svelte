<script lang="ts">
	/**
	 * A complete signing form: WaiverForm + submit. Everything the signer still has to do
	 * (unticked sections, missing initials, empty signature pads, guardian name) is marked
	 * inline in ONE round, and focus moves to the first item. Checkboxes/initials keep native
	 * `required` (no-JS / pre-hydration posts); their `invalid` events are taken over here so
	 * the browser's one-at-a-time bubble doesn't show. Fields from the `header` snippet that
	 * this form doesn't know keep the browser's own message. Posts to `action`.
	 */
	import type { Snippet } from 'svelte';
	import { enhance } from '#lib/ui/enhance.ts';
	import { Button, Icon } from '#lib/ui/index.ts';
	import type { IndemnitySectionType } from '#lib/domain/constants.ts';
	import { toastEnhance } from '#lib/components/tandems/enhance.ts';
	import WaiverForm from './WaiverForm.svelte';
	import { fieldMessage, formFields, sectionOf, waiverProblems } from './sign-check.ts';

	type Props = {
		action: string;
		sections: { title: string; content: string; type: IndemnitySectionType }[];
		dropzoneName: string;
		signerName: string;
		title?: string;
		guardian?: boolean;
		guardianName?: string;
		errorSection?: number | null;
		submitLabel?: string;
		/** Extra fields rendered above the form (e.g. signer name). */
		header?: Snippet;
		onSigned?: () => void;
	};
	let {
		action,
		sections,
		dropzoneName,
		signerName,
		title,
		guardian = false,
		guardianName = '',
		errorSection = null,
		submitLabel = 'Sign waiver',
		header,
		onSigned
	}: Props = $props();

	let busy = $state(false);
	let flagged = $state<number | null>(null);
	let fieldErrors = $state<Record<string, string>>({});
	$effect.pre(() => {
		flagged = errorSection;
	});

	let form: HTMLFormElement | undefined = $state();
	let reportQueued = false;
	let browserOwnsFocus = false;

	/** Recompute every problem from the form, mark them, and bring the first one into view. */
	function report(focus: boolean): boolean {
		if (!form) return false;
		const problems = waiverProblems(sections, guardian, formFields(form));
		fieldErrors = Object.fromEntries(problems);
		const first = problems[0]?.[0];
		flagged = first ? sectionOf(first) : null;
		if (first && focus) {
			const pad = form.querySelector<HTMLElement>(`[data-pad="${first}"]`);
			if (pad) pad.scrollIntoView({ behavior: 'smooth', block: 'center' });
			else form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
		}
		return problems.length > 0;
	}

	/** Enhanced submit (native validation already passed): block quietly when a pad is empty. */
	function check(): false | null {
		return report(true) ? false : null;
	}

	/**
	 * The browser fires `invalid` on every failing control in one go, then reports the
	 * uncancelled ones. Cancel ours (we show them inline) and report once, after the batch.
	 */
	function onInvalid(e: Event) {
		const el = e.target as HTMLInputElement;
		if (fieldMessage(el.name)) e.preventDefault();
		else browserOwnsFocus = true;
		if (reportQueued) return;
		reportQueued = true;
		setTimeout(() => {
			reportQueued = false;
			report(!browserOwnsFocus);
			browserOwnsFocus = false;
		});
	}

	/** Typing / ticking clears that field's message once it is valid. */
	function onEdit(e: Event) {
		const el = e.target as HTMLInputElement;
		if (!el.name || !fieldErrors[el.name] || !el.validity.valid) return;
		clearError(el.name);
	}

	function clearError(name: string) {
		const { [name]: _done, ...rest } = fieldErrors;
		fieldErrors = rest;
		const next = Object.keys(rest)[0];
		flagged = next ? sectionOf(next) : null;
	}

	function padChanged(name: string, value: string) {
		if (value && fieldErrors[name]) clearError(name);
	}
</script>

<form
	bind:this={form}
	method="POST"
	{action}
	use:enhance={toastEnhance({
		before: check,
		pending: (on) => (busy = on),
		onSuccess: () => onSigned?.()
	})}
	oninvalidcapture={onInvalid}
	oninput={onEdit}
	onchange={onEdit}
	class="flex flex-col gap-4"
	data-testid="sign-form"
>
	{@render header?.()}
	<WaiverForm {sections} {dropzoneName} {signerName} {title} {guardian} {guardianName} errorSection={flagged} {fieldErrors} onpadchange={padChanged} />
	<Button type="submit" size="lg" loading={busy} class="w-full sm:w-auto sm:self-end" data-testid="sign-submit">
		<Icon name="waiver" class="size-4" />
		{submitLabel}
	</Button>
</form>
