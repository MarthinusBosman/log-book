import type { DocConfig } from './structure.ts';

/** The PASA documents mirrored on /pasa. Add a document here, then run `bun run pasa:update`. */
export const SOURCES: DocConfig[] = [
	{
		id: 'sop',
		title: 'PASA Standard Operating Procedures',
		short: 'SOPs',
		url: 'https://www.para.co.za/Files/PASA%20Standard%20Operating%20Procedures.pdf',
		skipPages: [1],
		sections: 'label',
		front: { id: 'amendments', title: 'Amendments and Notice' },
		revision: (text) => {
			const revs = [...text.matchAll(/\bRevision\s+(\d{1,2})\b/g)].map((m) => Number(m[1]));
			return revs.length ? `Revision ${Math.max(...revs)}` : null;
		}
	},
	{
		id: 'mop',
		title: 'PASA Manual of Procedures',
		short: 'MOP',
		url: 'https://www.para.co.za/Files/PASA%20Manual%20of%20Procedures.pdf',
		skipPages: [1],
		sections: 'numbered',
		// Approval page, effective-pages stamp and the Accountable Manager's statement: signatures.
		noFigures: [2, 4, 5],
		dropSections: /^table of contents$/i,
		revision: (text) => {
			const rev = /Revision number:?\s*(\d+)/i.exec(text)?.[1];
			const date = /Effective Date:?\s*(\d{1,2} [A-Z][a-z]+ \d{4})/.exec(text)?.[1];
			return rev ? `Revision ${rev}${date ? `, effective ${date}` : ''}` : null;
		}
	}
];
