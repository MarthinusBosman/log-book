import { invalidate } from '$app/navigation';

/**
 * One shared 1 s ticker for every countdown on the page. `skew` aligns the client clock with the
 * server's (`serverNow` from the load function) so countdowns agree across TVs and phones.
 */
class Clock {
	now = $state(Date.now());
	#skew = 0;
	#users = 0;
	#timer: ReturnType<typeof setInterval> | null = null;

	sync(serverNow: number) {
		this.#skew = serverNow - Date.now();
		this.now = Date.now() + this.#skew;
	}

	/** The server's time right now, also when no countdown is ticking. */
	read(): number {
		return Date.now() + this.#skew;
	}

	/** Call from an $effect; returns the cleanup. */
	use(): () => void {
		this.#users++;
		if (!this.#timer) {
			this.now = Date.now() + this.#skew;
			this.#timer = setInterval(() => (this.now = Date.now() + this.#skew), 1000);
		}
		return () => {
			this.#users--;
			if (this.#users <= 0 && this.#timer) {
				clearInterval(this.#timer);
				this.#timer = null;
			}
		};
	}
}
export const clock = new Clock();

/** When live updates stopped getting through (server time), null while they work. */
export const live = $state<{ lostAt: number | null }>({ lostAt: null });

/**
 * `invalidate(key)` that leaves the page as it is when the server can't be reached or answers with a
 * 5xx. Kit would swap the page for an error page (or the browser's own offline page), and nothing on
 * those polls, so a hangar TV stayed on it until somebody reloaded it by hand.
 *
 * Kit loads the data through `window.fetch`, so the one data request `invalidate` makes is caught
 * there; a failed one is answered with "nothing changed" for every load.
 */
export async function refreshLive(key: string): Promise<void> {
	const original = window.fetch;
	const dataPath = `${location.pathname}/__data.json`;
	const patched = async (input: RequestInfo | URL, init?: RequestInit) => {
		if (new URL(String(input), location.href).pathname !== dataPath) return original(input, init);
		window.fetch = original;
		const res = await original(input, init).catch(() => null);
		if (res && res.status < 500) {
			const text = await res.text().catch(() => '');
			if (isUsable(text) || !res.ok) {
				live.lostAt = null;
				return new Response(text, res);
			}
		}
		live.lostAt ??= clock.read();
		const loads = new URL(String(input), location.href).searchParams.get('x-sveltekit-invalidated') ?? '';
		return Response.json({ type: 'data', nodes: Array.from(loads, () => ({ type: 'skip' })) });
	};
	window.fetch = patched as typeof fetch;
	try {
		await invalidate(key);
	} finally {
		if (window.fetch === patched) window.fetch = original;
	}
}

/** False for a cut-off answer, one that isn't ours (a WiFi login page) or a load that failed on the server. */
function isUsable(text: string): boolean {
	try {
		const { nodes = [] } = JSON.parse(text.split('\n')[0]) as { nodes?: ({ type: string; error?: { status: number } } | null)[] };
		return !nodes.some((n) => n?.type === 'error' && (n.error?.status ?? 500) >= 500);
	} catch {
		return false;
	}
}

/**
 * Lightweight live updates: re-run the load functions that `depends(key)` every `ms` while the tab is
 * visible and `paused()` is false. Works on any host (no websockets). Call inside an $effect.
 */
export function poll(key: string, ms: number, paused: () => boolean = () => false): () => void {
	let busy = false;
	live.lostAt = null; // the page has just loaded
	const tick = async () => {
		if (busy || document.hidden || paused()) return;
		busy = true;
		try {
			await refreshLive(key);
		} finally {
			busy = false;
		}
	};
	const t = setInterval(tick, ms);
	const onVis = () => {
		if (!document.hidden) tick();
	};
	document.addEventListener('visibilitychange', onVis);
	return () => {
		clearInterval(t);
		document.removeEventListener('visibilitychange', onVis);
	};
}
