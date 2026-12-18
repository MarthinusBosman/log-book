/**
 * Short labels for breadcrumbs and search results: "FS › Cat II › Jump 4" instead of
 * "Section 6: Formation Skydiving › 4 Category II Jump Programme › Jump 4". Client-safe.
 */

/** Section titles people know by their acronym or a shorter name. */
const SECTION_SHORT: Record<string, string> = {
	'accelerated freefall': 'AFF',
	'intermediate skills programme': 'ISP',
	'formation skydiving': 'FS',
	'artistic events': 'AE',
	'canopy formation': 'CF',
	'freefall style, accuracy landing and para-ski': 'Style & Accuracy',
	'canopy piloting': 'CP',
	'pasa professional exhibition (pro) rating': 'PRO rating',
	'suggested jumpmaster certification course outline': 'JM course',
	'dz operating procedures': 'DZ procedures',
	'handy tips for new jump pilots': 'Jump pilots',
	'common abbreviations used in this manual': 'Abbreviations',
	'basic safety requirements': 'Basic safety',
	'extraordinary activities': 'Extraordinary activities',
	'duties and responsibilities of personnel': 'Duties',
	'control, amendment and distribution': 'Amendments',
	'authorisations or delegations granted': 'Delegations',
	'accountable manager statement': 'AM statement'
};

export function sectionShort(title: string): string {
	const known = SECTION_SHORT[title.toLowerCase().trim()];
	if (known) return known;
	return title.length > 28 ? `${title.slice(0, 26).replace(/\s+\S*$/, '')}…` : title;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** "Category II Jump Programme" → "Cat II", "Level Seven Skydive – Solo Skydive" → "Level 7". */
export function headingShort(text: string): string {
	let s = text.replace(/\s+/g, ' ').trim().replace(/:$/, '');
	// "Formation Skydiving (FS)" → "FS": the acronym is what people say.
	const acronym = /\(([A-Z][A-Za-z&]{1,5})\)$/.exec(s);
	if (acronym && s.length > acronym[0].length + 2) return acronym[1];
	s = s.replace(/\bCategory\b/g, 'Cat').replace(/\bcategory\b/g, 'cat');
	s = s.replace(/^(Cat [IVX]+) (?:Jump )?Programme$/i, '$1');
	s = s.replace(/^Level (\w+) Skydive\b.*$/i, (m, w: string) => {
		const n = NUMBER_WORDS.indexOf(w.toLowerCase());
		return `Level ${n >= 0 ? n : w}`;
	});
	// "Jump 1: Proximity", "Jump 3 - Sashay Wing Rotations - No Grip": keep the name, short.
	if (s.length > 32) {
		const head = s.split(/\s[–—-]\s|:\s/)[0];
		s = head.length >= 6 && head.length < s.length ? head : `${s.slice(0, 30).replace(/\s+\S*$/, '')}…`;
	}
	return s;
}

/** "Objective", "Jump Sequence:" and friends: labels inside a heading, not places to go to. */
export const LABEL_HEADING = /^(?:objectives?|jump sequence|sequence|notes?|presentation|equipment|revision|test and consolidation|briefing|debrief(?:ing)?|immediately|evaluation questions.*)\s*:?$/i;
