/** Client-safe subtitle for the reports page's wallet card. */

export type WalletFlowTotals = { topupMinor: number; chargeMinor: number; refundMinor: number; staffPayMinor: number };

/**
 * "Net +R 1 200,00 · R 150,00 refunded · R 900,00 staff pay credited to wallets".
 * The staff pay part names where the money went: it only counts pay credited to staff
 * wallets, so it would read as contradicting the "Staff & pilot pay" tile when the
 * dropzone pays staff outside the wallet. It is left out then (setting off, nothing
 * credited); refunds are left out when there were none.
 */
export function walletFlowSummary(totals: WalletFlowTotals, staffPayToWallet: boolean, money: (minor: number) => string): string {
	const net = totals.topupMinor - totals.chargeMinor;
	const parts = [`Net ${net >= 0 ? '+' : ''}${money(net)}`];
	if (totals.refundMinor) parts.push(`${money(totals.refundMinor)} refunded`);
	if (staffPayToWallet || totals.staffPayMinor) parts.push(`${money(totals.staffPayMinor)} staff pay credited to wallets`);
	return parts.join(' · ');
}
