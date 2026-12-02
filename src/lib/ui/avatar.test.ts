import { describe, expect, test } from 'bun:test';
import { AVATAR_STOPS, avatarBackground, avatarHue } from './avatar.ts';

// OKLCH → sRGB (clipped per channel, like Chrome), then WCAG relative luminance.
function oklchToSrgb(L: number, C: number, h: number): number[] {
	const a = C * Math.cos((h * Math.PI) / 180);
	const b = C * Math.sin((h * Math.PI) / 180);
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const lin = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960771 * l - 0.7034186147 * m + 1.707614701 * s
	];
	return lin.map((x) => Math.max(0, Math.min(1, x)));
}

function contrastWithWhite(L: number, C: number, h: number): number {
	const [r, g, b] = oklchToSrgb(L, C, h);
	const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return 1.05 / (y + 0.05);
}

describe('avatar colours', () => {
	test('white initials keep 4.5:1 on every gradient stop, for every hue', () => {
		let worst = Infinity;
		for (let hue = 0; hue < 360; hue++) {
			for (const s of AVATAR_STOPS) worst = Math.min(worst, contrastWithWhite(s.l, s.c, (hue + s.shift) % 360));
		}
		expect(worst).toBeGreaterThanOrEqual(4.5);
	});

	test('hue is stable per name and the gradient uses it', () => {
		expect(avatarHue('Sipho Olivier')).toBe(avatarHue('Sipho Olivier'));
		expect(avatarHue('Sipho Olivier')).not.toBe(avatarHue('Hannah Meyer'));
		const h = avatarHue('Sipho Olivier');
		expect(avatarBackground('Sipho Olivier')).toBe(
			`linear-gradient(135deg, oklch(0.52 0.14 ${h}), oklch(0.44 0.14 ${(h + 40) % 360}))`
		);
	});
});
