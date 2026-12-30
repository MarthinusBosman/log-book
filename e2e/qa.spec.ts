import { expect, test, type Page } from '@playwright/test';
import { invisibleFocusStops } from './focus.ts';

/** Whole-app coherence: role-aware navigation, owner onboarding, waiver prompts, in-shell errors. */
async function signup(page: Page, name: string) {
	const email = `qa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
	await page.goto('/signup');
	await page.getByLabel('Full name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('blue-skies-123');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/app$/);
}

/** Visible headings that skip a level (h1 → h3) or come before the page's h1; [] when the outline is sound. */
async function headingSkips(page: Page) {
	return page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((hs) => {
		let prev = 0;
		const skips: string[] = [];
		for (const h of hs) {
			if (!h.getClientRects().length) continue;
			const level = Number(h.tagName[1]);
			if (level > prev + 1) skips.push(`${prev ? `h${prev}` : 'start'} → ${h.tagName.toLowerCase()} “${h.textContent?.trim().slice(0, 30)}”`);
			prev = level;
		}
		return skips;
	});
}

async function logout(page: Page) {
	await page.goto('/logout');
	await page.getByRole('button', { name: 'Log out' }).click();
	await expect(page).toHaveURL(/\/login$/);
}

test('owner onboarding → jumper sees only jumper nav, is prompted for the waiver, staff pages say no access', async ({ page, browser }) => {
	test.setTimeout(90_000); // owner setup + jumper signing the waiver twice
	const mobile = test.info().project.name === 'mobile';
	const dzName = `Skydive QA ${test.info().project.name} ${Date.now()}`;

	// Owner: new dropzone shows the setup checklist and the full staff navigation
	await signup(page, 'Olga Owner');
	await page.goto('/app/dropzones/new');
	await page.getByLabel('Dropzone name').fill(dzName);
	await page.getByRole('button', { name: 'Create dropzone' }).click();
	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByTestId('setup-checklist')).toContainText('0 of 8 done');
	await expect(page.locator('a[href="/app/pricelist"]').first()).toBeAttached();

	// Sport waiver: one section + activate → the "write your waivers" step ticks off
	await page.goto('/app/waivers?tab=sport');
	await page.waitForLoadState('networkidle');
	// No live sport form yet: "Sign as jumper" would only lead to "No online waiver"
	const signAsJumper = page.getByRole('main').getByRole('link', { name: 'Sign as jumper' });
	expect(await signAsJumper.count()).toBe(0);
	await page.getByTestId('add-section-sport').click();
	await page.getByLabel('Heading').fill('Assumption of risk');
	await page.getByLabel('Content').fill('Skydiving is dangerous and I accept the risks.');
	await page.getByRole('button', { name: 'Add section', exact: true }).last().click();
	await expect(page.getByTestId('builder-sport').getByRole('heading', { name: 'Assumption of risk' }).first()).toBeVisible();
	// The clause text keeps (nearly) the card's full width on phones; beside the four icon
	// buttons it used to be squeezed into a ~110 px column.
	const card = await page.getByTestId('builder-sport').getByTestId('section').first().boundingBox();
	const text = await page.getByTestId('builder-sport').getByTestId('section-text').first().boundingBox();
	expect(text!.width).toBeGreaterThan(card!.width * (mobile ? 0.75 : 0.6));
	// Written but still switched off: nobody signs it yet, so the step stays open and says why
	await page.goto('/app');
	await expect(page.getByTestId('setup-checklist')).toContainText('0 of 8 done');
	await expect(page.getByTestId('setup-checklist').getByRole('link', { name: /Write your waivers/ })).toContainText('switched off');
	await page.goto('/app/waivers?tab=sport');
	await page.waitForLoadState('networkidle');
	await page.getByTestId('toggle-sport').click();
	await expect(page.getByTestId('toggle-sport')).toHaveText('Switch off');
	await expect(signAsJumper).toBeVisible();
	await page.goto('/app');
	await expect(page.getByTestId('setup-checklist')).toContainText('1 of 8 done');

	// Screen-reader heading outline: no skipped levels on card-heavy staff pages
	for (const path of ['/app/pricelist', '/app/settings', '/app/waivers?tab=sport', '/app/my-gear']) {
		await page.goto(path);
		expect(await headingSkips(page), path).toEqual([]);
	}
	await logout(page);

	// Jumper: no staff items anywhere in the navigation
	await signup(page, 'Jamie Jumper');
	await expect(page.locator('a[href="/app/pricelist"]')).toHaveCount(0);
	await expect(page.locator('a[href="/app/settings"]')).toHaveCount(0);
	if (mobile) {
		const tabs = page.getByRole('navigation', { name: 'Quick' });
		await expect(tabs.getByRole('link', { name: 'Check-in' })).toBeVisible();
		await expect(tabs.getByRole('link', { name: 'Logbook' })).toBeVisible();
		await expect(tabs.getByRole('link', { name: 'More' })).toBeVisible();
	}

	// The dropzone page asks for the waiver; after checking in, so does the dashboard
	await page.goto('/app/dropzones');
	await page.getByTestId('dz-search').fill(dzName);
	await page.getByTestId('dz-search').press('Enter');
	await page.locator('main').getByRole('link', { name: dzName }).click();
	await expect(page.getByTestId('dz-waiver')).toBeVisible();
	await page.getByTestId('dz-checkin').click();
	await page.getByTestId('checkin-submit').click();
	await expect(page.getByTestId('checked-in')).toContainText(dzName);
	await page.goto('/app');
	const alert = page.getByRole('link', { name: new RegExp(`Sign the ${dzName} waiver`) });
	await expect(alert).toBeVisible();
	await expect(alert).toHaveAttribute('href', /\/app\/waivers\/sign\//);

	// Sign the waiver, then "Sign again" (a ?again=1 link, so it also works before hydration /
	// without JS) opens the form with a Cancel back to the covered view; re-signing returns there.
	await alert.click();
	await expect(page.getByTestId('sign-form')).toBeVisible();
	await page.waitForLoadState('networkidle');
	const sign = async () => {
		const ack = page.locator('[data-testid="sign-form"] input[name=ack_0]');
		if (await ack.count()) await ack.check();
		const canvas = page.locator('[data-testid="sign-form"] [data-pad="signature"] canvas');
		await canvas.scrollIntoViewIfNeeded();
		const box = (await canvas.boundingBox())!;
		await page.mouse.move(box.x + 30, box.y + box.height / 2);
		await page.mouse.down();
		for (let i = 1; i < 25; i++) await page.mouse.move(box.x + 30 + i * 8, box.y + box.height / 2 + (i % 4 < 2 ? 18 : -18));
		await page.mouse.up();
		await page.getByTestId('sign-submit').click();
	};
	await sign();
	await expect(page.getByTestId('waiver-status')).toContainText('You’re covered');
	await expect(page.getByTestId('sign-form')).toHaveCount(0);
	const waiverUrl = page.url().split('?')[0];
	await page.getByTestId('sign-again').click();
	await expect(page).toHaveURL(/\?again=1$/);
	await expect(page.getByTestId('sign-form')).toBeVisible();
	await page.getByTestId('sign-again-cancel').click();
	await expect(page).toHaveURL(waiverUrl);
	await expect(page.getByTestId('sign-form')).toHaveCount(0);
	await page.getByTestId('sign-again').click();
	await expect(page.getByTestId('sign-form')).toBeVisible();
	await sign();
	await expect(page).toHaveURL(waiverUrl);
	await expect(page.getByTestId('sign-form')).toHaveCount(0);
	await expect(page.getByTestId('sign-again')).toBeVisible();
	{
		const ctx = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
		const nojs = await ctx.newPage();
		await nojs.goto(waiverUrl);
		await expect(nojs.getByTestId('sign-form')).toHaveCount(0);
		await nojs.getByTestId('sign-again').click();
		await expect(nojs.getByTestId('sign-form')).toBeVisible();
		await ctx.close();
	}

	// Staff pages and unknown URLs render inside the app shell
	await page.goto('/app/pricelist');
	await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible();
	await page.goto('/app/definitely/not/here');
	await expect(page.getByRole('heading', { name: 'Off the landing area', level: 1 })).toBeVisible();
	expect(await headingSkips(page)).toEqual([]);
	await expect(page.getByRole('link', { name: 'Back to dashboard' })).toBeVisible();
});

test('keyboard: every Tab stop on staff and jumper pages shows a focus ring', async ({ page }) => {
	test.setTimeout(90_000);
	await signup(page, 'Fran Focus');
	await page.goto('/app/dropzones/new');
	await page.getByLabel('Dropzone name').fill(`Focus QA ${test.info().project.name} ${Date.now()}`);
	await page.getByRole('button', { name: 'Create dropzone' }).click();
	await expect(page).toHaveURL(/\/app$/);
	const misses: Record<string, string[]> = {};
	for (const path of ['/app/manifest', '/app/tandems', '/app/reports', '/app/staff', '/app/team', '/app/waivers', '/app/settings/members', '/app/profile', '/app/logbook']) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		const bad = await invisibleFocusStops(page);
		if (bad.length) misses[path] = bad;
	}
	expect(misses).toEqual({});
});

/** Visible `size-N` boxes (icon tiles, checkboxes, radios) that flex layout squeezed out of square. */
async function squashedBoxes(page: Page) {
	return page.locator('[class*="size-"]').evaluateAll((els) =>
		els
			.filter((e) => /(^|\s)size-\d/.test(e.getAttribute('class') ?? '') && e.getClientRects().length)
			.map((e) => ({ e, r: e.getBoundingClientRect() }))
			.filter(({ r }) => Math.abs(r.width - r.height) > 1)
			.map(({ e, r }) => `${Math.round(r.width)}×${Math.round(r.height)} ${e.closest('a,label,li,div')?.textContent?.trim().slice(0, 30)}`)
	);
}

test('layout: icon tiles and checkboxes stay square next to wrapping text', async ({ page }) => {
	await signup(page, 'Sam Square');
	await page.goto('/app/dropzones/new');
	await page.getByLabel('Dropzone name').fill(`Square QA ${test.info().project.name} ${Date.now()}`);
	await page.getByRole('button', { name: 'Create dropzone' }).click();
	await expect(page).toHaveURL(/\/app$/);
	const misses: Record<string, string[]> = {};
	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 844 });
		for (const path of ['/app/profile', '/app/check-in', '/app/feedback', '/app/profile/delete']) {
			await page.goto(path);
			const bad = await squashedBoxes(page);
			if (bad.length) misses[`${width} ${path}`] = bad;
		}
	}
	expect(misses).toEqual({});
	// Manifest day totals wrap between items, never between a number and its word ("2 / flown").
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/app/manifest');
	const parts = page.getByTestId('manifest-totals').locator('span.whitespace-nowrap');
	await expect(parts).toHaveCount(4);
	expect(await parts.evaluateAll((ps) => ps.filter((p) => p.getClientRects().length !== 1).map((p) => p.textContent))).toEqual([]);
	// Small phone with large text: these lines wrap instead of running off the screen.
	await page.setViewportSize({ width: 360, height: 800 });
	for (const [path, testId] of [['/app/manifest', 'manifest-totals'], ['/app/settings/payments', 'fees']]) {
		await page.goto(path);
		await page.evaluate(() => (document.documentElement.style.fontSize = '125%'));
		const off = await page.getByTestId(testId).locator('span').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > 360).map((e) => e.textContent));
		expect(off).toEqual([]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
	}
});

test('keyboard: "Skip to content" is the first Tab stop and jumps past the navigation', async ({ page, browser }) => {
	await signup(page, 'Kim Keyboard');
	await page.goto('/app/logbook');
	await page.waitForLoadState('networkidle');
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press('Enter');
	await expect(page.locator('main#main')).toBeFocused();
	// Hydrated: focus moves without adding #main to the URL (pages keep their view state there)
	expect(new URL(page.url()).hash).toBe('');
	await page.keyboard.press('Tab');
	expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);

	// Without JS (marketing pages ship none) the plain #main link still works
	const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: new URL(page.url()).origin });
	const plain = await ctx.newPage();
	await plain.goto('/');
	await plain.keyboard.press('Tab');
	await expect(plain.getByRole('link', { name: 'Skip to content' })).toBeFocused();
	await plain.keyboard.press('Enter');
	await expect(plain).toHaveURL(/#main$/);
	await plain.keyboard.press('Tab');
	expect(await plain.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);
	await ctx.close();
});
