import { expect, test } from '@playwright/test';

/** /pasa: the PASA manuals as web pages (converted by scripts/pasa-docs, committed JSON). */
test('PASA documents: browse, search, land on the clause', async ({ page }) => {
	await page.goto('/pasa');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('The PASA manuals, searchable');
	await page.getByRole('link', { name: /PASA Manual of Procedures/ }).click();
	await expect(page).toHaveURL(/\/pasa\/mop$/);
	await expect(page.getByTestId('pasa-notice').getByRole('link', { name: 'PASA’s PDF' })).toHaveAttribute(
		'href',
		'https://www.para.co.za/Files/PASA%20Manual%20of%20Procedures.pdf'
	);
	const toc = page.getByTestId('pasa-toc');
	await toc.getByRole('link', { name: 'Personnel', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Personnel');
	await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: /^Next/ })).toBeVisible();

	// Search across both manuals: works as a plain GET form (no JS needed).
	await page.goto('/pasa?q=wind+limits');
	const results = page.locator('#pasa-results');
	await expect(results.getByTestId('pasa-result-count').first()).toContainText('most of the words');
	await results.getByRole('link', { name: /1\.2\.8.*Maximum wind conditions/ }).click();
	await expect(page).toHaveURL(/\/pasa\/sop\/2\?q=wind(\+|%20)limits#1\.2\.8$/);
	const clause = page.locator('[id="1.2.8"]');
	await expect(clause).toBeInViewport();
	await expect(clause.locator('mark').first()).toHaveText(/wind/i);

	// Live search as you type on a document page.
	await page.goto('/pasa/sop');
	await page.getByRole('searchbox').fill('tandem master renewal');
	await expect(page.locator('#pasa-results').getByTestId('pasa-result-count')).toContainText('1 match');
	await expect(page).toHaveURL(/q=tandem\+master\+renewal/);

	// Unknown documents/sections are 404s, the page never scrolls sideways.
	expect((await page.goto('/pasa/sop/99'))?.status()).toBe(404);
	await page.goto('/pasa/sop/21');
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('PASA documents: "cat 2 jump 4" offers the jump; recently viewed sections come back', async ({ page }) => {
	await page.goto('/pasa/sop?q=cat+2+jump+4');
	const best = page.getByTestId('pasa-best');
	await expect(best).toContainText('FS › Cat II › Jump 4');
	await expect(best).toContainText('Category II Jump Programme');
	await best.click();
	await expect(page).toHaveURL(/\/pasa\/sop\/6\?q=cat%202%20jump%204#jump-4$/);
	// The sticky bar says where you are, and follows you as you scroll.
	const crumbs = page.getByTestId('pasa-crumbs');
	await expect(crumbs).toHaveText(/PASA\s*›\s*SOPs\s*›\s*FS\s*›\s*Cat II\s*›\s*Jump 4/);
	await expect(crumbs.getByRole('link', { name: 'Jump 4' })).toHaveAttribute('aria-current', 'location');
	await page.evaluate(() => document.getElementById('jump-1')?.scrollIntoView());
	await expect(crumbs).toHaveText(/Cat II\s*›\s*Jump 1\s*$/);
	await expect(crumbs).toBeInViewport();

	// Arriving on a clause link remembers that clause (this browser only).
	await page.goto('/pasa/sop/2#1.2.8');
	await expect(page.locator('[id="1.2.8"]')).toBeInViewport();
	await page.goto('/pasa');
	const recent = page.getByTestId('pasa-recent');
	await expect(recent).toBeVisible();
	const first = recent.getByRole('link').first();
	await expect(first).toContainText('Section 2: Basic Safety Requirements');
	await expect(first).toContainText('1.2.8');
	await expect(recent.getByRole('link').nth(1)).toContainText('Section 6: Formation Skydiving');
	await first.click();
	await expect(page).toHaveURL(/\/pasa\/sop\/2#1\.2\.8$/);
	await expect(page.locator('[id="1.2.8"]')).toBeInViewport();

	await page.goto('/pasa');
	await recent.getByRole('button', { name: 'Clear' }).click();
	await expect(recent).toBeHidden();
});

test('PASA documents work offline once saved', async ({ page, context, browserName }) => {
	test.skip(browserName !== 'chromium', 'service worker test runs in Chromium');
	await page.goto('/pasa');
	const status = page.locator('[data-pasa-offline]');
	await expect(status).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
	await expect(status).toHaveText('Saved on this device: works without internet.');

	await context.setOffline(true);
	await page.goto('/pasa/sop/6#jump-4');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Formation Skydiving');
	await expect(page.getByTestId('pasa-crumbs')).toHaveText(/Cat II\s*›\s*Jump 4/);
	await expect(page.locator('[data-pasa-offline]')).toHaveAttribute('data-state', 'offline');
	// Search needs the server: offline it says so and shows the saved contents.
	await page.goto('/pasa/mop?q=quality');
	await expect(page.getByRole('status').first()).toContainText('search needs internet');
	await expect(page.getByTestId('pasa-toc')).toBeVisible();
	await context.setOffline(false);
});

test('PASA documents: "cat 2" in the MOP points to the SOPs; the bar keeps the discipline on a phone', async ({ page }) => {
	await page.goto('/pasa/sop?q=cat+2');
	const places = page.getByTestId('pasa-places');
	await expect(places.getByRole('link', { name: /^FS › Cat II\b/ })).toBeVisible();
	await expect(places.getByRole('link', { name: /^AE › .*Cat II/ })).toBeVisible();
	await places.getByRole('link', { name: /^FS › Cat II\b/ }).click();
	await expect(page).toHaveURL(/\/pasa\/sop\/6\?q=cat%202#4$/);

	await page.goto('/pasa/mop?q=cat+2');
	await page.getByTestId('pasa-elsewhere').click();
	await expect(page).toHaveURL(/\/pasa\/sop\?q=cat(\+|%20)2$/);
	await expect(page.locator('#pasa-results').getByTestId('pasa-result-count')).toContainText('matches for “cat 2”');

	// Deep in AE: Jump 1 sits under "C Licence"; on a narrow screen the front of the trail goes, not the discipline.
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('/pasa/sop/7#jump-1-proximity');
	const crumbs = page.getByTestId('pasa-crumbs');
	await expect(crumbs).toContainText('AE');
	await expect(crumbs).toContainText('Jump 1: Proximity');
	await expect(crumbs).toContainText(/C Licence|…/);
	expect(await crumbs.locator('ol').evaluate((ol) => ol.scrollWidth <= ol.clientWidth + 1)).toBe(true);

	// Section list with large phone text: long titles push the page range down, never the chevron out of the row.
	await page.goto('/pasa/sop');
	await page.evaluate(() => (document.documentElement.style.fontSize = '125%'));
	const overflowing = await page
		.getByTestId('pasa-toc')
		.locator('summary')
		.evaluateAll((rows) => rows.filter((s) => s.scrollWidth > s.clientWidth).map((s) => s.textContent?.trim()));
	expect(overflowing).toEqual([]);
});

test('PASA documents: step buttons, pull-out menu and scrubber on a section page', async ({ page }) => {
	await page.goto('/pasa/sop/6#jump-3');
	const crumbs = page.getByTestId('pasa-crumbs');
	await expect(crumbs).toHaveText(/Jump 3\s*$/);

	// Step buttons go heading by heading, skipping "Objective"-style labels.
	await expect(page.getByRole('link', { name: 'Next: Cat II › Jump 4' })).toBeVisible();
	await page.getByRole('link', { name: 'Next: Cat II › Jump 4' }).click();
	await expect(crumbs).toHaveText(/Jump 4\s*$/);
	await page.getByRole('link', { name: 'Previous: Cat II › Jump 3' }).click();
	await expect(crumbs).toHaveText(/Jump 3\s*$/);

	// Pull-out menu: opens on the heading you are at; picking one goes there.
	await page.getByRole('button', { name: 'In this section' }).click();
	const menu = page.getByRole('dialog', { name: 'Section 6: Formation Skydiving' });
	await expect(menu).toBeVisible();
	await expect(menu.locator('a[aria-current="location"]')).toHaveText('Jump 3');
	await menu.getByRole('link', { name: '5 Category Tests' }).click();
	await expect(menu).toBeHidden();
	await expect(crumbs).toHaveText(/Cat Tests\s*$/);

	// Scrubber: dragging shows where you will land and scrolls there.
	const rail = page.locator('[data-pasa-rail]');
	const box = (await rail.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + 4);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.5, { steps: 6 });
	const bubble = rail.locator('[data-bubble]');
	await expect(bubble).toBeVisible();
	const landing = (await bubble.textContent())!.split(' › ').at(-1)!;
	await page.mouse.up();
	await expect(crumbs).toContainText(landing);
});

test('PASA scrubber: on a touch screen the label shows up top, clear of the thumb', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'touch');
	await page.goto('/pasa/sop/6');
	const rail = page.locator('[data-pasa-rail]');
	await expect(rail).toBeVisible();
	const box = (await rail.boundingBox())!;
	const x = box.x + box.width / 2;
	await rail.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: x, clientY: box.y + box.height * 0.6, isPrimary: true });
	const bubble = rail.locator('[data-bubble]');
	await expect(bubble).toBeVisible();
	const b = (await bubble.boundingBox())!;
	const bar = (await page.getByTestId('pasa-crumbs').boundingBox())!;
	expect(b.y).toBeLessThan(bar.y + bar.height + 40); // just under the bar
	expect(b.y + b.height).toBeLessThan(box.y + box.height * 0.6 - 100); // well above the finger
	await rail.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7 });
});
