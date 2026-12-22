import React, { useMemo, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, FileText, Lock, ShieldCheck, User, Users } from 'lucide-react';
import type { Contribution, Member } from '../types';
import {
  buildAnnualContributionsReport,
  canUserAccessWholeSaccoReports,
  getAvailableContributionYears,
} from '../utils/annualContributionsReport';
import {
  downloadAnnualContributionsReportPdf,
  exportAnnualContributionsCsv,
} from '../utils/pdfExport';

interface AnnualContributionsReportPanelProps {
  contributions: Contribution[];
  members: Member[];
  currentMember: Member;
  defaultScope?: 'individual' | 'sacco';
  hideScopeSwitcher?: boolean;
  headingOverride?: string;
}

export const AnnualContributionsReportPanel: React.FC<AnnualContributionsReportPanelProps> = ({
  contributions,
  members,
  currentMember,
  defaultScope = 'individual',
  hideScopeSwitcher = false,
  headingOverride,
}) => {
  const isTreasurerOrAdmin = canUserAccessWholeSaccoReports(currentMember);
  const isSystemAdminViewer =
    currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin';

  const availableYears = useMemo(
    () => getAvailableContributionYears(contributions),
    [contributions]
  );

  const [selectedYear, setSelectedYear] = useState<number>(
    () => availableYears[0] || new Date().getFullYear()
  );
  const [requestedScope, setRequestedScope] = useState<'individual' | 'sacco'>(
    isTreasurerOrAdmin ? defaultScope : 'individual'
  );
  const [sysAdminTestMemberId, setSysAdminTestMemberId] = useState<string>(() => {
    const first = members.find((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked);
    return first?.id || currentMember.id;
  });

  // Strict enforcement: non-Treasurer, non-SysAdmin members can NEVER switch to 'sacco' scope
  const activeScope: 'individual' | 'sacco' = isTreasurerOrAdmin ? requestedScope : 'individual';

  const selectableTestMembers = useMemo(() => {
    const base = members.filter(
      (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked
    );
    if (isSystemAdminViewer) {
      return [
        { ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, isSystemAdminViewer, currentMember]);

  // Strict enforcement: individual report is locked to currentMember unless SYSADMIN is testing
  const individualTargetMember = useMemo(() => {
    if (isSystemAdminViewer && selectableTestMembers.length > 0) {
      return (
        selectableTestMembers.find((m) => m.id === sysAdminTestMemberId) ||
        selectableTestMembers[0]
      );
    }
    return currentMember;
  }, [isSystemAdminViewer, selectableTestMembers, sysAdminTestMemberId, currentMember]);

  const effectiveYear = availableYears.includes(selectedYear)
    ? selectedYear
    : availableYears[0] || new Date().getFullYear();

  const reportData = useMemo(
    () =>
      buildAnnualContributionsReport({
        scope: activeScope,
        year: effectiveYear,
        contributions,
        members,
        targetMember: activeScope === 'individual' ? individualTargetMember : null,
      }),
    [activeScope, effectiveYear, contributions, members, individualTargetMember]
  );

  const formatUGX = (val: number) => `UGX ${Math.round(val).toLocaleString()}`;
  const isSaccoScope = reportData.scope === 'sacco';

  return (
    <section
      aria-label="Annual Contributions Report"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 print:hidden"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-amber-600 dark:text-amber-400">
              {isSaccoScope ? 'Treasurer Consolidated Report' : 'Annual Individual Report'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">FY {effectiveYear}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isSaccoScope
                ? `Whole SACCO (${reportData.activeMembersContributing} contributing members)`
                : `${individualTargetMember.name} (${individualTargetMember.id})`}
            </span>
          </div>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-amber-500 shrink-0" />
            <span>
              {headingOverride ||
                (isSaccoScope
                  ? `Whole SACCO Annual Contributions Report (${effectiveYear})`
                  : `Annual Individual Contributions Report (${effectiveYear})`)}
            </span>
          </h3>
          {!isTreasurerOrAdmin && (
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Scoped strictly to your personal member account. Whole SACCO annual contribution exports are restricted to the SACCO Treasurer.
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isTreasurerOrAdmin && !hideScopeSwitcher && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setRequestedScope('individual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  activeScope === 'individual'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>My Individual Report</span>
              </button>
              <button
                type="button"
                onClick={() => setRequestedScope('sacco')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  activeScope === 'sacco'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Whole SACCO Report</span>
              </button>
            </div>
          )}

          {isSystemAdminViewer && activeScope === 'individual' && selectableTestMembers.length > 0 && (
            <select
              aria-label="Test Member Annual Individual Report"
              value={individualTargetMember.id}
              onChange={(e) => setSysAdminTestMemberId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {selectableTestMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  Test Member: {m.name} ({m.id})
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <select
              aria-label="Select Annual Report Year"
              value={effectiveYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent font-mono font-bold text-slate-900 dark:text-white focus:outline-none tabular-nums"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr} className="bg-white dark:bg-slate-900">
                  FY {yr}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() =>
              downloadAnnualContributionsReportPdf(reportData, {
                generatedBy: `${currentMember.name} (${currentMember.role})`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isSaccoScope ? 'Export SACCO PDF' : 'Export Annual PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportAnnualContributionsCsv(reportData)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs shadow-sm transition whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isSaccoScope ? 'Export SACCO CSV' : 'Export Annual CSV'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            {isSaccoScope ? `Whole SACCO FY ${effectiveYear}` : `My FY ${effectiveYear} Total`}
          </span>
          <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1 block">
            {formatUGX(reportData.grandTotalContributed)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
            {reportData.totalEntries} contribution {reportData.totalEntries === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Share Capital
          </span>
          <span className="text-base font-black text-slate-900 dark:text-white font-mono mt-1 block">
            {formatUGX(reportData.totalShareCapital)}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
            Cumulative FY {effectiveYear} shares
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Insurance, Fines &amp; Fees
          </span>
          <span className="text-base font-black text-slate-900 dark:text-white font-mono mt-1 block">
            {formatUGX(
              reportData.totalInsuranceFund +
                reportData.totalPenalties +
                reportData.totalAnnualRetainers +
                reportData.totalOtherFees
            )}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
            Ins: {formatUGX(reportData.totalInsuranceFund)} · Pen: {formatUGX(reportData.totalPenalties)}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            On-Time Compliance
          </span>
          <span className="text-base font-black text-amber-600 dark:text-amber-400 font-mono mt-1 block">
            {reportData.compliancePct}%
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
            {reportData.onTimeEntries} on-time · {reportData.lateEntries} late
          </span>
        </div>
      </div>

      {/* Month-by-Month Annual Breakdown Table */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <h4 className="font-bold text-slate-900 dark:text-white">
            Monthly Breakdown (January – December {effectiveYear})
          </h4>
          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {reportData.monthlyBreakdown.filter((m) => m.entriesCount > 0).length} active months
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Month</th>
                <th className="py-2.5 px-3 text-right">Entries</th>
                <th className="py-2.5 px-3 text-right">Share Capital</th>
                <th className="py-2.5 px-3 text-right">Insurance</th>
                <th className="py-2.5 px-3 text-right">Penalties</th>
                <th className="py-2.5 px-3 text-right">Retainers / Fees</th>
                <th className="py-2.5 px-3 text-right">Total Contributed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {reportData.monthlyBreakdown.map((m) => (
                <tr
                  key={m.monthKey}
                  className={
                    m.entriesCount > 0
                      ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      : 'opacity-60 hover:bg-slate-50/40 dark:hover:bg-slate-800/20'
                  }
                >
                  <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                    {m.monthLabel}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                    {m.entriesCount}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-800 dark:text-slate-200">
                    {formatUGX(m.shareCapital)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                    {formatUGX(m.insuranceFund)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-rose-500">
                    {m.penalties > 0 ? formatUGX(m.penalties) : '—'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                    {m.annualRetainers + m.otherFees > 0
                      ? formatUGX(m.annualRetainers + m.otherFees)
                      : '—'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatUGX(m.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
              <tr>
                <td className="py-2.5 px-3">FY {effectiveYear} Total</td>
                <td className="py-2.5 px-3 text-right font-mono">{reportData.totalEntries}</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatUGX(reportData.totalShareCapital)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatUGX(reportData.totalInsuranceFund)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-rose-500">{formatUGX(reportData.totalPenalties)}</td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {formatUGX(reportData.totalAnnualRetainers + reportData.totalOtherFees)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                  {formatUGX(reportData.grandTotalContributed)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Whole SACCO Per-Member Annual Breakdown (Strictly Treasurer / System Admin Only) */}
      {isTreasurerOrAdmin && isSaccoScope && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Whole SACCO Member-by-Member Annual Contributions ({reportData.memberBreakdown.length} Members)</span>
            </h4>
            <span className="text-slate-500 dark:text-slate-400 font-mono">
              Treasurer Access Verified
            </span>
          </div>
          {reportData.memberBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No member contribution records found for FY {effectiveYear}.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3">Member</th>
                    <th className="py-2.5 px-3">Tier</th>
                    <th className="py-2.5 px-3 text-right">Entries</th>
                    <th className="py-2.5 px-3 text-right">Compliance</th>
                    <th className="py-2.5 px-3 text-right">Share Capital</th>
                    <th className="py-2.5 px-3 text-right">Insurance</th>
                    <th className="py-2.5 px-3 text-right">FY {effectiveYear} Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reportData.memberBreakdown.map((mb) => (
                    <tr key={mb.memberId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                        {mb.memberName}{' '}
                        <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                          ({mb.memberId})
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{mb.tier}</td>
                      <td className="py-2 px-3 text-right font-mono">{mb.entriesCount}</td>
                      <td className="py-2 px-3 text-right font-mono">{mb.compliancePct}%</td>
                      <td className="py-2 px-3 text-right font-mono">{formatUGX(mb.shareCapital)}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatUGX(mb.insuranceFund)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatUGX(mb.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
