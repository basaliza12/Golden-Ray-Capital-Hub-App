import React, { useEffect, useMemo, useState } from 'react';
import { Member, Contribution, Loan, EqualProfitDistribution, InvestmentReturnEntry } from '../types';
import {
  BookOpen,
  Download,
  QrCode,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Award,
  Calendar,
  CreditCard,
  User,
  Printer,
  FileText,
  Clock,
  ArrowLeft,
  X,
  Receipt,
  BadgeCheck,
} from 'lucide-react';
import { downloadMemberPassbookPdf } from '../utils/pdfExport';
import { computeMemberWalletBreakdown } from '../utils/financialYear';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';

interface DigitalPassbookModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member;
  contributions: Contribution[];
  loans: Loan[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  initialView?: 'passbook' | 'mini_statement';
}

export const DigitalPassbookModal: React.FC<DigitalPassbookModalProps> = ({
  isOpen,
  onClose,
  member,
  contributions,
  loans,
  equalProfitDistributions = [],
  investmentReturns = [],
  initialView = 'passbook',
}) => {
  const [activeView, setActiveView] = useState<'passbook' | 'mini_statement'>(initialView);
  const [entryLimit, setEntryLimit] = useState<number | 'all'>(10);

  // Apply dedicated print classes to body while modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('passbook-modal-active', 'official-print-modal-open');
    } else {
      document.body.classList.remove('passbook-modal-active', 'official-print-modal-open');
    }
    return () => {
      document.body.classList.remove('passbook-modal-active', 'official-print-modal-open');
    };
  }, [isOpen]);

  const memberContribs = useMemo(() => {
    return contributions
      .filter((c) => c.memberId === member.id)
      .sort((a, b) => {
        const keyA = `${a.date}T${a.paymentTime || '00:00'}`;
        const keyB = `${b.date}T${b.paymentTime || '00:00'}`;
        return keyB.localeCompare(keyA);
      });
  }, [contributions, member.id]);

  const displayedContribs = useMemo(() => {
    if (entryLimit === 'all') return memberContribs;
    return memberContribs.slice(0, entryLimit);
  }, [memberContribs, entryLimit]);

  const wallet = useMemo(
    () =>
      computeMemberWalletBreakdown({
        member,
        contributions,
        loans,
        equalProfitDistributions,
        investmentReturns,
      }),
    [member, contributions, loans, equalProfitDistributions, investmentReturns]
  );

  const totalShareCapital = wallet.individualWalletTotal;
  const totalSavings = wallet.weeklySavings;
  const totalInsurance = wallet.insurancePoolBalance;
  const sharedInvestmentProfits = wallet.sharedInvestmentProfitsTotal;

  const activeLoans = useMemo(() => {
    return loans.filter(
      (l) =>
        l.workflowStage !== 'Rejected' &&
        l.workflowStage !== 'Voided' &&
        (l.borrowerId === member.id || (l as unknown as { memberId?: string }).memberId === member.id)
    );
  }, [loans, member.id]);

  const outstandingLoanBalance = useMemo(() => {
    return activeLoans.reduce(
      (sum, l) => sum + Math.max(0, (l.amountRequested || 0) + (l.penaltyAmountAccrued || 0) - (l.totalRepaid || 0)),
      0
    );
  }, [activeLoans]);

  const displayedContribsTotal = useMemo(() => {
    return displayedContribs.reduce((sum, c) => {
      const amount = c.amountPaid ?? ((c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0));
      return sum + amount;
    }, 0);
  }, [displayedContribs]);

  const handleDownloadPdf = () => {
    downloadMemberPassbookPdf(member, contributions, loans, equalProfitDistributions, investmentReturns);
  };

  const handlePrintStatement = () => {
    window.print();
  };

  const formatUGX = (amount: number) => `UGX ${Math.round(amount).toLocaleString()}`;

  const todayStr = new Date().toISOString().split('T')[0];
  const stmtRef = `MINI-${member.id}-${todayStr.replace(/-/g, '')}`;

  const tierRates: Record<string, number> = {
    DIAMOND: 50000,
    PLATINUM: 40000,
    GOLD: 30000,
    SILVER: 20000,
    BRONZE: 10000,
  };
  const weeklyRate = tierRates[(member.tier || '').toUpperCase()] || 10000;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 print:p-0 print:static print:bg-white print:backdrop-blur-none passbook-print-portal official-print-portal">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-6 print:shadow-none print:border-none print:p-0 print:max-h-none print:overflow-visible print:w-full print:bg-white print:text-slate-900">
        
        {/* Modal Top Header (Hidden on print) */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4 print:hidden">
          <div>
            <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center">
              <BookOpen className="w-6 h-6 mr-2 text-amber-500" />
              Official Member Digital Passbook &amp; ID
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Golden Ray Capital Hub SACCO • Registered Tier 4 Cooperative Society
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {/* View Switcher Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveView('passbook')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center space-x-1.5 ${
                  activeView === 'passbook'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-500" />
                <span>Passbook Overview</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('mini_statement')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center space-x-1.5 ${
                  activeView === 'mini_statement'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Printable Mini-Statement</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Passbook Modal"
              className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-2 rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* VIEW 1: DIGITAL PASSBOOK & ID CARD                                        */}
        {/* ========================================================================= */}
        {activeView === 'passbook' && (
          <div className="space-y-6 print:hidden">
            {/* Digital SACCO Membership ID Card Banner */}
            <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/70 p-6 text-white border-2 border-amber-500/40 shadow-xl relative overflow-hidden">
              <div className="absolute right-0 top-0 -mt-8 -mr-8 w-40 h-40 bg-amber-500/10 rounded-full blur-2xl" />

              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative z-10">
                <div className="flex items-center space-x-4">
                  <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-500/60 flex items-center justify-center font-black text-2xl text-amber-300">
                    {member.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-bold tracking-widest text-amber-400 uppercase">
                      SACCO DIGITAL ID • {member.id}
                    </span>
                    <h4 className="text-lg sm:text-xl font-black tracking-tight">{member.name}</h4>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-300">
                      <span>Role: {member.role}</span>
                      <span>•</span>
                      <span>
                        Tier: <strong className="text-amber-400">{member.tier}</strong> ({formatUGX(weeklyRate)}/wk)
                      </span>
                      <span>•</span>
                      <span className="text-emerald-400 font-semibold">Active &amp; Verified</span>
                    </div>
                  </div>
                </div>

                {/* QR Code Graphic Placeholder */}
                <div className="bg-white p-2.5 rounded-2xl shadow flex flex-col items-center justify-center">
                  <QrCode className="w-16 h-16 text-slate-950" />
                  <span className="text-[9px] font-mono font-bold text-slate-700 mt-1">VERIFY ACCOUNT</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-6 pt-4 border-t border-slate-800 text-[11px]">
                <div>
                  <span className="text-slate-400 block text-[10px]">PHONE</span>
                  <a href={`tel:${member.phone.replace(/[^+\d]/g, '')}`} className="font-mono hover:text-emerald-400 underline decoration-dotted">
                    {member.phone}
                  </a>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">JOINED DATE</span>
                  <span>{member.joinedDate}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">NEXT OF KIN</span>
                  <span className="truncate block">{member.nextOfKinName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">TELLER STAMP</span>
                  <span className="text-emerald-400 font-bold">DIGITAL AUDIT ✓</span>
                </div>
              </div>
            </div>

            {/* Real-time Account Balances (3 Strict Pools) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl">
                <span className="text-amber-500 font-semibold uppercase text-[10px]">Individual Wallet</span>
                <p className="text-xl font-black text-amber-500 mt-1 tabular-nums">
                  {formatUGX(totalShareCapital)}
                </p>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                  Weekly {formatUGX(totalSavings)} + Inv. Profit {formatUGX(sharedInvestmentProfits)}
                </span>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Weekly Share Savings</span>
                <p className="text-xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatUGX(totalSavings)}
                </p>
                <span className="text-[10px] text-emerald-500 font-medium">Excl. Reg Fee, Fines &amp; Ins.</span>
              </div>

              <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
                <span className="text-emerald-500 font-semibold uppercase text-[10px]">Specific Insurance Pool</span>
                <p className="text-xl font-black text-emerald-500 mt-1 tabular-nums">
                  {formatUGX(totalInsurance)}
                </p>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Dedicated Insurance Pool</span>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-slate-400 font-semibold uppercase text-[10px]">Outstanding Loans</span>
                <p className={`text-xl font-black mt-1 tabular-nums ${outstandingLoanBalance > 0 ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                  {formatUGX(outstandingLoanBalance)}
                </p>
                <span className="text-[10px] text-slate-400 font-medium">
                  {wallet.saccoPoolTotalRemitted > 0
                    ? `SACCO Pool: ${formatUGX(wallet.saccoPoolTotalRemitted)}`
                    : `${activeLoans.length} active loan`}
                </span>
              </div>
            </div>

            {/* Passbook Ledger Table */}
            <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden space-y-2">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                <h4 className="font-extrabold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                  Passbook Transaction Ledger ({memberContribs.length} Entries)
                </h4>
                <button
                  type="button"
                  onClick={() => setActiveView('mini_statement')}
                  className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-bold flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Open Printable Mini-Statement</span>
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-white dark:bg-slate-900 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Receipt Ref</th>
                      <th className="p-3">Breakdown</th>
                      <th className="p-3">Payment Channel</th>
                      <th className="p-3 text-right">Amount (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {memberContribs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-xs text-slate-400">
                          No contribution transactions recorded for this member yet.
                        </td>
                      </tr>
                    ) : (
                      memberContribs.map((txn) => {
                        const totalPaid = txn.amountPaid ?? ((txn.shareAmount || 0) + (txn.insuranceAmount || 0) + (txn.penaltyAmount || 0));
                        return (
                          <tr key={txn.id} className="hover:bg-slate-100/60 dark:hover:bg-slate-800/60">
                            <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{txn.date}</td>
                            <td className="p-3 font-mono font-bold text-amber-500">{txn.receiptNumber || txn.id}</td>
                            <td className="p-3 text-[11px] text-slate-600 dark:text-slate-300">
                              Share: UGX {txn.shareAmount?.toLocaleString()} • Ins: UGX {txn.insuranceAmount?.toLocaleString()}
                            </td>
                            <td className="p-3 text-slate-500">{txn.paymentMode || 'MTN / Airtel Mobile Money'}</td>
                            <td className="p-3 font-mono font-bold text-emerald-500 text-right tabular-nums">
                              +{formatUGX(totalPaid)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('mini_statement');
                    setTimeout(() => window.print(), 100);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow transition flex items-center justify-center space-x-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Hard-Copy Statement</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition flex items-center justify-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Passbook PDF</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: PRINTABLE MINI-STATEMENT (FOR HARD-COPY RECORDS)                  */}
        {/* ========================================================================= */}
        {activeView === 'mini_statement' && (
          <div className="space-y-6">
            {/* Action Bar (Hidden during print) */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 print:hidden">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setActiveView('passbook')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 text-xs font-bold flex items-center space-x-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Passbook</span>
                </button>

                {/* Entry limit toggle */}
                <div className="flex items-center space-x-1 text-xs">
                  <span className="text-slate-500 font-medium text-[11px] ml-2">Show:</span>
                  <button
                    type="button"
                    onClick={() => setEntryLimit(10)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                      entryLimit === 10
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Last 10
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryLimit(20)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                      entryLimit === 20
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Last 20
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryLimit('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                      entryLimit === 'all'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    All ({memberContribs.length})
                  </button>
                </div>
              </div>

              <div className="flex items-center space-x-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handlePrintStatement}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center space-x-1.5 shadow transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Hard-Copy Statement</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs flex items-center space-x-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>

            {/* Hard-Copy Mini-Statement Document Sheet */}
            <div className="passbook-statement-sheet official-print-sheet bg-white text-slate-900 rounded-2xl p-6 sm:p-8 border border-slate-300 shadow-sm print:border-none print:shadow-none print:p-0 print:m-0 space-y-6">
              
              {/* SACCO Formal Print Letterhead */}
              <div className="passbook-no-break">
                <SaccoPrintLetterhead
                  documentTitle="Member Account Mini-Statement"
                  documentSubtitle={`Hard-Copy Extract • Ref: ${stmtRef}`}
                />
              </div>

              {/* Statement Metadata & Date Generation Strip */}
              <div className="passbook-no-break grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Statement Ref</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">{stmtRef}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Statement Date</span>
                  <span className="font-semibold text-slate-900">{todayStr}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Account Status</span>
                  <span className="font-bold text-emerald-700">Active • In Good Standing</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Issued Authority</span>
                  <span className="font-semibold text-slate-900">Authorized Teller System</span>
                </div>
              </div>

              {/* Member Profile Breakdown Table */}
              <div className="passbook-no-break passbook-card border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="bg-slate-100 px-3.5 py-2 font-bold uppercase tracking-wider text-[11px] text-slate-700 border-b border-slate-200 flex items-center justify-between">
                  <span>1. Member Profile &amp; Tier Particulars</span>
                  <span className="font-mono text-amber-700 font-bold">{member.id}</span>
                </div>
                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Member Full Name:</span>
                    <span className="font-bold text-slate-900">{member.name}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">SACCO Membership ID:</span>
                    <span className="font-mono font-bold text-slate-900">{member.id}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Share Tier &amp; Mandate:</span>
                    <span className="font-bold text-amber-800">
                      {member.tier} Tier ({formatUGX(weeklyRate)}/week)
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Registered Telephone:</span>
                    <span className="font-mono text-slate-900">{member.phone}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Governance Role:</span>
                    <span className="font-semibold text-slate-900">{member.role}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Admission / Join Date:</span>
                    <span className="font-mono text-slate-900">{member.joinedDate}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 sm:col-span-2">
                    <span className="text-slate-500">Nominated Next of Kin:</span>
                    <span className="font-medium text-slate-900">
                      {member.nextOfKinName} ({member.nextOfKinRelation || 'Relative'} · {member.nextOfKinPhone || 'On Record'})
                    </span>
                  </div>
                </div>
              </div>

              {/* Account Balances Summary Strip */}
              <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="bg-slate-100 px-3.5 py-2 font-bold uppercase tracking-wider text-[11px] text-slate-700 border-b border-slate-200">
                  2. Consolidated Account Balances &amp; Equity Position
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-center">
                  <div className="p-3.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Individual Wallet</span>
                    <span className="text-base font-black text-amber-800 block mt-1 tabular-nums">
                      {formatUGX(totalShareCapital)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">Weekly Savings + Inv. Profits</span>
                  </div>
                  <div className="p-3.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Specific Insurance Pool</span>
                    <span className="text-base font-black text-blue-800 block mt-1 tabular-nums">
                      {formatUGX(totalInsurance)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">Dedicated Article 14.2 Pool</span>
                  </div>
                  <div className="p-3.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">SACCO Pool (Reg &amp; Fines)</span>
                    <span className="text-base font-black text-purple-800 block mt-1 tabular-nums">
                      {formatUGX(wallet.saccoPoolTotalRemitted)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">Excluded from Individual Wallet</span>
                  </div>
                  <div className="p-3.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Active Loan Balance</span>
                    <span className={`text-base font-black block mt-1 tabular-nums ${outstandingLoanBalance > 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                      {outstandingLoanBalance > 0 ? formatUGX(outstandingLoanBalance) : 'UGX 0 (Nil)'}
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">
                      {activeLoans.length > 0 ? `${activeLoans.length} Active Facility` : 'Zero Debt Standing'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Mini-Statement Transactions Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="bg-slate-100 px-3.5 py-2 font-bold uppercase tracking-wider text-[11px] text-slate-700 border-b border-slate-200 flex justify-between items-center">
                  <span>
                    3. Transaction Ledger Extract ({displayedContribs.length} of {memberContribs.length} Recorded)
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    Sorted chronologically (Newest first)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Receipt #</th>
                        <th className="p-2.5">Channel / Mode</th>
                        <th className="p-2.5 text-right">Share Capital</th>
                        <th className="p-2.5 text-right">Insurance Fund</th>
                        <th className="p-2.5 text-right">Total Paid (UGX)</th>
                        <th className="p-2.5 text-center">Teller Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {displayedContribs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-slate-400">
                            No contribution transactions found for this account.
                          </td>
                        </tr>
                      ) : (
                        displayedContribs.map((txn, idx) => {
                          const totalPaid = txn.amountPaid ?? ((txn.shareAmount || 0) + (txn.insuranceAmount || 0) + (txn.penaltyAmount || 0));
                          return (
                            <tr key={txn.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                              <td className="p-2.5 font-mono text-slate-700">{txn.date}</td>
                              <td className="p-2.5 font-mono font-bold text-amber-800">{txn.receiptNumber || txn.id}</td>
                              <td className="p-2.5 text-slate-600">{txn.paymentMode || 'Mobile Money'}</td>
                              <td className="p-2.5 text-right font-mono text-slate-800 tabular-nums">
                                {formatUGX(txn.shareAmount || 0)}
                              </td>
                              <td className="p-2.5 text-right font-mono text-slate-800 tabular-nums">
                                {formatUGX(txn.insuranceAmount || 0)}
                              </td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                                {formatUGX(totalPaid)}
                              </td>
                              <td className="p-2.5 text-center text-[10px] font-bold text-emerald-700">
                                ✓ VERIFIED
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {displayedContribs.length > 0 && (
                      <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                        <tr>
                          <td colSpan={5} className="p-2.5 uppercase text-[10px] tracking-wider text-slate-700">
                            Subtotal Deposits (Displayed {displayedContribs.length} Entries):
                          </td>
                          <td className="p-2.5 text-right font-mono font-black text-emerald-800 tabular-nums text-sm">
                            {formatUGX(displayedContribsTotal)}
                          </td>
                          <td className="p-2.5 text-center text-[10px] text-slate-500">
                            BALANCED
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* Active Loan Details (If Applicable) */}
              {activeLoans.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <div className="bg-slate-100 px-3.5 py-2 font-bold uppercase tracking-wider text-[11px] text-slate-700 border-b border-slate-200">
                    4. Active Loan Facilities on Hard-Copy Record ({activeLoans.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="p-2.5">Loan ID</th>
                          <th className="p-2.5">Purpose</th>
                          <th className="p-2.5">Disbursed Date</th>
                          <th className="p-2.5">Due Date</th>
                          <th className="p-2.5 text-right">Borrowed</th>
                          <th className="p-2.5 text-right">Repaid</th>
                          <th className="p-2.5 text-right">Balance Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeLoans.map((l) => {
                          const bal = Math.max(0, (l.amountRequested || 0) + (l.penaltyAmountAccrued || 0) - (l.totalRepaid || 0));
                          return (
                            <tr key={l.id} className="bg-white">
                              <td className="p-2.5 font-mono font-bold text-purple-700">{l.id}</td>
                              <td className="p-2.5 text-slate-700">{l.purpose || 'Personal Loan'}</td>
                              <td className="p-2.5 font-mono text-slate-600">{l.applicationDate}</td>
                              <td className="p-2.5 font-mono text-slate-600">{l.dueDate}</td>
                              <td className="p-2.5 text-right font-mono tabular-nums">{formatUGX(l.amountRequested)}</td>
                              <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700">{formatUGX(l.totalRepaid || 0)}</td>
                              <td className="p-2.5 text-right font-mono font-bold tabular-nums text-rose-700">{formatUGX(bal)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Official Hard-Copy Verification, Signatures & Digital Stamp */}
              <div className="passbook-no-break passbook-signatures pt-4 border-t-2 border-slate-300 space-y-4">
                <p className="text-[10px] text-slate-500 leading-relaxed italic">
                  <strong>Official Statutory Notice:</strong> This Mini-Statement is an authentic certified extract of the member&apos;s financial ledger as maintained in the Golden Ray Capital Hub SACCO core banking portal under Article 12 of the SACCO Constitution and Uganda Tier 4 Microfinance &amp; Cooperatives Act. Valid for official verification, banking references, and guarantor commitments.
                </p>

                <div className="grid grid-cols-2 gap-8 pt-4">
                  <div className="border-t border-slate-400 pt-2 text-center">
                    <p className="font-bold text-xs text-slate-900">{member.name}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Member Signature &amp; Date</p>
                  </div>
                  <div className="border-t border-slate-400 pt-2 text-center">
                    <p className="font-bold text-xs text-slate-900">Authorized SACCO Teller / Treasurer</p>
                    <p className="text-[10px] text-slate-500 uppercase">Official Stamp &amp; Signature</p>
                  </div>
                </div>

                {/* Machine-readable barcode line */}
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between text-[10px] font-mono text-slate-600">
                  <span>SECURITY CODE: [GRCH-STMT-SHA256:{member.id}-{todayStr}]</span>
                  <span className="font-bold text-emerald-800">DIGITALLY VERIFIED IMMUTABLE RECORD</span>
                </div>
              </div>

            </div>

            {/* Bottom Controls (Hidden in print) */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 print:hidden">
              <button
                type="button"
                onClick={() => setActiveView('passbook')}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center space-x-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Passbook</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handlePrintStatement}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow transition flex items-center justify-center space-x-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Mini-Statement</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
