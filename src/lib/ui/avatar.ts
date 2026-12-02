/**
 * Initials-avatar colours. Each name gets a stable hue so people are told apart at a glance; the
 * gradient is set in OKLCH at a fixed lightness so the white initials keep at least 4.5:1 contrast
 * whatever the hue (HSL lightness let yellows and greens drop to ~1.4:1).
 */
export const AVATAR_STOPS = [
	{ l: 0.52, c: 0.14, shift: 0 },
	{ l: 0.44, c: 0.14, shift: 40 }
] as const;

export function avatarHue(name: string): number {
	return [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 210);
}

export function avatarBackground(name: string): string {
	const hue = avatarHue(name);
	const [a, b] = AVATAR_STOPS.map((s) => `oklch(${s.l} ${s.c} ${(hue + s.shift) % 360})`);
	return `linear-gradient(135deg, ${a}, ${b})`;
}
