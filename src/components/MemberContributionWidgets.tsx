import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Contribution,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  Loan,
  Member,
  MANDATORY_INSURANCE_FEE,
  getShareTierAmount,
} from '../types';
import { computeMemberWalletBreakdown } from '../utils/financialYear';
import {
  Wallet,
  TrendingUp,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  PieChart as PieChartIcon,
  BarChart3,
  BookOpen,
  PlusCircle,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Flame,
  Receipt,
  CreditCard,
  Users,
  ShieldAlert,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

type TimeRangeKey = '4W' | '12W' | '6M' | 'ALL';

const PAYMENT_MODE_COLORS: Record<string, string> = {
  'MTN Mobile Money': '#f59e0b',
  'Airtel Money': '#ef4444',
  'Bank Transfer': '#3b82f6',
  Cash: '#10b981',
};

const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();
const formatCompactUGX = (val: number) => {
  if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
  if (val >= 1000) return `${Math.round(val / 1000)}k`;
  return `${Math.round(val)}`;
};

function getStartOfCurrentWeekMonday(refDate = new Date()): Date {
  const d = new Date(refDate);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getFridayNoonDeadline(refDate = new Date()): {
  label: string;
  isPast: boolean;
  hoursRemaining: number;
} {
  const monday = getStartOfCurrentWeekMonday(refDate);
  const fridayNoon = new Date(monday);
  fridayNoon.setDate(monday.getDate() + 4);
  fridayNoon.setHours(12, 0, 0, 0);
  const diffMs = fridayNoon.getTime() - refDate.getTime();
  if (diffMs <= 0) {
    return { label: 'Past Fri 12:00 PM', isPast: true, hoursRemaining: 0 };
  }
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return {
    label: days > 0 ? `${days}d ${remHours}h left` : `${Math.max(1, hours)}h left`,
    isPast: false,
    hoursRemaining: hours,
  };
}

function parseContributionDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

interface FinancialMetricTiltCardProps {
  index: number;
  accentClass: string;
  children: React.ReactNode;
}

const FinancialMetricTiltCard: React.FC<FinancialMetricTiltCardProps> = ({
  index,
  accentClass,
  children,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });

  const canTilt = () => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return finePointer && !reduceMotion;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canTilt()) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const clampedX = Math.max(0, Math.min(1, nx));
    const clampedY = Math.max(0, Math.min(1, ny));
    const maxDeg = 6.5;
    setTilt({
      rotateX: Number(((0.5 - clampedY) * 2 * maxDeg).toFixed(2)),
      rotateY: Number(((clampedX - 0.5) * 2 * maxDeg).toFixed(2)),
      glareX: Math.round(clampedX * 100),
      glareY: Math.round(clampedY * 100),
    });
  };

  const handleMouseEnter = () => {
    if (!canTilt()) return;
    setHovered(true);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    setTilt({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.52,
        delay: index * 0.08,
        ease: [0.16, 1, 0.3, 1],
      }}
      className="snap-start shrink-0 w-[84%] sm:w-[46%] lg:w-auto kpi-tilt-stage"
    >
      <div
        ref={cardRef}
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: hovered
            ? `perspective(980px) rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) translate3d(0, -6px, 0) scale(1.022)`
            : 'perspective(980px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0) scale(1)',
          transition: hovered
            ? 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 260ms ease, border-color 260ms ease, background-color 260ms ease'
            : 'transform 460ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 320ms ease, border-color 320ms ease, background-color 320ms ease',
          willChange: 'transform',
        }}
        className={`group relative h-full overflow-hidden rounded-2xl p-4 sm:p-5 bg-white/75 dark:bg-slate-900/65 backdrop-blur-xl border ${accentClass} dark:border-slate-700/60 ring-1 ring-inset ring-white/60 dark:ring-white/[0.06] hover:border-amber-400/75 dark:hover:border-amber-400/55 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_14px_34px_-14px_rgba(2,6,23,0.82),inset_0_1px_0_rgba(226,232,240,0.11)] hover:shadow-[0_20px_42px_-14px_rgba(15,23,42,0.24),0_0_24px_-10px_rgba(245,158,11,0.26),inset_0_1px_0_rgba(255,255,255,0.95)] dark:hover:shadow-[0_22px_46px_-14px_rgba(2,6,23,0.92),0_0_28px_-8px_rgba(245,158,11,0.24),inset_0_1px_0_rgba(255,255,255,0.16)] flex flex-col justify-between gap-3 active:scale-[0.99]`}
      >
        {/* Top glass specular highlight edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/95 dark:via-slate-200/35 to-transparent opacity-80 group-hover:opacity-100 transition-opacity duration-300"
        />

        {/* Subtle ambient corner glass sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gradient-to-br from-amber-300/20 via-sky-200/10 to-transparent dark:from-amber-400/12 dark:via-sky-400/8 dark:to-transparent blur-2xl opacity-60 group-hover:opacity-100 group-hover:scale-125 transition-all duration-500 ease-out"
        />

        {/* Interactive cursor-tracking lighting spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(300px circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(223, 176, 74, 0.13), rgba(148, 163, 184, 0.05) 44%, transparent 74%)`,
          }}
        />

        {/* Subtle glass shimmer sweep on hover */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out bg-gradient-to-r from-transparent via-white/25 dark:via-white/[0.07] to-transparent"
        />

        <div className="relative z-10 flex flex-col justify-between gap-3 h-full">
          {children}
        </div>
      </div>
    </motion.div>
  );
};

interface SwipeableKpiDeckProps {
  currentMember: Member;
  contributions: Contribution[];
  loans: Loan[];
  totalShares: number;
  totalInsurance: number;
  saccoPoolTotal?: number;
  activeMembersCount: number;
  isSystemAdmin: boolean;
  isCommittee: boolean;
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  onOpenPassbook?: () => void;
  onOpenPayModal: () => void;
}

export const SwipeableKpiDeck: React.FC<SwipeableKpiDeckProps> = ({
  currentMember,
  contributions,
  loans,
  totalShares,
  totalInsurance,
  saccoPoolTotal = 0,
  activeMembersCount,
  isSystemAdmin,
  equalProfitDistributions = [],
  investmentReturns = [],
  onOpenPassbook,
  onOpenPayModal,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const memberContributions = useMemo(
    () => contributions.filter((c) => c.memberId === currentMember.id),
    [contributions, currentMember.id]
  );

  const weeklyTargetShare = getShareTierAmount(currentMember.tier);
  const weeklyTargetTotal = weeklyTargetShare + MANDATORY_INSURANCE_FEE;

  const weekStats = useMemo(() => {
    const now = new Date();
    const weekStart = getStartOfCurrentWeekMonday(now);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);
    const thisWeekEntries = memberContributions.filter((c) => {
      const dt = parseContributionDate(c.date);
      return dt && dt >= weekStart && dt < weekEnd;
    });
    const thisWeekPaid = thisWeekEntries.reduce(
      (sum, c) => sum + (c.shareAmount || 0) + (c.insuranceAmount || 0),
      0
    );
    const pct = weeklyTargetTotal > 0 ? Math.min(100, Math.round((thisWeekPaid / weeklyTargetTotal) * 100)) : 0;
    return {
      thisWeekPaid,
      pct,
      deadline: getFridayNoonDeadline(now),
      remaining: Math.max(0, weeklyTargetTotal - thisWeekPaid),
      entriesCount: thisWeekEntries.length,
    };
  }, [memberContributions, weeklyTargetTotal]);

  const complianceStats = useMemo(() => {
    const sorted = [...memberContributions].sort((a, b) => {
      const da = parseContributionDate(a.date)?.getTime() || 0;
      const db = parseContributionDate(b.date)?.getTime() || 0;
      return db - da;
    });
    const total = sorted.length;
    const onTimeCount = sorted.filter((c) => c.status !== 'Late').length;
    const rate = total > 0 ? Math.round((onTimeCount / total) * 100) : 100;
    let streak = 0;
    for (const c of sorted) {
      if (c.status === 'Late') break;
      streak += 1;
    }
    const penalties = sorted.reduce((sum, c) => sum + (c.penaltyAmount || 0), 0);
    return { total, onTimeCount, rate, streak, penalties };
  }, [memberContributions]);

  const activeUserLoansTotal = useMemo(
    () =>
      loans
        .filter(
          (l) =>
            (l.borrowerId === currentMember.id || l.borrowerName === currentMember.name) &&
            l.workflowStage !== 'Completed' &&
            l.workflowStage !== 'Rejected' &&
            l.workflowStage !== 'Waived'
        )
        .reduce((acc, l) => acc + l.amountRequested, 0),
    [loans, currentMember.id, currentMember.name]
  );

  const wallet = useMemo(
    () =>
      computeMemberWalletBreakdown({
        member: currentMember,
        contributions,
        loans,
        equalProfitDistributions,
        investmentReturns,
      }),
    [currentMember, contributions, loans, equalProfitDistributions, investmentReturns]
  );

  const sharePct = (wallet.individualWalletTotal / (totalShares || 1)) * 100;
  const projectedDividend = wallet.individualWalletTotal * 0.125;

  const cards = useMemo(() => {
    if (isSystemAdmin) {
      return [
        {
          id: 'pool-shares',
          label: 'Member Wallets Pool',
          value: formatUGX(totalShares),
          sub: 'Weekly Savings + Shared Inv. Profits',
          badge: 'Individual Wallets',
          badgeTone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
          icon: <Wallet className="w-5 h-5 text-amber-500" />,
          accent: 'border-amber-500/25',
          progress: 100,
          barColor: 'bg-amber-500',
        },
        {
          id: 'pool-insurance',
          label: 'Specific Insurance Pool',
          value: formatUGX(totalInsurance),
          sub: 'Dedicated Pool · Shared 2 wks pre-FY',
          badge: 'Protected Pool',
          badgeTone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
          icon: <ShieldAlert className="w-5 h-5 text-sky-500" />,
          accent: 'border-sky-500/25',
          progress: Math.min(100, Math.round((totalInsurance / (totalShares || 1)) * 400)),
          barColor: 'bg-sky-500',
        },
        {
          id: 'pool-sacco',
          label: 'SACCO Pool (Fees & Fines)',
          value: formatUGX(saccoPoolTotal),
          sub: 'Reg Fees, Fines, Retainers & Loan Fees',
          badge: 'SACCO Pool',
          badgeTone: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/25',
          icon: <Receipt className="w-5 h-5 text-purple-500" />,
          accent: 'border-purple-500/25',
          progress: 100,
          barColor: 'bg-purple-500',
        },
        {
          id: 'pool-members',
          label: 'Registered Members',
          value: `${activeMembersCount} Active`,
          sub: `${contributions.filter((c) => c.status === 'Verified').length} verified · ${contributions.filter((c) => c.status === 'Pending').length} pending`,
          badge: 'Live Roster',
          badgeTone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
          icon: <Users className="w-5 h-5 text-emerald-500" />,
          accent: 'border-emerald-500/25',
          progress:
            contributions.length > 0
              ? Math.round(
                  (contributions.filter((c) => c.status === 'Verified').length /
                    contributions.length) *
                    100
                )
              : 100,
          barColor: 'bg-emerald-500',
        },
      ];
    }

    return [
      {
        id: 'my-total',
        label: 'Individual Wallet',
        value: formatUGX(wallet.individualWalletTotal),
        sub: `Weekly ${formatCompactUGX(wallet.weeklySavings)} + Inv. Profit ${formatCompactUGX(wallet.sharedInvestmentProfitsTotal)}`,
        badge: `${sharePct.toFixed(1)}% Share Pool`,
        badgeTone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
        icon: <Wallet className="w-5 h-5 text-amber-500" />,
        accent: 'border-amber-500/30',
        progress: Math.min(100, Math.round(sharePct * 2)),
        barColor: 'bg-amber-500',
        action: onOpenPassbook
          ? { label: 'Passbook', onClick: onOpenPassbook, icon: <BookOpen className="w-3.5 h-3.5" /> }
          : undefined,
      },
      {
        id: 'my-insurance-pool',
        label: 'Insurance Pool',
        value: formatUGX(wallet.insurancePoolBalance),
        sub: 'Specific Insurance Pool · 2 wks pre-FY end',
        badge: 'Mandatory 5k/wk',
        badgeTone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
        icon: <ShieldCheck className="w-5 h-5 text-sky-500" />,
        accent: 'border-sky-500/25',
        progress: Math.min(
          100,
          Math.round((wallet.insurancePoolBalance / (MANDATORY_INSURANCE_FEE * 52)) * 100)
        ),
        barColor: 'bg-sky-500',
      },
      {
        id: 'weekly-goal',
        label: `Weekly Target (${currentMember.tier})`,
        value: `${weekStats.pct}%`,
        sub:
          weekStats.remaining === 0
            ? 'Weekly goal met!'
            : `${formatUGX(weekStats.remaining)} left · ${weekStats.deadline.label}`,
        badge: weekStats.deadline.isPast && weekStats.remaining > 0 ? 'Due Now' : `${formatCompactUGX(weeklyTargetTotal)}/wk`,
        badgeTone:
          weekStats.remaining === 0
            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
            : weekStats.deadline.isPast
            ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25'
            : 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
        icon: <Clock className="w-5 h-5 text-amber-500" />,
        accent: weekStats.remaining === 0 ? 'border-emerald-500/30' : 'border-amber-500/25',
        progress: weekStats.pct,
        barColor: weekStats.remaining === 0 ? 'bg-emerald-500' : 'bg-amber-500',
        action:
          weekStats.remaining > 0
            ? { label: 'Pay Now', onClick: onOpenPayModal, icon: <PlusCircle className="w-3.5 h-3.5" /> }
            : undefined,
      },
      {
        id: 'loans-dividend',
        label: 'Est. Year-End Dividend',
        value: formatUGX(projectedDividend),
        sub:
          wallet.saccoPoolTotalRemitted > 0
            ? `SACCO Pool (Reg & Fines): ${formatCompactUGX(wallet.saccoPoolTotalRemitted)}`
            : activeUserLoansTotal > 0
            ? `Active Loan: ${formatUGX(activeUserLoansTotal)}`
            : `${complianceStats.rate}% punctual · ${complianceStats.streak} streak`,
        badge:
          wallet.finesPaid > 0
            ? `Fines ${formatCompactUGX(wallet.finesPaid)}`
            : 'Est. 12.5%',
        badgeTone:
          wallet.finesPaid > 0
            ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25'
            : 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/25',
        icon: <Sparkles className="w-5 h-5 text-purple-500" />,
        accent: 'border-purple-500/25',
        progress: complianceStats.rate,
        barColor: 'bg-purple-500',
      },
    ];
  }, [
    isSystemAdmin,
    totalShares,
    totalInsurance,
    saccoPoolTotal,
    activeMembersCount,
    contributions,
    wallet,
    currentMember.tier,
    sharePct,
    weekStats,
    weeklyTargetTotal,
    complianceStats,
    projectedDividend,
    activeUserLoansTotal,
    onOpenPassbook,
    onOpenPayModal,
  ]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !el.firstElementChild) return;
    const cardWidth = (el.firstElementChild as HTMLElement).offsetWidth + 14;
    if (cardWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / cardWidth);
    setActiveIndex(Math.max(0, Math.min(cards.length - 1, idx)));
  };

  const scrollToCard = (idx: number) => {
    const el = scrollRef.current;
    if (!el || !el.firstElementChild) return;
    const clamped = Math.max(0, Math.min(cards.length - 1, idx));
    const cardWidth = (el.firstElementChild as HTMLElement).offsetWidth + 14;
    el.scrollTo({ left: clamped * cardWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  return (
    <section aria-label="Live SACCO Highlights" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isSystemAdmin ? 'Live Pool Highlights' : 'Live Account Snapshot'}
          </h3>
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 lg:hidden">
            Swipe cards
          </span>
        </div>
        <div className="flex items-center gap-1.5 lg:hidden">
          <button
            type="button"
            onClick={() => scrollToCard(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="Previous card"
            className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 disabled:opacity-35 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollToCard(activeIndex + 1)}
            disabled={activeIndex === cards.length - 1}
            aria-label="Next card"
            className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 disabled:opacity-35 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Swipeable horizontal snap track on mobile/tablet; crisp 4-column grid on desktop */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex lg:grid lg:grid-cols-4 gap-3.5 overflow-x-auto lg:overflow-visible snap-x snap-mandatory scroll-smooth no-scrollbar -mx-1 px-1 pb-1"
      >
        {cards.map((card, idx) => (
          <FinancialMetricTiltCard
            key={card.id}
            index={idx}
            accentClass={card.accent}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105">
                {card.icon}
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${card.badgeTone}`}
              >
                {card.badge}
              </span>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {card.label}
              </p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums tracking-tight">
                {card.value}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {card.sub}
              </p>
            </div>

            <div className="space-y-2">
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ease-out ${card.barColor}`}
                  style={{ width: `${Math.max(4, Math.min(100, card.progress))}%` }}
                />
              </div>
              {'action' in card && card.action && (
                <button
                  type="button"
                  onClick={card.action.onClick}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline pt-0.5"
                >
                  {card.action.icon}
                  <span>{card.action.label}</span>
                </button>
              )}
            </div>
          </FinancialMetricTiltCard>
        ))}
      </div>

      {/* Pagination dots for mobile swipe feedback */}
      <div className="flex items-center justify-center gap-1.5 lg:hidden">
        {cards.map((card, idx) => (
          <button
            key={card.id}
            type="button"
            aria-label={`View ${card.label} card`}
            onClick={() => scrollToCard(idx)}
            className={`h-1.5 rounded-full transition-all ${
              activeIndex === idx
                ? 'w-6 bg-amber-500'
                : 'w-1.5 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400'
            }`}
          />
        ))}
      </div>
    </section>
  );
};

interface ContributionAnalyticsDeckProps {
  currentMember: Member;
  contributions: Contribution[];
  isCommittee: boolean;
  onOpenPayModal: () => void;
  onOpenPassbook?: () => void;
  onNavigateTab: (tab: string) => void;
}

export const ContributionAnalyticsDeck: React.FC<ContributionAnalyticsDeckProps> = ({
  currentMember,
  contributions,
  isCommittee,
  onOpenPayModal,
  onOpenPassbook,
  onNavigateTab,
}) => {
  const [range, setRange] = useState<TimeRangeKey>('12W');
  const [scope, setScope] = useState<'personal' | 'sacco'>(
    currentMember.role === 'System Admin' ? 'sacco' : 'personal'
  );
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [activeModeHighlight, setActiveModeHighlight] = useState<string | null>(null);
  const [widgetSlide, setWidgetSlide] = useState(0);
  const widgetsScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isCommittee && scope === 'sacco') {
      setScope('personal');
    }
  }, [isCommittee, scope]);

  const scopedContributions = useMemo(() => {
    const base =
      scope === 'sacco' && isCommittee
        ? contributions
        : contributions.filter((c) => c.memberId === currentMember.id);

    if (range === 'ALL') return base;
    const now = new Date();
    const cutoff = new Date(now);
    if (range === '4W') cutoff.setDate(now.getDate() - 28);
    else if (range === '12W') cutoff.setDate(now.getDate() - 84);
    else if (range === '6M') cutoff.setMonth(now.getMonth() - 6);

    return base.filter((c) => {
      const dt = parseContributionDate(c.date);
      return dt ? dt >= cutoff : true;
    });
  }, [contributions, currentMember.id, isCommittee, range, scope]);

  // Bucket chart data dynamically by week (4W/12W) or month (6M/ALL)
  const chartSeries = useMemo(() => {
    const map = new Map<
      string,
      { label: string; sortKey: number; shares: number; insurance: number; penalties: number; total: number }
    >();

    for (const c of scopedContributions) {
      const dt = parseContributionDate(c.date);
      if (!dt) continue;
      let key = '';
      let label = '';
      let sortKey = 0;

      if (range === '4W' || range === '12W') {
        const wk = getStartOfCurrentWeekMonday(dt);
        key = `${wk.getFullYear()}-${String(wk.getMonth() + 1).padStart(2, '0')}-${String(wk.getDate()).padStart(2, '0')}`;
        label = wk.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        sortKey = wk.getTime();
      } else {
        key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        sortKey = new Date(dt.getFullYear(), dt.getMonth(), 1).getTime();
      }

      const existing = map.get(key) || {
        label,
        sortKey,
        shares: 0,
        insurance: 0,
        penalties: 0,
        total: 0,
      };
      const shareAmt = c.shareAmount || 0;
      const insAmt = c.insuranceAmount || 0;
      const penAmt = c.penaltyAmount || 0;
      existing.shares += shareAmt;
      existing.insurance += insAmt;
      existing.penalties += penAmt;
      existing.total += shareAmt + insAmt;
      map.set(key, existing);
    }

    return Array.from(map.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-14);
  }, [scopedContributions, range]);

  const periodTotals = useMemo(() => {
    const shares = scopedContributions.reduce((s, c) => s + (c.shareAmount || 0), 0);
    const insurance = scopedContributions.reduce((s, c) => s + (c.insuranceAmount || 0), 0);
    const penalties = scopedContributions.reduce((s, c) => s + (c.penaltyAmount || 0), 0);
    const total = shares + insurance;
    const avg = chartSeries.length > 0 ? total / chartSeries.length : 0;
    const peak = chartSeries.reduce((max, pt) => (pt.total > max ? pt.total : max), 0);
    return { shares, insurance, penalties, total, avg, peak, count: scopedContributions.length };
  }, [scopedContributions, chartSeries]);

  const modeMix = useMemo(() => {
    const buckets: Record<string, { name: string; value: number; count: number; color: string }> = {};
    for (const c of scopedContributions) {
      const mode = c.paymentMode || 'Cash';
      if (!buckets[mode]) {
        buckets[mode] = {
          name: mode,
          value: 0,
          count: 0,
          color: PAYMENT_MODE_COLORS[mode] || '#64748b',
        };
      }
      buckets[mode].value += (c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0);
      buckets[mode].count += 1;
    }
    return Object.values(buckets).sort((a, b) => b.value - a.value);
  }, [scopedContributions]);

  const statusBreakdown = useMemo(() => {
    const verified = scopedContributions.filter((c) => c.status === 'Verified').length;
    const pending = scopedContributions.filter((c) => c.status === 'Pending').length;
    const late = scopedContributions.filter((c) => c.status === 'Late').length;
    const total = scopedContributions.length || 1;
    return {
      verified,
      pending,
      late,
      verifiedPct: Math.round((verified / total) * 100),
      pendingPct: Math.round((pending / total) * 100),
      latePct: Math.round((late / total) * 100),
    };
  }, [scopedContributions]);

  const recentDeposits = useMemo(() => {
    return [...scopedContributions]
      .sort((a, b) => {
        const da = parseContributionDate(a.date)?.getTime() || 0;
        const db = parseContributionDate(b.date)?.getTime() || 0;
        return db - da;
      })
      .slice(0, 5);
  }, [scopedContributions]);

  const handleWidgetScroll = () => {
    const el = widgetsScrollRef.current;
    if (!el || !el.firstElementChild) return;
    const w = (el.firstElementChild as HTMLElement).offsetWidth + 16;
    if (w <= 0) return;
    setWidgetSlide(Math.max(0, Math.min(2, Math.round(el.scrollLeft / w))));
  };

  const scrollToWidget = (idx: number) => {
    const el = widgetsScrollRef.current;
    if (!el || !el.firstElementChild) return;
    const w = (el.firstElementChild as HTMLElement).offsetWidth + 16;
    el.scrollTo({ left: Math.max(0, Math.min(2, idx)) * w, behavior: 'smooth' });
    setWidgetSlide(Math.max(0, Math.min(2, idx)));
  };

  return (
    <section
      aria-label="Real-Time Contribution Analytics"
      className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_30px_-14px_rgba(15,23,42,0.76),inset_0_1px_0_rgba(148,163,184,0.08)] p-4 sm:p-6 space-y-4 print:hidden"
    >
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="space-y-0.5">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>Real-Time Contribution Analytics</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {scope === 'sacco' ? 'SACCO Pool' : 'My Account'} ·{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {formatUGX(periodTotals.total)}
            </strong>{' '}
            across {periodTotals.count} receipt{periodTotals.count === 1 ? '' : 's'}
            {periodTotals.avg > 0 ? ` · Avg ${formatCompactUGX(periodTotals.avg)}/period` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isCommittee && (
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setScope('personal')}
                className={`px-2.5 py-1 rounded-md transition ${
                  scope === 'personal'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Mine
              </button>
              <button
                type="button"
                onClick={() => setScope('sacco')}
                className={`px-2.5 py-1 rounded-md transition ${
                  scope === 'sacco'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                SACCO Pool
              </button>
            </div>
          )}

          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
            {(['4W', '12W', '6M', 'ALL'] as TimeRangeKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`px-2.5 py-1 rounded-md transition ${
                  range === key
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {key}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setChartType('bar')}
              aria-label="Bar chart view"
              className={`p-1.5 rounded-md transition ${
                chartType === 'bar'
                  ? 'bg-white dark:bg-slate-900 text-amber-500 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartType('area')}
              aria-label="Area trend view"
              className={`p-1.5 rounded-md transition ${
                chartType === 'area'
                  ? 'bg-white dark:bg-slate-900 text-emerald-500 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Swipeable Mobile Widget Selector Tabs */}
      <div className="flex lg:hidden items-center justify-between gap-2">
        <div className="inline-flex gap-1.5 overflow-x-auto no-scrollbar">
          {['Deposits Trend', 'Channels & Status', 'Recent Feed'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => scrollToWidget(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                widgetSlide === idx
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Swipeable Carousel on Mobile/Tablet -> 3-Column Bento Grid on Desktop */}
      <div
        ref={widgetsScrollRef}
        onScroll={handleWidgetScroll}
        className="flex lg:grid lg:grid-cols-12 gap-4 overflow-x-auto lg:overflow-visible snap-x snap-mandatory scroll-smooth no-scrollbar -mx-1 px-1 pb-1"
      >
        {/* Widget 1: Contribution Velocity Chart (6 cols on desktop) */}
        <div className="snap-start shrink-0 w-[94%] sm:w-[85%] lg:w-auto lg:col-span-5 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {range === '4W' || range === '12W' ? 'Weekly Deposit Pace' : 'Monthly Deposit Pace'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Peak period: <strong className="text-amber-600 dark:text-amber-400">{formatUGX(periodTotals.peak)}</strong>
              </p>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-[10px] uppercase font-semibold text-slate-400">Shares + Ins</p>
              <p className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatCompactUGX(periodTotals.shares)} / {formatCompactUGX(periodTotals.insurance)}
              </p>
            </div>
          </div>

          <div className="h-52 w-full">
            {chartSeries.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                <Receipt className="w-7 h-7 text-slate-400" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No contributions in this {range} window yet
                </p>
                <button
                  type="button"
                  onClick={onOpenPayModal}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Record Savings</span>
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                  <BarChart data={chartSeries} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.16} />
                    <XAxis dataKey="label" stroke="#8595ab" fontSize={10} tickLine={false} />
                    <YAxis stroke="#8595ab" fontSize={10} tickLine={false} tickFormatter={(v) => formatCompactUGX(Number(v))} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#192233',
                        borderColor: '#36465f',
                        borderRadius: '0.625rem',
                        color: '#e2e8f0',
                        fontSize: '11px',
                      }}
                      formatter={(value: any, name: any) => [formatUGX(Number(value)), String(name)]}
                    />
                    <Bar dataKey="shares" name="Share Capital" stackId="a" fill="#d9a13b" radius={[0, 0, 3, 3]} />
                    <Bar dataKey="insurance" name="Insurance Fund" stackId="a" fill="#44a883" radius={[3, 3, 0, 0]} />
                  </BarChart>
                ) : (
                  <AreaChart data={chartSeries} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="rtShareGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#d9a13b" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#d9a13b" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="rtInsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#44a883" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#44a883" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.16} />
                    <XAxis dataKey="label" stroke="#8595ab" fontSize={10} tickLine={false} />
                    <YAxis stroke="#8595ab" fontSize={10} tickLine={false} tickFormatter={(v) => formatCompactUGX(Number(v))} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#192233',
                        borderColor: '#36465f',
                        borderRadius: '0.625rem',
                        color: '#e2e8f0',
                        fontSize: '11px',
                      }}
                      formatter={(value: any, name: any) => [formatUGX(Number(value)), String(name)]}
                    />
                    <Area type="monotone" dataKey="shares" name="Share Capital" stroke="#d9a13b" strokeWidth={2} fill="url(#rtShareGrad)" />
                    <Area type="monotone" dataKey="insurance" name="Insurance Fund" stroke="#44a883" strokeWidth={2} fill="url(#rtInsGrad)" />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Widget 2: Payment Channels Donut & Verification Health (4 cols on desktop) */}
        <div className="snap-start shrink-0 w-[94%] sm:w-[85%] lg:w-auto lg:col-span-4 bg-slate-50/70 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/55 shadow-sm dark:shadow-[inset_0_1px_0_rgba(148,163,184,0.05)] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <PieChartIcon className="w-3.5 h-3.5 text-amber-500" />
              <span>Channels &amp; Receipt Status</span>
            </h4>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {modeMix.length} mode{modeMix.length === 1 ? '' : 's'}
            </span>
          </div>

          {modeMix.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              No payment channel data yet
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 items-center">
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={modeMix}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="54%"
                      outerRadius="86%"
                      paddingAngle={2}
                      onMouseEnter={(_, index) => setActiveModeHighlight(modeMix[index]?.name || null)}
                      onMouseLeave={() => setActiveModeHighlight(null)}
                    >
                      {modeMix.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.color}
                          opacity={
                            !activeModeHighlight || activeModeHighlight === entry.name ? 1 : 0.4
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        color: '#f8fafc',
                        fontSize: '11px',
                      }}
                      formatter={(val: any) => [formatUGX(Number(val)), 'Total']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 min-w-0">
                {modeMix.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() =>
                      setActiveModeHighlight((prev) => (prev === item.name ? null : item.name))
                    }
                    className={`w-full text-left px-2 py-1 rounded-lg transition text-[11px] flex items-center justify-between gap-1 ${
                      activeModeHighlight === item.name
                        ? 'bg-slate-200/80 dark:bg-slate-800'
                        : 'hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                        {item.name.replace('Mobile Money', 'MoMo')}
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {formatCompactUGX(item.value)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Stacked Verification Health Bar */}
          <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-slate-500 dark:text-slate-400">Verification Health</span>
              <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                {statusBreakdown.verifiedPct}% Verified
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
              {statusBreakdown.verified > 0 && (
                <div
                  className="bg-emerald-500 h-full transition-all"
                  style={{ width: `${statusBreakdown.verifiedPct}%` }}
                />
              )}
              {statusBreakdown.pending > 0 && (
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{ width: `${statusBreakdown.pendingPct}%` }}
                />
              )}
              {statusBreakdown.late > 0 && (
                <div
                  className="bg-rose-500 h-full transition-all"
                  style={{ width: `${statusBreakdown.latePct}%` }}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                {statusBreakdown.verified} Verified
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-amber-500" />
                {statusBreakdown.pending} Pending
              </span>
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-rose-500" />
                {statusBreakdown.late} Late
              </span>
            </div>
          </div>
        </div>

        {/* Widget 3: Recent Deposits Feed (3 cols on desktop) */}
        <div className="snap-start shrink-0 w-[94%] sm:w-[85%] lg:w-auto lg:col-span-3 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-emerald-500" />
              <span>Recent Deposits</span>
            </h4>
            <button
              type="button"
              onClick={() => onNavigateTab('contributions')}
              className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
            >
              View all
            </button>
          </div>

          {recentDeposits.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Receipt className="w-6 h-6 text-slate-400" />
              <span>No recent deposits in this range.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800 flex-1">
              {recentDeposits.map((c) => {
                const amt = (c.shareAmount || 0) + (c.insuranceAmount || 0);
                return (
                  <div
                    key={c.id}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate tabular-nums">
                        {scope === 'sacco' ? c.memberName : c.paymentMode}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {c.date} · {c.receiptNumber}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{formatCompactUGX(amt)}
                      </p>
                      <span
                        className={`text-[9px] font-bold uppercase ${
                          c.status === 'Verified'
                            ? 'text-emerald-500'
                            : c.status === 'Late'
                            ? 'text-rose-500'
                            : 'text-amber-500'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenPayModal}
              className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold py-1.5 px-2.5 rounded-lg text-[11px] flex items-center justify-center gap-1 transition"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Deposit</span>
            </button>
            {onOpenPassbook && (
              <button
                type="button"
                onClick={onOpenPassbook}
                className="flex-1 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold py-1.5 px-2.5 rounded-lg text-[11px] flex items-center justify-center gap-1 transition"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-500" />
                <span>Passbook</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Pagination dots on mobile */}
      <div className="flex items-center justify-center gap-1.5 lg:hidden">
        {[0, 1, 2].map((idx) => (
          <button
            key={idx}
            type="button"
            aria-label={`View analytics widget ${idx + 1}`}
            onClick={() => scrollToWidget(idx)}
            className={`h-1.5 rounded-full transition-all ${
              widgetSlide === idx
                ? 'w-6 bg-emerald-500'
                : 'w-1.5 bg-slate-300 dark:bg-slate-700'
            }`}
          />
        ))}
      </div>
    </section>
  );
};
