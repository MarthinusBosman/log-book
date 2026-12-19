<script lang="ts">
	import Seo from '#lib/components/marketing/Seo.svelte';
	import DocHeader from '#lib/components/pasa/DocHeader.svelte';
	import SearchForm from '#lib/components/pasa/SearchForm.svelte';
	import SearchResults from '#lib/components/pasa/SearchResults.svelte';
	import RecentlyViewed from '#lib/components/pasa/RecentlyViewed.svelte';
	import type { SearchHit } from '#lib/server/pasa-docs/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/pasa/${data.doc.id}`);
	const hrefFor = (h: SearchHit) =>
		`${base}/${h.sectionId}?q=${encodeURIComponent(data.q)}${h.anchor ? `#${encodeURIComponent(h.anchor)}` : ''}`;
</script>

<Seo
	title={data.q ? `“${data.q}” in the ${data.doc.short}` : data.doc.title}
	description="The {data.doc.title} as a searchable web page: every section, clause and table, with links to the official PDF."
/>
<svelte:head><script src="/pasa-search.js" defer></script><script src="/pasa-recent.js" defer></script><script src="/pasa-offline.js" defer></script></svelte:head>

<DocHeader doc={data.doc} crumbs={[{ href: '/pasa', label: 'PASA documents' }]} title={data.doc.title} narrow />

<div class="mx-auto max-w-3xl px-5 pb-20 sm:px-8">
	<RecentlyViewed doc={data.doc.id} />
	<SearchForm action={base} q={data.q} label="Search the {data.doc.short}" />

	<div id="pasa-results" class="mt-8">
		{#if data.result}
			{#each data.elsewhere as o (o.id)}
				<a
					href="/pasa/{o.id}?q={encodeURIComponent(data.q)}"
					data-testid="pasa-elsewhere"
					class="mb-4 block rounded-xl border-2 border-primary/50 bg-primary/5 px-4 py-3.5 font-medium transition-colors hover:bg-primary/10"
					>Found in the {o.short}: {o.total} {o.total === 1 ? 'match' : 'matches'} for “{data.q}” →</a
				>
			{/each}
			<SearchResults hits={data.result.hits} partial={data.result.partial}
						places={data.result.places}
						total={data.result.total} q={data.q} terms={data.terms} {hrefFor} />
		{:else}
			<h2 class="text-sm font-medium text-muted">Sections</h2>
			<ol class="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border" data-testid="pasa-toc">
				{#each data.outline as s (s.id)}
					<li>
						<details class="group">
							<summary class="flex cursor-pointer list-none items-baseline gap-3 px-4 py-3.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
								<span class="w-7 shrink-0 text-sm text-muted tabular-nums">{s.num ?? ''}</span>
								<!-- the page range wraps under a long title instead of pushing the chevron out -->
								<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
									<a href="{base}/{s.id}" class="font-medium hover:text-primary hover:underline">{s.title}</a>
									<span class="ml-auto shrink-0 text-xs text-subtle">p. {s.pages[0]}{s.pages[1] > s.pages[0] ? `–${s.pages[1]}` : ''}</span>
								</span>
								{#if s.headings.some((h) => h.level === 2)}
									<svg
										viewBox="0 0 24 24"
										class="mt-1 size-4 shrink-0 self-start text-subtle transition-transform group-open:rotate-180"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg
									>
								{:else}
									<!-- keeps the page numbers in one column -->
									<span class="size-4 shrink-0" aria-hidden="true"></span>
								{/if}
							</summary>
							{#if s.headings.some((h) => h.level === 2)}
								<ul class="space-y-1.5 px-4 pb-4 pl-14 text-sm">
									{#each s.headings.filter((h) => h.level === 2) as h (h.id)}
										<li>
											<a href="{base}/{s.id}#{h.id}" class="text-muted hover:text-fg hover:underline"
												>{#if h.num}<span class="mr-1.5 tabular-nums">{h.num}</span>{/if}{h.text}</a
											>
										</li>
									{/each}
								</ul>
							{/if}
						</details>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</div>
