<script lang="ts">
	import type { SearchHit } from '#lib/server/pasa-docs/index.ts';
	import PasaInline from './PasaInline.svelte';

	let {
		hits,
		total,
		partial = false,
		places = [],
		q,
		terms,
		hrefFor,
		docLabel
	}: {
		hits: SearchHit[];
		total: number;
		partial?: boolean;
		/** Headings the query names ("cat 2 jump 4", "cat 2"): shown as "Go to" above the results. */
		places?: SearchHit[];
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

{#if places.length === 1}
	<a
		href={hrefFor(places[0])}
		data-testid="pasa-best"
		class="mb-4 block rounded-xl border-2 border-primary/50 bg-primary/5 px-4 py-3.5 transition-colors hover:bg-primary/10"
	>
		<span class="block text-xs font-medium text-primary">Go to</span>
		<span class="mt-0.5 block font-medium">{path(places[0])}</span>
		<span class="mt-0.5 block text-xs text-muted">{where(places[0])}</span>
	</a>
{:else if places.length > 1}
	<nav aria-labelledby="pasa-places-h" class="mb-4 rounded-xl border-2 border-primary/50 bg-primary/5 px-4 py-3" data-testid="pasa-places">
		<h2 id="pasa-places-h" class="text-xs font-medium text-primary">Go to</h2>
		<ul class="mt-1.5 divide-y divide-primary/15">
			{#each places as pl, i (i)}
				<li>
					<a href={hrefFor(pl)} class="block py-2 hover:text-primary">
						<span class="block font-medium">{path(pl)}</span>
						<span class="block truncate text-xs text-muted">{where(pl)}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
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
