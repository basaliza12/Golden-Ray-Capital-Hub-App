import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Crown,
  Layers,
  Medal,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Contribution,
  Loan,
  Member,
  MemberLoyaltyProfile,
  MemberTierLevel,
  SHARE_TIERS,
  ShareTier,
  getShareTierAmount,
} from '../types';
import { computeMemberTierScore } from '../utils/memberScoring';

export type TierProgressionMode = 'standing' | 'share' | 'loyalty';

interface SaccoTierProgressionChartProps {
  defaultMode: TierProgressionMode;
  members?: Member[];
  contributions?: Contribution[];
  loans?: Loan[];
  loyaltyProfiles?: MemberLoyaltyProfile[];
  currentMemberId?: string;
  onSelectMember?: (memberId: string) => void;
  title?: string;
  subtitle?: string;
}

interface ProgressionStage {
  key: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  color: string;
  badgeBg: string;
  count: number;
  sharePct: number;
  cumulativePct: number;
  avgMetricLabel: string;
  nearPromotionCount: number;
}

interface MemberProgressionEntry {
  memberId: string;
  memberName: string;
  currentStageKey: string;
  currentLabel: string;
  nextLabel: string | null;
  progressPct: number;
  gapText: string;
  metricValue: number;
  metricText: string;
  isCurrentUser: boolean;
}

const STANDING_ORDER: MemberTierLevel[] = ['Bronze', 'Silver', 'Gold', 'Platinum'];
const SHARE_TIER_ORDER: ShareTier[] = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'];
const LOYALTY_RANK_ORDER: MemberLoyaltyProfile['loyaltyRank'][] = [
  'Rising Saver',
  'Committed Builder',
  'Legacy Steward',
  'Heritage Patron',
];

const STANDING_META: Record<
  MemberTierLevel,
  { color: string; badgeBg: string; requirement: string; targetSavings: number; targetScore: number }
> = {
  Bronze: {
    color: '#ea580c',
    badgeBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30',
    requirement: 'Entry tier',
    targetSavings: 0,
    targetScore: 0,
  },
  Silver: {
    color: '#94a3b8',
    badgeBg: 'bg-slate-400/20 text-slate-700 dark:text-slate-200 border-slate-400/40',
    requirement: 'UGX 500k+ or 35 pts',
    targetSavings: 500_000,
    targetScore: 35,
  },
  Gold: {
    color: '#f59e0b',
    badgeBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
    requirement: 'UGX 1.5M+ & 60 pts',
    targetSavings: 1_500_000,
    targetScore: 60,
  },
  Platinum: {
    color: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
    requirement: 'UGX 3.0M+, 80 pts & 0 penalties',
    targetSavings: 3_000_000,
    targetScore: 80,
  },
};

const SHARE_TIER_META: Record<ShareTier, { color: string; badgeBg: string }> = {
  BRONZE: {
    color: '#c2410c',
    badgeBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30',
  },
  SILVER: {
    color: '#64748b',
    badgeBg: 'bg-slate-400/20 text-slate-700 dark:text-slate-200 border-slate-400/40',
  },
  GOLD: {
    color: '#f59e0b',
    badgeBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  },
  PLATINUM: {
    color: '#8b5cf6',
    badgeBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
  },
  DIAMOND: {
    color: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
  },
};

const LOYALTY_RANK_META: Record<
  MemberLoyaltyProfile['loyaltyRank'],
  { color: string; badgeBg: string; requirement: string; targetPoints: number; shortLabel: string }
> = {
  'Rising Saver': {
    color: '#ea580c',
    badgeBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30',
    requirement: '0–399 pts',
    targetPoints: 0,
    shortLabel: 'Rising',
  },
  'Committed Builder': {
    color: '#f59e0b',
    badgeBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
    requirement: '400+ pts / 2+ badges',
    targetPoints: 400,
    shortLabel: 'Committed',
  },
  'Legacy Steward': {
    color: '#8b5cf6',
    badgeBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
    requirement: '750+ pts / 3+ yrs',
    targetPoints: 750,
    shortLabel: 'Legacy',
  },
  'Heritage Patron': {
    color: '#06b6d4',
    badgeBg: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
    requirement: '1,200+ pts / 5+ yrs',
    targetPoints: 1200,
    shortLabel: 'Heritage',
  },
};

const formatUGXCompact = (amount: number) => {
  if (amount >= 1_000_000) return `UGX ${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `UGX ${Math.round(amount / 1_000)}k`;
  return `UGX ${Math.round(amount).toLocaleString()}`;
};

export const SaccoTierProgressionChart: React.FC<SaccoTierProgressionChartProps> = ({
  defaultMode,
  members = [],
  contributions = [],
  loans = [],
  loyaltyProfiles = [],
  currentMemberId,
  onSelectMember,
  title,
  subtitle,
}) => {
  const availableModes = useMemo<TierProgressionMode[]>(() => {
    const modes: TierProgressionMode[] = [];
    if (members.length > 0) modes.push('standing');
    if (loyaltyProfiles.length > 0) modes.push('loyalty');
    if (members.length > 0 || loyaltyProfiles.length > 0) modes.push('share');
    return modes;
  }, [members.length, loyaltyProfiles.length]);

  const initialMode = availableModes.includes(defaultMode)
    ? defaultMode
    : availableModes[0] || 'share';

  const [mode, setMode] = useState<TierProgressionMode>(initialMode);
  const [selectedStageKey, setSelectedStageKey] = useState<string | null>(null);

  const activeMode = availableModes.includes(mode) ? mode : initialMode;

  const eligibleMembers = useMemo(
    () =>
      members.filter(
        (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'
      ),
    [members]
  );

  const { stages, entries, totalMembers, readyToAdvanceCount } = useMemo<{
    stages: ProgressionStage[];
    entries: MemberProgressionEntry[];
    totalMembers: number;
    readyToAdvanceCount: number;
  }>(() => {
    if (activeMode === 'standing' && eligibleMembers.length > 0) {
      const scored = eligibleMembers.map((m) => {
        const res = computeMemberTierScore(m, contributions, loans);
        const tier: MemberTierLevel = m.standingTier || res.tier;
        const idx = STANDING_ORDER.indexOf(tier);
        const nextTier = idx < STANDING_ORDER.length - 1 ? STANDING_ORDER[idx + 1] : null;
        let progressPct = 100;
        let gapText = 'Top standing tier achieved';

        if (nextTier) {
          const meta = STANDING_META[nextTier];
          const savPct = meta.targetSavings > 0 ? Math.min(100, (res.lifetimeSavings / meta.targetSavings) * 100) : 100;
          const scorePct = meta.targetScore > 0 ? Math.min(100, (res.score / meta.targetScore) * 100) : 100;
          progressPct = Math.round(
            nextTier === 'Silver'
              ? Math.max(savPct, scorePct)
              : (savPct * 0.55 + scorePct * 0.45)
          );
          progressPct = Math.max(4, Math.min(99, progressPct));
          const savingsGap = Math.max(0, meta.targetSavings - res.lifetimeSavings);
          const scoreGap = Math.max(0, meta.targetScore - res.score);
          const parts: string[] = [];
          if (savingsGap > 0) parts.push(`${formatUGXCompact(savingsGap)} more savings`);
          if (scoreGap > 0) parts.push(`${scoreGap} more pts`);
          if (nextTier === 'Platinum' && res.penaltiesOrDefaultsCount > 0) {
            parts.push('clear penalty history');
          }
          gapText = parts.length > 0 ? `Needs ${parts.join(' · ')}` : `Eligible for ${nextTier} review`;
        }

        return {
          memberId: m.id,
          memberName: m.name,
          currentStageKey: tier,
          currentLabel: tier,
          nextLabel: nextTier,
          progressPct,
          gapText,
          metricValue: res.lifetimeSavings,
          metricText: `${formatUGXCompact(res.lifetimeSavings)} · ${res.score} pts`,
          isCurrentUser: m.id === currentMemberId,
        };
      });

      const total = scored.length;
      let running = 0;
      const stageList: ProgressionStage[] = STANDING_ORDER.map((tier) => {
        const group = scored.filter((e) => e.currentStageKey === tier);
        running += group.length;
        const avgSavings =
          group.length > 0
            ? group.reduce((s, e) => s + e.metricValue, 0) / group.length
            : 0;
        const nearPromotionCount = group.filter(
          (e) => e.nextLabel !== null && e.progressPct >= 70
        ).length;
        return {
          key: tier,
          label: tier,
          shortLabel: tier,
          subtitle: STANDING_META[tier].requirement,
          color: STANDING_META[tier].color,
          badgeBg: STANDING_META[tier].badgeBg,
          count: group.length,
          sharePct: total > 0 ? Math.round((group.length / total) * 100) : 0,
          cumulativePct: total > 0 ? Math.round((running / total) * 100) : 0,
          avgMetricLabel: group.length > 0 ? `Avg ${formatUGXCompact(avgSavings)}` : 'No members',
          nearPromotionCount,
        };
      });

      return {
        stages: stageList,
        entries: scored,
        totalMembers: total,
        readyToAdvanceCount: scored.filter((e) => e.nextLabel !== null && e.progressPct >= 70).length,
      };
    }

    if (activeMode === 'loyalty' && loyaltyProfiles.length > 0) {
      const scored: MemberProgressionEntry[] = loyaltyProfiles.map((p) => {
        const idx = LOYALTY_RANK_ORDER.indexOf(p.loyaltyRank);
        const nextRank = idx < LOYALTY_RANK_ORDER.length - 1 ? LOYALTY_RANK_ORDER[idx + 1] : null;
        let progressPct = 100;
        let gapText = 'Peak loyalty rank achieved';

        if (nextRank) {
          const targetPts = LOYALTY_RANK_META[nextRank].targetPoints;
          const prevPts = LOYALTY_RANK_META[p.loyaltyRank].targetPoints;
          const span = Math.max(1, targetPts - prevPts);
          const earned = Math.max(0, p.loyaltyPoints - prevPts);
          progressPct = Math.max(5, Math.min(99, Math.round((earned / span) * 100)));
          const ptsGap = Math.max(0, targetPts - p.loyaltyPoints);
          gapText =
            ptsGap > 0
              ? `${ptsGap.toLocaleString()} pts to ${nextRank}`
              : `Eligible via milestone progress`;
        }

        return {
          memberId: p.memberId,
          memberName: p.memberName,
          currentStageKey: p.loyaltyRank,
          currentLabel: p.loyaltyRank,
          nextLabel: nextRank,
          progressPct,
          gapText,
          metricValue: p.loyaltyPoints,
          metricText: `${p.loyaltyPoints.toLocaleString()} pts · ${p.tenureYears.toFixed(1)} yrs`,
          isCurrentUser: p.memberId === currentMemberId,
        };
      });

      const total = scored.length;
      let running = 0;
      const stageList: ProgressionStage[] = LOYALTY_RANK_ORDER.map((rank) => {
        const group = scored.filter((e) => e.currentStageKey === rank);
        running += group.length;
        const avgPts =
          group.length > 0
            ? Math.round(group.reduce((s, e) => s + e.metricValue, 0) / group.length)
            : 0;
        const nearPromotionCount = group.filter(
          (e) => e.nextLabel !== null && e.progressPct >= 70
        ).length;
        return {
          key: rank,
          label: rank,
          shortLabel: LOYALTY_RANK_META[rank].shortLabel,
          subtitle: LOYALTY_RANK_META[rank].requirement,
          color: LOYALTY_RANK_META[rank].color,
          badgeBg: LOYALTY_RANK_META[rank].badgeBg,
          count: group.length,
          sharePct: total > 0 ? Math.round((group.length / total) * 100) : 0,
          cumulativePct: total > 0 ? Math.round((running / total) * 100) : 0,
          avgMetricLabel: group.length > 0 ? `Avg ${avgPts.toLocaleString()} pts` : 'No members',
          nearPromotionCount,
        };
      });

      return {
        stages: stageList,
        entries: scored,
        totalMembers: total,
        readyToAdvanceCount: scored.filter((e) => e.nextLabel !== null && e.progressPct >= 70).length,
      };
    }

    // Default fallback: Weekly Share Tiers (BRONZE -> SILVER -> GOLD -> PLATINUM -> DIAMOND)
    const sourceRows =
      eligibleMembers.length > 0
        ? eligibleMembers.map((m) => ({
            id: m.id,
            name: m.name,
            tier: m.tier,
            sharesTotal: m.sharesTotal || 0,
          }))
        : loyaltyProfiles.map((p) => ({
            id: p.memberId,
            name: p.memberName,
            tier: p.tier,
            sharesTotal: p.sharesTotal || 0,
          }));

    const scored: MemberProgressionEntry[] = sourceRows.map((m) => {
      const normalizedTier: ShareTier = SHARE_TIER_ORDER.includes(m.tier as ShareTier)
        ? (m.tier as ShareTier)
        : 'BRONZE';
      const idx = SHARE_TIER_ORDER.indexOf(normalizedTier);
      const nextTier = idx < SHARE_TIER_ORDER.length - 1 ? SHARE_TIER_ORDER[idx + 1] : null;
      const weeklyAmt = getShareTierAmount(normalizedTier);
      let progressPct = 100;
      let gapText = 'Highest weekly share commitment';

      if (nextTier) {
        // Annualized share commitment benchmark (52 wks of next tier) as readiness proxy
        const nextAnnualTarget = SHARE_TIERS[nextTier].amount * 26;
        progressPct = Math.max(5, Math.min(99, Math.round((m.sharesTotal / Math.max(1, nextAnnualTarget)) * 100)));
        const deltaWeekly = SHARE_TIERS[nextTier].amount - weeklyAmt;
        gapText = `+${formatUGXCompact(deltaWeekly)}/wk to upgrade to ${nextTier}`;
      }

      return {
        memberId: m.id,
        memberName: m.name,
        currentStageKey: normalizedTier,
        currentLabel: normalizedTier,
        nextLabel: nextTier,
        progressPct,
        gapText,
        metricValue: m.sharesTotal,
        metricText: `${formatUGXCompact(weeklyAmt)}/wk · ${formatUGXCompact(m.sharesTotal)} saved`,
        isCurrentUser: m.id === currentMemberId,
      };
    });

    const total = scored.length;
    let running = 0;
    const stageList: ProgressionStage[] = SHARE_TIER_ORDER.map((tier) => {
      const group = scored.filter((e) => e.currentStageKey === tier);
      running += group.length;
      const avgSaved =
        group.length > 0
          ? group.reduce((s, e) => s + e.metricValue, 0) / group.length
          : 0;
      const nearPromotionCount = group.filter(
        (e) => e.nextLabel !== null && e.progressPct >= 70
      ).length;
      return {
        key: tier,
        label: tier,
        shortLabel: tier.charAt(0) + tier.slice(1).toLowerCase(),
        subtitle: `${formatUGXCompact(SHARE_TIERS[tier].amount)}/wk`,
        color: SHARE_TIER_META[tier].color,
        badgeBg: SHARE_TIER_META[tier].badgeBg,
        count: group.length,
        sharePct: total > 0 ? Math.round((group.length / total) * 100) : 0,
        cumulativePct: total > 0 ? Math.round((running / total) * 100) : 0,
        avgMetricLabel: group.length > 0 ? `Avg ${formatUGXCompact(avgSaved)}` : 'No members',
        nearPromotionCount,
      };
    });

    return {
      stages: stageList,
      entries: scored,
      totalMembers: total,
      readyToAdvanceCount: scored.filter((e) => e.nextLabel !== null && e.progressPct >= 70).length,
    };
  }, [activeMode, eligibleMembers, contributions, loans, loyaltyProfiles, currentMemberId]);

  const highlightedEntries = useMemo(() => {
    const base = selectedStageKey
      ? entries.filter((e) => e.currentStageKey === selectedStageKey)
      : entries.filter((e) => e.nextLabel !== null);
    const pool = base.length > 0 ? base : entries;
    return [...pool]
      .sort((a, b) => {
        if (a.isCurrentUser && !b.isCurrentUser) return -1;
        if (!a.isCurrentUser && b.isCurrentUser) return 1;
        return b.progressPct - a.progressPct || b.metricValue - a.metricValue;
      })
      .slice(0, 6);
  }, [entries, selectedStageKey]);

  const chartData = useMemo(
    () =>
      stages.map((s) => ({
        stage: s.shortLabel,
        fullLabel: s.label,
        Members: s.count,
        'Cumulative %': s.cumulativePct,
        sharePct: s.sharePct,
        nearPromotionCount: s.nearPromotionCount,
        avgMetricLabel: s.avgMetricLabel,
        color: s.color,
        key: s.key,
      })),
    [stages]
  );

  const stageIcon = (idx: number, total: number) => {
    if (idx === total - 1) return Crown;
    if (idx >= total - 2) return Sparkles;
    if (idx >= 1) return Award;
    return Medal;
  };

  if (totalMembers === 0) return null;

  const modeLabel: Record<TierProgressionMode, string> = {
    standing: 'Standing Tiers',
    loyalty: 'Loyalty Ranks',
    share: 'Weekly Share Tiers',
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-500" />
            <span>{title || 'SACCO Tier Progression Breakdown'}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {subtitle ||
              'Visual distribution of members across progression tiers, cumulative advancement curve, and upgrade readiness.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
            <TrendingUp className="w-3.5 h-3.5" />
            {readyToAdvanceCount} near next tier (70%+)
          </span>

          {availableModes.length > 1 && (
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs">
              {availableModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setSelectedStageKey(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold transition whitespace-nowrap ${
                    activeMode === m
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {modeLabel[m]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Progression Pipeline Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-2.5">
        {stages.map((stage, idx) => {
          const Icon = stageIcon(idx, stages.length);
          const isSelected = selectedStageKey === stage.key;
          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => setSelectedStageKey(isSelected ? null : stage.key)}
              className={`relative text-left p-3.5 rounded-xl border transition-all ${
                isSelected
                  ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40 shadow-sm'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 hover:border-amber-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${stage.badgeBg}`}>
                  <Icon className="w-3 h-3" />
                  {stage.shortLabel}
                </span>
                {idx < stages.length - 1 && (
                  <ArrowRight className="w-3 h-3 text-slate-400 hidden sm:block shrink-0" />
                )}
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-1">
                <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
                  {stage.count}
                </span>
                <span className="text-xs font-mono font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  {stage.sharePct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${stage.sharePct}%`, backgroundColor: stage.color }}
                />
              </div>
              <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {stage.subtitle}
              </p>
              <div className="mt-0.5 flex items-center justify-between text-[10px] font-medium">
                <span className="text-slate-500 dark:text-slate-400 truncate">{stage.avgMetricLabel}</span>
                {stage.nearPromotionCount > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                    {stage.nearPromotionCount}↑
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Chart & Readiness Side-by-Side */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 flex flex-col">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-2">
            <span className="font-semibold flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-amber-500" />
              Members per Tier (bars) &amp; Cumulative Progression % (line)
            </span>
            <span className="font-mono">{totalMembers} total members</span>
          </div>
          <div className="h-64 w-full flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.28} />
                <XAxis dataKey="stage" tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 600 }} />
                <YAxis
                  yAxisId="left"
                  allowDecimals={false}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value: unknown, name?: string | number) => {
                    if (String(name) === 'Cumulative %') return [`${value}%`, 'Cumulative Share'];
                    return [`${value} member(s)`, 'Members in Tier'];
                  }}
                  labelFormatter={(label) => {
                    const matched = chartData.find((d) => d.stage === String(label));
                    return matched
                      ? `${matched.fullLabel} (${matched.sharePct}% of SACCO · ${matched.avgMetricLabel})`
                      : String(label);
                  }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="Members"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={56}
                  onClick={(barData) => {
                    const key = (barData as { key?: string })?.key;
                    if (key) {
                      setSelectedStageKey((prev) => (prev === key ? null : key));
                    }
                  }}
                  cursor="pointer"
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={entry.color}
                      fillOpacity={selectedStageKey && selectedStageKey !== entry.key ? 0.35 : 0.92}
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="Cumulative %"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#10b981', stroke: '#0f172a', strokeWidth: 1.5 }}
                  activeDot={{ r: 6 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Advancement Tracker List */}
        <div className="xl:col-span-5 bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                {selectedStageKey ? `${selectedStageKey} Tier Roster` : 'Closest to Next Tier Upgrade'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedStageKey
                  ? 'Showing members currently in this tier.'
                  : 'Members actively progressing toward their next milestone tier.'}
              </p>
            </div>
            {selectedStageKey && (
              <button
                type="button"
                onClick={() => setSelectedStageKey(null)}
                className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          <div className="space-y-2.5 flex-1">
            {highlightedEntries.map((entry) => {
              const Wrapper = onSelectMember ? 'button' : 'div';
              return (
                <Wrapper
                  key={entry.memberId}
                  {...(onSelectMember
                    ? {
                        type: 'button' as const,
                        onClick: () => onSelectMember(entry.memberId),
                      }
                    : {})}
                  className={`w-full text-left p-2.5 rounded-lg border transition ${
                    entry.isCurrentUser
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  } ${onSelectMember ? 'hover:border-amber-500/50 cursor-pointer' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      {entry.memberName}
                      {entry.isCurrentUser && (
                        <span className="ml-1.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          (You)
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0 flex items-center gap-1">
                      <span>{entry.currentLabel}</span>
                      {entry.nextLabel && (
                        <>
                          <ArrowRight className="w-2.5 h-2.5 text-amber-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">{entry.nextLabel}</span>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          entry.progressPct >= 100
                            ? 'bg-cyan-500'
                            : entry.progressPct >= 70
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${entry.progressPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono font-bold tabular-nums text-slate-600 dark:text-slate-300 w-8 text-right">
                      {entry.progressPct}%
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{entry.metricText}</span>
                    <span className="truncate text-right font-medium text-slate-600 dark:text-slate-300">
                      {entry.gapText}
                    </span>
                  </div>
                </Wrapper>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
