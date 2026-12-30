<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '#lib/ui/index.ts';
	import JIcon from '#lib/components/jumper/JIcon.svelte';
	import { fmtDate, fmtNumber, freefallStat } from '#lib/components/jumper/format.ts';
	import { JUMP_TYPE_LABELS, type JumpType } from '#lib/domain/constants.ts';
	import { brand } from '#lib/brand.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const shown = $derived({
		logged: data.jumps.length,
		totalJumps: data.jumps.length,
		timedJumps: data.jumps.filter((j) => j.freefallSeconds !== null).length,
		totalFreefallSeconds: data.jumps.reduce((s, j) => s + (j.freefallSeconds ?? 0), 0),
		signed: data.jumps.filter((j) => j.signedAt).length
	});
	const freefall = $derived(freefallStat(data.filterSummary ? shown : data.totals));
	const freefallLabel = $derived(freefall.value === '—' || freefall.hint === 'total time' ? 'Freefall' : `Freefall (${freefall.hint})`);
	onMount(() => {
		if (new URLSearchParams(location.search).has('auto')) setTimeout(() => print(), 300);
	});
</script>

<svelte:head><title>Logbook — {data.owner.name}</title></svelte:head>

<main id="main" tabindex="-1" class="mx-auto max-w-5xl bg-bg px-4 py-6 text-fg outline-none print:max-w-none print:bg-white print:p-0 print:text-black">
	<div class="mb-6 flex items-center justify-between gap-3 print:hidden">
		<a href="/app/logbook" class="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><JIcon name="chevronLeft" class="size-4" /> Logbook</a>
		<Button onclick={() => print()}><JIcon name="printer" class="size-4" /> Print / save as PDF</Button>
	</div>

	<header class="flex flex-wrap items-end justify-between gap-4 border-b-2 border-fg pb-3 print:border-black">
		<div>
			<p class="text-xs tracking-widest text-muted uppercase print:text-neutral-600">Skydiving logbook</p>
			<h1 class="text-2xl font-semibold tracking-tight">{data.owner.name}</h1>
			<p class="text-sm text-muted print:text-neutral-700">
				{[data.owner.licence ? `Licence ${data.owner.licence}` : null, data.owner.association].filter(Boolean).join(' · ') || ' '}
			</p>
			{#if data.filterSummary}
				<p class="mt-1 text-sm font-medium" data-testid="print-filter">Only {data.filterSummary}</p>
			{/if}
		</div>
		<dl class="flex gap-6 text-right text-sm" data-testid="print-stats">
			<div><dt class="text-muted print:text-neutral-600">Total jumps</dt><dd class="text-lg font-semibold tabular-nums">{fmtNumber(data.totals.totalJumps)}</dd></div>
			{#if data.filterSummary}
				<!-- A filtered print: freefall + signed cover the printed jumps, not the whole logbook. -->
				<div><dt class="text-muted print:text-neutral-600">Printed</dt><dd class="text-lg font-semibold tabular-nums">{fmtNumber(data.jumps.length)}</dd></div>
				<div><dt class="text-muted print:text-neutral-600">{freefallLabel}</dt><dd class="text-lg font-semibold tabular-nums">{freefall.value}</dd></div>
				<div><dt class="text-muted print:text-neutral-600">Signed</dt><dd class="text-lg font-semibold tabular-nums">{shown.signed}</dd></div>
			{:else}
				<div><dt class="text-muted print:text-neutral-600">{freefallLabel}</dt><dd class="text-lg font-semibold tabular-nums">{freefall.value}</dd></div>
				<div><dt class="text-muted print:text-neutral-600">Signed</dt><dd class="text-lg font-semibold tabular-nums">{data.totals.signed}</dd></div>
			{/if}
		</dl>
	</header>

	<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrollable on phones: keyboard users need focus to scroll it) -->
	<div tabindex="0" role="region" aria-label="Jumps" class="relative mt-4 overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-primary print:overflow-visible">
		<table class="w-full border-collapse text-[13px] print:text-[10.5px]" data-testid="print-table">
			<thead>
				<tr class="border-b border-border text-left text-xs text-muted uppercase print:border-black print:text-neutral-700">
					<th class="py-2 pr-2 font-medium">#</th>
					<th class="py-2 pr-2 font-medium">Date</th>
					<th class="py-2 pr-2 font-medium">Place</th>
					<th class="py-2 pr-2 font-medium">Aircraft</th>
					<th class="py-2 pr-2 text-right font-medium">Alt (ft)</th>
					<th class="py-2 pr-2 text-right font-medium">FF</th>
					<th class="py-2 pr-2 font-medium">Type</th>
					<th class="py-2 pr-2 font-medium">Description</th>
					<th class="py-2 font-medium">Signature</th>
				</tr>
			</thead>
			<tbody>
				{#each data.jumps as j (j.id)}
					<tr class="border-b border-border/70 align-top break-inside-avoid print:border-neutral-300">
						<td class="py-1.5 pr-2 font-medium tabular-nums">{j.jumpNumber}</td>
						<td class="py-1.5 pr-2 whitespace-nowrap tabular-nums">{fmtDate(j.jumpDate)}</td>
						<td class="py-1.5 pr-2">{j.place ?? ''}</td>
						<td class="py-1.5 pr-2">{j.aircraft ?? ''}</td>
						<td class="py-1.5 pr-2 text-right tabular-nums">{j.altitudeFt ? fmtNumber(j.altitudeFt) : ''}</td>
						<td class="py-1.5 pr-2 text-right tabular-nums">{j.freefallSeconds ? `${j.freefallSeconds}s` : ''}</td>
						<td class="py-1.5 pr-2">{j.jumpType ? (JUMP_TYPE_LABELS[j.jumpType as JumpType] ?? j.jumpType) : ''}</td>
						<td class="py-1.5 pr-2">{j.description ?? ''}</td>
						<td class="py-1.5 text-xs">
							{#if j.signedAt}{j.signerName}{j.signerLicence ? ` (${j.signerLicence})` : ''}{#if j.signatureUrl}<img src={j.signatureUrl} alt="Signature of {j.signerName}" class="mt-0.5 block h-7 max-w-32 object-contain dark:invert print:invert-0" />{/if}{:else if j.verified}DZ verified{:else if j.signerName || j.signerLicence}<span data-testid="print-imported-signoff">{j.signerName ?? ''}{j.signerLicence ? ` (${j.signerLicence})` : ''} · imported</span>{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="9" class="py-8 text-center text-muted">No jumps.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="mt-4 text-xs text-muted print:text-neutral-600">Printed {fmtDate(data.printedOn)} from {brand.name}. {data.jumps.length} jumps.</p>
</main>
