<script lang="ts">
	import Seo from '#lib/components/marketing/Seo.svelte';
	import SearchForm from '#lib/components/pasa/SearchForm.svelte';
	import SearchResults from '#lib/components/pasa/SearchResults.svelte';
	import RecentlyViewed from '#lib/components/pasa/RecentlyViewed.svelte';
	import type { SearchHit } from '#lib/server/pasa-docs/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const blurb: Record<string, string> = {
		sop: 'The rules for skydiving in South Africa: licences, ratings, currency, student training, AFF, disciplines, tandems, rigging and DZ operations.',
		mop: 'How PASA runs as an aviation recreation organisation: personnel, duties, quality assurance and how manuals get amended.'
	};
</script>

<Seo
	title="PASA SOPs and MOP, searchable"
	description="The PASA Standard Operating Procedures and Manual of Procedures as fast, searchable web pages, with a link to every clause."
/>
<svelte:head><script src="/pasa-search.js" defer></script><script src="/pasa-recent.js" defer></script><script src="/pasa-offline.js" defer></script></svelte:head>

<section class="mx-auto max-w-3xl px-5 pt-14 pb-8 sm:px-8 sm:pt-20">
	<p class="font-mono text-[13px] text-muted">PASA documents</p>
	<h1 class="mt-4 text-4xl font-medium tracking-[-0.03em] text-balance sm:text-5xl">The PASA manuals, searchable</h1>
	<p class="mt-5 text-lg leading-relaxed text-muted">
		The Parachute Association of South Africa publishes its manuals as PDFs. Here they are as web pages: search across both,
		jump to any section, and link straight to a clause. Converted automatically from PASA’s PDFs and checked for new
		versions every week. The PDFs on para.co.za stay the official versions.
	</p>
	<p data-pasa-offline hidden class="mt-4 text-xs text-muted data-[state=offline]:font-medium data-[state=offline]:text-fg data-[state=ready]:text-success" aria-live="polite"></p>
</section>

<div class="mx-auto max-w-3xl px-5 pb-20 sm:px-8">
	<RecentlyViewed />
	<SearchForm action="/pasa" q={data.q} label="Search the PASA manuals" />
	<div id="pasa-results" class="mt-8">
		{#if data.results}
			{#each data.results as r (r.id)}
				<section class="mt-8 first:mt-0" aria-labelledby="res-{r.id}">
					<h2 id="res-{r.id}" class="mb-3 text-lg font-medium">{data.docs.find((d) => d.id === r.id)?.title}</h2>
					<SearchResults
						hits={r.hits}
						partial={r.partial}
						places={r.places}
						total={r.total}
						q={data.q}
						terms={data.terms}
						hrefFor={(h: SearchHit) => `/pasa/${r.id}/${h.sectionId}?q=${encodeURIComponent(data.q)}${h.anchor ? `#${encodeURIComponent(h.anchor)}` : ''}`}
					/>
				</section>
			{/each}
		{:else}
			<ul class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				{#each data.docs as d (d.id)}
					<li>
						<a href="/pasa/{d.id}" class="flex h-full flex-col rounded-2xl border border-border p-5 transition-colors hover:bg-surface-2">
							<span class="font-mono text-xs text-muted">{d.short}</span>
							<span class="mt-2 text-lg font-medium">{d.title}</span>
							<span class="mt-2 text-sm leading-relaxed text-muted">{blurb[d.id] ?? ''}</span>
							<span class="mt-auto pt-4 text-xs text-subtle"
								>{d.sections} sections · {d.pages} PDF pages{d.revision ? ` · ${d.revision}` : ''}</span
							>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
