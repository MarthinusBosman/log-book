import { error } from '@sveltejs/kit';
import { getPasaDoc, outline, searchPasaDoc } from '#lib/server/pasa-docs/index.ts';
import { highlightTerms } from '#lib/pasa-docs/query.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const pending = getPasaDoc(params.doc);
	if (!pending) error(404, 'Not found');
	const doc = await pending;
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const result = q ? searchPasaDoc(doc, q) : null;
	return {
		doc: { id: doc.id, title: doc.title, short: doc.short, revision: doc.revision, source: doc.source },
		outline: outline(doc),
		q,
		terms: highlightTerms(q),
		result
	};
};
