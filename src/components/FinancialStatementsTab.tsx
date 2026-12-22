import React, { useMemo, useState } from 'react';
import {
  Contribution,
  EqualProfitDistribution,
  Investment,
  InvestmentReturnEntry,
  Loan,
  Member,
  SaccoStatementSummary,
  getShareTierAmount,
  WelfareClaim,
  WelfareExpenditure,
  YearEndReconciliationReport,
} from '../types';
import { FileText, Download, ShieldCheck, User, Clock, CheckCircle2, CalendarCheck2, RefreshCw, FileCheck2, Search, X, Scale, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import {
  downloadAnnualAuditReportPdf,
  downloadFullSaccoStatementPdf,
  downloadPersonalReportPdf,
  downloadYearEndReconciliationPdf,
} from '../utils/pdfExport';
import {
  computeMemberWalletBreakdown,
  computeSaccoStatementSummary,
  getLatestContributionEntry,
  getSaccoFinancialYearSchedule,
} from '../utils/financialYear';
import { getLoanTotals } from '../utils/loanSchedule';
import { AnnualContributionsReportPanel } from './AnnualContributionsReportPanel';
import { canUserAccessWholeSaccoReports } from '../utils/annualContributionsReport';
import {
  computeDoubleEntryTrialBalance,
  computeGuarantorExposureReport,
  computeLoanPortfolioAging,
  computeUgandaPrudentialRatios,
  exportTrialBalanceExcel,
} from '../utils/ugandaCompliance';

interface FinancialStatementsTabProps {
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims?: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  investments?: Investment[];
  saccoStatementSummary?: SaccoStatementSummary | null;
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  yearEndReconciliationReports?: YearEndReconciliationReport[];
  onGenerateYearEndReport?: (year?: number) => Promise<void> | void;
}

export const FinancialStatementsTab: React.FC<FinancialStatementsTabProps> = ({
  members,
  currentMember,
  isCommittee,
  contributions,
  loans,
  welfareClaims = [],
  welfareExpenditures = [],
  investments = [],
  saccoStatementSummary,
  equalProfitDistributions = [],
  investmentReturns = [],
  yearEndReconciliationReports = [],
  onGenerateYearEndReport,
}) => {
  const canAccessWholeSaccoReports = canUserAccessWholeSaccoReports(currentMember);
  const isSystemAdminViewer =
    currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN';
  const [statementType, setStatementType] = useState<'personal' | 'sacco' | 'reconciliation' | 'compliance'>('personal');
  const effectiveStatementType: 'personal' | 'sacco' | 'reconciliation' | 'compliance' = canAccessWholeSaccoReports
    ? statementType
    : 'personal';
  const [selectedReconYear, setSelectedReconYear] = useState<string>('');
  const [generatingRecon, setGeneratingRecon] = useState(false);
  const [auditExportNotice, setAuditExportNotice] = useState<string | null>(null);
  const [memberLedgerQuery, setMemberLedgerQuery] = useState('');
  const committeeSelectableMembers = useMemo(
    () => members.filter((m) => m.id !== 'SYSADMIN' && !m.isConfidentialMasked),
    [members]
  );
  const [selectedMemberId, setSelectedMemberId] = useState(() => {
    if (currentMember.id === 'SYSADMIN' && committeeSelectableMembers.length > 0) {
      return committeeSelectableMembers[0].id;
    }
    return currentMember.id;
  });

  // Strict member scoping: every real member (including Chair, Vice Chair, Secretary, Coordinator, Treasurer)
  // views and exports strictly their OWN individual statement; System Admin may switch accounts for testing.
  const targetMember = isSystemAdminViewer
    ? committeeSelectableMembers.find((m) => m.id === selectedMemberId) ||
      committeeSelectableMembers[0] ||
      currentMember
    : currentMember;

  // Authoritative SACCO-wide summary (server-provided so even regular members get exact Full SACCO aggregates)
  const saccoSummary = useMemo(() => {
    if (saccoStatementSummary) return saccoStatementSummary;
    return computeSaccoStatementSummary({
      members,
      contributions,
      loans,
      welfareClaims,
      welfareExpenditures,
      investments,
      equalProfitDistributions,
      investmentReturns,
    });
  }, [
    saccoStatementSummary,
    members,
    contributions,
    loans,
    welfareClaims,
    welfareExpenditures,
    investments,
    equalProfitDistributions,
    investmentReturns,
  ]);

  const fySchedule = useMemo(() => getSaccoFinancialYearSchedule(), []);

  // Personal Member calculations reconciled strictly from contributions log + SACCO ledger
  const memberContributions = useMemo(() => {
    return [...contributions]
      .filter((c) => c.memberId === targetMember.id)
      .sort((a, b) => {
        const kA = `${a.date}T${a.paymentTime || '00:00'}`;
        const kB = `${b.date}T${b.paymentTime || '00:00'}`;
        return kB.localeCompare(kA);
      });
  }, [contributions, targetMember.id]);

  const memberLoans = useMemo(
    () =>
      loans.filter(
        (l) =>
          l.borrowerId === targetMember.id ||
          l.borrowerName.trim().toLowerCase() === targetMember.name.trim().toLowerCase()
      ),
    [loans, targetMember.id, targetMember.name]
  );

  const memberWallet = useMemo(
    () =>
      computeMemberWalletBreakdown({
        member: targetMember,
        contributions,
        loans,
        equalProfitDistributions,
        investmentReturns,
      }),
    [targetMember, contributions, loans, equalProfitDistributions, investmentReturns]
  );

  const sharePrice = getShareTierAmount(targetMember.tier);
  const totalSharesPaid = memberWallet.individualWalletTotal;
  const weeklySavingsPaid = memberWallet.weeklySavings;
  const sharedInvestmentProfitsPaid = memberWallet.sharedInvestmentProfitsTotal;
  const totalInsurancePaid = memberWallet.insurancePoolBalance;
  const totalFines = memberWallet.finesPaid;
  const saccoPoolRemitted = memberWallet.saccoPoolTotalRemitted;

  // User requirement: Last pay date must be the chronologically latest date in the member's contribution log
  const latestMemberContribution = useMemo(
    () => getLatestContributionEntry(memberContributions),
    [memberContributions]
  );
  const lastPayDate = latestMemberContribution
    ? latestMemberContribution.paymentTime
      ? `${latestMemberContribution.date} at ${latestMemberContribution.paymentTime}`
      : latestMemberContribution.date
    : 'No contributions recorded yet';

  const paymentCompliance =
    memberContributions.length > 0
      ? Math.round(
          (memberContributions.filter((c) => c.status !== 'Late').length /
            memberContributions.length) *
            1000
        ) / 10
      : 0;

  // Real proportional share of SACCO investment profits + Insurance Fund net pool payout
  // Use sharesTotal strictly so numerator matches saccoSummary.totalSaccoShares (excluding voucher-only profits)
  const memberSharesForRatio = Math.max(0, targetMember.sharesTotal || 0);
  const memberShareRatio =
    saccoSummary.totalSaccoShares > 0 ? memberSharesForRatio / saccoSummary.totalSaccoShares : 0;
  const memberInsuranceRatio =
    saccoSummary.totalSaccoInsurance > 0
      ? totalInsurancePaid / saccoSummary.totalSaccoInsurance
      : 0;

  const netDistributableSurplus =
    saccoSummary.netDistributableSurplusAfterExpenditures ?? saccoSummary.totalProfits;
  const investmentProfit = Math.round(netDistributableSurplus * memberShareRatio);
  const insurancePayoutDate = saccoSummary.insurancePayoutDate || fySchedule.insurancePayoutDate; // Exactly 2 weeks prior to FY end (Article 14.2)
  const sharesPayoutDate = saccoSummary.sharesPayoutDate || fySchedule.sharesPayoutDate; // End of Financial Year (Article 14.1)

  const expectedInsurancePayout =
    saccoSummary.totalSaccoInsurance > 0
      ? Math.round(saccoSummary.netInsurancePool * memberInsuranceRatio)
      : totalInsurancePaid;
  const expectedSharesPayout = totalSharesPaid + investmentProfit;
  const balanceCarriedForward = expectedSharesPayout + expectedInsurancePayout;

  const filteredMemberContributions = useMemo(() => {
    const kw = memberLedgerQuery.trim().toLowerCase();
    if (!kw) return memberContributions;
    return memberContributions.filter((c) =>
      [
        c.receiptNumber,
        c.date,
        c.paymentTime,
        c.paymentMode,
        c.bankName,
        c.transactionId,
        c.voucherCategory,
        c.paymentDescription,
        c.status,
        String(c.shareAmount ?? ''),
        String(c.insuranceAmount ?? ''),
        String(c.penaltyAmount ?? ''),
        String(c.amountPaid ?? ''),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(kw))
    );
  }, [memberContributions, memberLedgerQuery]);

  const memberActiveLoans = memberLoans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Waived'
  );
  const memberOutstandingLoans = memberActiveLoans.reduce(
    (sum, l) => sum + getLoanTotals(l).outstandingBalance,
    0
  );

  const lastSaccoPayLabel = saccoSummary.lastSaccoPayTime
    ? `${saccoSummary.lastSaccoPayDate} at ${saccoSummary.lastSaccoPayTime}`
    : saccoSummary.lastSaccoPayDate;

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();

  const complianceAging = useMemo(
    () => computeLoanPortfolioAging(loans),
    [loans]
  );

  const complianceGuarantors = useMemo(
    () =>
      computeGuarantorExposureReport(
        members,
        loans,
        contributions,
        equalProfitDistributions,
        investmentReturns
      ),
    [members, loans, contributions, equalProfitDistributions, investmentReturns]
  );

  const trialBalance = useMemo(
    () => computeDoubleEntryTrialBalance(saccoSummary, complianceAging),
    [saccoSummary, complianceAging]
  );

  const prudentialRatios = useMemo(
    () =>
      computeUgandaPrudentialRatios(
        saccoSummary,
        complianceAging,
        members,
        contributions,
        complianceGuarantors
      ),
    [saccoSummary, complianceAging, members, contributions, complianceGuarantors]
  );

  const handleExportSaccoStatementPdf = () => {
    downloadFullSaccoStatementPdf(saccoSummary);
  };

  const handleExportAnnualAuditReportPdf = (specificYearReport?: YearEndReconciliationReport | null) => {
    const chosenRecon =
      specificYearReport ||
      yearEndReconciliationReports.find((r) => r.financialYear === selectedReconYear) ||
      yearEndReconciliationReports.find((r) => r.financialYear === String(saccoSummary.financialYear)) ||
      yearEndReconciliationReports[0] ||
      null;
    const reportYear = Number(chosenRecon?.financialYear || saccoSummary.financialYear) || new Date().getFullYear();

    downloadAnnualAuditReportPdf({
      summary: saccoSummary,
      members,
      contributions,
      loans,
      welfareClaims,
      welfareExpenditures,
      investments,
      yearEndReport: chosenRecon,
      reportYear,
      preparedBy: `${currentMember.name} (${currentMember.role === 'Coordinator' ? 'Coordinator/Publicity Officer' : currentMember.role})`,
    });
    setAuditExportNotice(
      `Complete Annual Audit Report & Financial Statements (FY ${reportYear}) PDF exported with verified committee digital signatures.`
    );
    window.setTimeout(() => setAuditExportNotice(null), 6000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Statement Switcher */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <FileText className="w-5 h-5 mr-2 text-amber-500" />
            SACCO Financial Statements &amp; Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Reconciled live from contribution logs, loan schedules, welfare claims, and investments. Insurance funds share 2 weeks prior to FY end ({insurancePayoutDate}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg border border-slate-200 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setStatementType('personal')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              effectiveStatementType === 'personal'
                ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            My Individual Report &amp; Statement
          </button>
          {canAccessWholeSaccoReports && (
            <button
              type="button"
              onClick={() => setStatementType('sacco')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                effectiveStatementType === 'sacco'
                  ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Whole SACCO Statement &amp; Annual Report
            </button>
          )}
          {canAccessWholeSaccoReports && (
            <button
              type="button"
              onClick={() => setStatementType('reconciliation')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                effectiveStatementType === 'reconciliation'
                  ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              <span>Year-End Reconciliation (Dec 31)</span>
            </button>
          )}
          {canAccessWholeSaccoReports && (
            <button
              type="button"
              onClick={() => setStatementType('compliance')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                effectiveStatementType === 'compliance'
                  ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Trial Balance &amp; Compliance</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (effectiveStatementType === 'personal') {
                downloadPersonalReportPdf(
                  targetMember,
                  memberContributions,
                  memberLoans,
                  investmentProfit,
                  {
                    lastPayDate,
                    paymentCompliance,
                    totalFines,
                    insurancePayoutDate,
                    expectedInsurancePayout,
                    sharesPayoutDate,
                    expectedSharesPayout,
                    balanceCarriedForward,
                    weeklySavings: weeklySavingsPaid,
                    sharedInvestmentProfits: sharedInvestmentProfitsPaid,
                    individualWalletTotal: totalSharesPaid,
                    insurancePoolBalance: totalInsurancePaid,
                    registrationFeePaid: memberWallet.registrationFeePaid,
                    saccoPoolTotalRemitted: saccoPoolRemitted,
                  }
                );
                setAuditExportNotice(`Official Individual Financial Summary PDF exported for ${targetMember.name}.`);
              } else {
                downloadFullSaccoStatementPdf(saccoSummary);
                setAuditExportNotice(`Official SACCO Financial Summary Report PDF (FY ${saccoSummary.financialYear}) exported.`);
              }
              window.setTimeout(() => setAuditExportNotice(null), 5000);
            }}
            className="px-3.5 py-2 rounded-md text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Financial Summary PDF</span>
          </button>
          {canAccessWholeSaccoReports && (
            <button
              type="button"
              onClick={() => handleExportAnnualAuditReportPdf()}
              className="px-3.5 py-2 rounded-md text-xs font-bold transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Export Complete Audit PDF</span>
            </button>
          )}
        </div>
      </div>

      {auditExportNotice && (
        <div className="flex items-center space-x-2 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
          <span>{auditExportNotice}</span>
        </div>
      )}

      {effectiveStatementType === 'personal' ? (
        <div className="space-y-6">
          {/* Member selector only when System Admin is testing */}
          {isSystemAdminViewer && committeeSelectableMembers.length > 0 && (
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                <User className="w-4 h-4 text-amber-500" />
                <span>System Admin Test Account Statement:</span>
              </div>
              <select
                value={targetMember.id}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {committeeSelectableMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id}) - {m.role}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Dedicated Annual Individual Contributions Report with PDF & CSV export for every member */}
          <AnnualContributionsReportPanel
            contributions={contributions}
            members={members}
            currentMember={isSystemAdminViewer ? targetMember : currentMember}
            defaultScope="individual"
            hideScopeSwitcher={true}
            headingOverride="My Annual Individual Contributions Report"
          />

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 dark:border-slate-800 pb-4 gap-4">
              <div>
                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                  {targetMember.tier} TIER MEMBER ACCOUNT STATEMENT
                </span>
                <h3 className="text-xl font-black text-slate-900 dark:text-white mt-1">{targetMember.name}</h3>
                <p className="text-xs text-slate-400">
                  ID: {targetMember.id} · Role: {targetMember.role} · Joined: {targetMember.joinedDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadPersonalReportPdf(
                    targetMember,
                    memberContributions,
                    memberLoans,
                    investmentProfit,
                    {
                      lastPayDate,
                      paymentCompliance,
                      totalFines,
                      insurancePayoutDate,
                      expectedInsurancePayout,
                      sharesPayoutDate,
                      expectedSharesPayout,
                      balanceCarriedForward,
                      weeklySavings: weeklySavingsPaid,
                      sharedInvestmentProfits: sharedInvestmentProfitsPaid,
                      individualWalletTotal: totalSharesPaid,
                      insurancePoolBalance: totalInsurancePaid,
                      registrationFeePaid: memberWallet.registrationFeePaid,
                      saccoPoolTotalRemitted: saccoPoolRemitted,
                    }
                  )
                }
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Export Member Statement PDF</span>
              </button>
            </div>

            {/* Detailed Member Statement */}
            <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-500">
                Official Member Statement Details (FY {saccoSummary.financialYear})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Member ID:</span>
                  <span className="font-mono font-bold text-amber-500">{targetMember.id}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Member Name:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{targetMember.name}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Member Status:</span>
                  <span className="font-bold text-emerald-600">{targetMember.status}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Status as at Date:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{saccoSummary.statusAsAtDate}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Share Tier:</span>
                  <span className="font-bold text-amber-600">{targetMember.tier}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Weekly Share Price:</span>
                  <span className="font-mono text-slate-900 dark:text-white">{formatUGX(sharePrice)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Individual Wallet Total (Savings + Inv. Profits):</span>
                  <span className="font-mono font-bold text-emerald-600">{formatUGX(totalSharesPaid)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Weekly Share Savings (Strict):</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{formatUGX(weeklySavingsPaid)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Shared Investment Profits Credited:</span>
                  <span className="font-mono font-bold text-amber-500">{formatUGX(sharedInvestmentProfitsPaid)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Specific Insurance Pool Balance:</span>
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{formatUGX(totalInsurancePaid)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Registration Fee Paid (To SACCO Pool):</span>
                  <span className="font-mono text-purple-600 dark:text-purple-400">{formatUGX(memberWallet.registrationFeePaid)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Total Fines &amp; Penalties (To SACCO Pool):</span>
                  <span className="font-mono text-purple-600 dark:text-purple-400">{formatUGX(totalFines)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Total Remitted to SACCO Pool (Non-Savings):</span>
                  <span className="font-mono font-bold text-purple-600 dark:text-purple-400">{formatUGX(saccoPoolRemitted)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Last Pay Date (From Log):</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{lastPayDate}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Payment Compliance (%):</span>
                  <span className="font-bold text-emerald-600">{paymentCompliance}%</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Year-End Profit / Dividend Projection:</span>
                  <span className="font-mono font-bold text-amber-500">{formatUGX(investmentProfit)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Outstanding Loan Debt:</span>
                  <span className={`font-mono font-bold ${memberOutstandingLoans > 0 ? 'text-rose-500' : 'text-emerald-600'}`}>
                    {formatUGX(memberOutstandingLoans)}
                  </span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Insurance Pool Payout Date (2 wks pre-FY):</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{insurancePayoutDate}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Expected Insurance Pool Payout:</span>
                  <span className="font-mono font-bold text-emerald-600">{formatUGX(expectedInsurancePayout)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Individual Wallet Payout Date (FY End):</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{sharesPayoutDate}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Expected Individual Wallet Payout:</span>
                  <span className="font-mono font-bold text-emerald-600">{formatUGX(expectedSharesPayout)}</span>
                </div>
                <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 sm:col-span-2 bg-amber-500/5">
                  <span className="text-slate-800 dark:text-slate-200 font-bold">Total Combined Year-End Entitlement (Wallet + Insurance Pool):</span>
                  <span className="font-mono font-black text-amber-600 text-sm">{formatUGX(balanceCarriedForward)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                  Member Contribution Ledger ({filteredMemberContributions.length}
                  {memberLedgerQuery.trim() ? ` of ${memberContributions.length}` : ''})
                </h4>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberLedgerQuery}
                    onChange={(e) => setMemberLedgerQuery(e.target.value)}
                    placeholder="Filter receipt #, date, mode, amount..."
                    aria-label="Filter member contribution ledger"
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                  {memberLedgerQuery && (
                    <button
                      type="button"
                      onClick={() => setMemberLedgerQuery('')}
                      aria-label="Clear member ledger filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {filteredMemberContributions.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400 text-center">
                    {memberLedgerQuery.trim()
                      ? `No transactions matching "${memberLedgerQuery}".`
                      : 'No contributions recorded for this member yet.'}
                  </p>
                ) : (
                  filteredMemberContributions.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 text-xs bg-slate-50/50 dark:bg-slate-800/30"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-amber-600">{c.receiptNumber}</span>
                        <span className="text-slate-600 dark:text-slate-300 font-mono">{c.date}</span>
                        {c.paymentTime && (
                          <span className="inline-flex items-center space-x-1 text-slate-400">
                            <Clock className="w-3 h-3" />
                            <span>{c.paymentTime}</span>
                          </span>
                        )}
                        <span className="text-slate-400">({c.paymentMode})</span>
                        {c.proofTallied && (
                          <span className="inline-flex items-center space-x-0.5 text-emerald-500 font-semibold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Proof Tallied</span>
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-slate-900 dark:text-white">
                          Shares: {formatUGX(c.shareAmount)} | Ins: {formatUGX(c.insuranceAmount)}
                          {c.penaltyAmount > 0 ? ` | Penalty: ${formatUGX(c.penaltyAmount)}` : ''}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 text-slate-300 border border-amber-500/30 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                <span>
                  Certified Digital Signature:{' '}
                  <strong className="font-serif italic text-amber-300">
                    {targetMember.digitalSignature || targetMember.name}
                  </strong>{' '}
                  ({targetMember.digitalSignatureHash || `SIG-${targetMember.id}`})
                </span>
              </div>
              <span className="text-emerald-400 font-bold uppercase">Verified Statement</span>
            </div>
          </div>
        </div>
      ) : effectiveStatementType === 'sacco' ? (
        <div className="space-y-6">
          <AnnualContributionsReportPanel
            contributions={contributions}
            members={members}
            currentMember={currentMember}
            defaultScope="sacco"
            hideScopeSwitcher={true}
            headingOverride="Whole SACCO Annual Contributions Report"
          />
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 dark:border-slate-800 pb-4 gap-4">
              <div>
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  GOLDEN RAY CAPITAL HUB SACCO — OFFICIAL AUDITED BALANCE SHEET (FY {saccoSummary.financialYear})
                </span>
                <h3 className="text-xl font-black text-slate-900 dark:text-white mt-1">Full SACCO Financial Statement</h3>
                <p className="text-xs text-slate-400">
                  Reconciled from {saccoSummary.totalMembersCount} member accounts · Treasurer &amp; System Admin Access · Najjera, Kampala, Uganda
                </p>
              </div>
              {canAccessWholeSaccoReports && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportAnnualAuditReportPdf()}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0 transition"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Export Annual Audit Report PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSaccoStatementPdf}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0 transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Full SACCO Statement PDF</span>
                  </button>
                </div>
              )}
            </div>

          <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-600">
              Full SACCO Aggregate Statement Summary
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Status as at Date:</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{saccoSummary.statusAsAtDate}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Financial Year Period:</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {saccoSummary.fyStartDate} to {saccoSummary.fyEndDate}
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-amber-500/5 rounded-xl border border-amber-500/20">
                <span className="text-slate-700 dark:text-slate-200 font-bold">1. Member Individual Wallets Pool (Shares + Shared Profits):</span>
                <span className="font-mono font-bold text-emerald-600">{formatUGX(saccoSummary.totalSaccoShares)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">1a. Weekly Member Share Savings (Strict):</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatUGX(saccoSummary.totalWeeklyMemberSavings ?? saccoSummary.totalSaccoShares)}
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">1b. Shared Investment Profits in Member Wallets:</span>
                <span className="font-mono font-semibold text-amber-500">
                  {formatUGX(saccoSummary.totalSharedInvestmentProfits || 0)}
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-sky-500/5 rounded-xl border border-sky-500/20">
                <span className="text-slate-700 dark:text-slate-200 font-bold">2. Specific Insurance Pool (Gross Collected):</span>
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{formatUGX(saccoSummary.totalSaccoInsurance)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">2a. Welfare Claims Disbursed from Insurance Pool:</span>
                <span className="font-mono text-rose-500">-{formatUGX(saccoSummary.totalWelfareDisbursed)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-purple-500/5 rounded-xl border border-purple-500/20">
                <span className="text-slate-700 dark:text-slate-200 font-bold">3. SACCO Pool (Reg Fees, Fines, Retainers &amp; Loan Fees):</span>
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                  {formatUGX(
                    saccoSummary.saccoPoolTotal ??
                      (saccoSummary.totalRegistrationFees +
                        saccoSummary.totalFines +
                        (saccoSummary.totalAnnualRetainerFees || 0) +
                        (saccoSummary.totalLoanProcessingFees || 0) +
                        (saccoSummary.totalOtherSaccoFees || 0))
                  )}
                </span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">3a. Registration Fees ({saccoSummary.paidRegistrationCount} Members — SACCO Pool):</span>
                <span className="font-mono text-slate-900 dark:text-white">{formatUGX(saccoSummary.totalRegistrationFees)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">3b. Fines &amp; Default Penalties (SACCO Pool):</span>
                <span className="font-mono text-slate-900 dark:text-white">{formatUGX(saccoSummary.totalFines)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Last SACCO Pay Date (From Log):</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{lastSaccoPayLabel}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Payment Compliance (%):</span>
                <span className="font-bold text-emerald-600">{saccoSummary.saccoCompliance}%</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Total Investment Returns (Net):</span>
                <span className="font-mono font-bold text-amber-500">{formatUGX(saccoSummary.totalInvestmentProfit)}</span>
              </div>
              {((saccoSummary.totalInvestmentDepreciation || 0) + (saccoSummary.totalInvestmentDamages || 0) > 0) && (
                <div className="flex justify-between p-2.5 bg-rose-500/5 rounded-xl border border-rose-500/20">
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">Investment Depreciation &amp; Damages Factored:</span>
                  <span className="font-mono font-bold text-rose-500">
                    -{formatUGX((saccoSummary.totalInvestmentDepreciation || 0) + (saccoSummary.totalInvestmentDamages || 0))}
                  </span>
                </div>
              )}
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Loan Portfolio Interest Yield:</span>
                <span className="font-mono font-bold text-amber-500">{formatUGX(saccoSummary.totalLoanInterestEarned)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Total SACCO Profits (Gross):</span>
                <span className="font-mono font-bold text-emerald-600">{formatUGX(saccoSummary.totalProfits)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-rose-500/5 rounded-xl border border-rose-500/20">
                <span className="text-rose-600 dark:text-rose-400 font-semibold">Welfare &amp; Conviviality Offset:</span>
                <span className="font-mono font-bold text-rose-500">-{formatUGX(saccoSummary.totalWelfareExpenditures || 0)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Insurance Pool Payout Date (2 wks pre-FY):</span>
                <span className="font-mono font-semibold text-amber-500">{saccoSummary.insurancePayoutDate}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Expected Net Insurance Pool Payout:</span>
                <span className="font-mono font-bold text-emerald-600">{formatUGX(saccoSummary.expectedInsurancePayoutTotal)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Member Wallets Payout Date (FY End):</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{saccoSummary.sharesPayoutDate}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Expected Member Wallets &amp; Returns Payout:</span>
                <span className="font-mono font-bold text-emerald-600">{formatUGX(saccoSummary.expectedSharesPayoutTotal)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Investable Capital Pool:</span>
                <span className="font-mono font-bold text-amber-500">{formatUGX(saccoSummary.investableCapital)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Total Loans Issued:</span>
                <span className="font-mono font-bold text-purple-500">{formatUGX(saccoSummary.totalLoanPortfolio)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 font-semibold">Outstanding Loan Receivables:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{formatUGX(saccoSummary.totalOutstandingLoans)}</span>
              </div>
              <div className="flex justify-between p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 sm:col-span-2 bg-emerald-500/5">
                <span className="text-slate-800 dark:text-slate-200 font-bold">Total Balance Carried Forward:</span>
                <span className="font-mono font-black text-emerald-600 text-sm">
                  {formatUGX(saccoSummary.totalBalanceCarriedForward)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Executive Sign-Off &amp; Verification</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="font-bold text-amber-600">Chairperson</p>
                <p className="text-slate-900 dark:text-white font-serif italic mt-1">{saccoSummary.chairName}</p>
                <p className="text-[10px] text-emerald-600 mt-0.5">Verified Digital Sign-off</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="font-bold text-amber-600">Secretary</p>
                <p className="text-slate-900 dark:text-white font-serif italic mt-1">{saccoSummary.secName}</p>
                <p className="text-[10px] text-emerald-600 mt-0.5">Verified Digital Sign-off</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="font-bold text-amber-600">Treasurer</p>
                <p className="text-slate-900 dark:text-white font-serif italic mt-1">{saccoSummary.treasName}</p>
                <p className="text-[10px] text-emerald-600 mt-0.5">Verified Digital Sign-off</p>
              </div>
            </div>
          </div>
          </div>
        </div>
      ) : (
        (() => {
          const activeRecon =
            yearEndReconciliationReports.find((r) => r.financialYear === selectedReconYear) ||
            yearEndReconciliationReports[0] ||
            null;
          const targetYearNum = Number(activeRecon?.financialYear || fySchedule.financialYear || new Date().getFullYear());

          return (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center border-b border-slate-100 dark:border-slate-800 pb-4 gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                      COMMITTEE YEAR-END RECONCILIATION SERVICE (DEC 31)
                    </span>
                    {activeRecon && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                        {activeRecon.triggerType === 'Auto_Dec31_Service'
                          ? 'Triggered Automatically (Dec 31)'
                          : 'Committee Triggered'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white mt-1.5">
                    Financial Year-End Reconciliation &amp; Profit Distribution Report
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Runs automatically every December 31st for the Management Committee to close books, compute net growth, and verify profit distribution.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {yearEndReconciliationReports.length > 0 && (
                    <select
                      value={activeRecon?.financialYear || ''}
                      onChange={(e) => setSelectedReconYear(e.target.value)}
                      className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {yearEndReconciliationReports.map((rep) => (
                        <option key={rep.id} value={rep.financialYear}>
                          FY {rep.financialYear} ({rep.reportDate})
                        </option>
                      ))}
                    </select>
                  )}
                  {onGenerateYearEndReport && (
                    <button
                      type="button"
                      disabled={generatingRecon}
                      onClick={async () => {
                        setGeneratingRecon(true);
                        try {
                          await onGenerateYearEndReport(targetYearNum);
                        } finally {
                          setGeneratingRecon(false);
                        }
                      }}
                      className="bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-amber-300 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 border border-slate-700 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${generatingRecon ? 'animate-spin' : ''}`} />
                      <span>{generatingRecon ? 'Reconciling...' : 'Generate / Refresh Year-End Report'}</span>
                    </button>
                  )}
                  {canAccessWholeSaccoReports && activeRecon && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExportAnnualAuditReportPdf(activeRecon)}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
                      >
                        <FileCheck2 className="w-4 h-4" />
                        <span>Full Audit Report PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadYearEndReconciliationPdf(activeRecon)}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
                      >
                        <Download className="w-4 h-4" />
                        <span>Export Official PDF</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {!activeRecon ? (
                <div className="py-12 text-center space-y-3 border border-dashed border-slate-700 rounded-2xl">
                  <CalendarCheck2 className="w-10 h-10 text-amber-400 mx-auto" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    No December 31st Year-End Reconciliation Generated Yet
                  </h4>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    The automated scheduler triggers every December 31st. Committee members can also generate a live reconciliation snapshot at any time using the button above.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Top KPI Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                      <p className="text-[11px] font-bold text-slate-400 uppercase">Net Share &amp; Equity Growth</p>
                      <p className="text-lg font-black text-emerald-500 font-mono tabular-nums mt-1">
                        +{formatUGX(activeRecon.netGrowthAmount)}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-1">
                        +{activeRecon.netGrowthPct}% YoY • Shares +{activeRecon.netShareGrowthPct}%
                      </p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                      <p className="text-[11px] font-bold text-slate-400 uppercase">Closing Total Equity</p>
                      <p className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                        {formatUGX(activeRecon.closingTotalEquity)}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-1">
                        Opening: {formatUGX(activeRecon.openingTotalEquity)}
                      </p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                      <p className="text-[11px] font-bold text-slate-400 uppercase">Available Profit Pool</p>
                      <p className="text-lg font-black text-amber-500 font-mono tabular-nums mt-1">
                        {formatUGX(activeRecon.totalProfitPoolAvailable)}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-1">
                        Distributable (70%): {formatUGX(activeRecon.distributableSurplus70)}
                      </p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                      <p className="text-[11px] font-bold text-slate-400 uppercase">Equal Profit Split / Member</p>
                      <p className="text-lg font-black text-purple-400 font-mono tabular-nums mt-1">
                        {formatUGX(activeRecon.equalSharePerMemberTotal)}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Across {activeRecon.activeMembersCount} members ({activeRecon.equalDistributionsCount} cycles)
                      </p>
                    </div>
                  </div>

                  {/* Detailed Reconciliation & Reserve Allocation */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                    <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200 dark:border-slate-700 space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-500">
                        Capital Growth &amp; Portfolio Reconciliation ({activeRecon.fyStartDate} to {activeRecon.reportDate})
                      </h4>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Closing Share Capital</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatUGX(activeRecon.closingShareCapital)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">FY Share Inflow Additions</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-500">+{formatUGX(activeRecon.fyShareAdditions)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Net Insurance Pool</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatUGX(activeRecon.netInsurancePool)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Total Loans Disbursed / Repaid</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatUGX(activeRecon.totalLoansDisbursed)} / {formatUGX(activeRecon.totalLoansRepaid)}
                        </span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-400">Outstanding Loan Balance</span>
                        <span className="font-mono tabular-nums font-bold text-amber-400">{formatUGX(activeRecon.totalOutstandingLoans)}</span>
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200 dark:border-slate-700 space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-500">
                        Surplus Allocation &amp; Statutory Reserves
                      </h4>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Net Investment ROI Earned</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatUGX(activeRecon.totalInvestmentProfit)}</span>
                      </div>
                      {((activeRecon.totalInvestmentDepreciation || 0) + (activeRecon.totalInvestmentDamages || 0) > 0) && (
                        <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                          <span className="text-rose-400">Asset Depreciation &amp; Damages Deducted</span>
                          <span className="font-mono tabular-nums font-bold text-rose-400">
                            -{formatUGX((activeRecon.totalInvestmentDepreciation || 0) + (activeRecon.totalInvestmentDamages || 0))}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Loan Interest Portfolio Yield</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{formatUGX(activeRecon.totalLoanInterestEarned)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Statutory Reserve Fund (20%)</span>
                        <span className="font-mono tabular-nums font-bold text-blue-400">{formatUGX(activeRecon.statutoryReserve20)}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                        <span className="text-slate-400">Retained Earnings (10%)</span>
                        <span className="font-mono tabular-nums font-bold text-slate-300">{formatUGX(activeRecon.retainedEarnings10)}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-400">Total Equal Profit Distributed</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-500">{formatUGX(activeRecon.totalProfitsDistributedEqually)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Per-Member Year-End Profit & Payout Reconciliation Table */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                      Per-Member Year-End Reconciliation Breakdown ({activeRecon.memberProfitSummaries.length} Members)
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                            <th className="p-3">Member</th>
                            <th className="p-3">Tier</th>
                            <th className="p-3 text-right">Shares Balance</th>
                            <th className="p-3 text-right">Net Insurance</th>
                            <th className="p-3 text-right">Equal Profit Received</th>
                            <th className="p-3 text-right">Surplus Dividend Est.</th>
                            <th className="p-3 text-right">Total Year-End Est.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {activeRecon.memberProfitSummaries.map((row) => (
                            <tr key={row.memberId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                              <td className="p-3 font-semibold text-slate-900 dark:text-white">
                                {row.memberName}{' '}
                                <span className="text-amber-500 font-mono text-[11px]">({row.memberId})</span>
                              </td>
                              <td className="p-3 text-slate-400">{row.tier}</td>
                              <td className="p-3 text-right font-mono tabular-nums">{formatUGX(row.closingShares)}</td>
                              <td className="p-3 text-right font-mono tabular-nums">{formatUGX(row.netInsuranceShare)}</td>
                              <td className="p-3 text-right font-mono tabular-nums text-purple-400 font-semibold">
                                {formatUGX(row.equalProfitsReceived)}
                              </td>
                              <td className="p-3 text-right font-mono tabular-nums text-amber-400">
                                {formatUGX(row.shareDividendProjection)}
                              </td>
                              <td className="p-3 text-right font-mono tabular-nums font-bold text-emerald-500">
                                {formatUGX(row.totalEstimatedPayout)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()
      )}

      {/* Double-Entry Trial Balance, Chart of Accounts & Uganda Regulatory Compliance View */}
      {effectiveStatementType === 'compliance' && canAccessWholeSaccoReports && (
        <div className="space-y-6">
          {/* Header & Export */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Scale className="w-5 h-5 text-amber-500 shrink-0" />
                <span>Double-Entry Trial Balance &amp; Uganda Prudential Health</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                As at {trialBalance.asAtDate} · Reconciled from verified posted contributions, loan schedules, investments, fees, and welfare disbursements.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap ${
                  trialBalance.isBalanced
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                }`}
              >
                {trialBalance.isBalanced ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Balanced (Var: 0)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Variance: {formatUGX(trialBalance.variance)}</span>
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() =>
                  exportTrialBalanceExcel(trialBalance, complianceAging, prudentialRatios)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Prudential Health Indicators */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Capital Adequacy Proxy
              </p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {prudentialRatios.capitalAdequacyPct}%
              </p>
              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {prudentialRatios.capitalAdequacyStatus} (Target ≥ 10%)
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Liquidity Ratio
              </p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {prudentialRatios.liquidityRatioPct}%
              </p>
              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {prudentialRatios.liquidityStatus} (Target ≥ 15%)
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Loan-to-Savings
              </p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {prudentialRatios.loanToSavingsRatioPct}%
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Outstanding loans ÷ shares
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                PAR 30+ Ratio
              </p>
              <p className={`text-xl font-extrabold mt-1 tabular-nums ${prudentialRatios.par30Pct > 5 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                {prudentialRatios.par30Pct}%
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {prudentialRatios.par30Status} (Benchmark ≤ 5%)
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Dormant Watch (90d+)
              </p>
              <p className={`text-xl font-extrabold mt-1 tabular-nums ${prudentialRatios.dormantMembersCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                {prudentialRatios.dormantMembersCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {prudentialRatios.overExposedGuarantorsCount} guarantor alert{prudentialRatios.overExposedGuarantorsCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {/* Chart of Accounts & Double-Entry Trial Balance Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                Chart of Accounts — Balanced Trial Balance (UGX)
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {trialBalance.lines.length} active ledger accounts
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">Code</th>
                    <th className="p-3">Account Name</th>
                    <th className="p-3">Type</th>
                    <th className="p-3 text-right">Debit (UGX)</th>
                    <th className="p-3 text-right">Credit (UGX)</th>
                    <th className="p-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {trialBalance.lines.map((line) => (
                    <tr key={line.accountCode} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="p-3 font-mono font-bold text-amber-700 dark:text-amber-400">
                        {line.accountCode}
                      </td>
                      <td className="p-3 font-semibold text-slate-900 dark:text-white">
                        {line.accountName}
                      </td>
                      <td className="p-3 text-slate-500 dark:text-slate-400">
                        {line.accountType}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-medium">
                        {line.debit > 0 ? formatUGX(line.debit) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-medium">
                        {line.credit > 0 ? formatUGX(line.credit) : '—'}
                      </td>
                      <td className="p-3 text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                        {line.notes || ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
                    <td className="p-3 font-mono">TOTAL</td>
                    <td className="p-3" colSpan={2}>
                      Double-Entry Totals ({trialBalance.isBalanced ? 'Reconciled' : 'Review Required'})
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums">
                      {formatUGX(trialBalance.totalDebits)}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums">
                      {formatUGX(trialBalance.totalCredits)}
                    </td>
                    <td className="p-3 text-[11px] font-mono tabular-nums">
                      Var: {formatUGX(trialBalance.variance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Dormant Member Accounts Notice */}
          {prudentialRatios.dormantMemberNames.length > 0 && (
            <div className="bg-amber-500/8 border border-amber-500/25 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Dormant Account Watch ({prudentialRatios.dormantMembersCount} active member{prudentialRatios.dormantMembersCount === 1 ? '' : 's'} inactive 90+ days)</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {prudentialRatios.dormantMemberNames.join(', ')}
              </p>
            </div>
          )}

          {/* Regulatory Disclaimer */}
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Compliance Note: Prudential ratios and loan-loss provisioning rates reflect configurable Tier-4 Ugandan SACCO guidance. Confirm current statutory thresholds with MTIC and UMRA prior to external regulatory filing.
          </p>
        </div>
      )}
    </div>
  );
};
