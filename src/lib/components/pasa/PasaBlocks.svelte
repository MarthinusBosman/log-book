<script lang="ts">
	import type { Block } from '#lib/pasa-docs/types.ts';
	import { groupBlocks } from '#lib/pasa-docs/render.ts';
	import { headingShort, LABEL_HEADING } from '#lib/pasa-docs/short.ts';
	import { inlineText } from '#lib/pasa-docs/types.ts';
	import PasaInline from './PasaInline.svelte';

	let {
		blocks,
		terms = [],
		pdfUrl,
		sectionHref
	}: { blocks: Block[]; terms?: string[]; pdfUrl: string; sectionHref: (n: string) => string | null } = $props();

	const items = $derived(groupBlocks(blocks));
	const indent = (n: number) => `--i:${n}`;
</script>

<div class="pasa-content">
	{#each items as item, k (k)}
		{#if item.page}
			<a class="pasa-page" href="{pdfUrl}#page={item.page}" rel="noopener" aria-label="Page {item.page} of the PDF">PDF p. {item.page}</a>
		{/if}
		{#if item.kind === 'list'}
			<ul class="pasa-list">
				{#each item.items as li, j (j)}
					<li style={indent(li.indent)}>
						<span class="pasa-marker" aria-hidden={li.marker === '•' || li.marker === '–' || li.marker === '◦' ? 'true' : undefined}
							>{li.marker}</span
						>
						<span><PasaInline text={li.text} {terms} {sectionHref} /></span>
					</li>
				{/each}
			</ul>
		{:else}
			{@const b = item.block}
			{#if b.t === 'h'}
				<svelte:element this={`h${b.level}`} id={b.id} class="pasa-h pasa-h{b.level}" data-level={b.level} data-short={headingShort(inlineText(b.text))} data-label={LABEL_HEADING.test(inlineText(b.text).trim()) ? '' : undefined}>
					{#if b.num}<span class="pasa-hnum">{b.num}</span>{/if}
					<PasaInline text={b.text} {terms} {sectionHref} />
					<a href="#{b.id}" class="pasa-anchor" aria-label="Link to this heading">#</a>
				</svelte:element>
			{:else if b.t === 'p' && b.num}
				<div class="pasa-clause" id={b.id} style={indent(b.indent)}>
					<a href="#{b.id}" class="pasa-num" title="Link to clause {b.num}">{b.num}</a>
					<p><PasaInline text={b.text} {terms} {sectionHref} /></p>
				</div>
			{:else if b.t === 'p'}
				<p class="pasa-p" style={indent(b.indent)}><PasaInline text={b.text} {terms} {sectionHref} /></p>
			{:else if b.t === 'table'}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="pasa-table" role="region" aria-label="Table" tabindex="0">
					<table>
						{#if b.head}
							<thead>
								<tr>
									{#each b.rows[0] as cell, c (c)}<th scope="col"><PasaInline text={cell} {terms} {sectionHref} /></th>{/each}
								</tr>
							</thead>
						{/if}
						<tbody>
							{#each b.head ? b.rows.slice(1) : b.rows as row, r (r)}
								<tr>
									{#each row as cell, c (c)}<td><PasaInline text={cell} {terms} {sectionHref} /></td>{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{:else if b.t === 'img'}
				<figure class="pasa-figure">
					<img
						src={b.src}
						width={Math.round(b.w / 2)}
						height={Math.round(b.h / 2)}
						loading="lazy"
						decoding="async"
						alt="Figure from page {b.p} of the PDF"
					/>
				</figure>
			{/if}
		{/if}
	{/each}
</div>

<style>
	.pasa-content {
		line-height: 1.65;
		--step: min(1.5rem, 5vw);
	}
	.pasa-content > :global(* + *) {
		margin-top: 0.75rem;
	}
	.pasa-page {
		float: right;
		margin: 0.15rem 0 0 0.75rem;
		font-size: 0.6875rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		color: var(--color-subtle);
		text-decoration: none;
	}
	.pasa-page:hover {
		color: var(--color-fg);
		text-decoration: underline;
	}
	.pasa-h {
		position: relative;
		scroll-margin-top: 8.5rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		text-wrap: balance;
	}
	.pasa-h2 {
		margin-top: 2.5rem !important;
		font-size: 1.375rem;
		padding-top: 1.25rem;
		border-top: 1px solid var(--color-border);
	}
	.pasa-h3 {
		margin-top: 2rem !important;
		font-size: 1.125rem;
	}
	.pasa-h4 {
		margin-top: 1.5rem !important;
		font-size: 1rem;
	}
	.pasa-h5,
	.pasa-h6 {
		margin-top: 1.25rem !important;
		font-size: 0.9375rem;
		color: var(--color-muted);
	}
	.pasa-hnum {
		margin-right: 0.5rem;
		color: var(--color-muted);
		font-variant-numeric: tabular-nums;
	}
	.pasa-anchor {
		margin-left: 0.4rem;
		color: var(--color-subtle);
		opacity: 0;
		text-decoration: none;
	}
	.pasa-h:hover .pasa-anchor,
	.pasa-anchor:focus-visible {
		opacity: 1;
	}
	.pasa-p,
	.pasa-clause,
	.pasa-list li {
		margin-left: calc(var(--i, 0) * var(--step));
	}
	.pasa-clause {
		display: grid;
		grid-template-columns: 3.75rem minmax(0, 1fr);
		gap: 0.5rem;
		scroll-margin-top: 8.5rem;
		border-radius: 0.5rem;
	}
	.pasa-num {
		font-variant-numeric: tabular-nums;
		font-size: 0.875rem;
		padding-top: 0.1rem;
		color: var(--color-muted);
		text-decoration: none;
	}
	.pasa-num:hover {
		color: var(--color-primary);
		text-decoration: underline;
	}
	.pasa-clause:target,
	.pasa-h:target {
		background: color-mix(in oklab, var(--color-primary) 12%, transparent);
		box-shadow: 0 0 0 0.5rem color-mix(in oklab, var(--color-primary) 12%, transparent);
	}
	.pasa-list {
		display: grid;
		gap: 0.35rem;
	}
	.pasa-list li {
		display: grid;
		grid-template-columns: 1.75rem minmax(0, 1fr);
	}
	.pasa-marker {
		color: var(--color-muted);
		font-variant-numeric: tabular-nums;
	}
	.pasa-table {
		position: relative;
		overflow-x: auto;
		border: 1px solid var(--color-border);
		border-radius: 0.75rem;
	}
	.pasa-table table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;
		line-height: 1.5;
	}
	.pasa-table th,
	.pasa-table td {
		padding: 0.5rem 0.75rem;
		text-align: left;
		vertical-align: top;
		white-space: pre-line;
		min-width: 6rem;
		border-top: 1px solid var(--color-border);
	}
	.pasa-table tr:first-child > * {
		border-top: 0;
	}
	.pasa-table th {
		background: var(--color-surface-2);
		font-weight: 600;
	}
	.pasa-figure {
		margin-top: 1.25rem !important;
		display: flex;
		justify-content: center;
	}
	.pasa-figure img {
		max-width: 100%;
		height: auto;
		border-radius: 0.75rem;
		background: #fff;
		padding: 0.5rem;
		border: 1px solid var(--color-border);
	}
	.pasa-content :global(mark) {
		background: color-mix(in oklab, var(--color-warning) 35%, transparent);
		color: inherit;
		border-radius: 0.2rem;
		padding: 0 0.1rem;
	}
	.pasa-content :global(strong) {
		font-weight: 600;
	}
</style>
