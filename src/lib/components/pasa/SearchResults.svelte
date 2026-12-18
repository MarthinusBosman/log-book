<script lang="ts">
	import type { SearchHit } from '#lib/server/pasa-docs/index.ts';
	import PasaInline from './PasaInline.svelte';

	let {
		hits,
		total,
		partial = false,
		best,
		q,
		terms,
		hrefFor,
		docLabel
	}: {
		hits: SearchHit[];
		total: number;
		partial?: boolean;
		/** The one place the query names ("cat 2 jump 4"): shown as "Go to". */
		best?: SearchHit;
		q: string;
		terms: string[];
		hrefFor: (h: SearchHit) => string;
		docLabel?: (h: SearchHit) => string;
	} = $props();

	/** "FS › Cat II › Jump 4": where the hit sits, short enough to read at a glance. */
	const path = (h: SearchHit) => h.path.join(' › ');
	/** The long form, for context: "Section 6: Formation Skydiving · 4 Category II Jump Programme › Jump 4 · p. 128". */
	const where = (h: SearchHit) =>
		[docLabel?.(h), `${h.sectionNum ? `Section ${h.sectionNum}: ` : ''}${h.sectionTitle}`, h.trail, `PDF p. ${h.page}`]
			.filter(Boolean)
			.join(' · ');
</script>

{#if best}
	<a
		href={hrefFor(best)}
		data-testid="pasa-best"
		class="mb-4 block rounded-xl border-2 border-primary/50 bg-primary/5 px-4 py-3.5 transition-colors hover:bg-primary/10"
	>
		<span class="block text-xs font-medium text-primary">Go to</span>
		<span class="mt-0.5 block font-medium">{path(best)}</span>
		<span class="mt-0.5 block text-xs text-muted">{where(best)}</span>
	</a>
{/if}
<p class="text-sm text-muted" aria-live="polite" data-testid="pasa-result-count">
	{#if total === 0}
		Nothing found for <strong class="font-medium text-fg">“{q}”</strong>. Try fewer or shorter words.
	{:else if partial}
		No passage has all of <strong class="font-medium text-fg">“{q}”</strong>. {total}
		{total === 1 ? 'passage has' : 'passages have'} most of the words{#if total > hits.length}, showing the best {hits.length}{/if}.
	{:else}
		{total}
		{total === 1 ? 'match' : 'matches'} for <strong class="font-medium text-fg">“{q}”</strong>{#if total > hits.length}, showing the
			best {hits.length}{/if}.
	{/if}
</p>
{#if hits.length}
	<ol class="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border">
		{#each hits as h, i (i)}
			<li>
				<a href={hrefFor(h)} class="block px-4 py-3.5 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2">
					<span class="block text-sm font-medium" data-testid="pasa-hit-path">{path(h)}</span>
					<span class="mt-1 block text-sm leading-relaxed text-muted">
						{#if h.num}<span class="mr-1.5 font-medium text-primary tabular-nums">{h.num}</span>{/if}<PasaInline
							text={h.snippet}
							{terms}
						/>
					</span>
					<span class="mt-1 block text-xs text-subtle">{where(h)}</span>
				</a>
			</li>
		{/each}
	</ol>
{/if}

<style>
	li :global(mark) {
		background: color-mix(in oklab, var(--color-warning) 35%, transparent);
		color: inherit;
		border-radius: 0.2rem;
		padding: 0 0.1rem;
	}
</style>
