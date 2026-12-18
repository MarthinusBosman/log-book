<script lang="ts">
	import Seo from '#lib/components/marketing/Seo.svelte';
	import DocHeader from '#lib/components/pasa/DocHeader.svelte';
	import PasaBlocks from '#lib/components/pasa/PasaBlocks.svelte';
	import SearchForm from '#lib/components/pasa/SearchForm.svelte';
	import SectionNav from '#lib/components/pasa/SectionNav.svelte';
	import { sectionShort } from '#lib/pasa-docs/short.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/pasa/${data.doc.id}`);
	const s = $derived(data.section);
	const label = (x: { num: string | null; title: string }) => (x.num ? `Section ${x.num}: ${x.title}` : x.title);
	const sectionHref = (n: string) => (data.sectionIds.includes(n) && n !== s.id ? `${base}/${n}` : null);
	const headings = $derived(data.outline.find((o) => o.id === s.id)?.headings ?? []);
</script>

<Seo title="{label({ num: s.num ?? null, title: s.title })} · {data.doc.short}" description="{data.doc.title}: {s.title}. Searchable web version with links to every clause." />

<svelte:head><script src="/pasa-recent.js" defer></script><script src="/pasa-offline.js" defer></script><script src="/pasa-crumbs.js" defer></script></svelte:head>

<!-- Always visible "you are here": /pasa-crumbs.js adds the headings you have scrolled into. -->
<nav aria-label="You are here" data-pasa-crumbs data-testid="pasa-crumbs" class="sticky top-16 z-40 border-b border-border bg-bg">
	<ol class="crumbs mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-5 py-2.5 text-sm whitespace-nowrap sm:px-8">
		<li data-crumb-optional><a href="/pasa" class="text-muted hover:text-fg">PASA</a></li>
		<li data-crumb-optional class="flex items-center gap-1.5"><span aria-hidden="true" class="text-subtle">›</span><a href={base} class="text-muted hover:text-fg">{data.doc.short}</a></li>
		<li class="flex items-center gap-1.5">
			<span aria-hidden="true" class="text-subtle" data-crumb-sep>›</span><a href="{base}/{s.id}" title={label({ num: s.num ?? null, title: s.title })} class="text-muted hover:text-fg"
				>{sectionShort(s.title)}</a
			>
		</li>
		<li data-crumbs-slot class="contents"></li>
	</ol>
	<template>
		<li class="flex items-center gap-1.5">
			<span aria-hidden="true" class="text-subtle">›</span><a href="#top" class="inline-block max-w-[55vw] truncate align-bottom text-muted hover:text-fg aria-[current=location]:font-medium aria-[current=location]:text-fg">…</a>
		</li>
	</template>
</nav>

<DocHeader
	doc={data.doc}
	crumbs={[]}
	eyebrow={s.num ? `Section ${s.num} · PDF pages ${s.pages[0]}–${s.pages[1]}` : `PDF pages ${s.pages[0]}–${s.pages[1]}`}
	title={s.title}
	page={s.pages[0]}
/>

<div class="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 pb-20 sm:px-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
	<aside class="lg:sticky lg:top-32 lg:max-h-[calc(100dvh-9rem)] lg:self-start lg:overflow-y-auto lg:pr-2">
		<SearchForm action={base} placeholder="Search the {data.doc.short}" label="Search the {data.doc.short}" compact />
		{#if data.q}
			<p class="mt-3 text-sm text-muted">
				Highlighting “{data.q}”.
				<a href="{base}?q={encodeURIComponent(data.q)}" class="text-primary underline underline-offset-2">All matches</a>
				·
				<a href="{base}/{s.id}" class="text-primary underline underline-offset-2">Clear</a>
			</p>
		{/if}
		{#if headings.length}
			<details class="mt-6 rounded-xl border border-border lg:border-0" open>
				<summary class="cursor-pointer list-none px-4 py-3 text-sm font-medium lg:hidden">In this section</summary>
				<nav aria-label="In this section" class="px-4 pb-4 lg:p-0">
					<p class="hidden text-xs font-medium tracking-wide text-subtle uppercase lg:block">In this section</p>
					<ul class="mt-2 space-y-1.5 text-sm">
						{#each headings as h (h.id)}
							<li class:pl-4={h.level === 3}>
								<a href="#{h.id}" class="text-muted hover:text-fg hover:underline"
									>{#if h.num}<span class="mr-1 tabular-nums">{h.num}</span>{/if}{h.text}</a
								>
							</li>
						{/each}
					</ul>
				</nav>
			</details>
		{/if}
		<details class="mt-4 rounded-xl border border-border lg:mt-8">
			<summary class="cursor-pointer list-none px-4 py-3 text-sm font-medium">All sections</summary>
			<ol class="space-y-1.5 px-4 pb-4 text-sm">
				{#each data.outline as o (o.id)}
					<li>
						<a href="{base}/{o.id}" aria-current={o.id === s.id ? 'page' : undefined} class="text-muted hover:text-fg aria-[current=page]:font-medium aria-[current=page]:text-fg"
							>{#if o.num}<span class="mr-1 tabular-nums">{o.num}</span>{/if}{o.title}</a
						>
					</li>
				{/each}
			</ol>
		</details>
	</aside>

	<article
		class="min-w-0 max-w-3xl"
		data-testid="pasa-section"
		data-pasa-doc={data.doc.short}
		data-pasa-recent-section={label({ num: s.num ?? null, title: s.title })}
	>
		<PasaBlocks blocks={s.blocks} terms={data.terms} pdfUrl={data.doc.source.url} {sectionHref} />

		<nav aria-label="Sections" class="mt-16 grid grid-cols-1 gap-3 border-t border-border pt-6 sm:grid-cols-2">
			{#if data.prev}
				<a href="{base}/{data.prev.id}" class="rounded-xl border border-border px-4 py-3 hover:bg-surface-2">
					<span class="block text-xs text-muted">Previous</span>
					<span class="block font-medium">{label(data.prev)}</span>
				</a>
			{:else}<span></span>{/if}
			{#if data.next}
				<a href="{base}/{data.next.id}" class="rounded-xl border border-border px-4 py-3 text-right hover:bg-surface-2">
					<span class="block text-xs text-muted">Next</span>
					<span class="block font-medium">{label(data.next)}</span>
				</a>
			{/if}
		</nav>
	</article>
</div>

<SectionNav
	blocks={s.blocks}
	sectionTitle={label({ num: s.num ?? null, title: s.title })}
	prev={data.prev ? { href: `${base}/${data.prev.id}`, label: label(data.prev) } : null}
	next={data.next ? { href: `${base}/${data.next.id}`, label: label(data.next) } : null}
/>

<style>
	.crumbs {
		scrollbar-width: none;
	}
	.crumbs::-webkit-scrollbar {
		display: none;
	}
</style>
