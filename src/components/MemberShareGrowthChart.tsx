import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { TrendingUp, BarChart3, Users, Sparkles, Download, Check } from 'lucide-react';
import type { Contribution, EqualProfitDistribution, Member } from '../types';
import { downloadIndividualShareStatementPdf } from '../utils/pdfExport';

export interface MemberShareGrowthChartProps {
  member: Member;
  allMembers: Member[];
  contributions: Contribution[];
  equalProfitDistributions?: EqualProfitDistribution[];
  isCommittee?: boolean;
  selectableMembers?: Member[];
  onSelectMember?: (memberId: string) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

type RangeKey = '3M' | '6M' | '12M' | 'ALL';
type ChartViewMode = 'cumulative' | 'monthly';

interface ShareGrowthPoint {
  key: string; // YYYY-MM
  label: string; // e.g., Jan '26
  monthlyShares: number;
  monthlyProfits: number;
  cumulativeShares: number;
  cumulativeProfits: number;
  cumulativeTotal: number;
  saccoAvgCumulative: number;
  saccoAvgMonthly: number;
  depositCount: number;
  momDelta: number;
  momPct: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthKey(year: number, monthIdx: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return monthKey;
  return `${MONTH_SHORT[m - 1]} '${String(y).slice(-2)}`;
}

function formatUGX(val: number): string {
  return `UGX ${Math.round(val).toLocaleString()}`;
}

function formatCompactUGX(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
}

function isValidShareContribution(c: Contribution): boolean {
  if (!c.date || c.date.length < 7) return false;
  if ((c.shareAmount || 0) <= 0) return false;
  // Strictly exclude non-share categories (registration fees, fines, insurance-only, loan repayments)
  const cat = c.voucherCategory;
  if (
    cat === 'Registration Fee' ||
    cat === 'Loan Repayment' ||
    cat === 'Meeting & Late Fine' ||
    cat === 'Insurance Fund' ||
    cat === 'Annual Retainer Fee' ||
    cat === 'Loan Processing Fee' ||
    cat === 'Other Payment'
  ) {
    return false;
  }
  return true;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ShareGrowthPoint }>;
  viewMode: ChartViewMode;
  showProfits: boolean;
  showSaccoAvg: boolean;
}

const ShareGrowthTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  viewMode,
  showProfits,
  showSaccoAvg,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const memberMetric = viewMode === 'cumulative' ? pt.cumulativeShares : pt.monthlyShares;
  const saccoMetric = viewMode === 'cumulative' ? pt.saccoAvgCumulative : pt.saccoAvgMonthly;
  const diffVsAvg = memberMetric - saccoMetric;

  return (
    <div className="min-w-[230px] rounded-xl bg-slate-950/95 border border-slate-700/90 shadow-2xl px-3.5 py-3 text-xs text-slate-100 space-y-2 tabular-nums backdrop-blur-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1.5">
        <span className="font-bold text-white">{pt.label}</span>
        <span className="text-[10px] font-medium text-slate-400">
          {pt.depositCount} deposit{pt.depositCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Monthly Share Deposit</span>
          <strong className="text-emerald-400">+{formatUGX(pt.monthlyShares)}</strong>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Cumulative Shares</span>
          <strong className="text-white">{formatUGX(pt.cumulativeShares)}</strong>
        </div>

        {pt.momDelta > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Month-over-Month</span>
            <strong className="text-emerald-300">
              +{pt.momPct.toFixed(1)}%
            </strong>
          </div>
        )}

        {showProfits && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/80">
            <span className="text-slate-400">Shared Profits (Period)</span>
            <strong className="text-amber-400">+{formatUGX(pt.monthlyProfits)}</strong>
          </div>
        )}

        {showSaccoAvg && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/80">
            <span className="text-slate-400">
              {viewMode === 'cumulative' ? 'SACCO Avg Shares' : 'SACCO Avg Deposit'}
            </span>
            <strong className="text-indigo-300">{formatUGX(saccoMetric)}</strong>
          </div>
        )}

        {showSaccoAvg && saccoMetric > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">vs. SACCO Average</span>
            <span className={diffVsAvg >= 0 ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
              {diffVsAvg >= 0 ? '+' : ''}
              {formatUGX(diffVsAvg)}
            </span>
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-800/70">
        Click this point to pin its breakdown below
      </p>
    </div>
  );
};

export const MemberShareGrowthChart: React.FC<MemberShareGrowthChartProps> = ({
  member,
  allMembers,
  contributions,
  equalProfitDistributions = [],
  isCommittee = false,
  selectableMembers,
  onSelectMember,
  title = 'Individual Share Growth Trend',
  subtitle,
  compact = false,
}) => {
  const [range, setRange] = useState<RangeKey>('12M');
  const [viewMode, setViewMode] = useState<ChartViewMode>('cumulative');
  const [showSaccoAvg, setShowSaccoAvg] = useState<boolean>(true);
  const [showSharedProfits, setShowSharedProfits] = useState<boolean>(false);
  const [pinnedMonthKey, setPinnedMonthKey] = useState<string | null>(null);
  const [exportConfirmed, setExportConfirmed] = useState<boolean>(false);

  // Build full chronological monthly dataset for the member & SACCO average
  const { fullSeries, hasProfitAllocations, openingShareBalance, hasAnyShareHistory } = useMemo(() => {
    const memberContribs = contributions.filter(
      (c) =>
        isValidShareContribution(c) &&
        (c.memberId === member.id ||
          (!c.memberId && c.memberName.trim().toLowerCase() === member.name.trim().toLowerCase()))
    );

    const monthlyShareMap = new Map<string, { amount: number; count: number }>();
    for (const c of memberContribs) {
      const mKey = c.date.slice(0, 7);
      const prev = monthlyShareMap.get(mKey) || { amount: 0, count: 0 };
      monthlyShareMap.set(mKey, {
        amount: prev.amount + (c.shareAmount || 0),
        count: prev.count + 1,
      });
    }

    const monthlyProfitMap = new Map<string, number>();
    let profitTotal = 0;
    for (const dist of equalProfitDistributions) {
      const alloc = (dist.allocations || []).find((a) => a.memberId === member.id);
      if (!alloc || (alloc.equalAmount || 0) <= 0) continue;
      const dKey = (dist.distributedAt || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(dKey)) continue;
      monthlyProfitMap.set(dKey, (monthlyProfitMap.get(dKey) || 0) + alloc.equalAmount);
      profitTotal += alloc.equalAmount;
    }

    // Active real SACCO members for anonymous average comparison
    const realMembers = allMembers.filter(
      (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked
    );
    const saccoMonthlyTotals = new Map<string, number>();
    const validRealIds = new Set(realMembers.map((m) => m.id));
    for (const c of contributions) {
      if (!isValidShareContribution(c)) continue;
      if (validRealIds.size > 0 && !validRealIds.has(c.memberId)) continue;
      const mKey = c.date.slice(0, 7);
      saccoMonthlyTotals.set(mKey, (saccoMonthlyTotals.get(mKey) || 0) + (c.shareAmount || 0));
    }

    // Determine earliest & latest month keys using local calendar dates
    const now = new Date();
    const currentMonthKey = formatMonthKey(now.getFullYear(), now.getMonth());
    const allKeys = Array.from(
      new Set([
        ...monthlyShareMap.keys(),
        ...monthlyProfitMap.keys(),
        ...saccoMonthlyTotals.keys(),
        currentMonthKey,
      ])
    ).sort();

    let earliestKey = allKeys[0] || currentMonthKey;
    if (member.joinedDate && /^\d{4}-\d{2}/.test(member.joinedDate)) {
      const joinedKey = member.joinedDate.slice(0, 7);
      if (joinedKey < earliestKey) earliestKey = joinedKey;
    }

    // Ensure at least 6 months of timeline for clean visual slope
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const minWindowKey = formatMonthKey(sixMonthsAgo.getFullYear(), sixMonthsAgo.getMonth());
    if (minWindowKey < earliestKey) earliestKey = minWindowKey;

    const latestKey = allKeys[allKeys.length - 1] > currentMonthKey ? allKeys[allKeys.length - 1] : currentMonthKey;

    const monthKeys: string[] = [];
    const [sy, sm] = earliestKey.split('-').map(Number);
    const [ey, em] = latestKey.split('-').map(Number);
    let cy = sy;
    let cm = sm - 1;
    let guard = 0;
    while (guard < 120) {
      const k = formatMonthKey(cy, cm);
      monthKeys.push(k);
      if (cy === ey && cm === em - 1) break;
      cm += 1;
      if (cm > 11) {
        cm = 0;
        cy += 1;
      }
      guard += 1;
    }

    const totalLoggedShares = Array.from(monthlyShareMap.values()).reduce((s, v) => s + v.amount, 0);
    const memberActualShares = Math.max(0, member.sharesTotal || 0);
    const openingBalance = Math.max(0, memberActualShares - totalLoggedShares);

    const divisor = Math.max(1, realMembers.length);
    const totalRealLoggedShares = Array.from(saccoMonthlyTotals.values()).reduce((s, v) => s + v, 0);
    const totalRealSharesBalance = realMembers.reduce((s, m) => s + Math.max(0, m.sharesTotal || 0), 0);
    const saccoOpeningAvg = Math.max(0, (totalRealSharesBalance - totalRealLoggedShares) / divisor);

    let runningShares = openingBalance;
    let runningProfits = 0;
    let runningSaccoAvg = saccoOpeningAvg;
    let prevShares = openingBalance;

    const series: ShareGrowthPoint[] = monthKeys.map((k) => {
      const shareEntry = monthlyShareMap.get(k) || { amount: 0, count: 0 };
      const profitAmt = monthlyProfitMap.get(k) || 0;
      const saccoMonthAmt = (saccoMonthlyTotals.get(k) || 0) / divisor;

      runningShares += shareEntry.amount;
      runningProfits += profitAmt;
      runningSaccoAvg += saccoMonthAmt;

      const delta = Math.round(runningShares - prevShares);
      const momPct = prevShares > 0 ? (delta / prevShares) * 100 : delta > 0 ? 100 : 0;

      const point: ShareGrowthPoint = {
        key: k,
        label: formatMonthLabel(k),
        monthlyShares: Math.round(shareEntry.amount),
        monthlyProfits: Math.round(profitAmt),
        cumulativeShares: Math.round(runningShares),
        cumulativeProfits: Math.round(runningProfits),
        cumulativeTotal: Math.round(runningShares + runningProfits),
        saccoAvgCumulative: Math.round(runningSaccoAvg),
        saccoAvgMonthly: Math.round(saccoMonthAmt),
        depositCount: shareEntry.count,
        momDelta: delta,
        momPct,
      };
      prevShares = runningShares;
      return point;
    });

    return {
      fullSeries: series,
      hasProfitAllocations: profitTotal > 0,
      openingShareBalance: openingBalance,
      hasAnyShareHistory: totalLoggedShares > 0 || memberActualShares > 0 || profitTotal > 0,
    };
  }, [allMembers, contributions, equalProfitDistributions, member]);

  const visibleSeries = useMemo(() => {
    if (range === 'ALL') return fullSeries;
    const count = range === '3M' ? 3 : range === '6M' ? 6 : 12;
    return fullSeries.slice(-count);
  }, [fullSeries, range]);

  const kpis = useMemo(() => {
    const latest = visibleSeries[visibleSeries.length - 1];
    const first = visibleSeries[0];
    const includeProfits = showSharedProfits && hasProfitAllocations;
    const latestVal = latest
      ? includeProfits
        ? latest.cumulativeTotal
        : latest.cumulativeShares
      : 0;
    const startVal = first
      ? includeProfits
        ? first.cumulativeTotal - first.monthlyShares - first.monthlyProfits
        : first.cumulativeShares - first.monthlyShares
      : 0;
    const periodGain = Math.max(0, latestVal - startVal);
    const periodGainPct = startVal > 0 ? Math.round((periodGain / startVal) * 1000) / 10 : periodGain > 0 ? 100 : 0;
    const totalMonthlyDeposits = visibleSeries.reduce(
      (s, p) => s + p.monthlyShares + (includeProfits ? p.monthlyProfits : 0),
      0
    );
    const avgMonthly = visibleSeries.length > 0 ? Math.round(totalMonthlyDeposits / visibleSeries.length) : 0;
    const activeMonths = visibleSeries.filter((p) => p.depositCount > 0).length;
    return { latestVal, periodGain, periodGainPct, avgMonthly, activeMonths };
  }, [visibleSeries, showSharedProfits, hasProfitAllocations]);

  const pinnedPoint = useMemo(
    () => (pinnedMonthKey ? visibleSeries.find((p) => p.key === pinnedMonthKey) || null : null),
    [pinnedMonthKey, visibleSeries]
  );

  const canSwitchMembers = Boolean(
    isCommittee && onSelectMember && selectableMembers && selectableMembers.length > 1
  );

  const effectiveShowProfits = showSharedProfits && hasProfitAllocations;
  const effectiveShowSaccoAvg = showSaccoAvg && allMembers.some((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin');

  const handleExportPdf = () => {
    downloadIndividualShareStatementPdf({
      member,
      allMembers,
      contributions,
      equalProfitDistributions,
      rangeLabel: range === 'ALL' ? 'All Time' : `Past ${range}`,
    });
    setExportConfirmed(true);
    window.setTimeout(() => setExportConfirmed(false), 2400);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5"
    >
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {subtitle ||
              `Tracking weekly share capital growth for ${member.name} (${member.id}) — excludes registration fees, insurance, and fines.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSwitchMembers && (
            <select
              aria-label="Select member for share growth chart"
              value={member.id}
              onChange={(e) => {
                setPinnedMonthKey(null);
                onSelectMember?.(e.target.value);
              }}
              className="px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white max-w-[220px]"
            >
              {selectableMembers!.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))}
            </select>
          )}

          {/* Cumulative vs Monthly Toggle */}
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('cumulative')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                viewMode === 'cumulative'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              <span>Cumulative</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                viewMode === 'monthly'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3 h-3" />
              <span>Monthly</span>
            </button>
          </div>

          {/* Time Range Switcher */}
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs tabular-nums">
            {(['3M', '6M', '12M', 'ALL'] as RangeKey[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                  range === r
                    ? 'bg-slate-900 dark:bg-slate-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* Official Individual Share Statement PDF Export */}
          <button
            type="button"
            onClick={handleExportPdf}
            title={`Download official Share Statement PDF for ${member.name}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition whitespace-nowrap shrink-0"
          >
            {exportConfirmed ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Exported</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Share Statement PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Staggered KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
        {[
          {
            label: effectiveShowProfits ? 'Total Wallet Balance' : 'Accumulated Shares',
            value: formatUGX(kpis.latestVal),
            className: 'text-slate-900 dark:text-white',
          },
          {
            label: `Growth (${range})`,
            value: `+${formatUGX(kpis.periodGain)}`,
            suffix: `(${kpis.periodGainPct}%)`,
            className: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Avg Monthly Deposit',
            value: formatUGX(kpis.avgMonthly),
            className: 'text-slate-900 dark:text-white',
          },
          {
            label: 'Active Deposit Months',
            value: `${kpis.activeMonths} / ${visibleSeries.length}`,
            className: 'text-amber-600 dark:text-amber-400',
          },
        ].map((card, idx) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 * idx, ease: [0.22, 1, 0.36, 1] }}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80"
          >
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
              {card.label}
            </span>
            <strong className={`text-sm sm:text-base font-black mt-0.5 block ${card.className}`}>
              {card.value}{' '}
              {card.suffix && <span className="text-[11px] font-bold opacity-85">{card.suffix}</span>}
            </strong>
          </motion.div>
        ))}
      </div>

      {/* Overlay Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          {allMembers.some((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin') && (
            <button
              type="button"
              onClick={() => setShowSaccoAvg((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition whitespace-nowrap ${
                showSaccoAvg
                  ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Compare SACCO Avg</span>
            </button>
          )}
          {hasProfitAllocations && (
            <button
              type="button"
              onClick={() => setShowSharedProfits((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition whitespace-nowrap ${
                showSharedProfits
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Include Shared Profits</span>
            </button>
          )}
        </div>
        {openingShareBalance > 0 && (
          <span className="text-slate-400 tabular-nums">
            Opening balance included: {formatUGX(openingShareBalance)}
          </span>
        )}
      </div>

      {/* Main Chart Canvas with Smooth Entrance Animation */}
      {!hasAnyShareHistory ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="py-12 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-1.5"
        >
          <TrendingUp className="w-7 h-7 text-slate-400 mx-auto opacity-75" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            No share contributions recorded for {member.name} yet
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Weekly share deposits will automatically plot here as an interactive growth curve once posted.
          </p>
        </motion.div>
      ) : (
        <motion.div
          key={`${member.id}-${viewMode}-${range}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className={compact ? 'h-64 w-full' : 'h-72 sm:h-80 w-full'}
        >
          <ResponsiveContainer width="100%" height="100%">
            {viewMode === 'cumulative' ? (
              <AreaChart
                data={visibleSeries}
                margin={{ top: 10, right: 14, left: 2, bottom: 4 }}
                onClick={(state) => {
                  const activeLabel = state?.activeLabel;
                  if (!activeLabel) return;
                  const match = visibleSeries.find((p) => p.label === String(activeLabel));
                  if (match) {
                    setPinnedMonthKey((prev) => (prev === match.key ? null : match.key));
                  }
                }}
              >
                <defs>
                  <linearGradient id={`shareGrad-${member.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#44a883" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#44a883" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id={`profitGrad-${member.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d9a13b" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#d9a13b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.18} />
                <XAxis dataKey="label" tick={{ fill: '#8595ab', fontSize: 11 }} />
                <YAxis
                  tick={{ fill: '#8595ab', fontSize: 11 }}
                  tickFormatter={(v) => formatCompactUGX(Number(v || 0))}
                  width={54}
                />
                <Tooltip
                  cursor={{ stroke: '#44a883', strokeWidth: 1, strokeDasharray: '4 4' }}
                  content={
                    <ShareGrowthTooltip
                      viewMode={viewMode}
                      showProfits={effectiveShowProfits}
                      showSaccoAvg={effectiveShowSaccoAvg}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Area
                  type="monotone"
                  dataKey="cumulativeShares"
                  name="Member Shares"
                  stroke="#44a883"
                  strokeWidth={2.5}
                  fill={`url(#shareGrad-${member.id})`}
                  activeDot={{ r: 5.5, fill: '#44a883', stroke: '#f8fafc', strokeWidth: 1.5 }}
                  isAnimationActive={true}
                  animationDuration={850}
                  animationEasing="ease-out"
                />
                {effectiveShowProfits && (
                  <Area
                    type="monotone"
                    dataKey="cumulativeTotal"
                    name="Shares + Shared Profits"
                    stroke="#d9a13b"
                    strokeWidth={2}
                    fill={`url(#profitGrad-${member.id})`}
                    activeDot={{ r: 4.5, fill: '#d9a13b' }}
                    isAnimationActive={true}
                    animationDuration={950}
                    animationEasing="ease-out"
                  />
                )}
                {effectiveShowSaccoAvg && (
                  <Line
                    type="monotone"
                    dataKey="saccoAvgCumulative"
                    name="SACCO Member Avg"
                    stroke="#7b88d6"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    activeDot={{ r: 4.5, fill: '#7b88d6' }}
                    isAnimationActive={true}
                    animationDuration={1000}
                    animationEasing="ease-out"
                  />
                )}
              </AreaChart>
            ) : (
              <ComposedChart
                data={visibleSeries}
                margin={{ top: 10, right: 14, left: 2, bottom: 4 }}
                onClick={(state) => {
                  const activeLabel = state?.activeLabel;
                  if (!activeLabel) return;
                  const match = visibleSeries.find((p) => p.label === String(activeLabel));
                  if (match) {
                    setPinnedMonthKey((prev) => (prev === match.key ? null : match.key));
                  }
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.18} />
                <XAxis dataKey="label" tick={{ fill: '#8595ab', fontSize: 11 }} />
                <YAxis
                  tick={{ fill: '#8595ab', fontSize: 11 }}
                  tickFormatter={(v) => formatCompactUGX(Number(v || 0))}
                  width={54}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={
                    <ShareGrowthTooltip
                      viewMode={viewMode}
                      showProfits={effectiveShowProfits}
                      showSaccoAvg={effectiveShowSaccoAvg}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar
                  dataKey="monthlyShares"
                  name="Monthly Share Deposits"
                  stackId="monthly"
                  fill="#44a883"
                  radius={effectiveShowProfits ? [0, 0, 0, 0] : [5, 5, 0, 0]}
                  isAnimationActive={true}
                  animationDuration={750}
                  animationEasing="ease-out"
                />
                {effectiveShowProfits && (
                  <Bar
                    dataKey="monthlyProfits"
                    name="Shared Investment Profits"
                    stackId="monthly"
                    fill="#d9a13b"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={850}
                    animationEasing="ease-out"
                  />
                )}
                {effectiveShowSaccoAvg && (
                  <Line
                    type="monotone"
                    dataKey="saccoAvgMonthly"
                    name="SACCO Avg Deposit"
                    stroke="#7b88d6"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 2.5, fill: '#7b88d6' }}
                    isAnimationActive={true}
                    animationDuration={950}
                    animationEasing="ease-out"
                  />
                )}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </motion.div>
      )}

      {/* Click-Pinned Period Detail Strip */}
      {pinnedPoint && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="text-slate-900 dark:text-white">{pinnedPoint.label} Breakdown:</strong>
            <span className="text-emerald-600 dark:text-emerald-400">
              Deposited: <strong>{formatUGX(pinnedPoint.monthlyShares)}</strong> ({pinnedPoint.depositCount} payment{pinnedPoint.depositCount === 1 ? '' : 's'})
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Cumulative Shares: <strong className="text-slate-900 dark:text-white">{formatUGX(pinnedPoint.cumulativeShares)}</strong>
            </span>
            {effectiveShowProfits && pinnedPoint.monthlyProfits > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                Profits: <strong>+{formatUGX(pinnedPoint.monthlyProfits)}</strong>
              </span>
            )}
            {effectiveShowSaccoAvg && (
              <span className="text-indigo-600 dark:text-indigo-400">
                SACCO Avg: <strong>{formatUGX(viewMode === 'cumulative' ? pinnedPoint.saccoAvgCumulative : pinnedPoint.saccoAvgMonthly)}</strong>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPinnedMonthKey(null)}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
          >
            Clear pin
          </button>
        </motion.div>
      )}
    </motion.div>
  );
};
