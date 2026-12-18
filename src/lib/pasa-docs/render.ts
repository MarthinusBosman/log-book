import type { Block } from './types.ts';

type Li = Extract<Block, { t: 'li' }>;

/** What the section page renders: blocks, with runs of list items grouped into one list. */
export type Item = ({ kind: 'block'; block: Exclude<Block, Li> } | { kind: 'list'; items: Li[] }) & {
	/** Set on the first item that starts on a new PDF page (for "PDF p. N" markers). */
	page?: number;
};

export function groupBlocks(blocks: Block[]): Item[] {
	const out: Item[] = [];
	let page = 0;
	for (const b of blocks) {
		const newPage = b.p > page ? b.p : undefined;
		page = Math.max(page, b.p);
		const last = out.at(-1);
		if (b.t === 'li') {
			if (last?.kind === 'list' && !newPage) last.items.push(b);
			else out.push({ kind: 'list', items: [b], ...(newPage ? { page: newPage } : {}) });
			continue;
		}
		out.push({ kind: 'block', block: b, ...(newPage ? { page: newPage } : {}) });
	}
	return out;
}
