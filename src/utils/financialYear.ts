import type {
  Contribution,
  EqualProfitDistribution,
  Investment,
  InvestmentReturnEntry,
  Loan,
  Member,
  SaccoStatementSummary,
  WelfareClaim,
  WelfareExpenditure,
} from '../types.ts';
import { ANNUAL_RETAINER_FEE, REGISTRATION_FEE } from '../types.ts';
import { getLoanTotals } from './loanSchedule.ts';
import { filterNonClaimWelfareExpenditures } from './welfareGuards.ts';

export interface SaccoFinancialYearSchedule {
  financialYear: string;
  fyStartDate: string;
  fyEndDate: string;
  votingDate: string; // Exactly 2 weeks (14 days) prior to Financial Year end
  committeeHandoverDate: string; // Start of new SACCO financial year
  insurancePayoutDate: string; // Exactly 2 weeks (14 days) prior to Financial Year end (Article 14.2)
  sharesPayoutDate: string; // Financial Year end (Article 14.1)
}

export interface MemberWalletBreakdown {
  weeklySavings: number;
  sharedInvestmentProfitsCredited: number;
  sharedInvestmentProfitsVoucher: number;
  sharedInvestmentProfitsTotal: number;
  individualWalletTotal: number;
  insurancePoolBalance: number;
  registrationFeePaid: number;
  finesPaid: number;
  retainerFeesPaid: number;
  loanProcessingFeesPaid: number;
  otherSaccoFeesPaid: number;
  saccoPoolTotalRemitted: number;
}

function getContributionFineAmount(c: Contribution): number {
  const rcpt = (c.receiptNumber || '').toUpperCase();
  const isFineCategory =
    c.voucherCategory === 'Meeting & Late Fine' || rcpt.startsWith('FIN-');
  if (isFineCategory) {
    return Math.max(0, c.penaltyAmount || 0, c.amountPaid || 0);
  }
  return Math.max(0, c.penaltyAmount || 0);
}

/**
 * Computes a member's strict 3-pool separation:
 * 1. Individual Wallet: ONLY weekly share savings + shared investment profits (NO registration fee, NO fines, NO insurance fees)
 * 2. Specific Insurance Pool: Member's mandatory weekly insurance contributions (handled in dedicated Insurance Pool)
 * 3. SACCO Pool Remittances: Registration fee, fines/penalties, annual retainers, and loan processing fees
 */
export function computeMemberWalletBreakdown(params: {
  member: Member;
  contributions?: Contribution[];
  loans?: Loan[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
}): MemberWalletBreakdown {
  const {
    member,
    contributions = [],
    loans = [],
    equalProfitDistributions = [],
    investmentReturns = [],
  } = params;

  const memberContribs = contributions.filter((c) => c.memberId === member.id);
  const memberLoans = loans.filter(
    (l) =>
      l.borrowerId === member.id ||
      (l.borrowerName || '').trim().toLowerCase() === (member.name || '').trim().toLowerCase()
  );

  // Shared profits credited directly to member's sharesTotal vs payout vouchers
  let rawCreditedFromEqualDist = 0;
  let sharedVoucherProfits = 0;
  for (const dist of equalProfitDistributions) {
    const alloc = dist.allocations?.find((a) => a.memberId === member.id);
    if (!alloc) continue;
    if (dist.creditMode === 'Credit_Member_Shares') {
      rawCreditedFromEqualDist += alloc.equalAmount || 0;
    } else {
      sharedVoucherProfits += alloc.equalAmount || 0;
    }
  }

  let rawCreditedFromRoiReturns = 0;
  if (member.id !== 'SYSADMIN' && member.status === 'Active') {
    for (const ret of investmentReturns) {
      if (ret.distributedImmediately && (ret.equalSharePerMember || 0) > 0) {
        rawCreditedFromRoiReturns += ret.equalSharePerMember || 0;
      }
    }
  }

  const sharesTotal = Math.max(0, member.sharesTotal || 0);
  const rawCreditedProfits = rawCreditedFromEqualDist + rawCreditedFromRoiReturns;
  const sharedInvestmentProfitsCredited = Math.min(sharesTotal, rawCreditedProfits);
  const weeklySavings = Math.max(0, sharesTotal - sharedInvestmentProfitsCredited);
  const sharedInvestmentProfitsTotal = sharedInvestmentProfitsCredited + sharedVoucherProfits;
  const individualWalletTotal = weeklySavings + sharedInvestmentProfitsTotal;

  const insurancePoolBalance = Math.max(0, member.insuranceFundTotal || 0);

  const regVoucherTotal = memberContribs
    .filter(
      (c) =>
        c.voucherCategory === 'Registration Fee' ||
        (c.receiptNumber || '').toUpperCase().startsWith('REG-') ||
        (c.receiptNumber || '').toUpperCase().startsWith('RCT-REG-')
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid ?? REGISTRATION_FEE), 0);
  const registrationFeePaid = member.registrationPaid
    ? Math.max(member.membershipFeeAmount ?? REGISTRATION_FEE, regVoucherTotal)
    : regVoucherTotal;

  const contributionFines = memberContribs.reduce(
    (sum, c) => sum + getContributionFineAmount(c),
    0
  );
  const validMemberLoans = memberLoans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Waived'
  );
  const loanPenalties = validMemberLoans.reduce(
    (sum, l) => sum + Math.max(0, l.penaltyAmountAccrued || 0),
    0
  );
  const finesPaid = contributionFines + loanPenalties;

  const retainerFeesPaid = memberContribs
    .filter(
      (c) =>
        c.voucherCategory === 'Annual Retainer Fee' ||
        (c.receiptNumber || '').toUpperCase().startsWith('RET-')
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid ?? ANNUAL_RETAINER_FEE), 0);

  const loanProcessingFeesPaid = memberContribs
    .filter(
      (c) =>
        c.voucherCategory === 'Loan Processing Fee' ||
        (c.receiptNumber || '').toUpperCase().startsWith('LPF-')
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid || 0), 0);

  const otherSaccoFeesPaid = memberContribs
    .filter(
      (c) =>
        c.voucherCategory === 'Other Payment' &&
        (c.shareAmount || 0) === 0 &&
        (c.insuranceAmount || 0) === 0
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid || 0), 0);

  const saccoPoolTotalRemitted =
    registrationFeePaid +
    finesPaid +
    retainerFeesPaid +
    loanProcessingFeesPaid +
    otherSaccoFeesPaid;

  return {
    weeklySavings,
    sharedInvestmentProfitsCredited,
    sharedInvestmentProfitsVoucher: sharedVoucherProfits,
    sharedInvestmentProfitsTotal,
    individualWalletTotal,
    insurancePoolBalance,
    registrationFeePaid,
    finesPaid,
    retainerFeesPaid,
    loanProcessingFeesPaid,
    otherSaccoFeesPaid,
    saccoPoolTotalRemitted,
  };
}

/**
 * Computes Golden Ray Capital Hub SACCO Financial Year schedule in reference to SACCO Start Date.
 * Management Committee term: 1 year. Voting happens 2 weeks to end of SACCO financial year.
 * New committee takes over at the start of new SACCO financial year.
 */
function formatLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getSaccoFinancialYearSchedule(referenceDate = new Date(), saccoStartDateStr = '2025-01-01'): SaccoFinancialYearSchedule {
  const [sYear, sMonth, sDay] = (saccoStartDateStr && /^\d{4}-\d{2}-\d{2}$/.test(saccoStartDateStr) ? saccoStartDateStr : '2025-01-01').split('-').map(Number);
  void sYear;

  let candidateYear = referenceDate.getFullYear();
  let fyStart = new Date(candidateYear, sMonth - 1, sDay);
  if (referenceDate < fyStart) {
    candidateYear -= 1;
    fyStart = new Date(candidateYear, sMonth - 1, sDay);
  }
  const fyEnd = new Date(candidateYear + 1, sMonth - 1, sDay);
  fyEnd.setDate(fyEnd.getDate() - 1); // 1 year term minus 1 day

  const fyStartDate = formatLocalDateISO(fyStart);
  const fyEndDate = formatLocalDateISO(fyEnd);
  const financialYear = `${fyStart.getFullYear()}/${fyEnd.getFullYear()}`;

  const votingDt = new Date(fyEnd.getFullYear(), fyEnd.getMonth(), fyEnd.getDate() - 14);
  const votingDate = formatLocalDateISO(votingDt);
  const committeeHandoverDate = formatLocalDateISO(new Date(candidateYear + 1, sMonth - 1, sDay));

  return {
    financialYear,
    fyStartDate,
    fyEndDate,
    votingDate,
    committeeHandoverDate,
    insurancePayoutDate: votingDate,
    sharesPayoutDate: fyEndDate,
  };
}

/**
 * Returns the chronologically latest contribution entry in the supplied contribution log
 * (sorting by date descending, then paymentTime descending).
 */
export function getLatestContributionEntry(contributionsList: Contribution[]): Contribution | undefined {
  if (!Array.isArray(contributionsList) || contributionsList.length === 0) return undefined;
  const valid = contributionsList.filter((c) => typeof c.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date));
  if (valid.length === 0) return contributionsList[0];
  return [...valid].sort((a, b) => {
    const keyA = `${a.date}T${a.paymentTime && /^\d{2}:\d{2}/.test(a.paymentTime) ? a.paymentTime : '00:00'}`;
    const keyB = `${b.date}T${b.paymentTime && /^\d{2}:\d{2}/.test(b.paymentTime) ? b.paymentTime : '00:00'}`;
    return keyB.localeCompare(keyA);
  })[0];
}

export function formatContributionDateTimeLabel(c?: Contribution): string {
  if (!c) return 'No contributions yet';
  return c.paymentTime ? `${c.date} at ${c.paymentTime}` : c.date;
}

/**
 * Computes authoritative, mathematically reconciled SACCO-wide financial statement figures
 * from live Members, Contributions, Loans, Welfare Claims, and Investments ledgers.
 */
export function computeSaccoStatementSummary(params: {
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims: WelfareClaim[];
  investments: Investment[];
  welfareExpenditures?: WelfareExpenditure[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  referenceDate?: Date;
}): SaccoStatementSummary {
  const {
    members,
    contributions,
    loans,
    welfareClaims,
    investments,
    welfareExpenditures = [],
    equalProfitDistributions = [],
    investmentReturns = [],
    referenceDate = new Date(),
  } = params;
  const schedule = getSaccoFinancialYearSchedule(referenceDate);
  const statusAsAtDate = formatLocalDateISO(referenceDate);

  const saccoMembers = members.filter((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin');
  const chairName = saccoMembers.find((m) => m.role === 'Chairperson')?.name || 'Pending Election';
  const secName = saccoMembers.find((m) => m.role === 'Secretary')?.name || 'Pending Election';
  const treasName = saccoMembers.find((m) => m.role === 'Treasurer')?.name || 'Pending Election';

  // Pool 1: Individual Member Wallets / Share Capital (weekly savings + shared investment profits ONLY)
  const totalSaccoShares = saccoMembers.reduce((sum, m) => sum + (m.sharesTotal || 0), 0);

  let creditedSharedProfitsTotal = 0;
  let totalSharedInvestmentProfits = 0;
  for (const dist of equalProfitDistributions) {
    const allocSum = dist.allocations?.reduce((s, a) => s + (a.equalAmount || 0), 0) ?? dist.totalProfitPool ?? 0;
    totalSharedInvestmentProfits += allocSum;
    if (dist.creditMode === 'Credit_Member_Shares') {
      creditedSharedProfitsTotal += allocSum;
    }
  }
  for (const ret of investmentReturns) {
    if (ret.distributedImmediately && (ret.equalSharePerMember || 0) > 0) {
      const amt = (ret.equalSharePerMember || 0) * (ret.eligibleMembersCount || 1);
      creditedSharedProfitsTotal += amt;
      totalSharedInvestmentProfits += amt;
    }
  }
  const safeCreditedSharedProfits = Math.min(totalSaccoShares, creditedSharedProfitsTotal);
  const totalWeeklyMemberSavings = Math.max(0, totalSaccoShares - safeCreditedSharedProfits);

  // Pool 2: Specific Insurance Pool (weekly insurance fees minus welfare claims disbursed)
  const totalSaccoInsurance = saccoMembers.reduce((sum, m) => sum + (m.insuranceFundTotal || 0), 0);
  const totalWelfareDisbursed = welfareClaims
    .filter((w) => w.status === 'Paid' || w.workflowStage === 'Approved_Paid')
    .reduce((sum, w) => sum + (w.amountApproved || 0), 0);
  const netInsurancePool = Math.max(0, totalSaccoInsurance - totalWelfareDisbursed);

  // Pool 3: SACCO General Pool (Registration fees, fines, retainers, loan processing & non-savings fees)
  const regPaidMembers = saccoMembers.filter((m) => m.registrationPaid);
  const regPaidMemberIds = new Set(regPaidMembers.map((m) => m.id));
  const memberRegFeesSum = regPaidMembers.reduce(
    (sum, m) => sum + Math.max(0, m.membershipFeeAmount ?? REGISTRATION_FEE),
    0
  );
  const extraRegVouchers = contributions.filter(
    (c) =>
      !regPaidMemberIds.has(c.memberId) &&
      (c.voucherCategory === 'Registration Fee' ||
        (c.receiptNumber || '').toUpperCase().startsWith('REG-') ||
        (c.receiptNumber || '').toUpperCase().startsWith('RCT-REG-'))
  );
  const extraRegMemberCount = new Set(extraRegVouchers.map((c) => c.memberId)).size;
  const paidRegistrationCount = regPaidMembers.length + extraRegMemberCount;
  const totalRegistrationFees =
    memberRegFeesSum +
    extraRegVouchers.reduce((sum, c) => sum + Math.max(0, c.amountPaid ?? REGISTRATION_FEE), 0);

  const fyRetainerVouchers = contributions.filter((c) => {
    const isRetainer =
      c.voucherCategory === 'Annual Retainer Fee' ||
      (c.receiptNumber || '').toUpperCase().startsWith('RET-');
    if (!isRetainer) return false;
    if (c.retainerYear) return c.retainerYear === schedule.financialYear;
    return typeof c.date === 'string' && c.date >= schedule.fyStartDate && c.date <= schedule.fyEndDate;
  });
  const annualRetainerPaidCount = new Set(fyRetainerVouchers.map((c) => c.memberId)).size;
  const totalAnnualRetainerFees = fyRetainerVouchers.reduce(
    (sum, c) => sum + (c.amountPaid ?? ANNUAL_RETAINER_FEE),
    0
  );

  const totalContributionFines = contributions.reduce(
    (sum, c) => sum + getContributionFineAmount(c),
    0
  );
  const validLoans = loans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Waived'
  );
  const totalLoanPenalties = validLoans.reduce((sum, l) => sum + Math.max(0, l.penaltyAmountAccrued || 0), 0);
  const totalFines = totalContributionFines + totalLoanPenalties;

  const totalLoanProcessingFees = contributions
    .filter(
      (c) =>
        c.voucherCategory === 'Loan Processing Fee' ||
        (c.receiptNumber || '').toUpperCase().startsWith('LPF-')
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid || 0), 0);

  const totalOtherSaccoFees = contributions
    .filter(
      (c) =>
        c.voucherCategory === 'Other Payment' &&
        (c.shareAmount || 0) === 0 &&
        (c.insuranceAmount || 0) === 0
    )
    .reduce((sum, c) => sum + Math.max(0, c.amountPaid || 0), 0);

  const saccoPoolTotal =
    totalRegistrationFees +
    totalFines +
    totalAnnualRetainerFees +
    totalLoanProcessingFees +
    totalOtherSaccoFees;

  const latestContrib = getLatestContributionEntry(contributions);
  const lastSaccoPayDate = latestContrib ? latestContrib.date : 'No payments yet';
  const lastSaccoPayTime = latestContrib?.paymentTime;

  const saccoCompliance =
    contributions.length > 0
      ? Math.round((contributions.filter((c) => c.status !== 'Late').length / contributions.length) * 1000) / 10
      : 0;

  const totalInvestmentsCapital = investments.reduce((sum, inv) => sum + (inv.capital || 0), 0);
  const totalInvestmentDepreciation = investments.reduce((sum, inv) => sum + Math.max(0, inv.depreciationAmount || 0), 0);
  const totalInvestmentDamages = investments.reduce((sum, inv) => sum + Math.max(0, inv.damagesLossAmount || 0), 0);
  const totalInvestmentNetBookValue = investments.reduce(
    (sum, inv) => sum + Math.max(0, (inv.capital || 0) - Math.max(0, inv.depreciationAmount || 0) - Math.max(0, inv.damagesLossAmount || 0)),
    0
  );
  const totalInvestmentProfit = investments.reduce((sum, inv) => sum + (inv.profit || 0), 0);

  const totalLoanPortfolio = validLoans.reduce((sum, l) => sum + (l.amountRequested || 0), 0);
  const totalRepaidLoans = validLoans.reduce((sum, l) => sum + (l.totalRepaid || 0), 0);
  const totalLoanInterestEarned = validLoans.reduce((sum, l) => {
    const totals = getLoanTotals(l);
    return sum + totals.totalInterest;
  }, 0);
  const totalOutstandingLoans = validLoans.reduce((sum, l) => {
    const totals = getLoanTotals(l);
    return sum + totals.outstandingBalance;
  }, 0);

  const totalProfits = Math.round(totalInvestmentProfit + totalLoanInterestEarned);
  const nonClaimExpenditures = filterNonClaimWelfareExpenditures(welfareExpenditures, welfareClaims);
  const totalWelfareExpenditures = nonClaimExpenditures
    .filter((e) => e.offsetFromYearEndPool !== false)
    .reduce((sum, e) => sum + (e.amount || 0), 0);
  // Exclude profits already credited directly into member sharesTotal to prevent double-counting
  const netDistributableSurplusAfterExpenditures = Math.max(
    0,
    totalProfits - safeCreditedSharedProfits - totalWelfareExpenditures
  );

  const expectedInsurancePayoutTotal = netInsurancePool;
  const expectedSharesPayoutTotal = totalSaccoShares + netDistributableSurplusAfterExpenditures;
  const investableCapital = totalSaccoShares + netInsurancePool + saccoPoolTotal;
  const totalBalanceCarriedForward =
    totalSaccoShares +
    netInsurancePool +
    netDistributableSurplusAfterExpenditures +
    saccoPoolTotal;

  return {
    statusAsAtDate,
    financialYear: schedule.financialYear,
    fyStartDate: schedule.fyStartDate,
    fyEndDate: schedule.fyEndDate,
    insurancePayoutDate: schedule.insurancePayoutDate,
    sharesPayoutDate: schedule.sharesPayoutDate,
    totalMembersCount: saccoMembers.length,
    paidRegistrationCount,
    totalRegistrationFees,
    annualRetainerPaidCount,
    totalAnnualRetainerFees,
    totalSaccoShares,
    totalSaccoInsurance,
    totalWelfareDisbursed,
    netInsurancePool,
    totalContributionFines,
    totalLoanPenalties,
    totalFines,
    totalLoanProcessingFees,
    totalOtherSaccoFees,
    saccoPoolTotal,
    totalSharedInvestmentProfits,
    totalWeeklyMemberSavings,
    lastSaccoPayDate,
    lastSaccoPayTime,
    saccoCompliance,
    totalInvestmentsCapital,
    totalInvestmentNetBookValue,
    totalInvestmentDepreciation,
    totalInvestmentDamages,
    totalInvestmentProfit,
    totalLoanInterestEarned,
    totalProfits,
    totalWelfareExpenditures,
    netDistributableSurplusAfterExpenditures,
    expectedInsurancePayoutTotal,
    expectedSharesPayoutTotal,
    totalLoanPortfolio,
    totalRepaidLoans,
    totalOutstandingLoans,
    investableCapital,
    totalBalanceCarriedForward,
    chairName,
    secName,
    treasName,
  };
}
