<script lang="ts">
	let {
		action,
		q = '',
		placeholder = 'Search, e.g. "wind limits" or 2.2.3',
		label = 'Search',
		compact = false
	}: { action: string; q?: string; placeholder?: string; label?: string; compact?: boolean } = $props();
</script>

<form method="GET" {action} role="search" class="relative" data-pasa-search>
	<label for="pasa-q" class="sr-only">{label}</label>
	<svg
		viewBox="0 0 24 24"
		class="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-subtle"
		fill="none"
		stroke="currentColor"
		stroke-width="1.75"
		stroke-linecap="round"
		aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg
	>
	<input
		id="pasa-q"
		name="q"
		type="search"
		value={q}
		{placeholder}
		autocomplete="off"
		enterkeyhint="search"
		class="h-12 w-full rounded-xl border border-border bg-surface pl-11 text-base shadow-sm outline-none placeholder:text-subtle focus:border-primary focus:ring-2 focus:ring-primary/30 {compact
			? 'pr-3'
			: 'pr-24'}"
	/>
	<!-- Compact (sidebar): Enter submits; the button stays for screen readers and keyboard users. -->
	<button
		type="submit"
		class={compact
			? 'sr-only focus:not-sr-only focus:absolute focus:top-1/2 focus:right-1.5 focus:h-9 focus:-translate-y-1/2 focus:rounded-lg focus:bg-primary focus:px-3 focus:text-sm focus:text-primary-fg'
			: 'absolute top-1/2 right-1.5 h-9 -translate-y-1/2 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-fg hover:bg-brand-600'}
		>Search</button
	>
</form>
