<script lang="ts">
	import { enhance } from '#lib/ui/enhance.ts';
	import { page } from '$app/state';
	import { Button, Input } from '#lib/ui/index.ts';
	import { brand } from '#lib/brand.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let submitting = $state(false);
	const redirectTo = $derived(page.url.searchParams.get('redirectTo'));
	const err = (field: string) => (form?.field === field ? form.message : null);
	const NEW_DZ = '/app/dropzones/new';
	const forDropzone = $derived(redirectTo === NEW_DZ);
</script>

<svelte:head><title>Create account</title></svelte:head>

{#if forDropzone}
	<h1 class="text-3xl font-medium tracking-tight">Set up your dropzone</h1>
	<p class="mt-2 text-muted" data-testid="signup-kind">
		Step 1 of 2: create your own account. Next you add the dropzone and become its owner.
	</p>
{:else}
	<h1 class="text-3xl font-medium tracking-tight">Create your account</h1>
	<p class="mt-2 text-muted" data-testid="signup-kind">
		One free {brand.name} account for every dropzone you jump at. Running a dropzone?
		<a href="/signup?redirectTo={encodeURIComponent(NEW_DZ)}" class="font-medium text-primary hover:underline">Set up your dropzone</a>
		instead.
	</p>
{/if}

<form
	method="POST"
	class="mt-8 flex flex-col gap-4"
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			await update({ reset: false });
			submitting = false;
		};
	}}
>
	<Input label="Full name" name="name" autocomplete="name" required value={form?.name ?? ''} error={err('name')} />
	<Input
		label="Email"
		name="email"
		type="email"
		autocomplete="email"
		inputmode="email"
		required
		value={form?.email ?? ''}
		error={err('email')}
	/>
	<Input
		label="Password"
		name="password"
		type="password"
		autocomplete="new-password"
		minlength={8}
		required
		hint="At least 8 characters."
		error={err('password')}
	/>

	{#if form?.message && !form.field}
		<p class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">
			{form.message}
		</p>
	{/if}

	<Button type="submit" size="lg" loading={submitting} class="mt-2 w-full">{forDropzone ? 'Create account and continue' : 'Create account'}</Button>
	<p class="text-center text-xs text-muted" data-testid="signup-legal">
		By creating an account you agree to the
		<a href="/terms" class="font-medium text-fg underline underline-offset-2 hover:text-primary whitespace-nowrap">Terms of use</a>
		and the
		<a href="/privacy" class="font-medium text-fg underline underline-offset-2 hover:text-primary whitespace-nowrap">Privacy policy</a>.
	</p>
</form>

<p class="mt-8 text-center text-sm text-muted">
	Already have an account?
	<a
		href={redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : '/login'}
		class="font-medium text-primary hover:underline">Log in</a
	>
</p>
