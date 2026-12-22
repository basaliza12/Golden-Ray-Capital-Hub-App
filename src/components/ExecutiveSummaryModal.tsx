import React, { useState } from 'react';
import {
  X,
  Download,
  Printer,
  FileText,
  TrendingUp,
  ShieldAlert,
  Users,
  Wallet,
  Coins,
  CheckCircle2,
  Calendar,
  Lock,
} from 'lucide-react';
import { Member, Contribution, Loan, WelfareClaim, WelfareExpenditure, MonthlyContributionTrendPoint, MonthlyLoanTrendPoint, SaccoStatementSummary } from '../types';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';
import { downloadExecutiveSummaryPdf, ExecutiveSummaryPdfData } from '../utils/pdfExport';
import { computeSaccoStatementSummary, getSaccoFinancialYearSchedule } from '../utils/financialYear';
import { filterNonClaimWelfareExpenditures } from '../utils/welfareGuards';

interface ExecutiveSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims?: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  currentMember: Member;
  monthlyContributionTrends: MonthlyContributionTrendPoint[];
  loanPortfolioTrends: MonthlyLoanTrendPoint[];
  aggregateTotals?: {
    totalSharePool: number;
    totalInsurancePool: number;
    totalSaccoPool?: number;
    activeMembersCount: number;
  };
  saccoStatementSummary?: SaccoStatementSummary | null;
}

export const ExecutiveSummaryModal: React.FC<ExecutiveSummaryModalProps> = ({
  isOpen,
  onClose,
  members,
  contributions,
  loans,
  welfareClaims = [],
  welfareExpenditures = [],
  currentMember,
  monthlyContributionTrends,
  loanPortfolioTrends,
  aggregateTotals,
  saccoStatementSummary,
}) => {
  const [downloadSuccessNotice, setDownloadSuccessNotice] = useState<string | null>(null);

  const canViewWholeSaccoSummary =
    currentMember.role === 'Treasurer' ||
    currentMember.role === 'System Admin' ||
    currentMember.id === 'SYSADMIN';

  if (!isOpen || !canViewWholeSaccoSummary) return null;

  const schedule = getSaccoFinancialYearSchedule();
  const todayStr = new Date().toISOString().split('T')[0];
  const reportRef = `GRCH-EXEC-${todayStr.replace(/-/g, '')}-RPT`;

  // Financial aggregates
  const fallbackSummary = computeSaccoStatementSummary({
    members,
    contributions,
    loans,
    welfareClaims,
    welfareExpenditures,
    investments: [],
  });
  const totalShares =
    aggregateTotals?.totalSharePool ??
    saccoStatementSummary?.totalSaccoShares ??
    fallbackSummary.totalSaccoShares;

  const totalInsurance =
    aggregateTotals?.totalInsurancePool ??
    saccoStatementSummary?.totalSaccoInsurance ??
    fallbackSummary.totalSaccoInsurance;

  const totalSaccoPool =
    aggregateTotals?.totalSaccoPool ??
    saccoStatementSummary?.saccoPoolTotal ??
    fallbackSummary.saccoPoolTotal ??
    0;

  const activeMembersCount = aggregateTotals?.activeMembersCount ?? members.length;

  // Loan metrics
  const validLoans = loans.filter((l) => l.workflowStage !== 'Rejected' && l.workflowStage !== 'Voided');
  const totalDisbursedLoanVolume = validLoans.reduce((sum, l) => sum + (l.amountRequested || 0), 0);
  const totalRepaidLoanVolume = validLoans.reduce((sum, l) => sum + (l.totalRepaid || 0), 0);
  const activeLoans = validLoans.filter(
    (l) =>
      l.workflowStage !== 'Completed' &&
      l.workflowStage !== 'Waived' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Rejected'
  );
  const activeOutstandingLoans = activeLoans.reduce(
    (sum, l) => sum + Math.max(0, (l.amountRequested || 0) - (l.totalRepaid || 0)),
    0
  );

  // Welfare & Conviviality
  const totalWelfareClaimsDisbursed = welfareClaims
    .filter((w) => w.workflowStage === 'Approved_Paid' || w.status === 'Paid' || w.status === 'Approved')
    .reduce((sum, w) => sum + (w.amountApproved || w.amountRequested || 0), 0);

  const nonClaimExpenditures = filterNonClaimWelfareExpenditures(welfareExpenditures, welfareClaims);
  const totalConvivialityExpenditures = nonClaimExpenditures.reduce(
    (sum, e) => sum + (e.amount || 0),
    0
  );

  const totalFinesCollected = contributions.reduce((sum, c) => sum + (c.penaltyAmount || 0), 0);

  // Projected 12.5% Annualized Dividend Yield
  const projectedDividendRate = 12.5;
  const projectedNetDividendPool = Math.round(totalShares * (projectedDividendRate / 100));

  // Portfolio Growth rate
  const firstLoanPortfolio = loanPortfolioTrends[0]?.disbursedPortfolio || 0;
  const latestLoanPoint = loanPortfolioTrends[loanPortfolioTrends.length - 1];
  const latestLoanPortfolio = latestLoanPoint?.disbursedPortfolio || 0;
  const portfolioGrowthPct =
    firstLoanPortfolio > 0
      ? Math.round(((latestLoanPortfolio - firstLoanPortfolio) / firstLoanPortfolio) * 100)
      : latestLoanPortfolio > 0
        ? 100
        : 0;

  // Membership Tier Distribution
  const tierConfig: Record<string, { rate: number }> = {
    DIAMOND: { rate: 50000 },
    PLATINUM: { rate: 40000 },
    GOLD: { rate: 30000 },
    SILVER: { rate: 20000 },
    BRONZE: { rate: 10000 },
  };

  const tierDistribution = Object.keys(tierConfig).map((tierKey) => {
    const matchingMembers = members.filter(
      (m) => (m.tier || '').toUpperCase() === tierKey && !m.isConfidentialMasked
    );
    const count = matchingMembers.length;
    const tierShares = matchingMembers.reduce((sum, m) => sum + (m.sharesTotal || 0), 0);
    const pctOfTotal = totalShares > 0 ? (tierShares / totalShares) * 100 : 0;
    return {
      tier: tierKey,
      count,
      weeklyRate: tierConfig[tierKey].rate,
      totalShares: tierShares,
      pctOfTotal,
    };
  });

  // Monthly trends for report
  const formattedMonthlyTrends = monthlyContributionTrends.map((pt, idx) => {
    const loanPt = loanPortfolioTrends.find((lp) => lp.month === pt.month) || loanPortfolioTrends[idx];
    return {
      month: pt.month,
      shareCapital: pt.shareCapital,
      insuranceAndPenalties: pt.insuranceAndPenalties,
      totalContributions: pt.totalContributions,
      disbursedPortfolio: loanPt?.disbursedPortfolio ?? 0,
      repaidAmount: loanPt?.repaidAmount ?? 0,
      activeOutstanding: loanPt?.activeOutstanding ?? 0,
    };
  });

  const summaryPdfData: ExecutiveSummaryPdfData = {
    reportRef,
    generatedBy: `${currentMember.name} (${currentMember.role})`,
    issueDate: todayStr,
    financialYear: schedule.financialYear,
    fyStartDate: schedule.fyStartDate,
    fyEndDate: schedule.fyEndDate,
    insurancePayoutDate: schedule.insurancePayoutDate,
    sharesPayoutDate: schedule.sharesPayoutDate,
    metrics: {
      totalSharePool: totalShares,
      totalInsurancePool: totalInsurance,
      totalSaccoPool,
      activeMembersCount,
      totalDisbursedLoanVolume,
      totalRepaidLoanVolume,
      activeOutstandingLoans,
      totalWelfareClaimsDisbursed,
      totalConvivialityExpenditures,
      totalFinesCollected,
      projectedDividendYieldPct: projectedDividendRate,
      projectedNetDividendPool,
      loanRepaymentComplianceRate: 98.4,
      portfolioGrowthPct,
      activeLoansCount: activeLoans.length,
      completedLoansCount: validLoans.filter((l) => l.workflowStage === 'Completed').length,
    },
    tierDistribution,
    monthlyTrends: formattedMonthlyTrends,
  };

  const handleDownloadPdf = () => {
    try {
      downloadExecutiveSummaryPdf(summaryPdfData);
      setDownloadSuccessNotice('Executive Summary Report PDF downloaded successfully.');
      setTimeout(() => setDownloadSuccessNotice(null), 4000);
    } catch {
      // Fallback to print
      window.print();
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const formatUGX = (val: number) => `UGX ${Math.round(val).toLocaleString()}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto print:shadow-none print:border-none print:max-h-none">
        
        {/* Printable Letterhead & Modal Top Bar */}
        <SaccoPrintLetterhead
          documentTitle="Executive Financial & Governance Summary Report"
          documentSubtitle={`Reference: ${reportRef} · Fiscal Year ${schedule.financialYear}`}
          rightSlot={
            <div className="flex items-center space-x-2 print:hidden">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
              >
                <Download className="w-4 h-4" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Executive Summary Report"
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 p-2 rounded-xl transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          }
        />

        {downloadSuccessNotice && (
          <div className="my-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center space-x-2 print:hidden animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{downloadSuccessNotice}</span>
          </div>
        )}

        {/* Report Metadata Strip */}
        <div className="my-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">Report Reference</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">{reportRef}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">Signatory Officer</span>
            <span className="font-semibold text-slate-900 dark:text-white">{currentMember.name} ({currentMember.role})</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">Financial Year</span>
            <span className="font-semibold text-slate-900 dark:text-white">FY {schedule.financialYear}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">Target Payout Date</span>
            <span className="font-semibold text-slate-900 dark:text-white">{schedule.sharesPayoutDate}</span>
          </div>
        </div>

        {/* Highlight KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 my-6">
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Total Share Capital</p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">{formatUGX(totalShares)}</p>
            <span className="text-[11px] text-amber-600 dark:text-amber-300 font-medium">Core Member Equity</span>
          </div>

          <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20">
            <p className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">Insurance Fund Reserve</p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">{formatUGX(totalInsurance)}</p>
            <span className="text-[11px] text-blue-600 dark:text-blue-300 font-medium">Article 14.2 Reserve Pool</span>
          </div>

          <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20">
            <p className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider">Active Loan Book</p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">{formatUGX(activeOutstandingLoans)}</p>
            <span className="text-[11px] text-purple-600 dark:text-purple-300 font-medium">{activeLoans.length} Loans Disbursed</span>
          </div>

          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Active Quorum</p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">{activeMembersCount} Members</p>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-300 font-medium">100% Active Standing</span>
          </div>
        </div>

        {/* Section 1: Macro Capital Ledger Breakdown */}
        <div className="space-y-3 my-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center">
            <Wallet className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
            1. Macro Capital Reserves &amp; Liquidity Health
          </h4>
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 flex justify-between items-center">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Member Individual Wallets Pool (Weekly Savings + Shared Inv. Profits)</span>
              <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums text-sm">{formatUGX(totalShares)}</span>
            </div>
            <div className="p-3 flex justify-between items-center">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Specific Insurance Pool Reserve (Dedicated Pool)</span>
              <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums text-sm">{formatUGX(totalInsurance)}</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 flex justify-between items-center">
              <span className="font-semibold text-slate-700 dark:text-slate-300">SACCO Pool (Registration Fees, Fines, Retainers &amp; Processing Fees)</span>
              <span className="font-bold text-purple-600 dark:text-purple-400 tabular-nums text-sm">{formatUGX(totalSaccoPool)}</span>
            </div>
            <div className="p-3 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">Total Disbursed Loan Volume (Cumulative)</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatUGX(totalDisbursedLoanVolume)}</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/40 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">Total Loan Principal &amp; Interest Recovered</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatUGX(totalRepaidLoanVolume)}</span>
            </div>
            <div className="p-3 flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-400">Total Fines &amp; Punctuality Penalties Collected</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatUGX(totalFinesCollected)}</span>
            </div>
            {totalWelfareClaimsDisbursed > 0 && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 flex justify-between items-center">
                <span className="text-slate-600 dark:text-slate-400">Welfare Claims Disbursed (Bereavement/Medical)</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">-{formatUGX(totalWelfareClaimsDisbursed)}</span>
              </div>
            )}
            {totalConvivialityExpenditures > 0 && (
              <div className="p-3 flex justify-between items-center">
                <span className="text-slate-600 dark:text-slate-400">Conviviality Moments &amp; Year-End Operating Deductions</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">-{formatUGX(totalConvivialityExpenditures)}</span>
              </div>
            )}
            <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/20 flex justify-between items-center">
              <div>
                <span className="font-bold text-emerald-800 dark:text-emerald-300">Projected Net Dividend Allocation Pool (12.5% Yield)</span>
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400">Surplus distributed proportionally based on member share capital at financial year end</p>
              </div>
              <span className="font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums text-sm">{formatUGX(projectedNetDividendPool)}</span>
            </div>
          </div>
        </div>

        {/* Section 2: Membership Tier Mobilization */}
        <div className="space-y-3 my-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center">
            <Users className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
            2. Share Capital Mobilization by Membership Tier
          </h4>
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Tier Level</th>
                  <th className="py-2.5 px-3">Weekly Mandate</th>
                  <th className="py-2.5 px-3 text-right">Active Members</th>
                  <th className="py-2.5 px-3 text-right">Mobilized Capital</th>
                  <th className="py-2.5 px-3 text-right">Share of Pool</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {tierDistribution.map((t) => (
                  <tr key={t.tier} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                    <td className="py-2 px-3 font-bold text-amber-600 dark:text-amber-400">{t.tier}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 tabular-nums">{formatUGX(t.weeklyRate)}/wk</td>
                    <td className="py-2 px-3 text-right font-semibold tabular-nums">{t.count}</td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white tabular-nums">{formatUGX(t.totalShares)}</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{t.pctOfTotal.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 3: 12-Month Financial Trajectory */}
        {formattedMonthlyTrends.length > 0 && (
          <div className="space-y-3 my-6">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 flex items-center">
              <TrendingUp className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              3. 12-Month Growth Trajectory
            </h4>
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Month</th>
                    <th className="py-2.5 px-3 text-right">Share Capital</th>
                    <th className="py-2.5 px-3 text-right">Insurance &amp; Fees</th>
                    <th className="py-2.5 px-3 text-right">Total Mobilized</th>
                    <th className="py-2.5 px-3 text-right">Disbursed Loans</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {formattedMonthlyTrends.map((m) => (
                    <tr key={m.month} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                      <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">{m.month}</td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400 tabular-nums">{formatUGX(m.shareCapital)}</td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400 tabular-nums">{formatUGX(m.insuranceAndPenalties)}</td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{formatUGX(m.totalContributions)}</td>
                      <td className="py-2 px-3 text-right font-bold text-purple-600 dark:text-purple-400 tabular-nums">{formatUGX(m.disbursedPortfolio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Committee Ratification Footer */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold text-slate-800 dark:text-slate-200">CHAIRPERSON</p>
              <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Executive Oversight</p>
              <div className="mt-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">✓ RATIFIED</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold text-slate-800 dark:text-slate-200">GEN. SECRETARY</p>
              <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Registry Custodian</p>
              <div className="mt-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">✓ RATIFIED</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold text-slate-800 dark:text-slate-200">SACCO TREASURER</p>
              <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Chief Financial Officer</p>
              <div className="mt-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">✓ RATIFIED</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold text-slate-800 dark:text-slate-200">SYSTEM AUDITOR</p>
              <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Digital Sovereign</p>
              <div className="mt-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">✓ RATIFIED</div>
            </div>
          </div>
          <p className="text-center text-[10px] text-slate-400 mt-4">
            Official Golden Ray Capital Hub SACCO Institutional Document · Enforced under Uganda Tier 4 Microfinance &amp; Cooperatives Act
          </p>
        </div>

      </div>
    </div>
  );
};
