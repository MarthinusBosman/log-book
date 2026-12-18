import { json } from '@sveltejs/kit';
import { getPasaDoc, PASA_DOC_IDS } from '#lib/server/pasa-docs/index.ts';
import type { RequestHandler } from './$types';

/**
 * What /pasa-sw.js saves for offline use: every /pasa page and figure, plus a version that only
 * changes when a PASA document (or the converter) changes, so phones re-download only then.
 */
export const GET: RequestHandler = async () => {
	const docs = await Promise.all(PASA_DOC_IDS.map((id) => getPasaDoc(id)!));
	const pages = ['/pasa'];
	const assets = new Set<string>(['/pasa-search.js', '/pasa-recent.js', '/pasa-crumbs.js', '/pasa-offline.js']);
	for (const d of docs) {
		pages.push(`/pasa/${d.id}`);
		for (const s of d.sections) {
			pages.push(`/pasa/${d.id}/${s.id}`);
			for (const b of s.blocks) if (b.t === 'img') assets.add(b.src);
		}
	}
	const version = docs.map((d) => `${d.id}:${d.source.sha256.slice(0, 12)}:${d.converter}`).join(',');
	return json({ version, pages, assets: [...assets] }, { headers: { 'cache-control': 'no-cache' } });
};
