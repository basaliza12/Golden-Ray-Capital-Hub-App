import React, { useEffect, useMemo, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  Contribution,
  Loan,
  MANDATORY_INSURANCE_FEE,
  Member,
  MemberBudgetPreferences,
  SHARE_TIERS,
  ShareTier,
  getShareTierAmount,
} from '../types';
import { buildLoanRepaymentSchedule, getLoanTotals } from '../utils/loanSchedule';
import {
  Calculator,
  PiggyBank,
  Target,
  TrendingUp,
  Wallet,
  Calendar,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ArrowUpRight,
  BookmarkCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';

interface BudgetPlannerTabProps {
  currentMember: Member;
  members?: Member[];
  loans: Loan[];
  onSaveSavingsMandate?: (payload: {
    memberId: string;
    monthlyTargetAmount: number;
    startMonth: string;
    dueDayOfMonth: number;
    preferredChannel: Contribution['paymentMode'];
    autoRemind: boolean;
    notes?: string;
  }) => Promise<boolean> | void;
  onSaveBudgetPreferences?: (
    memberId: string,
    payload: MemberBudgetPreferences & { applyTier?: boolean }
  ) => Promise<boolean> | void;
}

interface BudgetDraft {
  monthlyIncome: number;
  housingUtilities: number;
  foodEssentials: number;
  transportFuel: number;
  loanRepayments: number;
  personalOther: number;
  monthlySaccoSavings: number;
  savingsGoalAmount: number;
  goalName: string;
  horizonMonths: number;
  annualYieldPct: number;
  includeCurrentShares: boolean;
  preferredTier: ShareTier;
}

const TIER_MONTHLY_EQUIVALENTS: { tier: ShareTier; weekly: number; monthly: number }[] = [
  { tier: 'BRONZE', weekly: SHARE_TIERS.BRONZE.amount, monthly: SHARE_TIERS.BRONZE.amount * 4 },
  { tier: 'SILVER', weekly: SHARE_TIERS.SILVER.amount, monthly: SHARE_TIERS.SILVER.amount * 4 },
  { tier: 'GOLD', weekly: SHARE_TIERS.GOLD.amount, monthly: SHARE_TIERS.GOLD.amount * 4 },
  { tier: 'PLATINUM', weekly: SHARE_TIERS.PLATINUM.amount, monthly: SHARE_TIERS.PLATINUM.amount * 4 },
  { tier: 'DIAMOND', weekly: SHARE_TIERS.DIAMOND.amount, monthly: SHARE_TIERS.DIAMOND.amount * 4 },
];

export const BudgetPlannerTab: React.FC<BudgetPlannerTabProps> = ({
  currentMember,
  members = [],
  loans,
  onSaveSavingsMandate,
  onSaveBudgetPreferences,
}) => {
  const isSystemAdmin = currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin';
  const selectableMembers = useMemo(() => {
    const base = members.filter(
      (m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin'
    );
    if (isSystemAdmin) {
      return [
        { ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, isSystemAdmin, currentMember]);
  const [targetMemberId, setTargetMemberId] = useState<string>(() =>
    isSystemAdmin ? selectableMembers[0]?.id || currentMember.id : currentMember.id
  );
  useEffect(() => {
    if (isSystemAdmin && !targetMemberId && selectableMembers.length > 0) {
      setTargetMemberId(selectableMembers[0].id);
    }
  }, [isSystemAdmin, targetMemberId, selectableMembers]);
  const activeMemberProfile = useMemo(
    () =>
      (isSystemAdmin ? selectableMembers.find((m) => m.id === targetMemberId) : undefined) ||
      members.find((m) => m.id === currentMember.id) ||
      currentMember,
    [isSystemAdmin, selectableMembers, targetMemberId, members, currentMember]
  );
  const storageKey = `grch_budget_planner_${activeMemberProfile.id}`;

  const activeMonthlyLoanCommitment = useMemo(() => {
    return loans
      .filter(
        (l) =>
          (l.borrowerId === activeMemberProfile.id || l.borrowerName === activeMemberProfile.name) &&
          l.workflowStage !== 'Completed' &&
          l.workflowStage !== 'Rejected' &&
          l.workflowStage !== 'Waived'
      )
      .reduce((sum, l) => {
        const totals = getLoanTotals(l);
        if (totals.outstandingBalance <= 0) return sum;
        const schedule = buildLoanRepaymentSchedule(l);
        const nextRow = schedule.find((r) => r.status !== 'Paid') || schedule[0];
        return sum + (nextRow?.totalInstallment || 0);
      }, 0);
  }, [loans, activeMemberProfile.id, activeMemberProfile.name]);

  const defaultMemberTier: ShareTier =
    (['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'] as ShareTier[]).includes(
      activeMemberProfile.tier as ShareTier
    )
      ? (activeMemberProfile.tier as ShareTier)
      : 'BRONZE';

  const defaultMonthlyTierSavings =
    getShareTierAmount(defaultMemberTier) * 4 + (isSystemAdmin ? 0 : MANDATORY_INSURANCE_FEE * 4);

  const buildDefaults = (): BudgetDraft => ({
    monthlyIncome: 1800000,
    housingUtilities: 450000,
    foodEssentials: 350000,
    transportFuel: 180000,
    loanRepayments: activeMonthlyLoanCommitment,
    personalOther: 150000,
    monthlySaccoSavings: defaultMonthlyTierSavings,
    savingsGoalAmount: 3000000,
    goalName: 'Annual Share Capital & Business Reserve',
    horizonMonths: 12,
    annualYieldPct: 12.5,
    includeCurrentShares: !isSystemAdmin && (activeMemberProfile.sharesTotal || 0) > 0,
    preferredTier: defaultMemberTier,
  });

  const [draft, setDraft] = useState<BudgetDraft>(() => {
    const serverPrefs = activeMemberProfile.budgetPreferences;
    if (serverPrefs) {
      return {
        ...buildDefaults(),
        ...serverPrefs,
        preferredTier: serverPrefs.preferredTier || defaultMemberTier,
      };
    }
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<BudgetDraft>;
          return { ...buildDefaults(), ...parsed, preferredTier: parsed.preferredTier || defaultMemberTier };
        }
      } catch {
        // Ignore malformed local draft
      }
    }
    return buildDefaults();
  });

  const [savingMandate, setSavingMandate] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [applyTierToProfile, setApplyTierToProfile] = useState(true);
  const [mandateFeedback, setMandateFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showFullSchedule, setShowFullSchedule] = useState(false);

  // Sync draft when switching active member profile (e.g. admin preview) or receiving saved server prefs
  useEffect(() => {
    const serverPrefs = activeMemberProfile.budgetPreferences;
    if (serverPrefs) {
      setDraft({
        ...buildDefaults(),
        ...serverPrefs,
        preferredTier: serverPrefs.preferredTier || defaultMemberTier,
      });
    } else if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<BudgetDraft>;
          setDraft({ ...buildDefaults(), ...parsed, preferredTier: parsed.preferredTier || defaultMemberTier });
          return;
        }
      } catch {
        // Ignore malformed local draft
      }
      setDraft(buildDefaults());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMemberProfile.id, activeMemberProfile.budgetPreferences?.updatedAt]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(draft));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [draft, storageKey]);

  const updateField = <K extends keyof BudgetDraft>(key: K, value: BudgetDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetDefaults = () => {
    const fresh = buildDefaults();
    setDraft(fresh);
    setMandateFeedback(null);
  };

  const totalMonthlyExpenses =
    draft.housingUtilities +
    draft.foodEssentials +
    draft.transportFuel +
    draft.loanRepayments +
    draft.personalOther;

  const monthlyBuffer = draft.monthlyIncome - totalMonthlyExpenses - draft.monthlySaccoSavings;
  const maxSustainableSavings = Math.max(0, draft.monthlyIncome - totalMonthlyExpenses);
  const savingsRatePct =
    draft.monthlyIncome > 0
      ? Math.round((draft.monthlySaccoSavings / draft.monthlyIncome) * 1000) / 10
      : 0;
  const expenseRatioPct =
    draft.monthlyIncome > 0
      ? Math.min(100, Math.round((totalMonthlyExpenses / draft.monthlyIncome) * 1000) / 10)
      : 0;

  const startingBalance =
    draft.includeCurrentShares && !isSystemAdmin ? currentMember.sharesTotal || 0 : 0;

  const projection = useMemo(() => {
    const monthlyRate = Math.max(0, draft.annualYieldPct) / 100 / 12;
    const months = Math.max(1, Math.min(60, draft.horizonMonths));
    const now = new Date();

    const rows: {
      monthIndex: number;
      monthLabel: string;
      monthlyContribution: number;
      cumulativePrincipal: number;
      cumulativeYield: number;
      projectedBalance: number;
      goalProgressPct: number;
    }[] = [];

    let balance = startingBalance;
    let cumulativePrincipal = startingBalance;
    let cumulativeYield = 0;
    let goalReachedMonth: number | null =
      startingBalance >= draft.savingsGoalAmount ? 0 : null;
    let goalReachedLabel: string | null =
      startingBalance >= draft.savingsGoalAmount ? 'Already Achieved' : null;

    for (let i = 1; i <= months; i++) {
      const dt = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

      const interestEarned = Math.round(balance * monthlyRate);
      balance = balance + draft.monthlySaccoSavings + interestEarned;
      cumulativePrincipal += draft.monthlySaccoSavings;
      cumulativeYield += interestEarned;

      if (goalReachedMonth === null && balance >= draft.savingsGoalAmount && draft.savingsGoalAmount > 0) {
        goalReachedMonth = i;
        goalReachedLabel = dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      }

      rows.push({
        monthIndex: i,
        monthLabel: label,
        monthlyContribution: draft.monthlySaccoSavings,
        cumulativePrincipal,
        cumulativeYield,
        projectedBalance: balance,
        goalProgressPct:
          draft.savingsGoalAmount > 0
            ? Math.min(100, Math.round((balance / draft.savingsGoalAmount) * 1000) / 10)
            : 100,
      });
    }

    // Estimate exact months beyond horizon if not yet reached
    let estimatedMonthsToGoal = goalReachedMonth;
    let estimatedGoalDateLabel = goalReachedLabel;
    if (estimatedMonthsToGoal === null && draft.savingsGoalAmount > 0) {
      if (draft.monthlySaccoSavings <= 0 && monthlyRate <= 0) {
        estimatedGoalDateLabel = 'Increase monthly savings';
      } else {
        let simBal = balance;
        let simMonth = months;
        while (simBal < draft.savingsGoalAmount && simMonth < 240) {
          simMonth += 1;
          simBal = simBal + draft.monthlySaccoSavings + Math.round(simBal * monthlyRate);
        }
        if (simBal >= draft.savingsGoalAmount) {
          estimatedMonthsToGoal = simMonth;
          const targetDt = new Date(now.getFullYear(), now.getMonth() + simMonth, 1);
          estimatedGoalDateLabel = targetDt.toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
          });
        } else {
          estimatedGoalDateLabel = '20+ Years';
        }
      }
    }

    const finalRow = rows[rows.length - 1];
    return {
      rows,
      finalBalance: finalRow?.projectedBalance ?? startingBalance,
      totalNewDeposits: draft.monthlySaccoSavings * months,
      totalProjectedYield: finalRow?.cumulativeYield ?? 0,
      estimatedMonthsToGoal,
      estimatedGoalDateLabel: estimatedGoalDateLabel || '—',
    };
  }, [
    draft.annualYieldPct,
    draft.horizonMonths,
    draft.monthlySaccoSavings,
    draft.savingsGoalAmount,
    startingBalance,
  ]);

  const recommendedTier = useMemo(() => {
    const sharePortion = Math.max(0, draft.monthlySaccoSavings - MANDATORY_INSURANCE_FEE * 4);
    const matched = [...TIER_MONTHLY_EQUIVALENTS]
      .reverse()
      .find((t) => sharePortion >= t.monthly);
    return matched || TIER_MONTHLY_EQUIVALENTS[0];
  }, [draft.monthlySaccoSavings]);

  const handleApplyToMandate = async () => {
    if (!onSaveSavingsMandate) return;
    const resolvedMemberId = isSystemAdmin
      ? targetMemberId !== 'SYSADMIN'
        ? targetMemberId
        : selectableMembers[0]?.id || currentMember.id
      : currentMember.id;
    setSavingMandate(true);
    setMandateFeedback(null);
    try {
      const now = new Date();
      const startMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const ok = await onSaveSavingsMandate({
        memberId: resolvedMemberId,
        monthlyTargetAmount: Math.max(10000, Math.round(draft.monthlySaccoSavings)),
        startMonth,
        dueDayOfMonth: 28,
        preferredChannel: 'MTN Mobile Money',
        autoRemind: true,
        notes: `Budget Planner Goal: ${draft.goalName || 'SACCO Savings Target'} (${formatUGX(draft.savingsGoalAmount)})`,
      });
      setMandateFeedback(
        ok !== false
          ? {
              ok: true,
              text: `Monthly Savings Mandate updated to ${formatUGX(draft.monthlySaccoSavings)}/month.`,
            }
          : { ok: false, text: 'Could not update savings mandate right now.' }
      );
    } finally {
      setSavingMandate(false);
    }
  };

  const formatUGX = (val: number) => 'UGX ' + Math.round(val).toLocaleString();
  const formatCompactUGX = (val: number) => {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `${Math.round(val / 1000)}k`;
    return `${val}`;
  };

  const expenseItems: {
    key: keyof Pick<
      BudgetDraft,
      'housingUtilities' | 'foodEssentials' | 'transportFuel' | 'loanRepayments' | 'personalOther'
    >;
    label: string;
    max: number;
    step: number;
  }[] = [
    { key: 'housingUtilities', label: 'Housing, Rent & Utilities', max: 3000000, step: 25000 },
    { key: 'foodEssentials', label: 'Food & Household Essentials', max: 2000000, step: 20000 },
    { key: 'transportFuel', label: 'Transport & Commute', max: 1500000, step: 10000 },
    { key: 'loanRepayments', label: 'SACCO & Debt Repayments', max: 3000000, step: 25000 },
    { key: 'personalOther', label: 'Family, Health & Personal', max: 2000000, step: 20000 },
  ];

  const displayedRows = showFullSchedule ? projection.rows : projection.rows.slice(0, 12);

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Calculator className="w-6 h-6 mr-2.5 text-amber-500" />
            Interactive Monthly Budget &amp; Savings Goal Planner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Balance monthly income and living expenses to project your SACCO share capital growth, dividend returns, and target achievement date.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          {isSystemAdmin && selectableMembers.length > 0 && onSaveSavingsMandate && (
            <select
              value={targetMemberId}
              onChange={(e) => setTargetMemberId(e.target.value)}
              aria-label="Target member for mandate test"
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
            >
              {selectableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  Test Mandate: {m.name}
                </option>
              ))}
            </select>
          )}
          {onSaveBudgetPreferences && (
            <button
              type="button"
              disabled={savingBudget}
              onClick={async () => {
                setSavingBudget(true);
                setMandateFeedback(null);
                try {
                  const ok = await onSaveBudgetPreferences(activeMemberProfile.id, {
                    ...draft,
                    applyTier: applyTierToProfile,
                  });
                  setMandateFeedback(
                    ok !== false
                      ? {
                          ok: true,
                          text: `Saved ${activeMemberProfile.name}'s Monthly Income, Outflows, Savings Goal${applyTierToProfile ? ` & SACCO Tier (${draft.preferredTier})` : ''}.`,
                        }
                      : { ok: false, text: 'Could not save your budget preferences right now.' }
                  );
                } finally {
                  setSavingBudget(false);
                }
              }}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-sm transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{savingBudget ? 'Saving...' : 'Save My Budget & Tier'}</span>
            </button>
          )}
          {onSaveSavingsMandate && (
            <button
              type="button"
              disabled={savingMandate || draft.monthlySaccoSavings <= 0}
              onClick={handleApplyToMandate}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 shadow-sm transition"
            >
              <BookmarkCheck className="w-4 h-4" />
              <span>{savingMandate ? 'Saving Mandate...' : 'Apply to Monthly Mandate'}</span>
            </button>
          )}
        </div>
      </div>

      {mandateFeedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between animate-fadeIn ${
            mandateFeedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center space-x-2">
            {mandateFeedback.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{mandateFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setMandateFeedback(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Projection Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <PiggyBank className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Projected Balance ({draft.horizonMonths}m)
            </p>
            <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums truncate">
              {formatUGX(projection.finalBalance)}
            </p>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
              +{formatUGX(projection.totalProjectedYield)} est. yield
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Monthly Free Buffer
            </p>
            <p
              className={`text-lg font-bold mt-0.5 tabular-nums truncate ${
                monthlyBuffer >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatUGX(monthlyBuffer)}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium tabular-nums">
              Savings rate: {savingsRatePct}% of income
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Goal Target Timeline
            </p>
            <p className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums truncate">
              {projection.estimatedMonthsToGoal === 0
                ? 'Reached'
                : projection.estimatedMonthsToGoal !== null
                  ? `${projection.estimatedMonthsToGoal} Months`
                  : 'Pending'}
            </p>
            <span className="text-xs text-blue-600 dark:text-blue-400 font-medium truncate block">
              {projection.estimatedGoalDateLabel}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Supported Share Tier
            </p>
            <p className="text-lg font-bold text-purple-600 dark:text-purple-400 mt-0.5">
              {recommendedTier.tier}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium tabular-nums">
              {formatUGX(recommendedTier.weekly)} / wk share plan
            </span>
          </div>
        </div>
      </div>

      {/* Main Calculator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Controls Column */}
        <div className="lg:col-span-5 space-y-5">
          {/* Income & Expenses Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                1. Monthly Income &amp; Outflows
              </h3>
              <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                Outflows: {expenseRatioPct}%
              </span>
            </div>

            {/* Monthly Net Income */}
            <div className="space-y-2 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Monthly Net Income (UGX)
                </label>
                <FormattedNumberInput
                  min={0}
                  value={draft.monthlyIncome}
                  onValueChange={(num) => updateField('monthlyIncome', Math.max(0, num))}
                  className="w-36 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-right text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <input
                type="range"
                min={0}
                max={10000000}
                step={50000}
                value={Math.min(10000000, draft.monthlyIncome)}
                onChange={(e) => updateField('monthlyIncome', Number(e.target.value))}
                aria-label="Monthly Net Income slider"
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            {/* Expense Breakdown Sliders */}
            <div className="space-y-3.5">
              {expenseItems.map((item) => (
                <div key={item.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {item.label}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      value={draft[item.key]}
                      onValueChange={(num) =>
                        updateField(item.key, Math.max(0, num))
                      }
                      className="w-32 px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-right text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={item.max}
                    step={item.step}
                    value={Math.min(item.max, draft[item.key])}
                    onChange={(e) => updateField(item.key, Number(e.target.value))}
                    aria-label={item.label}
                    className="w-full accent-slate-500 dark:accent-amber-500 cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                Total Monthly Expenses
              </span>
              <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatUGX(totalMonthlyExpenses)}
              </span>
            </div>
          </div>

          {/* Savings Goal & SACCO Parameters Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                2. Savings Goal &amp; SACCO Tier
              </h3>
              <button
                type="button"
                onClick={() => updateField('monthlySaccoSavings', maxSustainableSavings)}
                className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center space-x-1"
              >
                <span>Max ({formatCompactUGX(maxSustainableSavings)})</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>

            {/* Quick Share Tier Monthly Presets & Explicit Tier Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Select SACCO Weekly Share Tier (+4× Insurance):
                </p>
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  Current: {activeMemberProfile.tier}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TIER_MONTHLY_EQUIVALENTS.map((preset) => {
                  const presetTotal = preset.monthly + MANDATORY_INSURANCE_FEE * 4;
                  const active = draft.preferredTier === preset.tier;
                  return (
                    <button
                      key={preset.tier}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          preferredTier: preset.tier,
                          monthlySaccoSavings: presetTotal,
                        }));
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
                      }`}
                    >
                      {preset.tier} ({formatCompactUGX(presetTotal)})
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center space-x-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={applyTierToProfile}
                  onChange={(e) => setApplyTierToProfile(e.target.checked)}
                  className="rounded text-amber-500 focus:ring-amber-500"
                />
                <span>
                  Also update my official SACCO Share Tier to <strong className="text-slate-900 dark:text-white">{draft.preferredTier}</strong> when saving
                </span>
              </label>
            </div>

            {/* Monthly SACCO Savings */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Planned Monthly SACCO Savings (UGX)
                </label>
                <FormattedNumberInput
                  min={0}
                  value={draft.monthlySaccoSavings}
                  onValueChange={(num) =>
                    updateField('monthlySaccoSavings', Math.max(0, num))
                  }
                  className="w-36 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-right text-amber-600 dark:text-amber-400 tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(500000, draft.monthlyIncome || 2000000)}
                step={10000}
                value={draft.monthlySaccoSavings}
                onChange={(e) => updateField('monthlySaccoSavings', Number(e.target.value))}
                aria-label="Planned Monthly SACCO Savings"
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Savings Goal Name
                </label>
                <input
                  type="text"
                  value={draft.goalName}
                  onChange={(e) => updateField('goalName', e.target.value)}
                  placeholder="e.g. Business Expansion"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Target Goal Amount (UGX)
                </label>
                <FormattedNumberInput
                  min={0}
                  value={draft.savingsGoalAmount}
                  onValueChange={(num) =>
                    updateField('savingsGoalAmount', Math.max(0, num))
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Projection Horizon
                </label>
                <select
                  value={draft.horizonMonths}
                  onChange={(e) => updateField('horizonMonths', Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                >
                  <option value={6}>6 Months</option>
                  <option value={12}>12 Months (1 Year)</option>
                  <option value={24}>24 Months (2 Years)</option>
                  <option value={36}>36 Months (3 Years)</option>
                  <option value={60}>60 Months (5 Years)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Est. Annual Dividend / ROI (%)
                </label>
                <FormattedNumberInput
                  allowDecimals
                  min={0}
                  max={35}
                  value={draft.annualYieldPct}
                  onValueChange={(num) =>
                    updateField(
                      'annualYieldPct',
                      Math.min(35, Math.max(0, num))
                    )
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {!isSystemAdmin && (currentMember.sharesTotal || 0) > 0 && (
              <label className="flex items-center space-x-2.5 text-xs text-slate-700 dark:text-slate-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeCurrentShares}
                  onChange={(e) => updateField('includeCurrentShares', e.target.checked)}
                  className="rounded text-amber-500 focus:ring-amber-500"
                />
                <span>
                  Include my existing SACCO share capital (
                  <strong className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                    {formatUGX(currentMember.sharesTotal)}
                  </strong>
                  ) as starting balance
                </span>
              </label>
            )}

            {monthlyBuffer < 0 && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>
                  Your planned expenses and savings exceed monthly income by{' '}
                  <strong className="tabular-nums">{formatUGX(Math.abs(monthlyBuffer))}</strong>. Reduce expenses or adjust monthly savings to keep your budget balanced.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Projections & Chart Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Income Allocation Ratio Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Monthly Cashflow Allocation Breakdown
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Income: <strong className="text-slate-900 dark:text-white">{formatUGX(draft.monthlyIncome)}</strong>
              </span>
            </div>

            {(() => {
              const base = Math.max(1, draft.monthlyIncome);
              const expPct = Math.min(100, (totalMonthlyExpenses / base) * 100);
              const savPct = Math.min(100 - expPct, (draft.monthlySaccoSavings / base) * 100);
              const bufPct = Math.max(0, 100 - expPct - savPct);
              return (
                <>
                  <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                    <div
                      style={{ width: `${expPct}%` }}
                      className="bg-slate-500 dark:bg-slate-500 transition-all duration-300"
                      title={`Expenses: ${formatUGX(totalMonthlyExpenses)}`}
                    />
                    <div
                      style={{ width: `${savPct}%` }}
                      className="bg-amber-500 transition-all duration-300"
                      title={`SACCO Savings: ${formatUGX(draft.monthlySaccoSavings)}`}
                    />
                    <div
                      style={{ width: `${bufPct}%` }}
                      className="bg-emerald-500 transition-all duration-300"
                      title={`Free Buffer: ${formatUGX(Math.max(0, monthlyBuffer))}`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs pt-1 tabular-nums">
                    <span className="inline-flex items-center space-x-1.5 text-slate-600 dark:text-slate-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-slate-500" />
                      <span>Expenses: <strong>{formatUGX(totalMonthlyExpenses)}</strong> ({Math.round(expPct)}%)</span>
                    </span>
                    <span className="inline-flex items-center space-x-1.5 text-amber-700 dark:text-amber-400">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                      <span>SACCO Savings: <strong>{formatUGX(draft.monthlySaccoSavings)}</strong> ({savingsRatePct}%)</span>
                    </span>
                    <span className="inline-flex items-center space-x-1.5 text-emerald-700 dark:text-emerald-400">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                      <span>Unallocated Buffer: <strong>{formatUGX(Math.max(0, monthlyBuffer))}</strong></span>
                    </span>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Savings Growth Trajectory Chart */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center">
                  <TrendingUp className="w-5 h-5 mr-2 text-emerald-500" />
                  Savings Growth Projection · {draft.goalName || 'Target Goal'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cumulative member savings vs. projected balance with {draft.annualYieldPct}% annualized dividend yield
                </p>
              </div>
              <div className="text-left sm:text-right tabular-nums">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Goal Progress @ {draft.horizonMonths}m
                </span>
                <span className="text-sm font-black text-amber-600 dark:text-amber-400">
                  {draft.savingsGoalAmount > 0
                    ? `${Math.min(100, Math.round((projection.finalBalance / draft.savingsGoalAmount) * 1000) / 10)}%`
                    : '100%'}
                </span>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={projection.rows}
                  margin={{ top: 10, right: 12, left: 4, bottom: 5 }}
                >
                  <defs>
                    <linearGradient id="budgetProjectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="budgetPrincipalGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="monthLabel" stroke="#94a3b8" fontSize={11} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={11}
                    tickFormatter={(val) => `UGX ${formatCompactUGX(Number(val))}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown) => [
                      formatUGX(Number(value)),
                      String(name),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  {draft.savingsGoalAmount > 0 && (
                    <ReferenceLine
                      y={draft.savingsGoalAmount}
                      stroke="#38bdf8"
                      strokeDasharray="5 4"
                      label={{
                        value: `Goal (${formatCompactUGX(draft.savingsGoalAmount)})`,
                        fill: '#38bdf8',
                        fontSize: 11,
                        position: 'insideTopRight',
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="projectedBalance"
                    name="Projected Balance (w/ Yield)"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#budgetProjectedGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativePrincipal"
                    name="Cumulative Contributions"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fill="url(#budgetPrincipalGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Month-by-Month Milestone Schedule */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Monthly Savings Projection Schedule
                </h3>
              </div>
              {projection.rows.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowFullSchedule((prev) => !prev)}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  {showFullSchedule
                    ? 'Show First 12 Months'
                    : `Show All ${projection.rows.length} Months`}
                </button>
              )}
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="p-3">Month</th>
                    <th className="p-3 text-right">Monthly Deposit</th>
                    <th className="p-3 text-right">Cumulative Deposits</th>
                    <th className="p-3 text-right">Est. Yield</th>
                    <th className="p-3 text-right">Projected Total</th>
                    <th className="p-3 text-right">Goal %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                  {displayedRows.map((row) => (
                    <tr
                      key={row.monthIndex}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="p-3 font-semibold text-slate-900 dark:text-white">
                        M{row.monthIndex} · {row.monthLabel}
                      </td>
                      <td className="p-3 text-right text-slate-600 dark:text-slate-300">
                        {formatUGX(row.monthlyContribution)}
                      </td>
                      <td className="p-3 text-right font-medium text-amber-700 dark:text-amber-400">
                        {formatUGX(row.cumulativePrincipal)}
                      </td>
                      <td className="p-3 text-right text-emerald-600 dark:text-emerald-400">
                        +{formatUGX(row.cumulativeYield)}
                      </td>
                      <td className="p-3 text-right font-extrabold text-slate-900 dark:text-white">
                        {formatUGX(row.projectedBalance)}
                      </td>
                      <td className="p-3 text-right font-bold text-blue-600 dark:text-blue-400">
                        {row.goalProgressPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
