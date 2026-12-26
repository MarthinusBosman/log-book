<script lang="ts">
	import { enhance } from '#lib/ui/enhance.ts';
	import { tick } from 'svelte';
	import { Button, Icon, Input, Select, cn, toast } from '#lib/ui/index.ts';
	import { radioKeyTarget, radioTabIndex } from '#lib/ui/radio-keys.ts';
	import { formatMoney, type SlotExtra } from '#lib/domain/constants.ts';
	import BookingSteps from '#lib/components/tandems/BookingSteps.svelte';
	import MonthCalendar from '#lib/components/tandems/MonthCalendar.svelte';
	import NoBookingTimes from '#lib/components/tandems/NoBookingTimes.svelte';
	import { telHref } from '#lib/components/jumper/hours.ts';
	import { EXTRA_COPY, addOnsSuffix, ageOn, extraToggleLabel, fmtDay, limitWarnings, toggleExtra as toggleExtras } from '#lib/components/tandems/model.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Jumper = {
		name: string;
		email: string;
		phone: string;
		dob: string;
		weightKg: number | null;
		heightCm: number | null;
		emergencyName: string;
		emergencyPhone: string;
		guardianName: string;
		guardianEmail: string;
		guardianIdNumber: string;
		extras: SlotExtra[];
	};
	const blank = (): Jumper => ({
		name: '',
		email: '',
		phone: '',
		dob: '',
		weightKg: null,
		heightCm: null,
		emergencyName: '',
		emergencyPhone: '',
		guardianName: '',
		guardianEmail: '',
		guardianIdNumber: '',
		extras: []
	});

	const STEPS = ['date', 'details', 'extras'] as const;
	let step = $state(0);
	const initialDate = () => data.initialDate;
	let date = $state<string | null>(initialDate());
	let time = $state<string | null>(null);
	let count = $state(1);
	let jumpers = $state<Jumper[]>([blank()]);
	const firstProvider = () => data.providers[0]?.id ?? 'manual';
	let provider = $state<string>(firstProvider());
	let payWhat = $state<'deposit' | 'full'>('deposit');
	let busy = $state(false);
	let formEl: HTMLFormElement | undefined = $state();
	let top: HTMLDivElement | undefined = $state();
	let heading: HTMLHeadingElement | undefined = $state();


	const available = $derived(Object.fromEntries(Object.entries(data.days).map(([d, s]) => [d, s.reduce((n, x) => n + x.remaining, 0)])));
	const times = $derived(date ? (data.days[date] ?? []) : []);
	// No open times in the whole horizon: show the DZ's contact details instead of an empty calendar.
	const bookable = $derived(Object.keys(data.days).length > 0);
	const slotLeft = $derived(times.find((t) => t.time === time)?.remaining ?? 0);
	// Time picker = one tab stop; arrow keys move + select (radio group pattern).
	const timesEnabled = $derived(times.map((t) => t.remaining > 0));
	const timeTabStop = $derived(radioTabIndex(timesEnabled, times.findIndex((t) => t.time === time)));
	function timeKey(e: KeyboardEvent, from: number) {
		const to = radioKeyTarget(timesEnabled, from, e.key);
		if (to === null) return;
		e.preventDefault();
		pickTime(times[to].time);
		const group = (e.currentTarget as HTMLElement).parentElement;
		(group?.children[to] as HTMLElement | undefined)?.focus();
	}
	// The stepper's cap: the picked time's places, else the most any time on the picked day has
	// (no point offering 5 when every time that day has 4 left), else the DZ's group maximum.
	const dayMax = $derived(times.reduce((n, t) => Math.max(n, t.remaining), 0));
	const maxCount = $derived(Math.min(data.maxJumpers, Math.max(1, (time ? slotLeft : dayMax) || data.maxJumpers)));

	$effect(() => {
		// keep the jumpers array in step with the count
		if (jumpers.length < count) jumpers.push(...Array.from({ length: count - jumpers.length }, blank));
		else if (jumpers.length > count) jumpers.length = count;
	});
	// Never shrink the group behind the customer's back when they pick a time with fewer places
	// than jumpers: keep the count and say so next to the times (Continue is blocked until fixed).
	const tooFew = $derived(!!time && slotLeft > 0 && slotLeft < count);
	const placesLeft = (n: number) => `${n} place${n === 1 ? '' : 's'} left`;
	/** Set by Continue on step 1 when the day or time is still missing; picking a day or time clears it. */
	let pickError = $state<'day' | 'time' | null>(null);
	function pickTime(t: string) {
		time = t;
		pickError = null;
	}

	const money = (m: number) => formatMoney(m, data.dz.currency);
	const extraPrice = (code: SlotExtra) => data.offer.extras.find((e) => e.code === code)?.priceMinor ?? 0;
	const perJumper = $derived(jumpers.map((j) => data.offer.baseMinor + j.extras.reduce((n, e) => n + extraPrice(e), 0)));
	const total = $derived(perJumper.reduce((a, b) => a + b, 0));
	// No tandem price in the DZ's pricelist yet: don't quote R 0,00 (the server only offers pay at the DZ).
	const priced = $derived(data.offer.baseMinor > 0);
	const UNPRICED = 'Price at the dropzone';
	const deposit = $derived(data.offer.depositMinor * count);
	const online = $derived(provider !== 'manual');
	const dueNow = $derived(!online ? 0 : payWhat === 'full' || deposit === 0 ? total : deposit);
	const providerLabel = $derived(data.providers.find((p) => p.id === provider)?.label ?? '');
	const first = (j: Jumper, i: number) => j.name.trim().split(/\s+/)[0] || `Jumper ${i + 1}`;
	const tooYoung = (j: Jumper) => !!j.dob && !!date && ageOn(j.dob, date) < data.minAge;
	const youngMsg = $derived(`Tandem passengers must be at least ${data.minAge} on the jump date`);
	// Over the weight limit blocks the booking: say so once, under the field, as soon as it's typed.
	const overWeight = (j: Jumper) => (j.weightKg ?? 0) > data.limits.maxWeightKg;
	// …and give them the way to: the DZ's own phone / email as links right under the weight row
	// (the field error stays short then; with no contact details it names the DZ instead).
	const contactPhone = $derived(data.dz.contactPhone?.trim() || '');
	const contactEmail = $derived(data.dz.contactEmail?.trim() || '');
	const weightMsg = $derived(
		`The tandem weight limit is ${data.limits.maxWeightKg} kg` + (contactPhone || contactEmail ? '' : ` — please contact ${data.dz.name}`)
	);
	/** Non-blocking notes (close to the weight limit, height outside the range) for the amber box. */
	const softWarnings = (j: Jumper) => limitWarnings(overWeight(j) ? { heightCm: j.heightCm } : j, data.limits);
	// Under the minimum age the booking can't go ahead at all, so don't ask for a guardian.
	const isMinor = (j: Jumper) => !!j.dob && !!date && ageOn(j.dob, date) < 18 && !tooYoung(j);
	const firstName = (j: Jumper) => j.name.trim().split(/\s+/)[0] || null;

	/** Messages shown under each invalid field after Continue / Confirm (keyed by input name). */
	let fieldErrors = $state<Record<string, string>>({});
	const fieldError = (name: string) => fieldErrors[name] ?? null;
	/** Editing a field clears its message; the next Continue checks it again. */
	function clearFieldError(e: Event) {
		const name = (e.target as HTMLInputElement | null)?.name;
		if (name && name in fieldErrors) delete fieldErrors[name];
	}

	function toggleExtra(i: number, code: SlotExtra) {
		const j = jumpers[i];
		j.extras = toggleExtras(j.extras, code);
	}

	async function go(to: number) {
		step = to;
		await tick();
		// The Back/Continue button that was pressed is replaced (or removed) on a step change, which
		// would drop keyboard focus to <body>: move it to the new step's heading so screen readers
		// announce the step and Tab continues from the top of it.
		heading?.focus({ preventScroll: true });
		top?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	/** Native validation for the visible step + a few custom rules. */
	function validStep(): boolean {
		if (step === 0) {
			if (!date || !time) {
				// Say exactly what's missing next to the picker (a toast covered the jumper count on
				// phones and asked for a date that was already picked), then focus where to fix it.
				pickError = date ? 'time' : 'day';
				tick().then(() => {
					const fs = formEl?.querySelector<HTMLFieldSetElement>('fieldset[data-step="0"]');
					const target = fs?.querySelector<HTMLButtonElement>(pickError === 'time' ? '[role=radio][tabindex="0"]' : '[data-date][tabindex="0"]');
					target?.focus({ preventScroll: true });
					target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
				});
				return false;
			}
			if (slotLeft < count) {
				toast.error(`Only ${slotLeft} place${slotLeft === 1 ? '' : 's'} left at ${time}`);
				return false;
			}
			return true;
		}
		const fs = formEl?.querySelector<HTMLFieldSetElement>(`fieldset[data-step="${step}"]`);
		if (!fs) return true;
		for (const el of fs.querySelectorAll<HTMLInputElement>('input[data-dob]')) {
			const age = el.value && date ? ageOn(el.value, date) : 99;
			el.setCustomValidity(age < data.minAge ? youngMsg : '');
		}
		for (const el of fs.querySelectorAll<HTMLInputElement>('input[data-weight]')) {
			const w = Number(el.value);
			el.setCustomValidity(w > data.limits.maxWeightKg ? weightMsg : '');
		}
		// Mark every problem in the step at once (not one native bubble per Continue tap), each
		// under its own field, then focus the first one.
		const bad = [...fs.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].filter((el) => el.name && !el.checkValidity());
		fieldErrors = Object.fromEntries(bad.map((el) => [el.name, el.validationMessage || 'Please check this field']));
		if (!bad.length) return true;
		const firstBad = bad[0];
		const details = firstBad.closest('details');
		if (details) details.open = true;
		tick().then(() => {
			firstBad.focus({ preventScroll: true });
			firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
		});
		return false;
	}
	function next() {
		if (validStep()) go(step + 1);
	}

	const inputCls =
		'h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-[15px] outline-none placeholder:text-subtle hover:border-border-strong focus:border-primary focus:ring-4 focus:ring-primary/15';
</script>

<svelte:head><title>Book a tandem · {data.dz.name}</title></svelte:head>

{#if !bookable}
	<div class="mx-auto max-w-2xl px-4 pt-10 pb-16 sm:px-6">
		<h1 data-testid="step-heading" class="text-2xl font-medium tracking-tight sm:text-3xl">Book a tandem at {data.dz.name}</h1>
		<div class="mt-6 rounded-2xl border border-border bg-surface p-5">
			<NoBookingTimes dz={data.dz} />
		</div>
		<a href="/dz/{data.dz.slug}" class="mt-6 inline-block text-sm font-medium text-primary hover:underline"><span aria-hidden="true">‹</span> {data.dz.name}</a>
	</div>
{:else}
<div bind:this={top} class="mx-auto max-w-5xl px-4 pt-6 pb-28 sm:px-6 lg:pb-12">
	<div class="max-w-2xl">
		<BookingSteps current={STEPS[step]} waiver={data.waiver} />
		<h1 bind:this={heading} tabindex="-1" data-testid="step-heading" class="mt-6 text-2xl font-medium tracking-tight outline-none sm:text-3xl">
			{step === 0 ? 'When would you like to jump?' : step === 1 ? 'Who’s jumping?' : 'Make it yours'}
		</h1>
		<p class="mt-1 text-sm text-muted">
			{step === 0
				? `Pick a day and time at ${data.dz.name}. Plan for about 3–4 hours on site.`
				: step === 1
					? 'We need these details for your safety briefing and the instructor.'
					: 'Add video or extras, then confirm your booking.'}
		</p>
	</div>

	<noscript><p class="mt-4 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">Online booking needs JavaScript. Please enable it, or call us to book.</p></noscript>

	<form
		bind:this={formEl}
		method="POST"
		action="?/book"
		novalidate
		oninput={clearFieldError}
		onchange={clearFieldError}
		use:enhance={({ cancel }) => {
			if (!validStep()) return cancel();
			busy = true;
			return async ({ result, update }) => {
				busy = false;
				if (result.type === 'failure') toast.error(String((result.data as { message?: string })?.message ?? 'Booking failed'));
				// navigate: false — keep `?date=` and the scroll position when a booking is refused
				await update({ reset: false, navigate: false });
			};
		}}
		class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_20rem]"
	>
		<input type="hidden" name="slot" value={date && time ? `${date}|${time}` : ''} />
		<input type="hidden" name="count" value={count} />

		<div class="min-w-0">
			<!-- 1. date + time -->
			<fieldset data-step="0" hidden={step !== 0} class="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,22rem)_1fr]">
				<legend class="sr-only">Date and time</legend>
				<div class="rounded-2xl border border-border bg-surface p-4">
					<MonthCalendar available={available} min={data.today} max={data.horizon} bind:value={date} onselect={() => ((time = null), (pickError = null))} />
				</div>
				<div class="flex flex-col gap-4">
					<div>
						<p class="text-sm font-medium">{date ? fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Choose a day'}</p>
						{#if pickError}
							<p data-testid="pick-error" role="alert" class="mt-1 text-sm text-danger">
								{pickError === 'day' ? 'Pick a day on the calendar first.' : `Pick a time on ${fmtDay(date ?? '')}.`}
							</p>
						{/if}
						{#if date}
							<div class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3" role="radiogroup" aria-label="Time">
								{#each times as t, i (t.time)}
									<button
										type="button"
										role="radio"
										aria-checked={time === t.time}
										disabled={!t.remaining}
										tabindex={i === timeTabStop ? 0 : -1}
										onclick={() => pickTime(t.time)}
										onkeydown={(e) => timeKey(e, i)}
										data-time={t.time}
										class={cn(
											'flex flex-col items-center rounded-xl border px-2 py-2.5 transition-[background-color,border-color,color,box-shadow]',
											time === t.time
												? 'border-primary bg-primary text-primary-fg shadow-glow'
												: t.remaining
													? 'border-border bg-surface hover:border-primary/60'
													: 'border-border bg-surface-2/40 text-subtle line-through'
										)}
									>
										<span class="font-mono text-base font-semibold tabular-nums">{t.time}</span>
										<span
											class={cn(
												'text-[11px]',
												time === t.time ? 'text-primary-fg' : t.remaining && (t.remaining <= 2 || t.remaining < count) ? 'text-warning' : 'text-muted'
											)}
										>
											{t.remaining ? `${t.remaining} left` : 'Full'}
										</span>
									</button>
								{/each}
							</div>
							{#if tooFew}
								<p data-testid="too-few" role="status" class="mt-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
									Only {placesLeft(slotLeft)} at {time} for your group of {count}. Pick another time, or
									<button type="button" class="font-medium underline underline-offset-2 hover:no-underline" onclick={() => (count = slotLeft)}>
										book {slotLeft} {slotLeft === 1 ? 'jumper' : 'jumpers'} at {time}
									</button>.
								</p>
							{/if}
						{:else}
							<p class="mt-2 text-sm text-muted">Days with open places are highlighted.</p>
						{/if}
					</div>
					<div class="rounded-2xl border border-border bg-surface p-4">
						<p class="text-sm font-medium">How many jumpers?</p>
						<div class="mt-3 flex items-center gap-3">
							<Button size="icon" variant="secondary" onclick={() => (count = Math.max(1, count - 1))} disabled={count <= 1} aria-label="Fewer jumpers">−</Button>
							<span class="w-10 text-center text-2xl font-semibold tabular-nums" data-testid="count">{count}</span>
							<Button size="icon" variant="secondary" onclick={() => (count = Math.min(maxCount, count + 1))} disabled={count >= maxCount} aria-label="More jumpers">+</Button>
							<span class="text-sm text-muted" data-testid="count-max">up to {maxCount}{time && slotLeft ? ` at ${time}` : ''}</span>
						</div>
					</div>
				</div>
			</fieldset>

			<!-- 2. passenger details -->
			<fieldset data-step="1" hidden={step !== 1} class="flex flex-col gap-4">
				<legend class="sr-only">Passenger details</legend>
				{#each jumpers as j, i (i)}
					{@const warn = softWarnings(j)}
					<section class="rounded-2xl border border-border bg-surface p-4 sm:p-5">
						<h2 class="flex items-center gap-2 font-semibold">
							<span class="grid size-7 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
							{count > 1 ? (i === 0 ? 'Lead jumper' : `Jumper ${i + 1}`) : 'Your details'}
						</h2>
						<div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
							<Input label="Full name" name="j{i}_name" error={fieldError(`j${i}_name`)} bind:value={j.name} required autocomplete={i === 0 ? 'name' : 'off'} class="sm:col-span-2" />
							<Input label={i === 0 ? 'Email' : 'Email (optional)'} name="j{i}_email" error={fieldError(`j${i}_email`)} type="email" bind:value={j.email} required={i === 0} inputmode="email" autocomplete={i === 0 ? 'email' : 'off'} />
							<Input label={i === 0 ? 'Mobile number' : 'Mobile number (optional)'} name="j{i}_phone" error={fieldError(`j${i}_phone`)} type="tel" bind:value={j.phone} required={i === 0} inputmode="tel" autocomplete={i === 0 ? 'tel' : 'off'} />
							{#if i > 0}
								<p class="-mt-1 text-xs text-muted sm:col-span-2" data-testid="contact-optional">No email or mobile? {firstName(j) ? `${firstName(j)}’s` : 'Their'} indemnity link is in your confirmation to pass on.</p>
							{/if}
							<Input label="Date of birth" name="j{i}_dob" error={fieldError(`j${i}_dob`) ?? (tooYoung(j) ? youngMsg : null)} type="date" bind:value={j.dob} required min="1900-01-01" max={data.today} autocomplete={i === 0 ? 'bday' : 'off'} data-dob />
							<div class="grid grid-cols-2 gap-3">
								<Input label="Weight (kg)" name="j{i}_weightKg" error={fieldError(`j${i}_weightKg`) ?? (overWeight(j) ? weightMsg : null)} type="number" inputmode="decimal" min="20" max="250" step="0.1" bind:value={j.weightKg} required data-weight />
								<Input label="Height (cm)" name="j{i}_heightCm" error={fieldError(`j${i}_heightCm`)} type="number" inputmode="numeric" min="80" max="250" bind:value={j.heightCm} />
							</div>
						</div>
						{#if overWeight(j) && (contactPhone || contactEmail)}
							<p class="mt-3 text-sm text-muted" data-testid="weight-contact">
								Talk to {data.dz.name} first:
								{#if contactPhone}call <a href={telHref(contactPhone)} class="font-medium whitespace-nowrap text-primary underline underline-offset-2">{contactPhone}</a>{/if}{#if contactPhone && contactEmail}{' '}or{' '}{/if}{#if contactEmail}email <a href="mailto:{contactEmail}" class="font-medium break-words text-primary underline underline-offset-2">{contactEmail}</a>{/if}.
							</p>
						{/if}
						{#if warn.length}
							<p class="mt-3 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning" role="status">
								{warn.join(' · ')}.
							</p>
						{/if}
						{#if isMinor(j)}
							<div class="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-warning/30 bg-warning/5 p-3 sm:grid-cols-2">
								<p class="text-sm font-medium text-warning sm:col-span-2">Under 18 — a parent or guardian must sign too</p>
								<Input label="Guardian full name" name="j{i}_guardianName" error={fieldError(`j${i}_guardianName`)} bind:value={j.guardianName} required />
								<Input label="Guardian email" name="j{i}_guardianEmail" error={fieldError(`j${i}_guardianEmail`)} type="email" bind:value={j.guardianEmail} required />
								<Input label="Guardian ID / passport" name="j{i}_guardianIdNumber" error={fieldError(`j${i}_guardianIdNumber`)} bind:value={j.guardianIdNumber} required class="sm:col-span-2" />
							</div>
						{/if}
						<details class="group mt-4" open={i === 0}>
							<summary class="cursor-pointer list-none text-sm font-medium text-muted hover:text-fg">
								Emergency contact{i > 0 ? ' (defaults to the lead jumper’s)' : ''}
								<span class="text-subtle group-open:hidden">+</span>
							</summary>
							<div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
								<Input label="Name" name="j{i}_emergencyName" error={fieldError(`j${i}_emergencyName`)} bind:value={j.emergencyName} required={i === 0} />
								<Input label="Phone" name="j{i}_emergencyPhone" error={fieldError(`j${i}_emergencyPhone`)} type="tel" bind:value={j.emergencyPhone} required={i === 0} />
							</div>
						</details>
					</section>
				{/each}
			</fieldset>

			<!-- 3. extras + payment -->
			<fieldset data-step="2" hidden={step !== 2} class="flex flex-col gap-4">
				<legend class="sr-only">Extras and payment</legend>
				{#each jumpers as j, i (i)}
					<input type="hidden" name="j{i}_extras_present" value="1" />
					{#each j.extras as e (e)}<input type="hidden" name="j{i}_extras" value={e} />{/each}
				{/each}
				{#if data.offer.extras.length}
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{#each data.offer.extras as e (e.code)}
							{@const on = jumpers.filter((j) => j.extras.includes(e.code)).length}
							<div class={cn('flex flex-col rounded-2xl border p-4 transition-colors', on ? 'border-primary/50 bg-primary/5' : 'border-border bg-surface')}>
								<div class="flex items-start gap-3">
									<div class="min-w-0 flex-1">
										<p class="font-medium">{EXTRA_COPY[e.code].title}</p>
										<p class="mt-0.5 text-sm text-muted">{EXTRA_COPY[e.code].blurb}</p>
									</div>
									<p class="shrink-0 text-sm font-semibold tabular-nums">+{money(e.priceMinor)}</p>
								</div>
								<div class="mt-3 flex flex-wrap gap-1.5">
									{#each jumpers as j, i (i)}
										{@const sel = j.extras.includes(e.code)}
										<button
											type="button"
											aria-pressed={sel}
											aria-label={extraToggleLabel(EXTRA_COPY[e.code].title, count > 1 ? j.name.trim() || `Jumper ${i + 1}` : null)}
											onclick={() => toggleExtra(i, e.code)}
											data-extra="{e.code}-{i}"
											class={cn(
												'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
												sel ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-2/60 text-muted hover:text-fg'
											)}
										>
											{#if sel}<Icon name="check" class="size-3.5" />{:else}<Icon name="plus" class="size-3.5" />{/if}
											{count > 1 ? first(j, i) : sel ? 'Added' : 'Add'}
										</button>
									{/each}
								</div>
							</div>
						{/each}
					</div>
				{/if}

				<section class="rounded-2xl border border-border bg-surface p-4 sm:p-5">
					<h2 class="font-semibold">Payment</h2>
					<div class="mt-3 grid gap-2">
						{#each data.providers as p (p.id)}
							<label class="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 transition-colors has-[:checked]:border-primary/60 has-[:checked]:bg-primary/5">
								<input type="radio" name="provider" value={p.id} bind:group={provider} class="mt-1 size-4 shrink-0 accent-[var(--dz-primary)]" data-testid="provider-{p.id}" />
								<span class="min-w-0 flex-1">
									<span class="flex items-center gap-2 font-medium">
										{p.id === 'manual' ? p.label : `Pay online with ${p.label}`}
										{#if p.id !== 'manual'}<Icon name="shield" class="size-3.5 text-success" />{/if}
									</span>
									<span class="text-sm text-muted">{p.description}</span>
								</span>
							</label>
						{/each}
					</div>
					{#if online && deposit > 0}
						<div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How much to pay now">
							{#each [{ id: 'deposit', title: `Deposit · ${money(deposit)}`, note: 'Pay the rest at the dropzone' }, { id: 'full', title: `Full price · ${money(total)}`, note: 'Nothing left to pay on the day' }] as o (o.id)}
								<label class="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-[:checked]:border-primary/60 has-[:checked]:bg-primary/5">
									<input type="radio" name="pay" value={o.id} bind:group={payWhat} class="mt-1 size-4 shrink-0 accent-[var(--dz-primary)]" data-testid="pay-{o.id}" />
									<span class="min-w-0 text-sm"><span class="block font-medium tabular-nums">{o.title}</span><span class="text-muted">{o.note}</span></span>
								</label>
							{/each}
						</div>
					{:else if online}
						<input type="hidden" name="pay" value="full" />
					{/if}
					{#if online && data.offer.depositMinor > 0}
						<p class="mt-3 text-sm text-muted" data-testid="deposit-note">
							A deposit of <span class="font-medium text-fg">{money(data.offer.depositMinor)}</span> per jumper secures your place. It’s non-refundable if you cancel within 48 hours.
						</p>
					{/if}
					<!-- pay at the dropzone takes no deposit, so the note (and the summary's Deposit row) only show for online payment -->
					{#if online}
						<p class="mt-2 text-xs text-subtle">You’ll be taken to {providerLabel}’s secure page. Your payment goes straight to {data.dz.name}.</p>
					{/if}
				</section>

				<section class="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 sm:p-5">
					<Select label="How did you hear about us?" name="j0_heardFrom" value="" options={[{ value: '', label: 'Choose…' }, ...data.heardFrom.map((h) => ({ value: h, label: h }))]} />
					<div class="flex flex-col gap-1.5 sm:col-span-2">
						<label for="note" class="text-sm font-medium">Anything we should know? <span class="font-normal text-subtle">(optional)</span></label>
						<textarea id="note" name="j0_note" rows="2" class="{inputCls} h-auto py-2.5" placeholder="Celebrating a birthday, nervous flyer, travelling together…"></textarea>
					</div>
					<div class="sm:col-span-2">
						<label class="flex items-start gap-3 text-sm">
							<input
								type="checkbox"
								name="terms"
								required
								aria-invalid={fieldError('terms') ? true : undefined}
								aria-describedby={fieldError('terms') ? 'terms-error' : undefined}
								class="mt-0.5 size-5 shrink-0 accent-[var(--dz-primary)]"
								data-testid="terms"
							/>
							<span class="text-muted">I understand the jump is weather dependent and may be rescheduled, and that every jumper must sign an indemnity before jumping.</span>
						</label>
						{#if fieldError('terms')}<p id="terms-error" class="mt-1.5 ml-8 text-sm text-danger">Please tick this box to confirm</p>{/if}
					</div>
				</section>
			</fieldset>

			<!-- nav -->
			<div class="mt-6 hidden items-center gap-3 lg:flex">
				{#if step > 0}<Button variant="ghost" onclick={() => go(step - 1)}><span aria-hidden="true">‹</span> Back</Button>{/if}
				<div class="ml-auto">
					{#if step < 2}
						<Button size="lg" onclick={next} data-testid="next">Continue <Icon name="arrowRight" class="size-4" /></Button>
					{:else}
						<Button size="lg" type="submit" loading={busy} data-testid="confirm">{online ? `Book & pay ${money(dueNow)}` : 'Confirm booking'}</Button>
					{/if}
				</div>
			</div>
		</div>

		<!-- summary -->
		<aside class="hidden lg:block">
			<div class="sticky top-20 rounded-2xl border border-border bg-surface p-5">
				<p class="text-xs font-medium text-subtle">Your booking</p>
				<p class="mt-2 font-semibold">{data.dz.name}</p>
				<p class="text-sm text-muted">
					{date ? fmtDay(date, { weekday: 'short', day: 'numeric', month: 'long' }) : 'Choose a date'}{time ? ` · ${time}` : ''}
				</p>
				<dl class="mt-4 grid gap-2 border-t border-border pt-4 text-sm">
					{#each jumpers as j, i (i)}
						<div class="flex justify-between gap-2">
							<dt class="truncate text-muted">{count > 1 || j.name ? first(j, i) : 'Tandem skydive'}{addOnsSuffix(j.extras.length)}</dt>
							<dd class="tabular-nums">{priced ? money(perJumper[i]) : ''}</dd>
						</div>
					{/each}
					<div class="flex justify-between border-t border-border pt-2 text-base font-semibold">
						<dt>Total</dt>
						<dd class="text-right tabular-nums" data-testid="total">{priced ? money(total) : UNPRICED}</dd>
					</div>
					{#if online && deposit > 0}
						<div class="flex justify-between text-xs text-muted"><dt>Deposit</dt><dd class="tabular-nums">{money(deposit)}</dd></div>
					{/if}
					<div class="flex justify-between text-xs text-muted"><dt>Due today</dt><dd class="tabular-nums" data-testid="due-now">{online ? `${money(dueNow)} · online` : `${money(0)} · pay at the DZ`}</dd></div>
				</dl>
			</div>
		</aside>

		<!-- mobile bar -->
		<div class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur-xl lg:hidden">
			<div class="mx-auto flex max-w-5xl items-center gap-3">
				{#if step > 0}
					<Button variant="secondary" size="icon" onclick={() => go(step - 1)} aria-label="Back"><span aria-hidden="true">‹</span></Button>
				{/if}
				<div class="min-w-0 flex-1 leading-tight">
					<p class="text-base font-semibold tabular-nums" data-testid="bar-total">{priced ? money(total) : UNPRICED}</p>
					<!-- wraps instead of truncating: the jump time must stay readable next to a wide pay button -->
					<p class="text-xs text-muted" data-testid="bar-summary">
						{count} jumper{count === 1 ? '' : 's'}{#if date}{' · '}<span class="whitespace-nowrap">{fmtDay(date)}{time ? ` ${time}` : ''}</span>{/if}
					</p>
				</div>
				{#if step < 2}
					<Button onclick={next} data-testid="next-mobile">Continue</Button>
				{:else}
					<Button type="submit" loading={busy} data-testid="confirm-mobile">{online ? `Pay ${money(dueNow)}` : 'Confirm booking'}</Button>
				{/if}
			</div>
		</div>
	</form>
</div>
{/if}
