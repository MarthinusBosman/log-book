<script lang="ts">
	import { JUMP_TYPE_LABELS, formatMoney } from '#lib/domain/constants.ts';
	import { cn } from '#lib/ui/cn.ts';
	import type { SlotVM } from './types.ts';
	import SlotTags from './SlotTags.svelte';
	import MIcon from './MIcon.svelte';
	import Avatar from '#lib/ui/Avatar.svelte';
	import { groupHue, slotPayState } from './manifest.ts';

	type Props = {
		slot: SlotVM;
		currency: string;
		/** Makes the whole row a link (stretched over the row from the name). */
		href?: string;
		draggable?: boolean;
		showMoney?: boolean;
		ondragstart?: (e: DragEvent, slot: SlotVM) => void;
		ondragend?: () => void;
		class?: string;
	};
	let { slot, currency, href, draggable = false, showMoney = true, ondragstart, ondragend, class: className }: Props = $props();

	const payState = $derived(slotPayState(slot));
	const stripe = $derived(slot.colour ?? (slot.groupId ? `hsl(${groupHue(slot.groupId)} 70% 55%)` : (slot.tiColour ?? 'transparent')));
</script>

<li
	class={cn(
		'group/slot relative flex items-center gap-2 rounded-lg py-1.5 pr-2 pl-3 text-sm transition-colors hover:bg-surface-2/70',
		draggable && 'cursor-grab active:cursor-grabbing',
		className
	)}
	draggable={draggable ? 'true' : undefined}
	ondragstart={(e) => ondragstart?.(e, slot)}
	{ondragend}
	data-testid="slot-row"
	data-slot-id={slot.id}
>
	<span class="absolute inset-y-1.5 left-0.5 w-1 rounded-full" style="background: {stripe}" aria-hidden="true"></span>
	<Avatar name={slot.displayName} src={slot.avatar} size="xs" />
	<span class="min-w-0 flex-1">
		<!-- Badges drop below the name instead of squeezing it to "Han…" on a phone -->
		<span class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
			{#if href}
				<!-- draggable=false: dragging the row (between loads) must move the slot, not the link -->
				<a {href} draggable="false" class="min-w-0 wrap-break-word font-medium text-fg outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-primary" data-testid="slot-link">{slot.displayName}</a>
			{:else}
				<span class="min-w-0 wrap-break-word font-medium text-fg">{slot.displayName}</span>
			{/if}
			<SlotTags staffRole={slot.staffRole} isLoadMaster={slot.isLoadMaster} tandemPassenger={!!slot.tandemPassengerId} extras={slot.extras} colour={slot.tiColour} warning={slot.membershipWarning} gearWarning={slot.gearWarning} />
		</span>
		<span class="block truncate text-xs text-muted">
			{JUMP_TYPE_LABELS[slot.jumpType] ?? slot.jumpType}{#if slot.teamName}<span class="text-subtle">{' · '}{slot.teamName}</span>{/if}{#if slot.weightKg}<span class="text-subtle">{' · '}{Math.round(slot.weightKg)} kg</span>{/if}
		</span>
	</span>
	{#if showMoney}
		<span class="shrink-0 text-right text-xs">
			{#if slot.staffRole && slot.totalMinor === 0}
				<span class="text-subtle">Staff</span>
			{:else if slot.totalMinor <= 0}
				<span class="text-subtle">Free</span>
			{:else}
				<!-- Amount on top, state spelled out below (titles don't show on phones) -->
				<span class={cn('inline-flex items-center gap-1 font-medium tabular-nums', slot.paid ? 'text-success' : slot.held ? 'text-muted' : 'text-warning')}>
					{#if slot.paid}<MIcon name="check" class="size-3.5" />{/if}{formatMoney(slot.totalMinor, currency)}
				</span>
				<span class="block text-[10px] text-subtle" data-testid="slot-pay-state">{payState}</span>
			{/if}
		</span>
	{/if}
</li>
