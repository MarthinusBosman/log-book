<script lang="ts">
	/** Staff tandem detail (drawer on /app/tandems and full page /app/tandems/[id]). */
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Badge, Button, ConfirmAction, Icon, Input, Select, canShareLinks, cn, shareOrCopy, toast } from '#lib/ui/index.ts';
	import { SLOT_EXTRA_LABELS, formatMoney, paymentMethodLabel, type SlotExtra } from '#lib/domain/constants.ts';
	import { fmtDateTime, relativeTime } from '#lib/components/jumper/format.ts';
	import JIcon from '#lib/components/jumper/JIcon.svelte';
	import type { PassengerDetail } from '#lib/server/tandems/detail.ts';
	import PassengerFields from './PassengerFields.svelte';
	import { toastEnhance } from './enhance.ts';
	import { priceToInput } from '#lib/components/staffadmin/money.ts';
	import {
		MANUAL_METHODS,
		REFUND_METHODS,
		PAYMENT_LABELS,
		PAYMENT_TONES,
		STAGE_LABELS,
		STAGE_ORDER,
		STAGE_TONES,
		ageOn,
		fmtDay,
		isUnpriced,
		limitWarnings,
		tandemStage,
		type TandemLimits
	} from './model.ts';

	type Props = {
		detail: PassengerDetail;
		dz: { slug: string; currency: string };
		offer: { extras: { code: SlotExtra; priceMinor: number }[] };
		limits: TandemLimits;
		/** Heading level of the passenger's name: 1 on the full page, 2 inside the drawer (under its title). */
		level?: 1 | 2;
	};
	let { detail, dz, offer, limits, level = 2 }: Props = $props();
	const hName = $derived(`h${level}`);
	const hSection = $derived(`h${level + 1}`);
	const hSub = $derived(`h${level + 2}`);

	const p = $derived(detail.passenger);
	const action = (name: string) => `/app/tandems/${p.id}?/${name}`;
	const stage = $derived(tandemStage(p));
	const noPrice = $derived(isUnpriced(p) && p.status !== 'cancelled');
	const minor = $derived(!!p.dob && !!p.jumpDate && ageOn(p.dob, p.jumpDate) < 18);
	const warnings = $derived(limitWarnings(p, limits));
	const money = (m: number) => formatMoney(m, p.currency);
	const pax = $derived(detail.group.find((g) => !g.staffRole));
	const ti = $derived(detail.group.find((g) => g.staffRole === 'tandem_instructor'));
	const video = $derived(detail.group.find((g) => g.staffRole === 'videographer'));
	const regLink = $derived(`${page.url.origin}/dz/${dz.slug}/book/${p.confirmationNumber}`);
	// Mirrors confirmationRecipient(p, { guardian: true }) on the server.
	const mailTo = $derived(p.email || p.guardianEmail || null);
	let editing = $state(false);
	let refundOpen = $state(false);
	/** What the refund form suggests: the overpaid amount, or everything paid on a cancelled booking. */
	const refundPrefill = $derived(detail.overpaidMinor > 0 ? detail.overpaidMinor : p.status === 'cancelled' ? p.amountPaidMinor : 0);
	const refundLine = (r: PassengerDetail['refunds'][number]) =>
		[
			' refunded',
			r.method === 'online' ? `Online (${paymentMethodLabel(r.provider)})` : paymentMethodLabel(r.provider),
			fmtDateTime(r.at, page.data.timezone ?? undefined),
			r.byName,
			r.reason
		]
			.filter(Boolean)
			.join(' · ');
	function openRefund(e: MouseEvent) {
		e.preventDefault();
		refundOpen = true;
		requestAnimationFrame(() => document.getElementById(`refund-amount-${p.id}`)?.focus());
	}
	let busy = $state<string | null>(null);

	const tracked = (name: string, opts: Parameters<typeof toastEnhance>[0] = {}) =>
		toastEnhance({ ...opts, pending: (on) => (busy = on ? name : null) });

	// Phones get the share sheet (WhatsApp, SMS) to send the customer their link; decided after hydration.
	let canShare = $state(false);
	$effect(() => {
		canShare = canShareLinks();
	});
	async function copyLink() {
		// Without a share sheet (desktops) shareOrCopy just copies.
		const r = await shareOrCopy(
			{ url: regLink, title: `Tandem booking ${p.confirmationNumber}`, text: `${p.name}, here is your tandem booking. Please check your details and sign your indemnity:` },
			'Copy the registration link'
		);
		if (r === 'copied') toast.success('Registration link copied');
	}
	const stageIndex = $derived(STAGE_ORDER.indexOf(stage));
	const staffOptions = (list: { id: string; name: string }[], none?: string) => [
		...(none ? [{ value: '', label: none }] : []),
		...list.map((u) => ({ value: u.id, label: u.name }))
	];
</script>

<div class="flex flex-col gap-5" data-testid="tandem-detail">
	<!-- header -->
	<div class="flex items-start gap-3">
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2">
				<Badge tone={STAGE_TONES[stage]} dot>{STAGE_LABELS[stage]}</Badge>
				{#if noPrice}<Badge tone="warning">No price</Badge>{:else}<Badge tone={PAYMENT_TONES[p.paymentStatus]}>{PAYMENT_LABELS[p.paymentStatus]}</Badge>{/if}
				{#if p.onlineBooking}<Badge tone="neutral">Online</Badge>{/if}
				{#if minor}<Badge tone="warning">Under 18</Badge>{/if}
			</div>
			<svelte:element this={hName} class="mt-2 truncate text-xl font-semibold tracking-tight">{p.name}</svelte:element>
			<p class="mt-0.5 text-sm text-muted">
				{p.jumpDate ? fmtDay(p.jumpDate, { weekday: 'long', day: 'numeric', month: 'long' }) : 'No date'}{p.bookingTime ? ` · ${p.bookingTime}` : ''}
			</p>
		</div>
		<div class="text-right">
			<p class="text-[11px] font-medium tracking-wider text-subtle uppercase">Confirmation</p>
			<p class="font-mono text-sm font-semibold tracking-wider text-primary" data-testid="confirmation-number">{p.confirmationNumber}</p>
		</div>
	</div>

	<!-- journey -->
	{#if stage !== 'cancelled'}
		<ol class="grid grid-cols-5 gap-1" aria-label="Booking progress">
			{#each STAGE_ORDER as s, i (s)}
				<li class="flex flex-col gap-1.5">
					<span class={cn('h-1.5 rounded-full', i <= stageIndex ? 'bg-primary' : 'bg-surface-2')}></span>
					<span class={cn('text-[10px] leading-tight sm:text-[11px]', i <= stageIndex ? 'text-fg' : 'text-subtle')}>{STAGE_LABELS[s]}</span>
				</li>
			{/each}
		</ol>
	{/if}

	{#if warnings.length}
		<div class="flex gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-warning" role="status">
			<Icon name="shield" class="mt-0.5 size-4" />
			<div>{#each warnings as w (w)}<p>{w}</p>{/each}</div>
		</div>
	{/if}

	<!-- quick actions -->
	<div class="flex flex-wrap gap-2">
		<Button size="sm" variant="secondary" href="/app/tandems/{p.id}/pdf" target="_blank" rel="noopener">
			<Icon name="waiver" class="size-4" /> PDF
		</Button>
		<form method="POST" action={action('resend')} use:enhance={tracked('resend')}>
			<Button size="sm" variant="secondary" type="submit" loading={busy === 'resend'} disabled={!mailTo} title={mailTo ? `Email the confirmation to ${mailTo}` : undefined}>
				<Icon name="arrowRight" class="size-4" /> {p.email || !mailTo ? 'Resend confirmation' : 'Email guardian'}
			</Button>
		</form>
		<Button size="sm" variant="ghost" onclick={copyLink} data-testid="reg-link">
			<Icon name="globe" class="size-4" />
			{canShare ? 'Share link' : 'Copy link'}
		</Button>
		{#if !mailTo}
			<p class="w-full text-xs text-muted" data-testid="no-email-hint">No email on file: {canShare ? 'share' : 'copy'} the link and send it by WhatsApp or SMS.</p>
		{/if}
	</div>

	<!-- manifest -->
	<section class="rounded-2xl border border-border bg-surface-2/40 p-4">
		<svelte:element this={hSection} class="flex items-center gap-2 text-sm font-semibold"><Icon name="plane" class="size-4 text-primary" /> Manifest</svelte:element>
		{#if pax}
			<p class="mt-2 text-sm">
				On <span class="font-semibold">Load {pax.loadNumber}</span>
				<span class="text-muted">· {fmtDay(pax.day)} · {pax.loadStatus}</span>
			</p>
			<div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
				<form method="POST" action={action('staff')} use:enhance={tracked('ti')} class="flex items-end gap-2">
					<input type="hidden" name="role" value="tandem_instructor" />
					<Select label="Tandem instructor" name="userId" value={ti?.userId ?? ''} options={staffOptions(detail.instructors)} class="flex-1" />
					<Button size="icon" variant="secondary" type="submit" loading={busy === 'ti'} aria-label="Change TI"><Icon name="check" class="size-4" /></Button>
				</form>
				<form method="POST" action={action('staff')} use:enhance={tracked('video')} class="flex items-end gap-2">
					<input type="hidden" name="role" value="videographer" />
					<Select label="Videographer" name="userId" value={video?.userId ?? ''} options={staffOptions(detail.videographers, 'No outside video')} class="flex-1" />
					<Button size="icon" variant="secondary" type="submit" loading={busy === 'video'} aria-label="Change videographer"
						><Icon name="check" class="size-4" /></Button
					>
				</form>
			</div>
			<form method="POST" action={action('unmanifest')} use:enhance={tracked('unmanifest')} class="mt-3">
				<Button size="sm" variant="ghost" type="submit" loading={busy === 'unmanifest'} class="text-danger">Remove from load</Button>
			</form>
		{:else if p.status === 'cancelled' || p.status === 'completed'}
			<p class="mt-2 text-sm text-muted">Not on a load.</p>
		{:else if detail.loads.length === 0}
			<p class="mt-2 text-sm text-muted">No open loads on {fmtDay(detail.loadsDay)}. Create loads in Manifest first.</p>
			<Button size="sm" variant="secondary" href="/app/manifest" class="mt-3">Open manifest</Button>
		{:else}
			<form method="POST" action={action('manifest')} use:enhance={tracked('manifest')} class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
				<Select
					label="Load ({fmtDay(detail.loadsDay)})"
					name="loadId"
					class="sm:col-span-2"
					options={detail.loads.map((l) => ({
						value: l.id,
						label: `Load ${l.loadNumber} · ${l.aircraftName ?? 'Aircraft'} · ${l.free}/${l.capacity} free`,
						disabled: l.free < 2
					}))}
				/>
				<Select label="Tandem instructor" name="instructorUserId" placeholder="Choose TI" value="" options={staffOptions(detail.instructors)} required />
				<Select label="Videographer" name="videographerUserId" value="" options={staffOptions(detail.videographers, 'No outside video')} />
				<Button type="submit" loading={busy === 'manifest'} class="sm:col-span-2"><Icon name="plus" class="size-4" /> Add tandem group to load</Button>
			</form>
		{/if}
	</section>

	<!-- payment -->
	<section class="rounded-2xl border border-border p-4">
		<svelte:element this={hSection} class="flex items-center gap-2 text-sm font-semibold"><Icon name="wallet" class="size-4 text-primary" /> Payment</svelte:element>
		<dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
			<dt class="text-muted">Tandem skydive</dt>
			<dd class="text-right tabular-nums">{noPrice ? 'No price' : money(p.totalMinor)}</dd>
			{#each p.extras as e (e)}
				<dt class="pl-3 text-xs text-subtle">incl. {SLOT_EXTRA_LABELS[e]}</dt>
				<dd></dd>
			{/each}
			<dt class="text-muted">Deposit paid</dt>
			<dd class="text-right tabular-nums">{money(p.depositMinor)}</dd>
			<dt class="text-muted">Amount paid</dt>
			<dd class="text-right tabular-nums">{money(p.amountPaidMinor)}{p.paymentMethod ? ` · ${paymentMethodLabel(p.paymentMethod)}` : ''}</dd>
			<dt class="font-semibold">Outstanding</dt>
			<dd class={cn('text-right font-semibold tabular-nums', detail.outstandingMinor > 0 || noPrice ? 'text-warning' : 'text-success')}>
				{noPrice ? '—' : money(detail.outstandingMinor)}
			</dd>
			{#if detail.refundedMinor > 0}
				<dt class="text-muted">Refunded</dt>
				<dd class="text-right tabular-nums" data-testid="refunded-total">{money(detail.refundedMinor)}</dd>
			{/if}
			{#if detail.overpaidMinor > 0}
				<dt class="font-semibold text-warning">Overpaid</dt>
				<dd class="text-right font-semibold tabular-nums text-warning">{money(detail.overpaidMinor)}</dd>
			{/if}
		</dl>
		{#if noPrice}
			<div role="status" data-testid="no-price" class="mt-3 flex gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
				<JIcon name="alert" class="mt-0.5 size-4 shrink-0 text-warning" />
				<div class="min-w-0 flex-1">
					<p class="font-medium">No price on this booking</p>
					{#if detail.currentPriceMinor}
						<p class="mt-0.5 text-muted">It was booked before the tandem price was set. Add today's price so the balance shows what to collect.</p>
						<form method="POST" action={action('price')} use:enhance={tracked('price')} class="mt-2">
							<Button type="submit" size="sm" variant="secondary" loading={busy === 'price'}>Use current price · {money(detail.currentPriceMinor)}</Button>
						</form>
					{:else}
						<p class="mt-0.5 text-muted">
							Your price list has no Tandem jump price yet{page.data.caps?.includes('pricing.manage') ? '' : ': ask an owner to set one'}. Collect the price at the
							dropzone and record it below.
						</p>
						{#if page.data.caps?.includes('pricing.manage')}
							<Button size="sm" variant="secondary" href="/app/pricelist" class="mt-2"><Icon name="tag" class="size-4" /> Set prices</Button>
						{/if}
					{/if}
				</div>
			</div>
		{/if}
		{#if detail.pendingCheckout}
			{@const c = detail.pendingCheckout}
			<div role="status" data-testid="pending-checkout" class="mt-3 flex gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
				<JIcon name="alert" class="mt-0.5 size-4 shrink-0 text-warning" />
				<div class="min-w-0">
					<p class="font-medium">Online payment not confirmed yet</p>
					<p class="mt-0.5 text-muted">
						{c.deposit ? 'Deposit' : 'Payment'} of {money(c.amountMinor)}{c.people > 1 ? ` (part of ${money(c.totalMinor)} for ${c.people} people)` : ''} started on
						{c.provider}
						{relativeTime(c.startedAt, undefined, page.data.timezone ?? undefined)}. If the customer pays here instead, ask them to close that checkout first.
					</p>
				</div>
			</div>
		{/if}
		{#if detail.overpaidMinor > 0}
			<div role="status" data-testid="overpaid" class="mt-3 flex gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
				<JIcon name="alert" class="mt-0.5 size-4 shrink-0 text-warning" />
				<div class="min-w-0">
					<p class="font-medium">Paid {money(detail.overpaidMinor)} too much</p>
					<p class="mt-0.5 text-muted">
						This booking took more than its {money(p.totalMinor)} total (for example an online payment that landed after the desk took the balance). Refund the
						difference to the customer, then record it here.
					</p>
					<Button size="sm" variant="secondary" class="mt-2" href="#refund-amount-{p.id}" onclick={openRefund} data-testid="overpaid-refund">Refund {money(detail.overpaidMinor)}</Button>
				</div>
			</div>
		{:else if p.status !== 'cancelled' && p.totalMinor > 0 && detail.outstandingMinor <= 0}
			<p data-testid="paid-in-full" class="mt-4 text-sm text-muted">Paid in full: nothing left to collect.</p>
		{:else if p.status !== 'cancelled'}
			<form method="POST" action={action('pay')} use:enhance={tracked('pay', { reset: true })} class="mt-4 grid grid-cols-2 gap-3">
				<Input
					label="Amount received"
					name="amount"
					inputmode="decimal"
					required
					value={detail.outstandingMinor > 0 ? priceToInput(detail.outstandingMinor) : ''}
					data-testid="pay-amount"
				/>
				<Select label="Method" name="method" value="card" options={MANUAL_METHODS} />
				<label class="col-span-2 flex items-center gap-2 text-sm text-muted">
					<input type="checkbox" name="isDeposit" class="size-4 shrink-0 accent-[var(--dz-primary)]" /> This is a deposit
				</label>
				<Button type="submit" variant="secondary" loading={busy === 'pay'} class="col-span-2">Mark payment</Button>
			</form>
		{/if}
		{#if p.amountPaidMinor > 0}
			<details class="group mt-4 rounded-xl border border-border" bind:open={refundOpen} data-testid="refund">
				<summary class="flex cursor-pointer list-none items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
					{refundPrefill ? `Refund ${money(refundPrefill)}` : 'Record refund'}
					<Icon name="chevronsUpDown" class="size-4 text-muted" />
				</summary>
				{#key `${p.id}:${refundPrefill}:${p.amountPaidMinor}`}
					<form
						method="POST"
						action={action('refund')}
						use:enhance={tracked('refund', { onSuccess: () => (refundOpen = false) })}
						class="grid grid-cols-2 gap-3 border-t border-border p-3"
					>
						<p class="col-span-2 text-xs text-muted">
							Pay the money back first (cash, card machine, EFT, or in your payment provider's dashboard), then record it here. Up to {money(p.amountPaidMinor)} paid on this booking.
						</p>
						<Input
							id="refund-amount-{p.id}"
							label="Amount refunded"
							name="amount"
							inputmode="decimal"
							required
							value={refundPrefill ? priceToInput(refundPrefill) : ''}
							defaultValue={refundPrefill ? priceToInput(refundPrefill) : ''}
							data-testid="refund-amount"
						/>
						<Select label="Paid back by" name="method" value="cash" options={REFUND_METHODS} />
						<Input
							label="Reason"
							name="reason"
							class="col-span-2"
							maxlength={300}
							value={detail.overpaidMinor > 0 ? 'Overpaid' : p.status === 'cancelled' ? 'Booking cancelled' : ''}
							defaultValue={detail.overpaidMinor > 0 ? 'Overpaid' : p.status === 'cancelled' ? 'Booking cancelled' : ''}
						/>
						<Button type="submit" variant="secondary" loading={busy === 'refund'} class="col-span-2">Record refund</Button>
					</form>
				{/key}
			</details>
		{/if}
		{#if detail.refunds.length}
			<ul class="mt-3 grid gap-1.5 text-xs text-muted" aria-label="Refunds" data-testid="refund-list">
				{#each detail.refunds as r (r.id)}
					<li><span class="font-medium text-fg tabular-nums">{money(r.amountMinor)}</span>{refundLine(r)}</li>
				{/each}
			</ul>
		{/if}
	</section>

	<!-- indemnity -->
	<section class="rounded-2xl border border-border p-4">
		<svelte:element this={hSection} class="flex items-center gap-2 text-sm font-semibold"><Icon name="waiver" class="size-4 text-primary" /> Indemnity</svelte:element>
		{#if detail.signature}
			<p class="mt-2 text-sm">
				Signed by <span class="font-medium">{detail.signature.signerName}</span>
				{#if detail.signature.guardianName}and guardian <span class="font-medium">{detail.signature.guardianName}</span>{/if}
				<span class="text-muted">· {new Date(detail.signature.signedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: page.data.timezone ?? undefined })}</span>
			</p>
		{:else}
			<p class="mt-2 text-sm text-muted">Not signed yet. Share the registration link so the passenger can sign on their phone, or hand them a tablet.</p>
			<div class="mt-2 flex gap-2">
				<Button size="sm" variant="secondary" href="{regLink}#indemnity" target="_blank" rel="noopener">Open signing page</Button>
			</div>
		{/if}
	</section>

	<!-- people -->
	<section class="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
		{#snippet item(label: string, value: string | number | null | undefined)}
			{#if value !== null && value !== undefined && value !== ''}
				<div>
					<dt class="text-[11px] font-medium tracking-wider text-subtle uppercase">{label}</dt>
					<dd class="mt-0.5 break-words">{value}</dd>
				</div>
			{/if}
		{/snippet}
		<div class="grid content-start gap-2 rounded-2xl border border-border p-4">
			<svelte:element this={hSub} class="text-xs font-semibold tracking-wider text-muted uppercase">Passenger</svelte:element>
			<dl class="grid gap-2">
			{@render item('Email', p.email)}
			{@render item('Phone', p.phone)}
			{@render item('ID / Passport', p.idNumber)}
			{@render item('Date of birth', p.dob ? `${p.dob}${minor ? ' (under 18)' : ''}` : null)}
			{@render item('Weight / height', [p.weightKg && `${p.weightKg} kg`, p.heightCm && `${p.heightCm} cm`].filter(Boolean).join(' · '))}
			{@render item('Nationality', p.nationality)}
			{@render item('Address', [p.addressLine1, p.city, p.country].filter(Boolean).join(', '))}
			{@render item('Heard about us', p.heardFrom)}
			{@render item('Note', p.note)}
			</dl>
		</div>
		<div class="grid content-start gap-2 rounded-2xl border border-border p-4">
			<svelte:element this={hSub} class="text-xs font-semibold tracking-wider text-muted uppercase">Emergency contact</svelte:element>
			<dl class="grid gap-2">
			{@render item('Name', p.emergencyName ?? '—')}
			{@render item('Phone', p.emergencyPhone)}
			{@render item('Email', p.emergencyEmail)}
			</dl>
			{#if minor || p.guardianName}
				<svelte:element this={hSub} class="mt-2 text-xs font-semibold tracking-wider text-warning uppercase">Guardian</svelte:element>
				<dl class="grid gap-2">
				{@render item('Name', p.guardianName ?? 'Missing')}
				{@render item('Email', p.guardianEmail)}
				{@render item('ID / Passport', p.guardianIdNumber)}
				</dl>
			{/if}
		</div>
	</section>

	<!-- edit -->
	<section class="rounded-2xl border border-border">
		<button
			type="button"
			class="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold"
			aria-expanded={editing}
			onclick={() => (editing = !editing)}
		>
			Edit details
			<Icon name="chevronsUpDown" class="size-4 text-muted" />
		</button>
		{#if editing}
			<form method="POST" action={action('update')} use:enhance={tracked('update', { onSuccess: () => (editing = false) })} class="border-t border-border p-4">
				<PassengerFields values={p} {offer} currency={dz.currency} {limits} />
				<Button type="submit" loading={busy === 'update'} class="mt-4 w-full">Save changes</Button>
			</form>
		{/if}
	</section>

	<!-- status -->
	<section class="flex flex-wrap gap-2 border-t border-border pt-4">
		{#if p.status !== 'completed' && p.status !== 'cancelled'}
			<form method="POST" action={action('complete')} use:enhance={tracked('complete')}>
				<Button size="sm" variant="secondary" type="submit" loading={busy === 'complete'}><Icon name="check" class="size-4" /> Mark as jumped</Button>
			</form>
		{/if}
		{#if p.status === 'cancelled' || p.status === 'completed'}
			<form method="POST" action={action('reset')} use:enhance={tracked('reset')}>
				<Button size="sm" variant="secondary" type="submit" loading={busy === 'reset'}>Reset tandem</Button>
			</form>
		{/if}
		{#if p.status !== 'cancelled' && p.status !== 'completed' && !p.manifested}
			<ConfirmAction class="open:basis-full" triggerClass="mr-auto" question="Cancel {p.name}’s booking? You can reset the tandem later if they still jump." testid="cancel-booking">
				{#snippet trigger()}Cancel booking{/snippet}
				<form method="POST" action={action('cancel')} use:enhance={tracked('cancel')}>
					<Button size="sm" variant="danger" type="submit" loading={busy === 'cancel'}>Cancel booking</Button>
				</form>
			</ConfirmAction>
		{/if}
	</section>
</div>
