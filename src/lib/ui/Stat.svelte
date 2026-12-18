<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn.ts';

	type Props = {
		label: string;
		value: string | number;
		hint?: string;
		delta?: string;
		trend?: 'up' | 'down' | 'flat';
		icon?: Snippet;
		class?: string;
	};
	// `icon` is accepted for older callers but not drawn: a stat card is its label, figure and hint.
	let { label, value, hint, delta, trend = 'flat', class: className }: Props = $props();
	const trendClass = { up: 'text-success', down: 'text-danger', flat: 'text-muted' };
</script>

<div class={cn('rounded-2xl border border-border bg-surface p-4 sm:p-5', className)}>
	<p class="text-sm text-muted">{label}</p>
	<p class="mt-1.5 text-2xl font-medium tracking-tight text-fg tabular-nums sm:mt-2 sm:text-3xl">{value}</p>
	{#if delta || hint}
		<p class="mt-1 text-sm">
			{#if delta}<span class={cn('font-medium', trendClass[trend])}>{delta}</span>{/if}
			{#if hint}<span class="text-muted">{hint}</span>{/if}
		</p>
	{/if}
</div>
