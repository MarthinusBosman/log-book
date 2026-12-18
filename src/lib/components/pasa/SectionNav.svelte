<script lang="ts">
	import type { Block } from '#lib/pasa-docs/types.ts';
	import { inlineText } from '#lib/pasa-docs/types.ts';
	import { headingShort, LABEL_HEADING } from '#lib/pasa-docs/short.ts';

	/**
	 * Section page navigation, driven by /pasa-crumbs.js:
	 * - step buttons (previous / next heading; without JS: previous / next section),
	 * - a pull-out "In this section" menu with the heading you are at marked,
	 * - a scrubber on the right edge: drag it and a bubble shows where you will land.
	 */
	let {
		blocks,
		sectionTitle,
		prev,
		next
	}: {
		blocks: Block[];
		sectionTitle: string;
		prev: { href: string; label: string } | null;
		next: { href: string; label: string } | null;
	} = $props();

	const places = $derived(
		blocks.flatMap((b) =>
			b.t === 'h' && !LABEL_HEADING.test(inlineText(b.text).trim())
				? [{ id: b.id, level: b.level, text: `${b.num ? `${b.num} ` : ''}${inlineText(b.text)}`, short: headingShort(inlineText(b.text)) }]
				: []
		)
	);
	const minLevel = $derived(Math.min(...places.map((p) => p.level), 6));
	const btn =
		'grid size-11 place-items-center rounded-full border border-border bg-surface/90 text-fg shadow-lg shadow-black/15 backdrop-blur transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary outline-none';
</script>

<nav
	aria-label="Previous and next"
	data-pasa-steps
	data-section-prev={prev?.href}
	data-section-next={next?.href}
	data-prev-label={prev?.label}
	data-next-label={next?.label}
	class="fixed right-7 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 sm:right-8"
>
	<a data-step="prev" href={prev?.href ?? '#top'} hidden={!prev} aria-label={prev ? `Previous: ${prev.label}` : undefined} title={prev ? `Previous: ${prev.label}` : undefined} class={btn}>
		<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
			><path d="m6 15 6-6 6 6" /></svg
		>
	</a>
	{#if places.length}
		<button type="button" data-pasa-menu-open hidden aria-label="In this section" title="In this section" aria-haspopup="dialog" class={btn}>
			<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
				><path d="M4 6h16M8 12h12M8 18h12" /></svg
			>
		</button>
	{/if}
	<a data-step="next" href={next?.href ?? '#top'} hidden={!next} aria-label={next ? `Next: ${next.label}` : undefined} title={next ? `Next: ${next.label}` : undefined} class={btn}>
		<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
			><path d="m6 9 6 6 6-6" /></svg
		>
	</a>
</nav>

{#if places.length}
	<dialog
		data-pasa-menu
		aria-labelledby="pasa-menu-h"
		class="pasa-menu fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(22rem,88vw)] max-w-none border-l border-border bg-bg p-0 text-fg shadow-2xl backdrop:bg-black/40"
	>
		<div class="flex h-full flex-col">
			<div class="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
				<h2 id="pasa-menu-h" class="min-w-0 truncate text-sm font-medium">{sectionTitle}</h2>
				<form method="dialog">
					<button aria-label="Close" class="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg">
						<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
							><path d="M6 6l12 12M18 6 6 18" /></svg
						>
					</button>
				</form>
			</div>
			<ol class="flex-1 overflow-y-auto py-2 text-sm">
				<li><a href="#top" data-menu-top class="block px-4 py-2 text-muted hover:bg-surface-2 hover:text-fg">Top of the section</a></li>
				{#each places as p (p.id)}
					<li>
						<a
							href="#{p.id}"
							style="padding-left: {1 + (p.level - minLevel) * 0.9}rem"
							class="block py-2 pr-4 text-muted hover:bg-surface-2 hover:text-fg aria-[current=location]:bg-primary/10 aria-[current=location]:font-medium aria-[current=location]:text-fg"
							class:font-medium={p.level === minLevel}
							class:text-fg={p.level === minLevel}>{p.text}</a
						>
					</li>
				{/each}
			</ol>
		</div>
	</dialog>

	<!-- Scrubber: drag along the right edge; the bubble names the heading you will land on. -->
	<div data-pasa-rail hidden class="fixed top-[7.25rem] right-0 bottom-[13rem] z-30 w-6 touch-none select-none" aria-hidden="true">
		<div class="absolute inset-y-0 right-2 w-0.5 rounded-full bg-border"></div>
		<div data-ticks class="absolute inset-0"></div>
		<div data-thumb class="absolute right-1 h-12 w-1.5 rounded-full bg-primary/60 transition-[width,background-color] data-[active]:w-2.5 data-[active]:bg-primary"></div>
		<div
			data-bubble
			hidden
			class="absolute right-8 max-w-[85vw] -translate-y-1/2 truncate rounded-lg bg-fg px-3.5 py-2 text-base font-medium whitespace-nowrap text-bg shadow-lg"
		></div>
		<template><span class="absolute right-1.5 h-0.5 w-2 rounded-full bg-muted/70"></span></template>
	</div>
{/if}

<style>
	.pasa-menu[open] {
		animation: pasa-slide 0.18s ease-out;
	}
	@keyframes pasa-slide {
		from {
			transform: translateX(100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pasa-menu[open] {
			animation: none;
		}
	}
</style>
