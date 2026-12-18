<script lang="ts">
	import { page } from '$app/state';
	import { Icon } from '#lib/ui/index.ts';

	// Works without JS (POST /theme → cookie → redirect back). The marketing layout's inline
	// script intercepts the submit and flips the theme in place when JS is available.
	// `row` = a full-width item for the phone menu; default = the header's icon button.
	let { row = false, class: className }: { row?: boolean; class?: string } = $props();
</script>

<form method="POST" action="/theme" data-theme-switch class={className}>
	<input type="hidden" name="redirect" value={page.url.pathname} />
	{#if row}
		<button type="submit" class="flex w-full items-center gap-3 py-3.5 text-left text-base text-muted hover:text-fg">
			<Icon name="sun" class="hidden size-[18px] dark:block" />
			<Icon name="moon" class="size-[18px] dark:hidden" />
			<span class="hidden dark:inline">Light theme</span><span class="dark:hidden">Dark theme</span>
		</button>
	{:else}
		<button
			type="submit"
			class="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
			aria-label="Toggle light and dark theme"
			title="Toggle theme"
		>
			<Icon name="sun" class="hidden size-[18px] dark:block" />
			<Icon name="moon" class="size-[18px] dark:hidden" />
		</button>
	{/if}
</form>
