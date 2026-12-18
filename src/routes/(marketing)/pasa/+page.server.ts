import { getPasaDoc, PASA_DOC_IDS, searchPasaDoc } from '#lib/server/pasa-docs/index.ts';
import { highlightTerms } from '#lib/pasa-docs/query.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const docs = await Promise.all(PASA_DOC_IDS.map((id) => getPasaDoc(id)!));
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const results = q
		? docs
				.map((d) => ({ id: d.id, short: d.short, ...searchPasaDoc(d, q, 30) }))
				// The manual that has it first; one with nothing found goes last.
				.sort((a, b) => Number(!a.total || !!a.partial) - Number(!b.total || !!b.partial))
		: null;
	return {
		docs: docs.map((d) => ({
			id: d.id,
			title: d.title,
			short: d.short,
			revision: d.revision,
			pages: d.source.pages,
			sections: d.sections.length,
			url: d.source.url
		})),
		q,
		terms: highlightTerms(q),
		results
	};
};
