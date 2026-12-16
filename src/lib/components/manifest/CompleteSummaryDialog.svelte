<script lang="ts">
	import { Button, Dialog } from '#lib/ui/index.ts';
	import { formatMoney } from '#lib/domain/constants.ts';
	import MIcon from './MIcon.svelte';
	import type { CompleteSummary } from './types.ts';

	let { summary = $bindable(null) }: { summary: CompleteSummary | null } = $props();
	let open = $state(false);
	$effect(() => {
		open = !!summary;
	});
	const rows = $derived(
		summary
			? [
					{ label: 'Logbook entries written', value: summary.logbookEntries },
					{ label: 'Wallet slots charged', value: summary.charged },
					{ label: 'Staff / pilot pay lines', value: summary.staffPaid },
					{ label: 'Jumpers notified', value: summary.notified }
				]
			: []
	);

	function closed() {
		summary = null;
		// The browser returns focus to what opened the dialog, but "Complete load" is gone once the
		// card shows Completed, so focus would fall to <body> (next Tab = skip link at the top).
		setTimeout(() => {
			const active = document.activeElement;
			if (!active || active === document.body) document.querySelector<HTMLElement>('main[tabindex]')?.focus({ preventScroll: true });
		});
	}
</script>

<Dialog bind:open onclose={closed}>
	{#if summary}
		<div class="pt-6 text-center" data-testid="complete-summary">
			<div class="mx-auto grid size-14 place-items-center rounded-2xl bg-success/15 text-success">
				<MIcon name="check" class="size-7" strokeWidth={2.5} />
			</div>
			<h2 class="mt-4 text-lg font-medium tracking-tight">Load {summary.loadNumber} completed</h2>
			<p class="mt-1 text-sm text-muted">Logged on everyone's logbook. Blue skies!</p>
		</div>
		<dl class="mt-5 grid grid-cols-2 gap-2">
			{#each rows as r (r.label)}
				<div class="rounded-xl border border-border bg-surface p-3">
					<dt class="text-xs text-muted">{r.label}</dt>
					<dd class="mt-0.5 text-xl font-semibold tabular-nums">{r.value}</dd>
				</div>
			{/each}
		</dl>
		{#if summary.unpaid.length}
			{@const total = summary.unpaid.reduce((t, u) => t + u.amountMinor, 0)}
			{@const shown = summary.unpaid.slice(0, 6)}
			<section class="mt-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-left" data-testid="complete-unpaid" aria-labelledby="complete-unpaid-title">
				<h3 id="complete-unpaid-title" class="flex items-baseline justify-between gap-2 text-sm font-semibold">
					<span>Still to collect</span>
					<span class="tabular-nums">{formatMoney(total, summary.currency)}</span>
				</h3>
				<ul class="mt-1.5 space-y-0.5 text-sm">
					{#each shown as u, i (i)}
						<li class="flex justify-between gap-2">
							<span class="min-w-0 truncate">{u.name}</span>
							<span class="tabular-nums text-muted">{formatMoney(u.amountMinor, summary.currency)}</span>
						</li>
					{/each}
				</ul>
				{#if summary.unpaid.length > shown.length}
					<p class="mt-1 text-xs text-muted">and {summary.unpaid.length - shown.length} more</p>
				{/if}
			</section>
		{/if}
		<Button class="mt-5 w-full" onclick={() => (open = false)}>Done</Button>
	{/if}
</Dialog>
