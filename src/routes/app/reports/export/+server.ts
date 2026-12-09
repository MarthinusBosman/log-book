import { error } from '@sveltejs/kit';
import { CSV_KINDS, TANDEM_MONEY_KIND, reportCsv, reportData, tandemMoneyCsv, type CsvKind } from '#lib/server/staffadmin/reports.ts';
import { tandemMoneyRows } from '#lib/server/domain/staff-admin.ts';
import { csvResponse } from '#lib/server/staffadmin/csv.ts';
import { rangeFromUrl, requirePage } from '#lib/server/staffadmin/context.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const ctx = await requirePage(event, 'reports.view');
	const kind = event.url.searchParams.get('kind') ?? '';
	if (kind !== TANDEM_MONEY_KIND && !CSV_KINDS.includes(kind as CsvKind)) error(400, 'Unknown report');
	const { from, to } = rangeFromUrl(event.url, ctx.today, 30);
	const file = `${kind}-${ctx.dz.slug}-${from}_${to}.csv`;
	if (kind === TANDEM_MONEY_KIND) {
		return csvResponse(file, tandemMoneyCsv(await tandemMoneyRows(event.locals.db, ctx.dz.id, from, to), ctx.dz.currency));
	}
	const data = await reportData(event.locals.db, ctx.dz.id, from, to);
	return csvResponse(file, reportCsv(kind as CsvKind, data, ctx.dz.currency));
};
