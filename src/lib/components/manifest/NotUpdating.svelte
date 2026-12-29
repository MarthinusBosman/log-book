<script lang="ts">
	import { live } from './live.svelte.ts';
	import { clockTime } from './manifest.ts';

	let { timezone }: { timezone: string } = $props();
</script>

<!-- Shown on pages that `poll()` while the server can't be reached. -->
<div role="status">
	{#if live.lostAt != null}
		<p class="mt-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning" data-testid="not-updating">
			No connection since {clockTime(live.lostAt, timezone)}. This page may be out of date.
		</p>
	{/if}
</div>
