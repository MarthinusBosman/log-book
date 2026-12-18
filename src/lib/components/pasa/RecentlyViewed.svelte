<script lang="ts">
	/** Filled in by /pasa-recent.js from this browser's localStorage; stays hidden when empty or without JS. */
	let { doc = '' }: { doc?: string } = $props();
</script>

<section id="pasa-recent" data-doc={doc} hidden aria-labelledby="pasa-recent-h" class="mb-8" data-testid="pasa-recent">
	<div class="flex items-baseline justify-between gap-4">
		<h2 id="pasa-recent-h" class="text-sm font-medium text-muted">Continue reading</h2>
		<button type="button" data-pasa-recent-clear class="rounded text-xs text-muted underline underline-offset-2 hover:text-fg">Clear</button>
	</div>
	<ol class="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border"></ol>
	<p class="mt-2 text-xs text-subtle">Remembered in this browser only.</p>
	<template>
		<li>
			<!-- svelte-ignore a11y_consider_explicit_label (text is filled in by the script) -->
			<a href="/pasa" class="flex items-baseline gap-3 px-4 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2">
				<span class="min-w-0 flex-1">
					<span class="block truncate font-medium" data-f="section"></span>
					<span class="block truncate text-xs text-muted" data-f="where"></span>
				</span>
				<span class="shrink-0 text-xs text-subtle" data-f="when"></span>
			</a>
		</li>
	</template>
</section>
