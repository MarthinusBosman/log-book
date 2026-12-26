<script lang="ts">
	import { enhance } from '#lib/ui/enhance.ts';
	import { untrack } from 'svelte';
	import { Button, Dialog, Input, Select } from '#lib/ui/index.ts';
	import { SLOT_STAFF_ROLE_LABELS, formatMoney, paymentMethodLabel, type JumpType, type SlotExtra } from '#lib/domain/constants.ts';
	import { act } from './forms.ts';
	import { page } from '$app/state';
	import { formAction, removeSlotConfirm } from './manifest.ts';
	import JumpFields from './JumpFields.svelte';
	import type { SlotVM } from './types.ts';

	type Props = {
		slot: SlotVM | null;
		currency: string;
		otherLoads: { id: string; loadNumber: number; free: number }[];
		canPay: boolean;
		editable: boolean;
	};
	let { slot = $bindable(null), currency, otherLoads, canPay, editable }: Props = $props();

	// Start from the slot passed in (a `?slot=` URL opens the editor on the server render too:
	// `$effect` doesn't run during SSR).
	const initial = () => untrack(() => slot);
	let open = $state(!!initial());
	let jumpType = $state<JumpType>(initial()?.jumpType ?? 'belly');
	let extras = $state<SlotExtra[]>([...(initial()?.extras ?? [])]);
	let colour = $state(initial()?.colour ?? '');
	const savedBase = (s: SlotVM | null) => (s?.baseOverrideMinor != null ? s.baseOverrideMinor / 100 : '');
	let baseOverride = $state<string | number | null>(savedBase(initial()));
	let staffRole = $state(initial()?.staffRole ?? '');
	let provider = $state('cash');
	let busy = $state(false);
	const uid = $props.id();
	const updateFormId = `slot-update-${uid}`;

	const minor = (v: string | number | null | undefined) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));
	const sameExtras = (a: readonly string[], b: readonly string[]) => [...a].sort().join() === [...b].sort().join();
	/** Price fields edited but not saved: "Mark paid" alone would charge the old price and drop them. */
	const priceDirty = $derived(
		!!slot && editable && !slot.paid && (jumpType !== slot.jumpType || !sameExtras(extras, slot.extras) || minor(baseOverride) !== (slot.baseOverrideMinor ?? null) || staffRole !== (slot.staffRole ?? ''))
	);

	// Re-initialise only when a different slot is opened: the page hands in a fresh object
	// for the same slot after every reload, which must not reset what is being edited.
	$effect(() => {
		void slot?.id;
		untrack(() => {
			const s = slot;
			open = !!s;
			if (s) {
				jumpType = s.jumpType;
				extras = [...s.extras];
				colour = s.colour ?? '';
				baseOverride = savedBase(s);
				staffRole = s.staffRole ?? '';
				provider = 'cash';
			}
		});
	});
	// Clear the slot too, not only `open`: the page reloads after a save and hands the same slot
	// back, which re-runs the effect above and would reopen the editor before the dialog's
	// (late) close event got round to clearing it.
	const close = () => {
		open = false;
		slot = null;
	};
	const COLOURS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];
</script>

<Dialog bind:open title={slot ? slot.displayName : ''} description="Update slot details" variant="right" onclose={() => (slot = null)}>
	{#if slot}
		{@const s = slot}
		<div class="flex flex-col gap-6" data-testid="slot-editor">
			<section>
				<h3 class="text-sm font-semibold">Price</h3>
				<ul class="mt-2 space-y-1 rounded-xl border border-border bg-surface-2/50 p-3 text-sm">
					{#each s.priceBreakdown as l (l.code + l.label)}
						<li class="flex justify-between text-muted"><span>{l.label}</span><span class="tabular-nums">{formatMoney(l.amountMinor, currency)}</span></li>
					{:else}
						<li class="text-muted">No charge</li>
					{/each}
					<li class="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
						<span>Total</span><span class="tabular-nums">{formatMoney(s.totalMinor, currency)}</span>
					</li>
					<li class="text-xs text-subtle">
						{s.paid ? `Paid${s.paidVia ? ` via ${paymentMethodLabel(s.paidVia)}` : ''}` : s.held ? 'Reserved in wallet — charged when the load completes' : 'Unpaid'}
					</li>
				</ul>
				{#if canPay && !s.paid && s.totalMinor > 0 && priceDirty && staffRole}
					<!-- Working as staff jumps free: nothing to mark paid once saved. -->
					<p class="mt-2 text-xs text-muted" data-testid="slot-pay-note">Working as staff: no charge once you save the slot.</p>
				{:else if canPay && !s.paid && s.totalMinor > 0}
					<form method="POST" action={formAction(page.url, 'markPaid')} class="mt-2 flex gap-2" use:enhance={act({ success: 'Slot marked as paid', onSuccess: close })}>
						<input type="hidden" name="slotId" value={s.id} />
						<!-- With unsaved price edits both controls join the slot form: one tap saves, then marks the NEW total paid. -->
						<Select name="provider" bind:value={provider} form={priceDirty ? updateFormId : undefined} aria-label="Payment method" class="flex-1" options={[{ value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'eft', label: 'EFT' }, { value: 'manual', label: 'Other' }]} />
						{#if priceDirty}
							<Button type="submit" variant="secondary" class="h-11" form={updateFormId} name="andPay" value="1" aria-describedby="slot-pay-note">Save & mark paid</Button>
						{:else}
							<Button type="submit" variant="secondary" class="h-11">Mark paid</Button>
						{/if}
					</form>
					{#if priceDirty}
						<p id="slot-pay-note" class="mt-1.5 text-xs text-muted" data-testid="slot-pay-note">You changed the price below: this saves the slot first, then marks the new total paid.</p>
					{/if}
				{/if}
			</section>

			{#if editable}
				<form
					id={updateFormId}
					method="POST"
					action={formAction(page.url, 'updateSlot')}
					class="flex flex-col gap-4"
					use:enhance={act({ success: (d) => (d.paid ? 'Slot saved and marked as paid' : 'Slot updated'), onSuccess: close, pending: (b) => (busy = b) })}
				>
					<input type="hidden" name="slotId" value={s.id} />
					{#if s.paid}
						<p class="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">This slot is paid — jump type, extras and price are locked.</p>
					{:else}
						<JumpFields idPrefix="ed" bind:jumpType bind:extras staffRole={staffRole || null} noTandem={s.jumpType !== 'tandem'} {baseOverride} depositMinor={s.depositMinor} {currency} />
						<Input label="Custom base price ({currency})" name="baseOverride" type="number" min="0" step="0.01" bind:value={baseOverride} hint="Leave empty for the price list. Replaces the base only." />
					{/if}
					<div class="grid grid-cols-2 gap-3">
						<Input label="Weight (kg)" name="weightKg" type="number" min="0" step="1" value={s.weightKg} />
						<Select
							label="Working as"
							name="staffRole"
							bind:value={staffRole}
							options={[{ value: '', label: 'Jumper' }, ...Object.entries(SLOT_STAFF_ROLE_LABELS).map(([v, l]) => ({ value: v, label: l }))]}
						/>
					</div>
					{#if !s.userId}<Input label="Name" name="displayName" value={s.displayName} />{/if}
					<label class="flex items-center gap-2.5 text-sm">
						<input type="hidden" name="lmSent" value="1" />
						<input type="checkbox" name="isLoadMaster" checked={s.isLoadMaster} class="size-4 shrink-0 accent-[var(--dz-primary)]" /> Load master (LM) for this load
					</label>
					<fieldset>
						<legend class="mb-1.5 text-sm font-medium">Colour</legend>
						<input type="hidden" name="colour" value={colour} />
						<div class="flex flex-wrap items-center gap-1.5">
							<button type="button" class="h-7 rounded-full border border-border px-2.5 text-xs text-muted hover:text-fg {colour === '' ? 'ring-2 ring-primary' : ''}" onclick={() => (colour = '')}>None</button>
							{#each COLOURS as c (c)}
								<button type="button" aria-label="Colour {c}" class="size-7 rounded-full {colour === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-elevated' : ''}" style="background:{c}" onclick={() => (colour = c)}></button>
							{/each}
						</div>
					</fieldset>
					<div class="flex flex-col gap-1.5">
						<label for="slot-note" class="text-sm font-medium">Note</label>
						<textarea id="slot-note" name="note" rows="2" class="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/15">{s.note ?? ''}</textarea>
					</div>
					<Button type="submit" loading={busy}>Save slot</Button>
				</form>

				<section class="flex flex-col gap-3 border-t border-border pt-5">
					<h3 class="text-sm font-semibold">Move or remove</h3>
					{#if otherLoads.length}
						<form method="POST" action={formAction(page.url, 'moveSlot')} class="flex flex-wrap items-end gap-2" use:enhance={act({ success: (d) => `Moved to load ${d.toLoadNumber}`, onSuccess: close })}>
							<input type="hidden" name="slotId" value={s.id} />
							<Select label="Move to load" name="toLoadId" class="min-w-40 flex-1" options={otherLoads.map((l) => ({ value: l.id, label: `Load ${l.loadNumber} · ${l.free} free`, disabled: l.free === 0 }))} />
							{#if s.groupId}<label class="flex h-11 items-center gap-2 text-sm"><input type="checkbox" name="withGroup" checked class="size-4 shrink-0 accent-[var(--dz-primary)]" /> whole group</label>{/if}
							<Button type="submit" variant="secondary" class="h-11">Move</Button>
						</form>
					{/if}
					<form
						method="POST"
						action={formAction(page.url, 'removeSlot')}
						class="flex flex-wrap items-center gap-3"
						use:enhance={act({ confirm: () => removeSlotConfirm(s.displayName), success: 'Removed from load', onSuccess: close })}
					>
						<input type="hidden" name="slotId" value={s.id} />
						{#if s.groupId}<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="withGroup" checked={!!s.tandemPassengerId} class="size-4 shrink-0 accent-[var(--dz-primary)]" /> Remove whole group</label>{/if}
						<Button type="submit" variant="danger" class="ml-auto" data-testid="remove-slot">Remove from load</Button>
					</form>
				</section>
			{/if}
		</div>
	{/if}
</Dialog>
