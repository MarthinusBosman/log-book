import { describe, expect, test } from 'bun:test';
import { reportCsv, tandemMoneyCsv, type ReportData } from './reports.ts';
import type { TandemMoneyRow } from '#lib/server/domain/staff-admin.ts';

describe('reportCsv staff', () => {
	test('pilots get a Loads flown count instead of looking like zero-jump staff', () => {
		const d = {
			jumps: {
				perStaff: [
					{ userId: null, name: 'Pat', slots: 0, loads: 3, payMinor: 150000 },
					{ userId: 'u1', name: 'Tia', slots: 2, loads: 0, payMinor: 80000 }
				]
			}
		} as unknown as ReportData;
		const lines = reportCsv('staff', d, 'ZAR').trim().split(/\r?\n/);
		expect(lines[0]).toBe('Staff member,Staff slots,Loads flown,Pay (ZAR)');
		expect(lines[1]).toBe('Pat,0,3,1500.00');
		expect(lines[2]).toBe('Tia,2,0,800.00');
	});
});

describe('tandemMoneyCsv', () => {
	test('one line per payment or refund, refunds negative, text guarded', () => {
		const rows: TandemMoneyRow[] = [
			{ day: '2026-11-14', time: '10:05', type: 'Payment', method: 'Cash', amountMinor: 250000, names: 'Lee', confirmations: 'AB12', jumpDate: '2026-11-14', reference: null, reason: null, recordedBy: 'Owner' },
			{ day: '2026-11-15', time: '09:00', type: 'Refund', method: 'Paystack', amountMinor: -40000, names: 'Ann; Ben', confirmations: 'C1; C2', jumpDate: '2026-11-14', reference: 'tx-1', reason: '=Overpaid, sorry', recordedBy: null }
		];
		const lines = tandemMoneyCsv(rows, 'ZAR').trim().split(/\r?\n/);
		expect(lines[0]).toBe('Date,Time,Type,Method,Amount (ZAR),Name,Confirmation,Jump date,Reference,Reason,Recorded by');
		expect(lines[1]).toBe('2026-11-14,10:05,Payment,Cash,2500.00,Lee,AB12,2026-11-14,,,Owner');
		expect(lines[2]).toBe(`2026-11-15,09:00,Refund,Paystack,-400.00,Ann; Ben,C1; C2,2026-11-14,tx-1,"'=Overpaid, sorry",`);
	});
});
