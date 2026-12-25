import { goto } from '$app/navigation';
import { navigating } from '$app/state';
import { listViewHref } from './list-view.ts';

/**
 * Mirror a list's view state (search text, filter chip, tab…) into the query string while the
 * component is mounted. Call during component init; `view` reads the `$state` it tracks.
 *
 * Uses a real `goto(…, { replaceState })`, not shallow routing: Kit 3's popstate navigates to
 * the entry's underlying page URL, so a shallow `replaceState` URL is lost on back. Loads that
 * don't read these params don't re-run, so this costs no request. Debounced while typing.
 *
 * A `goto` cancels any navigation still loading (the redirect after a save, a link just tapped),
 * so on a slow connection this waits for that one to finish, then writes if still mounted.
 */
export function syncViewToUrl(view: () => Record<string, string | null | undefined>, delayMs = 250): void {
	$effect(() => {
		const v = view();
		let live = true;
		// a timer, not a microtask: Kit clears `navigating` slightly after `complete` settles
		const later = () => setTimeout(write);
		const write = () => {
			if (!live) return;
			if (navigating.complete) return void navigating.complete.then(later, later);
			const href = listViewHref(location.href, v);
			if (href !== location.href) void goto(href, { replace: true, reset: false });
		};
		const timer = setTimeout(write, delayMs);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	});
}
