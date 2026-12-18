<script lang="ts">
	import type { PasaDoc } from '#lib/pasa-docs/types.ts';

	let {
		doc,
		crumbs,
		title,
		eyebrow,
		page,
		narrow = false
	}: {
		doc: Pick<PasaDoc, 'id' | 'title' | 'short' | 'revision' | 'source'>;
		crumbs: { href: string; label: string }[];
		title: string;
		eyebrow?: string;
		/** First PDF page of what this page shows (deep link into the PDF). */
		page?: number;
		/** Match a page whose content is a single centred max-w-3xl column. */
		narrow?: boolean;
	} = $props();

	const checked = $derived(
		doc.source.lastModified
			? new Date(doc.source.lastModified).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' })
			: null
	);
</script>

<section class={['mx-auto px-5 pt-10 pb-8 sm:px-8 sm:pt-14', narrow ? 'max-w-3xl' : 'max-w-6xl']}>
	{#if crumbs.length}<nav aria-label="Breadcrumb" class="mb-5 text-sm text-muted">
		<ol class="flex flex-wrap items-center gap-1.5">
			{#each crumbs as c, i (c.href)}
				{#if i > 0}<li aria-hidden="true" class="text-subtle">/</li>{/if}
				<li><a href={c.href} class="hover:text-fg hover:underline">{c.label}</a></li>
			{/each}
		</ol>
	</nav>{/if}
	{#if eyebrow}<p class="font-mono text-[13px] text-muted">{eyebrow}</p>{/if}
	<h1 class="mt-3 text-3xl font-medium tracking-[-0.02em] text-balance sm:text-4xl">{title}</h1>
	<p class="mt-4 max-w-3xl text-sm leading-relaxed text-muted" data-testid="pasa-notice">
		Unofficial web copy of the {doc.title}{doc.revision ? ` (${doc.revision})` : ''}, converted automatically from
		<a href={page ? `${doc.source.url}#page=${page}` : doc.source.url} rel="noopener" class="text-primary underline underline-offset-2"
			>PASA’s PDF</a
		>{checked ? `, published ${checked}` : ''}. We check for a new version every week. The PDF on para.co.za is the official
		version.
	</p>
	<p data-pasa-offline hidden class="mt-3 text-xs text-muted data-[state=offline]:font-medium data-[state=offline]:text-fg data-[state=ready]:text-success" aria-live="polite"></p>
</section>
