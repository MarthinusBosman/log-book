import { error } from '@sveltejs/kit';
import { getPasaDoc, outline } from '#lib/server/pasa-docs/index.ts';
import { highlightTerms } from '#lib/pasa-docs/query.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const pending = getPasaDoc(params.doc);
	if (!pending) error(404, 'Not found');
	const doc = await pending;
	const index = doc.sections.findIndex((s) => s.id === params.section);
	if (index < 0) error(404, 'Not found');
	const section = doc.sections[index];
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const nav = (i: number) => {
		const s = doc.sections[i];
		return s ? { id: s.id, num: s.num ?? null, title: s.title } : null;
	};
	return {
		doc: { id: doc.id, title: doc.title, short: doc.short, revision: doc.revision, source: doc.source },
		outline: outline(doc),
		section,
		prev: nav(index - 1),
		next: nav(index + 1),
		q,
		terms: highlightTerms(q),
		sectionIds: doc.sections.map((s) => s.id)
	};
};
