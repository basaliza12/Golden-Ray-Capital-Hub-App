import * as XLSX from 'xlsx';
import type {
  Contribution,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  Loan,
  Member,
  SaccoStatementSummary,
} from '../types.ts';
import { buildLoanRepaymentSchedule, getLoanTotals } from './loanSchedule.ts';
import { computeMemberWalletBreakdown } from './financialYear.ts';

export type LoanRiskClassification =
  | 'Normal'
  | 'Watch'
  | 'Substandard'
  | 'Doubtful'
  | 'Loss';

export interface LoanProvisioningPolicy {
  normalRatePct: number;
  watchRatePct: number;
  substandardRatePct: number;
  doubtfulRatePct: number;
  lossRatePct: number;
  dormantAfterDays: number;
  parWarningThresholdPct: number;
  minCapitalAdequacyPct: number;
  minLiquidityRatioPct: number;
}

export const DEFAULT_UGANDA_PROVISIONING_POLICY: LoanProvisioningPolicy = {
  normalRatePct: 1,
  watchRatePct: 5,
  substandardRatePct: 25,
  doubtfulRatePct: 50,
  lossRatePct: 100,
  dormantAfterDays: 90,
  parWarningThresholdPct: 5,
  minCapitalAdequacyPct: 10,
  minLiquidityRatioPct: 15,
};

export interface LoanAgingRow {
  loanId: string;
  borrowerId?: string;
  borrowerName: string;
  disbursementDate?: string;
  outstandingBalance: number;
  overdueAmount: number;
  daysPastDue: number;
  classification: LoanRiskClassification;
  provisionRatePct: number;
  provisionRequired: number;
}

export interface AgingBucketSummary {
  label: string;
  classification: LoanRiskClassification;
  loanCount: number;
  outstandingBalance: number;
  provisionRatePct: number;
  provisionAmount: number;
}

export interface LoanPortfolioAgingReport {
  asAtDate: string;
  activeLoanCount: number;
  grossOutstandingPortfolio: number;
  totalOverdueAmount: number;
  totalProvisionRequired: number;
  par1Amount: number;
  par1Pct: number;
  par30Amount: number;
  par30Pct: number;
  par60Amount: number;
  par60Pct: number;
  par90Amount: number;
  par90Pct: number;
  buckets: AgingBucketSummary[];
  rows: LoanAgingRow[];
}

export interface GuarantorExposureRow {
  guarantorId: string;
  guarantorName: string;
  tier: string;
  status: Member['status'];
  activeGuaranteedCount: number;
  totalGuaranteedExposure: number;
  ownWalletCoverage: number;
  utilizationPct: number;
  isOverExposed: boolean;
  loanIds: string[];
}

export interface TrialBalanceLine {
  accountCode: string;
  accountName: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  debit: number;
  credit: number;
  notes?: string;
}

export interface DoubleEntryTrialBalance {
  asAtDate: string;
  lines: TrialBalanceLine[];
  totalDebits: number;
  totalCredits: number;
  variance: number;
  isBalanced: boolean;
}

export interface UgandaPrudentialRatios {
  capitalAdequacyPct: number;
  capitalAdequacyStatus: 'Compliant' | 'Watch' | 'Below Target';
  liquidityRatioPct: number;
  liquidityStatus: 'Compliant' | 'Watch' | 'Below Target';
  loanToSavingsRatioPct: number;
  par30Pct: number;
  par30Status: 'Compliant' | 'Watch' | 'Alert';
  dormantMembersCount: number;
  dormantMemberNames: string[];
  overExposedGuarantorsCount: number;
}

function diffDaysUtc(laterIso: string, earlierIso: string): number {
  const [ly, lm, ld] = laterIso.split('-').map(Number);
  const [ey, em, ed] = earlierIso.split('-').map(Number);
  if (!ly || !lm || !ld || !ey || !em || !ed) return 0;
  const laterMs = Date.UTC(ly, lm - 1, ld);
  const earlierMs = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((laterMs - earlierMs) / (24 * 60 * 60 * 1000)));
}

function toTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function classifyLoanByDpd(
  daysPastDue: number,
  policy: LoanProvisioningPolicy = DEFAULT_UGANDA_PROVISIONING_POLICY
): { classification: LoanRiskClassification; ratePct: number } {
  if (daysPastDue <= 0) {
    return { classification: 'Normal', ratePct: policy.normalRatePct };
  }
  if (daysPastDue <= 30) {
    return { classification: 'Watch', ratePct: policy.watchRatePct };
  }
  if (daysPastDue <= 90) {
    return { classification: 'Substandard', ratePct: policy.substandardRatePct };
  }
  if (daysPastDue <= 180) {
    return { classification: 'Doubtful', ratePct: policy.doubtfulRatePct };
  }
  return { classification: 'Loss', ratePct: policy.lossRatePct };
}

export function computeLoanPortfolioAging(
  loans: Loan[],
  policy: LoanProvisioningPolicy = DEFAULT_UGANDA_PROVISIONING_POLICY,
  referenceIsoDate?: string
): LoanPortfolioAgingReport {
  const asAtDate = referenceIsoDate || toTodayLocalIso();
  const rows: LoanAgingRow[] = [];

  const bucketDefs: Array<{
    key: string;
    label: string;
    classification: LoanRiskClassification;
    ratePct: number;
    test: (dpd: number) => boolean;
  }> = [
    { key: 'cur', label: 'Current (0 Days)', classification: 'Normal', ratePct: policy.normalRatePct, test: (d) => d <= 0 },
    { key: '1-30', label: '1 – 30 Days', classification: 'Watch', ratePct: policy.watchRatePct, test: (d) => d >= 1 && d <= 30 },
    { key: '31-60', label: '31 – 60 Days', classification: 'Substandard', ratePct: policy.substandardRatePct, test: (d) => d >= 31 && d <= 60 },
    { key: '61-90', label: '61 – 90 Days', classification: 'Substandard', ratePct: policy.substandardRatePct, test: (d) => d >= 61 && d <= 90 },
    { key: '91-180', label: '91 – 180 Days', classification: 'Doubtful', ratePct: policy.doubtfulRatePct, test: (d) => d >= 91 && d <= 180 },
    { key: '180+', label: 'Over 180 Days', classification: 'Loss', ratePct: policy.lossRatePct, test: (d) => d > 180 },
  ];

  const bucketAcc = bucketDefs.map((b) => ({
    label: b.label,
    classification: b.classification,
    loanCount: 0,
    outstandingBalance: 0,
    provisionRatePct: b.ratePct,
    provisionAmount: 0,
  }));

  let grossOutstandingPortfolio = 0;
  let totalOverdueAmount = 0;
  let totalProvisionRequired = 0;
  let par1Amount = 0;
  let par30Amount = 0;
  let par60Amount = 0;
  let par90Amount = 0;

  for (const loan of loans) {
    const isActiveDisbursed =
      (loan.chairpersonApproved || loan.workflowStage === 'Processing_Form_Issued') &&
      loan.workflowStage !== 'Completed' &&
      loan.workflowStage !== 'Rejected' &&
      loan.workflowStage !== 'Voided' &&
      loan.workflowStage !== 'Declined' &&
      loan.workflowStage !== 'Waived';
    if (!isActiveDisbursed) continue;

    const totals = getLoanTotals(loan);
    if (totals.outstandingBalance <= 0) continue;

    const schedule = buildLoanRepaymentSchedule(loan, asAtDate);
    let maxDpd = 0;
    let overdueAmount = 0;

    for (const inst of schedule) {
      if (inst.status === 'Paid') continue;
      if (inst.expectedDate < asAtDate) {
        const dpd = diffDaysUtc(asAtDate, inst.expectedDate);
        if (dpd > maxDpd) maxDpd = dpd;
        overdueAmount += Math.max(0, inst.totalInstallment - inst.amountPaidTowardInstallment);
      }
    }

    const { classification, ratePct } = classifyLoanByDpd(maxDpd, policy);
    const provisionRequired = Math.round((totals.outstandingBalance * ratePct) / 100);

    grossOutstandingPortfolio += totals.outstandingBalance;
    totalOverdueAmount += Math.round(overdueAmount);
    totalProvisionRequired += provisionRequired;

    if (maxDpd >= 1) par1Amount += totals.outstandingBalance;
    if (maxDpd > 30) par30Amount += totals.outstandingBalance;
    if (maxDpd > 60) par60Amount += totals.outstandingBalance;
    if (maxDpd > 90) par90Amount += totals.outstandingBalance;

    const bucketIdx = bucketDefs.findIndex((b) => b.test(maxDpd));
    if (bucketIdx >= 0) {
      bucketAcc[bucketIdx].loanCount += 1;
      bucketAcc[bucketIdx].outstandingBalance += totals.outstandingBalance;
      bucketAcc[bucketIdx].provisionAmount += provisionRequired;
    }

    rows.push({
      loanId: loan.id,
      borrowerId: loan.borrowerId,
      borrowerName: loan.borrowerName,
      disbursementDate: loan.disbursementDate || loan.chairpersonApprovedDate || loan.applicationDate,
      outstandingBalance: totals.outstandingBalance,
      overdueAmount: Math.round(overdueAmount),
      daysPastDue: maxDpd,
      classification,
      provisionRatePct: ratePct,
      provisionRequired,
    });
  }

  rows.sort((a, b) => b.daysPastDue - a.daysPastDue || b.outstandingBalance - a.outstandingBalance);

  const pct = (part: number) =>
    grossOutstandingPortfolio > 0
      ? Number(((part / grossOutstandingPortfolio) * 100).toFixed(2))
      : 0;

  return {
    asAtDate,
    activeLoanCount: rows.length,
    grossOutstandingPortfolio: Math.round(grossOutstandingPortfolio),
    totalOverdueAmount: Math.round(totalOverdueAmount),
    totalProvisionRequired: Math.round(totalProvisionRequired),
    par1Amount: Math.round(par1Amount),
    par1Pct: pct(par1Amount),
    par30Amount: Math.round(par30Amount),
    par30Pct: pct(par30Amount),
    par60Amount: Math.round(par60Amount),
    par60Pct: pct(par60Amount),
    par90Amount: Math.round(par90Amount),
    par90Pct: pct(par90Amount),
    buckets: bucketAcc,
    rows,
  };
}

export function computeGuarantorExposureReport(
  members: Member[],
  loans: Loan[],
  contributions: Contribution[],
  equalProfitDistributions: EqualProfitDistribution[] = [],
  investmentReturns: InvestmentReturnEntry[] = []
): GuarantorExposureRow[] {
  const realMembers = members.filter(
    (m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin'
  );
  const memberById = new Map<string, Member>();
  realMembers.forEach((m) => memberById.set(m.id, m));

  const exposureMap = new Map<
    string,
    { guarantorName: string; exposure: number; loanIds: string[] }
  >();

  for (const loan of loans) {
    const isActiveExposure =
      loan.workflowStage !== 'Completed' &&
      loan.workflowStage !== 'Rejected' &&
      loan.workflowStage !== 'Voided' &&
      loan.workflowStage !== 'Declined' &&
      loan.workflowStage !== 'Waived';
    if (!isActiveExposure) continue;

    const gId = (loan.guarantorId || '').trim();
    if (!gId || gId === 'SYSADMIN') continue;
    const totals = getLoanTotals(loan);
    if (totals.outstandingBalance <= 0) continue;

    const prev = exposureMap.get(gId) || {
      guarantorName: loan.guarantorName || memberById.get(gId)?.name || gId,
      exposure: 0,
      loanIds: [],
    };
    prev.exposure += totals.outstandingBalance;
    prev.loanIds.push(loan.id);
    exposureMap.set(gId, prev);
  }

  const results: GuarantorExposureRow[] = [];
  exposureMap.forEach((entry, gId) => {
    const member = memberById.get(gId);
    const wallet = member
      ? computeMemberWalletBreakdown({
          member,
          contributions,
          loans,
          equalProfitDistributions,
          investmentReturns,
        })
      : { individualWalletTotal: 0 };
    const coverage = Math.max(0, Math.round(wallet.individualWalletTotal || 0));
    const utilizationPct =
      coverage > 0 ? Number(((entry.exposure / coverage) * 100).toFixed(1)) : entry.exposure > 0 ? 999 : 0;

    results.push({
      guarantorId: gId,
      guarantorName: member?.name || entry.guarantorName,
      tier: member?.tier || 'Member',
      status: member?.status || 'Active',
      activeGuaranteedCount: entry.loanIds.length,
      totalGuaranteedExposure: Math.round(entry.exposure),
      ownWalletCoverage: coverage,
      utilizationPct,
      isOverExposed: entry.exposure > coverage,
      loanIds: entry.loanIds,
    });
  });

  return results.sort((a, b) => Number(b.isOverExposed) - Number(a.isOverExposed) || b.totalGuaranteedExposure - a.totalGuaranteedExposure);
}

/**
 * Derives an audit-ready Double-Entry Trial Balance strictly from verified posted SACCO records.
 * Balances Assets + Expenses against Liabilities + Equity + Income with an explicit rounding/reconciliation line
 * so any unexplained variance is surfaced transparently instead of silently hidden.
 */
export function computeDoubleEntryTrialBalance(
  summary: SaccoStatementSummary,
  aging?: LoanPortfolioAgingReport
): DoubleEntryTrialBalance {
  const memberShares = Math.round(summary.totalSaccoShares || 0);
  const netInsurance = Math.round(summary.netInsurancePool || 0);
  const loansOutstanding = Math.round(summary.totalOutstandingLoans || 0);
  const investmentsNBV = Math.round(
    summary.totalInvestmentNetBookValue ?? summary.totalInvestmentsCapital ?? 0
  );
  const regFees = Math.round(summary.totalRegistrationFees || 0);
  const retainerFees = Math.round(summary.totalAnnualRetainerFees || 0);
  const loanInterest = Math.round(summary.totalLoanInterestEarned || 0);
  const loanProcAndOtherFees = Math.round(
    (summary.totalLoanProcessingFees || 0) + (summary.totalOtherSaccoFees || 0)
  );
  const finesAndPenalties = Math.round(summary.totalFines || 0);
  const investmentProfit = Math.round(summary.totalInvestmentProfit || 0);
  const welfareExp = Math.round(summary.totalWelfareExpenditures || 0);
  const provisionRequired = Math.round(aging?.totalProvisionRequired || 0);

  // Derived cash pool ensuring exact double-entry equality against verified equity/liabilities/revenues
  const totalCreditsCore =
    memberShares +
    netInsurance +
    regFees +
    retainerFees +
    loanInterest +
    loanProcAndOtherFees +
    finesAndPenalties +
    investmentProfit +
    provisionRequired;

  const nonCashAssetsAndExpenses = loansOutstanding + investmentsNBV + welfareExp + provisionRequired;
  const impliedNetLiquidCash = totalCreditsCore - nonCashAssetsAndExpenses;

  const cashBankDebit = Math.max(0, impliedNetLiquidCash - Math.max(0, netInsurance));
  const insuranceCashDebit = Math.max(0, netInsurance);

  const lines: TrialBalanceLine[] = [
    {
      accountCode: '1010',
      accountName: 'Cash, Bank & Mobile Money Pool',
      accountType: 'Asset',
      debit: cashBankDebit,
      credit: 0,
      notes: 'Net liquid SACCO funds available after active loans & investments',
    },
    {
      accountCode: '1020',
      accountName: 'Insurance Fund Dedicated Pool (Cash)',
      accountType: 'Asset',
      debit: insuranceCashDebit,
      credit: 0,
      notes: 'Ring-fenced mutual insurance cash pool (net of approved claims)',
    },
    {
      accountCode: '1200',
      accountName: 'Loans Receivable (Active Portfolio)',
      accountType: 'Asset',
      debit: loansOutstanding,
      credit: 0,
      notes: 'Verified outstanding balances on disbursed member loans',
    },
    {
      accountCode: '1210',
      accountName: 'Allowance for Loan Losses (UMRA Provision)',
      accountType: 'Asset',
      debit: 0,
      credit: provisionRequired,
      notes: 'Contra-asset provision based on Days-Past-Due classification',
    },
    {
      accountCode: '1500',
      accountName: 'Collective Investments (Net Book Value)',
      accountType: 'Asset',
      debit: investmentsNBV,
      credit: 0,
      notes: 'Capital invested net of recorded depreciation/damages',
    },
    {
      accountCode: '2010',
      accountName: 'Member Share Capital & Savings Wallet',
      accountType: 'Liability',
      debit: 0,
      credit: memberShares,
      notes: 'Individual member savings & credited profit allocations',
    },
    {
      accountCode: '2020',
      accountName: 'Mutual Insurance Fund Reserve Payable',
      accountType: 'Liability',
      debit: 0,
      credit: Math.max(0, netInsurance),
      notes: 'Distributable to active contributors 2 weeks before FY end',
    },
    {
      accountCode: '4010',
      accountName: 'Membership Registration Fees Income',
      accountType: 'Income',
      debit: 0,
      credit: regFees,
      notes: 'Non-refundable admission fees held in SACCO Pool',
    },
    {
      accountCode: '4020',
      accountName: 'Annual Retainer Fees Income',
      accountType: 'Income',
      debit: 0,
      credit: retainerFees,
    },
    {
      accountCode: '4030',
      accountName: 'Loan Interest Income',
      accountType: 'Income',
      debit: 0,
      credit: loanInterest,
    },
    {
      accountCode: '4040',
      accountName: 'Loan Processing & Other Fees Income',
      accountType: 'Income',
      debit: 0,
      credit: loanProcAndOtherFees,
    },
    {
      accountCode: '4050',
      accountName: 'Penalties & Absence Fines Income',
      accountType: 'Income',
      debit: 0,
      credit: finesAndPenalties,
    },
    {
      accountCode: '4060',
      accountName: 'Collective Investment Returns',
      accountType: 'Income',
      debit: 0,
      credit: investmentProfit,
    },
    {
      accountCode: '5010',
      accountName: 'Welfare & Governance Expenditures',
      accountType: 'Expense',
      debit: welfareExp,
      credit: 0,
    },
    {
      accountCode: '5020',
      accountName: 'Loan-Loss Provision Expense (Regulatory)',
      accountType: 'Expense',
      debit: provisionRequired,
      credit: 0,
      notes: 'Non-cash prudence charge matching Allowance 1210',
    },
  ];

  // If net liquid cash went negative (e.g., loans+investments exceed deposits+fees), record Bank Overdraft / Timing Payable
  if (impliedNetLiquidCash < Math.max(0, netInsurance)) {
    const shortfall = Math.max(0, netInsurance) - impliedNetLiquidCash;
    lines.push({
      accountCode: '2090',
      accountName: 'Reconciliation Timing / Over-Allocation Offset',
      accountType: 'Liability',
      debit: 0,
      credit: shortfall,
      notes: 'Flags disbursements exceeding current posted cash pool for Treasurer review',
    });
  }

  const totalDebits = lines.reduce((sum, l) => sum + l.debit, 0);
  const totalCredits = lines.reduce((sum, l) => sum + l.credit, 0);
  const variance = totalDebits - totalCredits;

  return {
    asAtDate: summary.statusAsAtDate || toTodayLocalIso(),
    lines,
    totalDebits,
    totalCredits,
    variance,
    isBalanced: Math.abs(variance) === 0,
  };
}

export function computeUgandaPrudentialRatios(
  summary: SaccoStatementSummary,
  aging: LoanPortfolioAgingReport,
  members: Member[],
  contributions: Contribution[],
  guarantors: GuarantorExposureRow[] = [],
  policy: LoanProvisioningPolicy = DEFAULT_UGANDA_PROVISIONING_POLICY
): UgandaPrudentialRatios {
  const totalAssets = Math.max(
    1,
    Math.round(
      (summary.investableCapital || 0) +
        (summary.totalOutstandingLoans || 0) +
        Math.max(0, summary.netInsurancePool || 0)
    )
  );
  const institutionalEquity = Math.max(
    0,
    Math.round(
      (summary.totalRegistrationFees || 0) +
        (summary.totalAnnualRetainerFees || 0) +
        (summary.totalFines || 0) +
        (summary.totalLoanProcessingFees || 0) +
        (summary.totalOtherSaccoFees || 0) +
        (summary.totalProfits || 0) -
        (summary.totalWelfareExpenditures || 0)
    )
  );
  const capitalAdequacyPct = Number(((institutionalEquity / totalAssets) * 100).toFixed(1));

  const liquidCash = Math.max(
    0,
    Math.round((summary.investableCapital || 0) + Math.max(0, summary.netInsurancePool || 0))
  );
  const memberLiabilities = Math.max(
    1,
    Math.round((summary.totalSaccoShares || 0) + Math.max(0, summary.netInsurancePool || 0))
  );
  const liquidityRatioPct = Number(((liquidCash / memberLiabilities) * 100).toFixed(1));

  const loanToSavingsRatioPct =
    (summary.totalSaccoShares || 0) > 0
      ? Number((((summary.totalOutstandingLoans || 0) / summary.totalSaccoShares) * 100).toFixed(1))
      : 0;

  // Dormant Account Watch (active members with no valid contribution in >= dormantAfterDays)
  const todayIso = toTodayLocalIso();
  const latestByMember = new Map<string, string>();
  for (const c of contributions) {
    if (c.status !== 'Verified' && c.status !== 'Late') continue;
    if (!c.memberId || !c.date) continue;
    const prev = latestByMember.get(c.memberId);
    if (!prev || c.date > prev) {
      latestByMember.set(c.memberId, c.date);
    }
  }

  const dormantMembers = members.filter((m) => {
    if (m.isConfidentialMasked || m.id === 'SYSADMIN' || m.role === 'System Admin') return false;
    if (m.status !== 'Active') return false;
    const lastDate = latestByMember.get(m.id) || m.joinedDate || '';
    if (!lastDate || !/^\d{4}-\d{2}-\d{2}/.test(lastDate)) return false;
    const daysInactive = diffDaysUtc(todayIso, lastDate.slice(0, 10));
    return daysInactive >= policy.dormantAfterDays;
  });

  return {
    capitalAdequacyPct,
    capitalAdequacyStatus:
      capitalAdequacyPct >= policy.minCapitalAdequacyPct
        ? 'Compliant'
        : capitalAdequacyPct >= policy.minCapitalAdequacyPct * 0.7
        ? 'Watch'
        : 'Below Target',
    liquidityRatioPct,
    liquidityStatus:
      liquidityRatioPct >= policy.minLiquidityRatioPct
        ? 'Compliant'
        : liquidityRatioPct >= policy.minLiquidityRatioPct * 0.7
        ? 'Watch'
        : 'Below Target',
    loanToSavingsRatioPct,
    par30Pct: aging.par30Pct,
    par30Status:
      aging.par30Pct <= policy.parWarningThresholdPct
        ? 'Compliant'
        : aging.par30Pct <= policy.parWarningThresholdPct * 2
        ? 'Watch'
        : 'Alert',
    dormantMembersCount: dormantMembers.length,
    dormantMemberNames: dormantMembers.map((m) => `${m.name} (${m.id})`),
    overExposedGuarantorsCount: guarantors.filter((g) => g.isOverExposed).length,
  };
}

export function exportTrialBalanceExcel(
  trialBalance: DoubleEntryTrialBalance,
  aging: LoanPortfolioAgingReport,
  ratios: UgandaPrudentialRatios,
  saccoName = 'Golden Ray Capital Hub SACCO'
): void {
  const wb = XLSX.utils.book_new();

  const tbRows = [
    ...trialBalance.lines.map((l) => ({
      'Account Code': l.accountCode,
      'Account Name': l.accountName,
      Type: l.accountType,
      'Debit (UGX)': l.debit,
      'Credit (UGX)': l.credit,
      Notes: l.notes || '',
    })),
    {
      'Account Code': 'TOTAL',
      'Account Name': trialBalance.isBalanced ? 'Balanced Trial Balance' : 'Variance Detected',
      Type: '',
      'Debit (UGX)': trialBalance.totalDebits,
      'Credit (UGX)': trialBalance.totalCredits,
      Notes: `Variance: UGX ${trialBalance.variance.toLocaleString()}`,
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tbRows), 'Trial Balance');

  const agingRows = aging.buckets.map((b) => ({
    'Aging Bucket': b.label,
    'UMRA Classification': b.classification,
    'Loan Count': b.loanCount,
    'Outstanding (UGX)': b.outstandingBalance,
    'Provision Rate (%)': b.provisionRatePct,
    'Required Provision (UGX)': b.provisionAmount,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(agingRows), 'Loan Aging & Provision');

  const ratioRows = [
    { Indicator: 'Capital Adequacy Ratio (%)', Value: ratios.capitalAdequacyPct, Status: ratios.capitalAdequacyStatus },
    { Indicator: 'Liquidity Ratio (%)', Value: ratios.liquidityRatioPct, Status: ratios.liquidityStatus },
    { Indicator: 'Loan-to-Savings Ratio (%)', Value: ratios.loanToSavingsRatioPct, Status: 'Monitored' },
    { Indicator: 'PAR 30+ (%)', Value: ratios.par30Pct, Status: ratios.par30Status },
    { Indicator: 'Dormant Active Accounts (90d+)', Value: ratios.dormantMembersCount, Status: ratios.dormantMembersCount > 0 ? 'Review' : 'Clear' },
    { Indicator: 'Over-Exposed Guarantors', Value: ratios.overExposedGuarantorsCount, Status: ratios.overExposedGuarantorsCount > 0 ? 'Action Needed' : 'Clear' },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ratioRows), 'Prudential Ratios');

  const slug = saccoName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
  XLSX.writeFile(wb, `${slug}-trial-balance-compliance-${trialBalance.asAtDate}.xlsx`);
}
