import { error } from '@sveltejs/kit';
import { getPasaDoc, outline, PASA_DOC_IDS, searchPasaDoc } from '#lib/server/pasa-docs/index.ts';
import { highlightTerms } from '#lib/pasa-docs/query.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const pending = getPasaDoc(params.doc);
	if (!pending) error(404, 'Not found');
	const doc = await pending;
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const result = q ? searchPasaDoc(doc, q) : null;
	// Nothing (or only partial matches) here: say if the other manual has it ("cat 2" is in the SOPs, not the MOP).
	const elsewhere =
		result && (result.total === 0 || result.partial)
			? (
					await Promise.all(
						PASA_DOC_IDS.filter((id) => id !== doc.id).map(async (id) => {
							const other = await getPasaDoc(id)!;
							const r = searchPasaDoc(other, q, 1);
							return { id, short: other.short, total: r.partial ? 0 : r.total };
						})
					)
				).filter((o) => o.total > 0)
			: [];
	return {
		doc: { id: doc.id, title: doc.title, short: doc.short, revision: doc.revision, source: doc.source },
		outline: outline(doc),
		q,
		terms: highlightTerms(q),
		result,
		elsewhere
	};
};
