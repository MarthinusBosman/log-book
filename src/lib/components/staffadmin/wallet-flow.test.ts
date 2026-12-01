import { describe, expect, test } from 'bun:test';
import { walletFlowSummary } from './wallet-flow.ts';

const money = (m: number) => `R ${(m / 100).toFixed(2)}`;
const totals = { topupMinor: 100000, chargeMinor: 40000, refundMinor: 0, staffPayMinor: 0 };

describe('walletFlowSummary', () => {
	test('staff pay is left out when the DZ pays staff outside the wallet', () => {
		expect(walletFlowSummary(totals, false, money)).toBe('Net +R 600.00');
	});

	test('staff pay names the wallets when the DZ credits them (even R 0)', () => {
		expect(walletFlowSummary(totals, true, money)).toBe('Net +R 600.00 · R 0.00 staff pay credited to wallets');
		expect(walletFlowSummary({ ...totals, staffPayMinor: 90000 }, false, money)).toBe('Net +R 600.00 · R 900.00 staff pay credited to wallets');
	});

	test('refunds show when there were any; a negative net has no plus sign', () => {
		expect(walletFlowSummary({ ...totals, chargeMinor: 150000, refundMinor: 15000 }, false, money)).toBe('Net R -500.00 · R 150.00 refunded');
	});
});
