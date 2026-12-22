import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Contribution,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  Loan,
  Member,
} from '../types';
import {
  computeGuarantorExposureReport,
  computeLoanPortfolioAging,
  DEFAULT_UGANDA_PROVISIONING_POLICY,
  type LoanProvisioningPolicy,
} from '../utils/ugandaCompliance';

interface LoanPortfolioRiskPanelProps {
  loans: Loan[];
  members: Member[];
  contributions?: Contribution[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  policy?: LoanProvisioningPolicy;
}

const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();

const CLASSIFICATION_BADGE: Record<string, string> = {
  Normal:
    'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  Watch:
    'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  Substandard:
    'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
  Doubtful:
    'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25',
  Loss:
    'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
};

export const LoanPortfolioRiskPanel: React.FC<LoanPortfolioRiskPanelProps> = ({
  loans,
  members,
  contributions = [],
  equalProfitDistributions = [],
  investmentReturns = [],
  policy = DEFAULT_UGANDA_PROVISIONING_POLICY,
}) => {
  const [showGuarantors, setShowGuarantors] = useState(true);
  const [showLoansList, setShowLoansList] = useState(false);

  const aging = useMemo(
    () => computeLoanPortfolioAging(loans, policy),
    [loans, policy]
  );

  const guarantors = useMemo(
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

  const overExposedCount = guarantors.filter((g) => g.isOverExposed).length;

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0" />
            <span>Loan Portfolio Aging, PAR &amp; Guarantor Exposure</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            As at {aging.asAtDate} · Configurable Uganda Tier-4 classification &amp; provisioning benchmarks ({aging.activeLoanCount} active disbursed loan{aging.activeLoanCount === 1 ? '' : 's'})
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 ${
            aging.par30Pct <= policy.parWarningThresholdPct
              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
              : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
          }`}
        >
          {aging.par30Pct <= policy.parWarningThresholdPct ? (
            <ShieldCheck className="w-3.5 h-3.5" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5" />
          )}
          <span>PAR 30+: {aging.par30Pct}%</span>
        </span>
      </div>

      {/* PAR Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            PAR 1+ Days
          </p>
          <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {aging.par1Pct}%
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatUGX(aging.par1Amount)}
          </p>
        </div>

        <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            PAR 30+ Days
          </p>
          <p className={`text-lg font-extrabold mt-0.5 tabular-nums ${aging.par30Pct > policy.parWarningThresholdPct ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
            {aging.par30Pct}%
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatUGX(aging.par30Amount)}
          </p>
        </div>

        <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            PAR 60+ Days
          </p>
          <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {aging.par60Pct}%
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatUGX(aging.par60Amount)}
          </p>
        </div>

        <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            PAR 90+ Days
          </p>
          <p className={`text-lg font-extrabold mt-0.5 tabular-nums ${aging.par90Pct > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
            {aging.par90Pct}%
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {formatUGX(aging.par90Amount)}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-xl p-3.5 bg-amber-500/8 border border-amber-500/25">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Required Provision
          </p>
          <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {formatUGX(aging.totalProvisionRequired)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Overdue: {formatUGX(aging.totalOverdueAmount)}
          </p>
        </div>
      </div>

      {/* Aging Buckets Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/75 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <th className="p-3">Aging Bucket</th>
              <th className="p-3">Classification</th>
              <th className="p-3 text-right">Loans</th>
              <th className="p-3 text-right">Outstanding (UGX)</th>
              <th className="p-3 text-right">Rate</th>
              <th className="p-3 text-right">Provision (UGX)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {aging.buckets.map((bucket) => (
              <tr key={bucket.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                <td className="p-3 font-semibold text-slate-900 dark:text-white">
                  {bucket.label}
                </td>
                <td className="p-3">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      CLASSIFICATION_BADGE[bucket.classification] || CLASSIFICATION_BADGE.Normal
                    }`}
                  >
                    {bucket.classification}
                  </span>
                </td>
                <td className="p-3 text-right font-mono tabular-nums">{bucket.loanCount}</td>
                <td className="p-3 text-right font-mono tabular-nums font-medium">
                  {formatUGX(bucket.outstandingBalance)}
                </td>
                <td className="p-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {bucket.provisionRatePct}%
                </td>
                <td className="p-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                  {formatUGX(bucket.provisionAmount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Expandable Per-Loan Classification Watch */}
      {aging.rows.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLoansList((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
          >
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Individual Active Loan Risk Watch ({aging.rows.length})
            </span>
            {showLoansList ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>
          {showLoansList && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">Loan ID</th>
                    <th className="p-3">Borrower</th>
                    <th className="p-3 text-right">DPD</th>
                    <th className="p-3">Class</th>
                    <th className="p-3 text-right">Overdue</th>
                    <th className="p-3 text-right">Outstanding</th>
                    <th className="p-3 text-right">Provision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {aging.rows.map((row) => (
                    <tr key={row.loanId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3 font-mono font-semibold text-amber-700 dark:text-amber-400">
                        {row.loanId}
                      </td>
                      <td className="p-3 font-medium text-slate-900 dark:text-white">
                        {row.borrowerName}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {row.daysPastDue}d
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                            CLASSIFICATION_BADGE[row.classification] || CLASSIFICATION_BADGE.Normal
                          }`}
                        >
                          {row.classification}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {formatUGX(row.overdueAmount)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold">
                        {formatUGX(row.outstandingBalance)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {formatUGX(row.provisionRequired)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Guarantor Exposure Monitoring */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuarantors((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
        >
          <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-500" />
            <span>Guarantor Exposure Monitor ({guarantors.length})</span>
            {overExposedCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                <ShieldAlert className="w-3 h-3" />
                {overExposedCount} over limit
              </span>
            )}
          </span>
          {showGuarantors ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>
        {showGuarantors && (
          guarantors.length === 0 ? (
            <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
              No active guarantor commitments currently outstanding.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">Guarantor</th>
                    <th className="p-3 text-right">Loans</th>
                    <th className="p-3 text-right">Total Guaranteed</th>
                    <th className="p-3 text-right">Savings Coverage</th>
                    <th className="p-3 text-right">Utilization</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {guarantors.map((g) => (
                    <tr key={g.guarantorId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="p-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {g.guarantorName}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {g.guarantorId} · {g.loanIds.join(', ')}
                        </p>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {g.activeGuaranteedCount}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold">
                        {formatUGX(g.totalGuaranteedExposure)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {formatUGX(g.ownWalletCoverage)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {g.utilizationPct >= 999 ? '∞' : `${g.utilizationPct}%`}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${
                            g.isOverExposed
                              ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30'
                              : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {g.isOverExposed ? 'Over 100% Cap' : 'Within Limit'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </section>
  );
};
