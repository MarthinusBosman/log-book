import { describe, expect, test } from 'bun:test';
import { noBreakNames } from './no-break.ts';

const nb = (s: string) => `<span class="whitespace-nowrap">${s}</span>`;

describe('noBreakNames', () => {
	test('wraps the brand name and hyphenated host names in text', () => {
		expect(noBreakNames('<p>Jump at a DZ that runs Log-Book today.</p>')).toBe(`<p>Jump at a DZ that runs ${nb('Log-Book')} today.</p>`);
		expect(noBreakNames('<h3>Your own domain, e.g. manifest.your-dz.co.za</h3>')).toBe(
			`<h3>Your own domain, e.g. ${nb('manifest.your-dz.co.za')}</h3>`
		);
		expect(noBreakNames('<li>subdomains on log-book.app for</li>')).toBe(`<li>subdomains on ${nb('log-book.app')} for</li>`);
	});

	test('leaves attributes, scripts, code and ordinary hyphenated words alone', () => {
		const html =
			'<a href="https://log-book.app" title="Log-Book">ready-made</a><script>var a="Log-Book"</script>' +
			'<title>Log-Book</title><pre><code>ORIGIN=https://manifest.your-dz.co.za</code></pre><p>a self-hosted, ready-made app</p>';
		expect(noBreakNames(html)).toBe(html);
	});

	test('wraps whole e-mail addresses, leaves URLs alone', () => {
		expect(noBreakNames('<p>mail hello@log-book.app or see https://log-book.app/dz/x</p>')).toBe(
			`<p>mail ${nb('hello@log-book.app')} or see https://log-book.app/dz/x</p>`
		);
	});
});
