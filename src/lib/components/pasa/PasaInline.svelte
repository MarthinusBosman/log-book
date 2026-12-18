<script lang="ts">
	import type { Inline } from '#lib/pasa-docs/types.ts';
	import { pieces } from '#lib/pasa-docs/inline.ts';

	let {
		text,
		terms = [],
		sectionHref
	}: { text: Inline; terms?: string[]; sectionHref?: (n: string) => string | null } = $props();

	const parts = $derived(pieces(text, { terms, sectionHref }));
</script>

{#each parts as p, i (i)}{#if p.href}<a
			href={p.href}
			class="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
			rel={p.href.startsWith('http') ? 'noopener' : undefined}
			>{#if p.mark}<mark>{p.s}</mark>{:else if p.b}<strong>{p.s}</strong>{:else if p.i}<em>{p.s}</em>{:else}{p.s}{/if}</a
		>{:else if p.mark}<mark class:font-semibold={p.b} class:italic={p.i}>{p.s}</mark>{:else if p.b && p.i}<strong><em>{p.s}</em></strong
		>{:else if p.b}<strong>{p.s}</strong>{:else if p.i}<em>{p.s}</em>{:else}{p.s}{/if}{/each}
