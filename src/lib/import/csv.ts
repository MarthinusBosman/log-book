/**
 * Logbook CSV: parsing, column auto-mapping, conversion to bundle jumps, the downloadable
 * template, and CSV writing for exports. Client-safe (the mapping UI runs it in the browser; the
 * server runs it again for no-JS uploads).
 */
import { JUMP_TYPES, JUMP_TYPE_LABELS, type JumpType } from '../domain/constants.ts';
import { emptyBundle, type BJump, type Bundle } from './bundle.ts';
import { altitudeFt } from './jumpmaster/values.ts';
import { inferJumpType } from './jumpmaster/map.ts';

export const CSV_FIELDS = [
	'jumpNumber',
	'jumpDate',
	'location',
	'aircraft',
	'altitudeFt',
	'freefallSeconds',
	'jumpType',
	'description',
	'signerName',
	'signerLicence'
] as const;
export type CsvField = (typeof CSV_FIELDS)[number];
export const CSV_FIELD_LABELS: Record<CsvField, string> = {
	jumpNumber: 'Jump number',
	jumpDate: 'Date',
	location: 'Dropzone / location',
	aircraft: 'Aircraft',
	altitudeFt: 'Exit altitude (ft)',
	freefallSeconds: 'Freefall (seconds)',
	jumpType: 'Jump type',
	description: 'Description / notes',
	signerName: 'Signed by',
	signerLicence: 'Signer licence'
};

/** column index per field (-1 = not mapped). */
export type CsvMapping = Record<CsvField, number>;
export type DateOrder = 'auto' | 'ymd' | 'dmy' | 'mdy';

export const TEMPLATE_HEADER = ['Jump #', 'Date', 'Dropzone', 'Aircraft', 'Altitude (ft)', 'Freefall (s)', 'Jump type', 'Description'];
export const CSV_TEMPLATE =
	TEMPLATE_HEADER.join(',') +
	'\n' +
	['1', '2024-03-09', 'Skydive Demo DZ', 'Cessna 182', '10000', '45', 'Belly', '"First solo, stable exit"'].join(',') +
	'\n' +
	['2', '2024-03-10', 'Skydive Demo DZ', 'Cessna 182', '10000', '45', 'Belly', '2 way with coach'].join(',') +
	'\n';

/** Detect the delimiter from the first line (comma, semicolon or tab). */
export function detectDelimiter(text: string): string {
	const line = text.split(/\r?\n/, 1)[0] ?? '';
	const counts = [',', ';', '\t'].map((d) => [d, line.split(d).length] as const);
	counts.sort((a, b) => b[1] - a[1]);
	return counts[0][1] > 1 ? counts[0][0] : ',';
}

/** RFC 4180-ish parser: quotes, escaped quotes, CRLF, embedded newlines. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
	const src = text.replace(/^\uFEFF/, '');
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (quoted) {
			if (c === '"') {
				if (src[i + 1] === '"') {
					cell += '"';
					i++;
				} else quoted = false;
			} else cell += c;
			continue;
		}
		if (c === '"' && cell === '') quoted = true;
		else if (c === delimiter) {
			row.push(cell);
			cell = '';
		} else if (c === '\n' || c === '\r') {
			if (c === '\r' && src[i + 1] === '\n') i++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = '';
		} else cell += c;
	}
	if (cell !== '' || row.length) {
		row.push(cell);
		rows.push(row);
	}
	return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const SYNONYMS: Record<CsvField, RegExp> = {
	jumpNumber: /^(jump\s*(#|no\.?|num(ber)?)|#|no\.?|number|nr|jump)$/i,
	jumpDate: /^(date|jump\s*date|day|when)$/i,
	// also our own export's "Dropzone / location"
	location: /^(drop\s*zone|dz|location|place|site|where)(\s*name)?(\s*\/\s*(drop\s*zone|dz|location|place|site))?$/i,
	aircraft: /^(aircraft|plane|airplane|aeroplane|a\/c)(\s*(type|name|model))?$/i,
	altitudeFt: /^(exit\s*)?(alt(itude)?|height)(\s*\(?(ft|feet|m|met(er|re)s?)\)?)?$/i,
	freefallSeconds: /^(free\s*-?fall(\s*time)?|ff(\s*time)?|delay)(\s*\(?(s|sec|secs|seconds)\)?)?$/i,
	jumpType: /^(((sky)?dive|jump)\s*)?(type|discipline|kind)$|^type\s*of\s*((sky)?dive|jump)$/i,
	description: /^(jump\s*)?(description|desc|notes?|comments?|remarks?|details)(\s*\/\s*(description|notes?|comments?|remarks?))?$/i,
	// "Signed by", "Signer", "Signature", "Sign-off by" — not "Signed at"/"Signed on" (a date)
	signerName: /^(signed\s*(off\s*)?by|signer(\s*name)?|signature|sign[\s-]*off(\s*by)?)$/i,
	signerLicence: /^(signer'?s?\s*(licen[cs]e|lic\.?)(\s*(#|no\.?|num(ber)?))?|licen[cs]e\s*of\s*signer)$/i
};

/** Mapping for a file without a header: the template's column order (sign-off columns unmapped). */
export function defaultMapping(): CsvMapping {
	return Object.fromEntries(CSV_FIELDS.map((f, i) => [f, i < TEMPLATE_HEADER.length ? i : -1])) as CsvMapping;
}

/** Guess the mapping from a header row (falls back to the template's column order). */
export function autoMapping(header: string[]): CsvMapping {
	const m = Object.fromEntries(CSV_FIELDS.map((f) => [f, -1])) as CsvMapping;
	const used = new Set<number>();
	header.forEach((h, i) => {
		const name = h.trim().replace(/[_]+/g, ' ');
		for (const f of CSV_FIELDS) {
			if (m[f] === -1 && !used.has(i) && SYNONYMS[f].test(name)) {
				m[f] = i;
				used.add(i);
			}
		}
	});
	return m;
}

/** True when the first row looks like a header (no date-like cell and mostly letters). */
export function looksLikeHeader(row: string[]): boolean {
	return !row.some((c) => parseDate(c, 'auto') !== null) && row.filter((c) => /[a-z]/i.test(c)).length >= Math.ceil(row.length / 2);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');
function valid(y: number, m: number, d: number): string | null {
	if (y < 100) y += y < 70 ? 2000 : 1900;
	if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
	const s = `${y}-${pad(m)}-${pad(d)}`;
	const t = new Date(`${s}T00:00:00Z`);
	return t.getUTCDate() === d ? s : null;
}

/** Excel serial day numbers (1900 date system) between 1950 and 2100 — a date cell saved as a number. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** Parse common logbook date formats → YYYY-MM-DD (null when unparseable). */
export function parseDate(raw: string, order: DateOrder = 'auto'): string | null {
	const s = raw
		.trim()
		// a leading weekday ("Tue, 5 Mar 2024", "Tuesday 5 March 2024")
		.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '')
		// a trailing time, as spreadsheets save date-time cells ("05/03/2024 10:30", "… 9:05:00 AM")
		.replace(/[ T]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]\.?m\.?)?\s*(z|[+-]\d{2}:?\d{2})?$/i, '');
	if (!s) return null;
	if (/^\d{5}(\.\d+)?$/.test(s)) {
		const n = Math.floor(Number(s));
		return n >= 18264 && n <= 73050 ? new Date(EXCEL_EPOCH + n * 86_400_000).toISOString().slice(0, 10) : null;
	}
	let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/);
	if (m) return valid(+m[1], +m[2], +m[3]);
	m = s.match(/^(\d{1,2})[-/. ]([a-z]{3})[a-z]*\.?[-/. ,]+(\d{2,4})$/i);
	if (m && MONTHS.includes(m[2].toLowerCase())) return valid(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
	m = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})$/i);
	if (m && MONTHS.includes(m[1].toLowerCase())) return valid(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
	m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
	if (m) {
		const a = +m[1];
		const b = +m[2];
		const y = +m[3];
		if (order === 'mdy' || (order === 'auto' && b > 12 && a <= 12)) return valid(y, a, b);
		return valid(y, b, a);
	}
	return null;
}

/**
 * One date order for a whole file: "03/25/2024" anywhere means "03/04/2024" is 4 March too. Stays
 * `auto` (day first) when no row proves month-first, or when rows contradict each other.
 */
export function detectDateOrder(rows: string[][], mapping: CsvMapping): DateOrder {
	let monthFirst = false;
	for (const r of rows) {
		const raw = r[mapping.jumpDate] ?? '';
		const dmy = parseDate(raw, 'dmy');
		const mdy = parseDate(raw, 'mdy');
		if (dmy && !mdy) return 'auto';
		if (mdy && !dmy) monthFirst = true;
	}
	return monthFirst ? 'mdy' : 'auto';
}

/** "45", "45s", "45,5", "1:05" (m:ss), "1m 5s", "1m05", "~50" → seconds; null for ranges ("50-60") and other text. */
export function parseFreefall(raw: string): number | null {
	const s = raw
		.trim()
		.toLowerCase()
		.replace(/^(~|±|\+\/-|approx\.?|ca\.?|about|circa)\s*/, '');
	if (!s) return null;
	let m = s.match(/^(\d+):(\d{1,2})$/);
	if (m) return +m[1] * 60 + +m[2];
	m = s.match(/^(?:(\d+)\s*m(?:in(?:ute)?s?)?\.?)?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:s(?:ec(?:ond)?s?)?\.?)?)?$/);
	if (m && (m[1] || m[2])) return (+(m[1] ?? 0)) * 60 + Math.round(Number((m[2] ?? '0').replace(',', '.')));
	return null;
}

/** Shorthand people write in a type column (too short to look for in free text). First match wins. */
const TYPE_SHORTHAND: [RegExp, JumpType][] = [
	[/\b(cf|crew|canopy\s*(formations?|relative\s*work))\b/, 'crw'],
	[/\b(ff|vfs|vertical|free[\s-]*fly(ing)?|head[\s-]*(up|down)|sit([\s-]*fly(ing)?)?)\b/, 'freefly'],
	[/\b((fs|rw)[\s-]?\d*|relative\s*work|formations?|flat)\b/, 'belly'],
	[/\btrack\b/, 'tracking'],
	[/\b(ws|wing[\s-]*suit(ing)?)\b/, 'wingsuit'],
	[/\b(h\s*[&/+]\s*p|hnp|hop[\s-]*('?n'?|&|\+|and)?[\s-]*pop)\b/, 'hop_pop'],
	[/\b(s\/?l|static[\s-]*line)\b/, 'static_line'],
	[/\bcoach(ed)?\b/, 'coaching']
];

/** A type column's text → jump type; null when it isn't one we know. */
export function parseJumpType(raw: string): JumpType | null {
	const s = raw.trim().toLowerCase();
	if (!s) return null;
	if ((JUMP_TYPES as readonly string[]).includes(s)) return s as JumpType;
	for (const [t, label] of Object.entries(JUMP_TYPE_LABELS)) if (label.toLowerCase() === s) return t as JumpType;
	const known = inferJumpType(s);
	if (known) return known;
	const aff = Number(s.match(/\baff\D*(\d+)/)?.[1] ?? 0);
	if (aff >= 1 && aff <= 10) return aff <= 3 ? 'aff_1_3' : aff <= 7 ? 'aff_4_7' : 'aff_8_10';
	return TYPE_SHORTHAND.find(([re]) => re.test(s))?.[1] ?? null;
}

/** FNV-1a — stable short hash for CSV row refs. */
function fnv(s: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(36);
}

export type CsvConversion = { jumps: BJump[]; errors: { row: number; message: string }[] };

/** Reverse of csvCell's formula guard: "'-2 way" → "-2 way". */
function unguard(s: string): string {
	return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s;
}

/** Convert data rows (header passed separately, for its altitude unit) with a mapping into bundle jumps. */
export function rowsToJumps(rows: string[][], mapping: CsvMapping, order: DateOrder = 'auto', header: string[] | null = null): CsvConversion {
	if (order === 'auto') order = detectDateOrder(rows, mapping);
	// "Altitude (m)": bare numbers in that column are metres.
	const altitudeHeader = header?.[mapping.altitudeFt] ?? '';
	const metres = /\b(m|met(er|re)s?)\b/i.test(altitudeHeader) && !/ft|feet/i.test(altitudeHeader);
	const jumps: BJump[] = [];
	const errors: CsvConversion['errors'] = [];
	// Trimmed, with csvCell's formula guard undone so our own exports re-import unchanged.
	const get = (r: string[], f: CsvField) => (mapping[f] >= 0 ? unguard((r[mapping[f]] ?? '').trim()) : '');
	const seen = new Set<string>();
	rows.forEach((r, i) => {
		const rowNo = i + 1;
		const date = parseDate(get(r, 'jumpDate'), order);
		if (!date) {
			errors.push({ row: rowNo, message: `Row ${rowNo}: unreadable date "${get(r, 'jumpDate')}"` });
			return;
		}
		const numRaw = get(r, 'jumpNumber').replace(/[^\d]/g, '');
		const jumpNumber = numRaw ? Number(numRaw) : null;
		const description = get(r, 'description') || null;
		const typeRaw = get(r, 'jumpType');
		const type = typeRaw ? parseJumpType(typeRaw) : inferJumpType(description);
		const altitude = get(r, 'altitudeFt');
		const ref = jumpNumber ? `csv:${jumpNumber}:${date}` : `csv:${date}:${fnv(r.join('\u0001'))}`;
		if (seen.has(ref)) {
			errors.push({ row: rowNo, message: `Row ${rowNo}: duplicate of an earlier row` });
			return;
		}
		seen.add(ref);
		jumps.push({
			ref,
			jumpNumber: jumpNumber && jumpNumber > 0 ? jumpNumber : null,
			jumpDate: date,
			location: get(r, 'location') || null,
			aircraft: get(r, 'aircraft') || null,
			altitudeFt: altitudeFt(metres && /\d$/.test(altitude) ? `${altitude} m` : altitude),
			freefallSeconds: parseFreefall(get(r, 'freefallSeconds')),
			jumpType: type ?? (typeRaw ? 'other' : null),
			// A type we don't know ("Accuracy") is kept in the notes instead of being lost.
			description: typeRaw && !type ? [typeRaw, description].filter(Boolean).join(' · ') : description,
			// A sign-off recorded elsewhere (paper logbook, another app, our own export). Kept as text:
			// it is shown as an imported sign-off, never as a verified Log-Book signature.
			signerName: get(r, 'signerName').slice(0, 120) || null,
			signerLicence: get(r, 'signerLicence').slice(0, 60) || null
		});
	});
	return { jumps, errors };
}

/** Whole pipeline: CSV text → bundle for the signed-in jumper (person ref `self`). */
export function csvToBundle(
	text: string,
	opts: { mapping?: CsvMapping; hasHeader?: boolean; dateOrder?: DateOrder; name?: string } = {}
): { bundle: Bundle; errors: CsvConversion['errors']; header: string[] | null; mapping: CsvMapping } {
	const rows = parseCsv(text);
	const hasHeader = opts.hasHeader ?? (rows[0] ? looksLikeHeader(rows[0]) : false);
	const header = hasHeader ? rows[0] : null;
	const data = hasHeader ? rows.slice(1) : rows;
	const mapping = opts.mapping ?? (header ? autoMapping(header) : defaultMapping());
	const { jumps, errors } = rowsToJumps(data, mapping, opts.dateOrder, header);
	const bundle = emptyBundle('csv');
	bundle.people = [{ ref: 'self', name: opts.name ?? 'Me', ratings: [] }];
	bundle.jumper = { person: 'self', jumps, rigs: [], wallets: [] };
	return { bundle, errors, header, mapping };
}

// ── writing ──────────────────────────────────────────────────────────────────

export function csvCell(v: unknown): string {
	if (v == null) return '';
	let s = String(v);
	// Neutralise spreadsheet formula injection.
	if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
	return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
	return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
