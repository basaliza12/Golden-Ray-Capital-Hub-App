import type {
  Contribution,
  EqualProfitDistribution,
  Investment,
  Loan,
  Member,
  WelfareClaim,
  WelfareExpenditure,
  YearEndReconciliationReport,
} from '../types.ts';
import { computeSaccoStatementSummary } from './financialYear.ts';
import { getLoanTotals } from './loanSchedule.ts';
import { filterNonClaimWelfareExpenditures } from './welfareGuards.ts';

export function buildYearEndReconciliationReport(params: {
  year?: number;
  triggerType: 'Auto_Dec31_Service' | 'Manual_Committee_Trigger';
  generatedBy: string;
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims: WelfareClaim[];
  investments: Investment[];
  equalProfitDistributions: EqualProfitDistribution[];
  welfareExpenditures?: WelfareExpenditure[];
  referenceDate?: Date;
}): YearEndReconciliationReport {
  const refDate = params.referenceDate || new Date();
  const year = params.year || refDate.getUTCFullYear();
  const yearStr = String(year);
  const fyStartDate = `${yearStr}-01-01`;
  const reportDate = `${yearStr}-12-31`;

  const saccoMembers = params.members.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'
  );
  const activeMembers = saccoMembers.filter((m) => m.status === 'Active');

  const summary = computeSaccoStatementSummary({
    members: saccoMembers,
    contributions: params.contributions,
    loans: params.loans,
    welfareClaims: params.welfareClaims,
    investments: params.investments,
    welfareExpenditures: params.welfareExpenditures,
    equalProfitDistributions: params.equalProfitDistributions,
    referenceDate: new Date(Date.UTC(year, 11, 31, 12, 0, 0)),
  });

  // FY contributions & share additions vs opening capital
  const fyContributions = params.contributions.filter((c) =>
    typeof c.date === 'string' ? c.date.startsWith(yearStr) : false
  );
  const fyShareAdditionsFromContribs = fyContributions.reduce(
    (sum, c) => sum + (c.shareAmount || 0),
    0
  );
  const fyInsuranceAdditions = fyContributions.reduce(
    (sum, c) => sum + (c.insuranceAmount || 0),
    0
  );

  // Also include any equal profit distributions credited directly to member shares in this FY
  const fyDistributions = params.equalProfitDistributions.filter((d) =>
    typeof d.distributedAt === 'string' ? d.distributedAt.startsWith(yearStr) : true
  );
  const fyCreditedToShares = fyDistributions
    .filter((d) => d.creditMode === 'Credit_Member_Shares')
    .reduce((sum, d) => sum + (d.totalProfitPool || 0), 0);

  const closingShareCapital = summary.totalSaccoShares;
  const fyShareAdditions = fyShareAdditionsFromContribs + fyCreditedToShares;
  const openingShareCapital = Math.max(0, closingShareCapital - fyShareAdditions);
  const netShareGrowthAmount = closingShareCapital - openingShareCapital;
  const netShareGrowthPct =
    openingShareCapital > 0
      ? Math.round((netShareGrowthAmount / openingShareCapital) * 1000) / 10
      : closingShareCapital > 0
        ? 100
        : 0;

  const openingInsuranceBaseline = Math.max(0, summary.totalSaccoInsurance - fyInsuranceAdditions);
  const openingTotalEquity = openingShareCapital + openingInsuranceBaseline;

  const grossRevenue = Math.round(
    summary.totalInvestmentProfit + summary.totalLoanInterestEarned + summary.totalFines
  );
  const closingTotalEquity = Math.round(summary.totalBalanceCarriedForward);

  const netGrowthAmount = closingTotalEquity - openingTotalEquity;
  const netGrowthPct =
    openingTotalEquity > 0
      ? Math.round((netGrowthAmount / openingTotalEquity) * 1000) / 10
      : closingTotalEquity > 0
        ? 100
        : 0;

  const totalProfitPoolAvailable = Math.round(
    summary.totalInvestmentProfit + summary.totalLoanInterestEarned
  );
  const statutoryReserve20 = Math.round(totalProfitPoolAvailable * 0.2);
  const retainedEarnings10 = Math.round(totalProfitPoolAvailable * 0.1);
  const distributableSurplus70 = Math.max(
    0,
    totalProfitPoolAvailable - statutoryReserve20 - retainedEarnings10
  );
  const nonClaimExpenditures = filterNonClaimWelfareExpenditures(
    params.welfareExpenditures || [],
    params.welfareClaims
  );
  const totalWelfareExpenditures = Math.round(
    nonClaimExpenditures
      .filter((e) => e.offsetFromYearEndPool !== false)
      .reduce((sum, e) => sum + (e.amount || 0), 0)
  );
  const netDistributablePoolAfterExpenditures = Math.max(
    0,
    distributableSurplus70 - totalWelfareExpenditures
  );

  const totalProfitsDistributedEqually = Math.round(
    fyDistributions.reduce((sum, d) => sum + (d.totalProfitPool || 0), 0)
  );
  const equalSharePerMemberTotal = Math.round(
    fyDistributions.reduce((sum, d) => sum + (d.equalSharePerMember || 0), 0)
  );
  const undistributedProfitPool = Math.max(
    0,
    totalProfitPoolAvailable - totalProfitsDistributedEqually
  );

  const validLoans = params.loans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Waived'
  );
  const totalLoansDisbursed = validLoans.reduce((sum, l) => sum + (l.amountRequested || 0), 0);
  const totalLoansRepaid = validLoans.reduce((sum, l) => sum + (l.totalRepaid || 0), 0);
  const totalOutstandingLoans = validLoans.reduce(
    (sum, l) => sum + getLoanTotals(l).outstandingBalance,
    0
  );

  const memberProfitSummaries = activeMembers.map((m) => {
    const shareRatio = closingShareCapital > 0 ? (m.sharesTotal || 0) / closingShareCapital : 0;
    const insRatio =
      summary.totalSaccoInsurance > 0
        ? (m.insuranceFundTotal || 0) / summary.totalSaccoInsurance
        : 0;
    const netInsuranceShare = Math.round(summary.netInsurancePool * insRatio);
    const equalProfitsReceived = Math.round(
      fyDistributions.reduce((sum, dist) => {
        const match = dist.allocations?.find((a) => a.memberId === m.id);
        return sum + (match ? match.equalAmount : 0);
      }, 0)
    );
    const equalProfitsVoucherOnly = Math.round(
      fyDistributions
        .filter((d) => d.creditMode !== 'Credit_Member_Shares')
        .reduce((sum, dist) => {
          const match = dist.allocations?.find((a) => a.memberId === m.id);
          return sum + (match ? match.equalAmount : 0);
        }, 0)
    );
    const shareDividendProjection = Math.round(netDistributablePoolAfterExpenditures * shareRatio);
    return {
      memberId: m.id,
      memberName: m.name,
      admissionNo: m.admissionNo,
      role: m.role,
      tier: m.tier,
      closingShares: Math.round(m.sharesTotal || 0),
      netInsuranceShare,
      equalProfitsReceived,
      shareDividendProjection,
      totalEstimatedPayout: Math.round(
        (m.sharesTotal || 0) + shareDividendProjection + equalProfitsVoucherOnly
      ),
    };
  });

  const distributionRecords = fyDistributions.map((d) => ({
    id: d.id,
    title: d.title,
    sourceInvestmentName: d.sourceInvestmentName,
    distributedAt: d.distributedAt,
    totalProfitPool: d.totalProfitPool,
    eligibleMembersCount: d.eligibleMembersCount,
    equalSharePerMember: d.equalSharePerMember,
    creditMode: d.creditMode,
  }));

  return {
    id: `YERC-${yearStr}-${Date.now().toString().slice(-4)}`,
    financialYear: yearStr,
    fyStartDate,
    reportDate,
    generatedAt: new Date().toISOString(),
    triggerType: params.triggerType,
    generatedBy: params.generatedBy,
    activeMembersCount: activeMembers.length,
    openingShareCapital,
    closingShareCapital,
    fyShareAdditions,
    netShareGrowthAmount,
    netShareGrowthPct,
    openingTotalEquity,
    closingTotalEquity,
    netGrowthAmount,
    netGrowthPct,
    closingInsurancePool: summary.totalSaccoInsurance,
    totalWelfareDisbursed: summary.totalWelfareDisbursed,
    netInsurancePool: summary.netInsurancePool,
    insurancePayoutDate: summary.insurancePayoutDate,
    totalRegistrationFees: summary.totalRegistrationFees,
    totalFinesAndPenalties: summary.totalFines,
    totalInvestmentCapital: summary.totalInvestmentsCapital,
    totalInvestmentNetBookValue: summary.totalInvestmentNetBookValue,
    totalInvestmentDepreciation: summary.totalInvestmentDepreciation,
    totalInvestmentDamages: summary.totalInvestmentDamages,
    totalInvestmentProfit: summary.totalInvestmentProfit,
    totalLoanInterestEarned: summary.totalLoanInterestEarned,
    grossRevenue,
    totalProfitPoolAvailable,
    statutoryReserve20,
    retainedEarnings10,
    distributableSurplus70,
    totalWelfareExpenditures,
    netDistributablePoolAfterExpenditures,
    equalDistributionsCount: fyDistributions.length,
    totalProfitsDistributedEqually,
    equalSharePerMemberTotal,
    undistributedProfitPool,
    totalLoansDisbursed,
    totalLoansRepaid,
    totalOutstandingLoans,
    committeeNotified: true,
    summaryNotes: `FY ${yearStr} Dec 31 Reconciliation: Net Portfolio Equity grew by UGX ${netGrowthAmount.toLocaleString()} (+${netGrowthPct}%), generating UGX ${totalProfitPoolAvailable.toLocaleString()} in investment & loan interest surplus across ${activeMembers.length} active members. Welfare & conviviality expenditures offset: -UGX ${totalWelfareExpenditures.toLocaleString()}.`,
    distributionRecords,
    memberProfitSummaries,
  };
}
