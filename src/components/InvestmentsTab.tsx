import React, { useMemo, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  AccountModeContext,
  EqualProfitDistribution,
  Investment,
  InvestmentReturnEntry,
  Loan,
  Member,
  MonthlyContributionTrendPoint,
  MonthlyLoanTrendPoint,
  PortalAccountMode,
} from '../types';
import {
  TrendingUp,
  Plus,
  Calculator,
  Coins,
  CheckCircle2,
  Users,
  Percent,
  X,
  Trash2,
  Calendar,
  Wrench,
  Search,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  buildPortfolioYieldForecast,
  getDefaultTermMonthsForType,
} from '../utils/investmentProjection';
import { addMonthsSafe, getLoanTotals } from '../utils/loanSchedule';

interface InvestmentsTabProps {
  investments: Investment[];
  investmentReturns?: InvestmentReturnEntry[];
  equalProfitDistributions?: EqualProfitDistribution[];
  loans: Loan[];
  members: Member[];
  isCommittee: boolean;
  isSystemAdmin?: boolean;
  canManageInvestments?: boolean;
  accountMode?: PortalAccountMode;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void;
  monthlyContributionTrends?: MonthlyContributionTrendPoint[];
  loanPortfolioTrends?: MonthlyLoanTrendPoint[];
  onAddInvestment: (inv: Investment) => void;
  onDeleteInvestment?: (investmentId: string) => Promise<boolean> | void;
  onRecordRoiReturn?: (
    investmentId: string,
    payload: {
      inputMode: 'ROI_Percentage' | 'Profit_Amount';
      roiRatePct?: number;
      profitAmount?: number;
      depreciationDeduction?: number;
      damagesDeduction?: number;
      notes?: string;
      distributeEquallyNow?: boolean;
      creditMode?: 'Record_Payout_Voucher' | 'Credit_Member_Shares';
    }
  ) => Promise<void>;
  onRecordDepreciationDamages?: (
    investmentId: string,
    payload: {
      mode: 'add' | 'set';
      depreciationAmount: number;
      damagesLossAmount: number;
      depreciationRatePct?: number;
      notes?: string;
    }
  ) => Promise<void>;
  onDistributeProfitEqually?: (payload: {
    title: string;
    sourceInvestmentId?: string;
    totalProfitPool: number;
    creditMode: 'Record_Payout_Voucher' | 'Credit_Member_Shares';
    notes?: string;
  }) => Promise<void>;
}

type InvestmentSubView = 'overview' | 'forecast' | 'calculator' | 'sharing';

const HORIZON_OPTIONS = [
  { months: 3, label: '3 Months' },
  { months: 6, label: '6 Months' },
  { months: 12, label: '1 Year' },
  { months: 24, label: '2 Years' },
];

export const InvestmentsTab: React.FC<InvestmentsTabProps> = ({
  investments,
  investmentReturns = [],
  equalProfitDistributions = [],
  loans,
  members,
  isCommittee,
  isSystemAdmin = false,
  canManageInvestments,
  accountMode,
  accountModeContext,
  onSwitchAccountMode,
  monthlyContributionTrends = [],
  loanPortfolioTrends = [],
  onAddInvestment,
  onDeleteInvestment,
  onRecordRoiReturn,
  onRecordDepreciationDamages,
  onDistributeProfitEqually,
}) => {
  const isMemberMode = accountMode === 'member';
  const canEditInvestments = Boolean(
    isSystemAdmin || (isCommittee && !isMemberMode && (canManageInvestments ?? true))
  );
  const [subView, setSubView] = useState<InvestmentSubView>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Matured'>('All');
  const [forecastHorizonMonths, setForecastHorizonMonths] = useState<number>(12);
  const [showMemberBreakdown, setShowMemberBreakdown] = useState<boolean>(false);
  const [expandedInvestmentIds, setExpandedInvestmentIds] = useState<Record<string, boolean>>({});
  const toggleInvestmentBreakdown = (id: string) => {
    setExpandedInvestmentIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Interactive ROI & Contribution Growth Calculator State
  const [calcScope, setCalcScope] = useState<'member' | 'sacco'>('member');
  const [calcInitialCapital, setCalcInitialCapital] = useState<number>(0);
  const [calcHasCustomCapital, setCalcHasCustomCapital] = useState<boolean>(false);
  const [calcMonthlyContribution, setCalcMonthlyContribution] = useState<number>(150000);
  const [calcContribGrowthPct, setCalcContribGrowthPct] = useState<number>(10);
  const [calcExpectedRoiPct, setCalcExpectedRoiPct] = useState<number>(15);
  const [calcHasCustomRoi, setCalcHasCustomRoi] = useState<boolean>(false);
  const [calcWearRatePct, setCalcWearRatePct] = useState<number>(1.5);
  const [calcHorizonMonths, setCalcHorizonMonths] = useState<number>(36);

  // Add Investment Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAddDepSection, setShowAddDepSection] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<Investment['type']>('Real Estate');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [maturityDate, setMaturityDate] = useState(() =>
    addMonthsSafe(new Date().toISOString().split('T')[0], 60)
  );
  const [capital, setCapital] = useState(10000000);
  const [profit, setProfit] = useState(1500000);
  const [addDepreciationRatePct, setAddDepreciationRatePct] = useState(2.5);
  const [addDepreciationAmount, setAddDepreciationAmount] = useState(0);
  const [addDamagesLossAmount, setAddDamagesLossAmount] = useState(0);
  const [addDepDmgNotes, setAddDepDmgNotes] = useState('');
  const [status] = useState<Investment['status']>('Active');
  const [description, setDescription] = useState('');

  // Record Profit (ROI) Modal State
  const [showRoiModal, setShowRoiModal] = useState<boolean>(false);
  const [selectedRoiInvId, setSelectedRoiInvId] = useState<string>(investments[0]?.id || '');
  const [roiInputMode, setRoiInputMode] = useState<'ROI_Percentage' | 'Profit_Amount'>('ROI_Percentage');
  const [roiRateInput, setRoiRateInput] = useState<number>(15);
  const [roiProfitInput, setRoiProfitInput] = useState<number>(675000);
  const [roiDepreciationDeduction, setRoiDepreciationDeduction] = useState<number>(0);
  const [roiDamagesDeduction, setRoiDamagesDeduction] = useState<number>(0);
  const [roiNotes, setRoiNotes] = useState<string>('');
  const [distributeImmediately, setDistributeImmediately] = useState<boolean>(true);
  const [creditMode, setCreditMode] = useState<'Record_Payout_Voucher' | 'Credit_Member_Shares'>('Record_Payout_Voucher');
  const [submittingRoi, setSubmittingRoi] = useState<boolean>(false);
  const [roiStatusMsg, setRoiStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Share Profits Equally Modal State
  const [showEqualPoolModal, setShowEqualPoolModal] = useState<boolean>(false);
  const [poolTitle, setPoolTitle] = useState<string>('Member Investment Profit Share');
  const [customPoolAmount, setCustomPoolAmount] = useState<number>(0);

  // Wear, Depreciation & Damages Modal State
  const [showDepDmgModal, setShowDepDmgModal] = useState<boolean>(false);
  const [depDmgTargetId, setDepDmgTargetId] = useState<string>(investments[0]?.id || '');
  const [depDmgMode, setDepDmgMode] = useState<'add' | 'set'>('add');
  const [depAmountInput, setDepAmountInput] = useState<number>(0);
  const [dmgAmountInput, setDmgAmountInput] = useState<number>(0);
  const [depRateInput, setDepRateInput] = useState<number>(2.5);
  const [depDmgNotesInput, setDepDmgNotesInput] = useState<string>('');
  const [submittingDepDmg, setSubmittingDepDmg] = useState<boolean>(false);
  const [depDmgError, setDepDmgError] = useState<string | null>(null);
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [deletingInvId, setDeletingInvId] = useState<string | null>(null);

  // Active shareholding members (System Admin excluded)
  const eligibleActiveMembers = useMemo(
    () =>
      members.filter(
        (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && m.status === 'Active'
      ),
    [members]
  );
  const activeMembersCount = eligibleActiveMembers.length || 1;

  // Include active member loan book as an investment holding only when loans exist
  const nonRejectedLoans = useMemo(
    () => loans.filter((l) => l.workflowStage !== 'Rejected' && l.workflowStage !== 'Voided' && l.workflowStage !== 'Declined'),
    [loans]
  );
  const totalLoanCapital = nonRejectedLoans.reduce((sum, l) => sum + l.amountRequested, 0);
  const totalLoanProfit = nonRejectedLoans.reduce(
    (sum, l) => {
      const totals = getLoanTotals(l);
      return sum + totals.totalInterest + totals.penaltiesAccrued;
    },
    0
  );
  const earliestLoanStartDate = nonRejectedLoans
    .map((l) => l.disbursementDate || l.applicationDate)
    .filter((d) => Boolean(d) && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .shift();
  const latestLoanDueDate = nonRejectedLoans
    .map((l) => l.dueDate)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .pop();

  const allInvestments = useMemo(() => {
    if (nonRejectedLoans.length === 0) {
      return [...investments];
    }
    const loanPortfolioInvestment: Investment = {
      id: 'INV-LOANS-001',
      name: 'Member Loan Pool (2.5% monthly reducing balance)',
      type: 'Loan Portfolio',
      startDate: earliestLoanStartDate || new Date().toISOString().split('T')[0],
      maturityDate: latestLoanDueDate,
      capital: totalLoanCapital,
      profit: Math.round(totalLoanProfit),
      profitPerActiveMember: Math.round(totalLoanProfit / activeMembersCount),
      status: 'Active',
      description: 'Reducing-balance interest earned from SACCO loans issued to members.',
    };
    return [loanPortfolioInvestment, ...investments];
  }, [
    nonRejectedLoans.length,
    earliestLoanStartDate,
    latestLoanDueDate,
    totalLoanCapital,
    totalLoanProfit,
    activeMembersCount,
    investments,
  ]);

  const filteredInvestments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allInvestments.filter((inv) => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.name.toLowerCase().includes(q) ||
        inv.type.toLowerCase().includes(q) ||
        inv.id.toLowerCase().includes(q)
      );
    });
  }, [allInvestments, searchQuery, statusFilter]);

  const yieldForecast = useMemo(
    () =>
      buildPortfolioYieldForecast({
        investments: allInvestments,
        loans: nonRejectedLoans,
        activeMembersCount,
        horizonMonths: forecastHorizonMonths,
        contributionTrends: monthlyContributionTrends,
        loanPortfolioTrends,
      }),
    [
      allInvestments,
      nonRejectedLoans,
      activeMembersCount,
      forecastHorizonMonths,
      monthlyContributionTrends,
      loanPortfolioTrends,
    ]
  );

  const maturityById = useMemo(() => {
    const map = new Map<string, { maturityDate: string; remainingMonths: number }>();
    for (const item of yieldForecast.assetProjections) {
      map.set(item.id, {
        maturityDate: item.maturityDate,
        remainingMonths: item.remainingMonths,
      });
    }
    return map;
  }, [yieldForecast.assetProjections]);

  const portfolioTotals = useMemo(() => {
    const totalCapital = allInvestments.reduce((sum, i) => sum + i.capital, 0);
    const totalDep = allInvestments.reduce(
      (sum, i) => sum + Math.max(0, i.depreciationAmount || 0),
      0
    );
    const totalDmg = allInvestments.reduce(
      (sum, i) => sum + Math.max(0, i.damagesLossAmount || 0),
      0
    );
    const totalDeductions = totalDep + totalDmg;
    const netBookValue = Math.max(0, totalCapital - totalDeductions);
    const netProfit = allInvestments.reduce((sum, i) => sum + i.profit, 0);
    const grossProfit = allInvestments.reduce(
      (sum, i) =>
        sum +
        Math.max(
          i.profit,
          Math.round(
            i.grossProfit ??
              i.profit + Math.max(0, i.depreciationAmount || 0) + Math.max(0, i.damagesLossAmount || 0)
          )
        ),
      0
    );
    const profitPerMember = Math.round(
      allInvestments.reduce((sum, i) => sum + i.profitPerActiveMember, 0)
    );
    return {
      totalCapital,
      totalDep,
      totalDmg,
      totalDeductions,
      netBookValue,
      netProfit,
      grossProfit,
      profitPerMember,
    };
  }, [allInvestments]);

  const undistributedInvestmentProfit = useMemo(
    () =>
      investments.reduce(
        (sum, inv) => sum + Math.max(0, inv.profit - (inv.distributedProfitTotal || 0)),
        0
      ),
    [investments]
  );

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();
  const formatCompactUGX = (amount: number) => {
    if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`;
    if (amount >= 1_000) return `${Math.round(amount / 1_000)}K`;
    return String(Math.round(amount));
  };

  // Interactive ROI Calculator Live Baselines & Compounding Projection
  const suggestedCalcCapital =
    calcScope === 'member'
      ? Math.round(portfolioTotals.netBookValue / activeMembersCount)
      : Math.round(portfolioTotals.netBookValue);

  const suggestedSaccoRoiPct = Math.max(
    5,
    Math.min(40, Number(yieldForecast.weightedAnnualYieldPct.toFixed(1)) || 15)
  );

  const effectiveCalcCapital = calcHasCustomCapital
    ? Math.max(0, calcInitialCapital)
    : suggestedCalcCapital;

  const effectiveCalcRoiPct = calcHasCustomRoi
    ? Math.max(0, calcExpectedRoiPct)
    : suggestedSaccoRoiPct;

  const handleCalcScopeChange = (nextScope: 'member' | 'sacco') => {
    setCalcScope(nextScope);
    setCalcHasCustomCapital(false);
    setCalcMonthlyContribution(nextScope === 'member' ? 150000 : 2000000);
  };

  const handleResetCalculator = () => {
    setCalcHasCustomCapital(false);
    setCalcHasCustomRoi(false);
    setCalcMonthlyContribution(calcScope === 'member' ? 150000 : 2000000);
    setCalcContribGrowthPct(10);
    setCalcWearRatePct(1.5);
    setCalcHorizonMonths(36);
  };

  const roiCalculatorResult = useMemo(() => {
    const startCap = Math.max(0, Math.round(effectiveCalcCapital));
    const baseMonthly = Math.max(0, Math.round(calcMonthlyContribution));
    const growthRate = Math.max(0, Math.min(100, Number(calcContribGrowthPct) || 0)) / 100;
    const grossRoi = Math.max(0, Math.min(100, Number(effectiveCalcRoiPct) || 0)) / 100;
    const wearRate = Math.max(0, Math.min(50, Number(calcWearRatePct) || 0)) / 100;
    const netAnnualRoi = Math.max(-0.5, grossRoi - wearRate);
    const monthlyRate = netAnnualRoi / 12;
    const months = Math.max(1, calcHorizonMonths);

    let balance = startCap;
    let totalContributed = startCap;
    let flatBalance = startCap;
    let flatContributed = startCap;
    let finalMonthlyContribution = baseMonthly;

    interface CalcChartPoint {
      label: string;
      month: number;
      contributed: number;
      projectedValue: number;
      flatValue: number;
      monthlyContribution: number;
    }

    const allMonthlyPoints: CalcChartPoint[] = [
      {
        label: 'Start',
        month: 0,
        contributed: startCap,
        projectedValue: startCap,
        flatValue: startCap,
        monthlyContribution: baseMonthly,
      },
    ];

    const stepSize = months <= 12 ? 1 : months <= 24 ? 2 : months <= 36 ? 3 : 6;

    for (let m = 1; m <= months; m++) {
      const scaledContribution = Math.round(baseMonthly * Math.pow(1 + growthRate, m / 12));
      finalMonthlyContribution = scaledContribution;

      balance = balance * (1 + monthlyRate) + scaledContribution;
      totalContributed += scaledContribution;

      flatBalance = flatBalance * (1 + monthlyRate) + baseMonthly;
      flatContributed += baseMonthly;

      if (m % stepSize === 0 || m === months) {
        const label =
          m % 12 === 0 ? `Yr ${m / 12}` : months <= 12 ? `Mo ${m}` : `Mo ${m}`;
        allMonthlyPoints.push({
          label,
          month: m,
          contributed: Math.round(totalContributed),
          projectedValue: Math.round(balance),
          flatValue: Math.round(flatBalance),
          monthlyContribution: scaledContribution,
        });
      }
    }

    const finalValue = Math.round(balance);
    const totalPutIn = Math.round(totalContributed);
    const netProfit = Math.round(finalValue - totalPutIn);
    const totalReturnPct = totalPutIn > 0 ? Number(((netProfit / totalPutIn) * 100).toFixed(1)) : 0;
    const flatFinalValue = Math.round(flatBalance);
    const extraValueFromGrowth = Math.max(0, finalValue - flatFinalValue);
    const extraMonthlyEnd = Math.max(0, finalMonthlyContribution - baseMonthly);

    const checkpoints = allMonthlyPoints.filter(
      (pt) =>
        pt.month > 0 &&
        (months <= 12
          ? pt.month === 3 || pt.month === 6 || pt.month === 9 || pt.month === 12
          : pt.month % 12 === 0 || pt.month === months)
    );

    return {
      startCap,
      baseMonthly,
      finalMonthlyContribution,
      extraMonthlyEnd,
      finalValue,
      totalPutIn,
      netProfit,
      totalReturnPct,
      netAnnualRatePct: Number((netAnnualRoi * 100).toFixed(1)),
      extraValueFromGrowth,
      flatFinalValue,
      flatContributed: Math.round(flatContributed),
      series: allMonthlyPoints,
      checkpoints,
    };
  }, [
    effectiveCalcCapital,
    calcMonthlyContribution,
    calcContribGrowthPct,
    effectiveCalcRoiPct,
    calcWearRatePct,
    calcHorizonMonths,
  ]);

  const handleTypeOrStartChange = (nextType: string, nextStart: string) => {
    setType(nextType);
    setStartDate(nextStart);
    const defaultTerm = getDefaultTermMonthsForType(nextType);
    setMaturityDate(addMonthsSafe(nextStart, defaultTerm));
    if (nextType === 'Treasury Bonds' || nextType === 'Fixed Deposit') {
      setAddDepreciationRatePct(0);
    } else if (nextType === 'Agribusiness') {
      setAddDepreciationRatePct(5);
    } else if (nextType === 'Real Estate') {
      setAddDepreciationRatePct(2.5);
    }
  };

  const addPreviewGrossProfit = Math.max(0, Math.round(Number(profit) || 0));
  const addPreviewDep = Math.max(0, Math.round(Number(addDepreciationAmount) || 0));
  const addPreviewDmg = Math.max(0, Math.round(Number(addDamagesLossAmount) || 0));
  const addPreviewNetProfit = Math.max(0, addPreviewGrossProfit - addPreviewDep - addPreviewDmg);
  const addPreviewNetBookValue = Math.max(
    0,
    Math.round(Number(capital) || 0) - addPreviewDep - addPreviewDmg
  );

  const handleCreateInvestment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditInvestments) return;
    if (!name || !capital) return;
    const capNum = Math.max(0, Math.round(Number(capital) || 0));
    const netProfit = addPreviewNetProfit;
    const profitPerMem = Math.round(netProfit / activeMembersCount);
    const netRoiPct = capNum > 0 ? Number(((netProfit / capNum) * 100).toFixed(2)) : 0;
    const newInv: Investment = {
      id: `INV-${Date.now().toString().slice(-4)}`,
      name,
      type,
      startDate,
      maturityDate: maturityDate || undefined,
      capital: capNum,
      grossProfit: addPreviewGrossProfit,
      depreciationRatePct: Math.max(0, Number(addDepreciationRatePct) || 0),
      depreciationAmount: addPreviewDep,
      damagesLossAmount: addPreviewDmg,
      depreciationAndDamagesNotes: addDepDmgNotes.trim() || undefined,
      profit: netProfit,
      profitPerActiveMember: profitPerMem,
      roiRatePct: netRoiPct,
      status,
      description,
    };
    onAddInvestment(newInv);
    setShowAddModal(false);
    setShowAddDepSection(false);
    setName('');
    setDescription('');
    setAddDepreciationAmount(0);
    setAddDamagesLossAmount(0);
    setAddDepDmgNotes('');
  };

  const activeRoiVenture =
    investments.find((i) => i.id === selectedRoiInvId) || investments[0];

  const previewGrossProfitAmount = useMemo(() => {
    if (!activeRoiVenture) return 0;
    if (roiInputMode === 'ROI_Percentage') {
      return Math.round((activeRoiVenture.capital * (Number(roiRateInput) || 0)) / 100);
    }
    return Math.max(0, Math.round(Number(roiProfitInput) || 0));
  }, [activeRoiVenture, roiInputMode, roiProfitInput, roiRateInput]);

  const safeRoiDepDeduction = Math.max(0, Math.round(Number(roiDepreciationDeduction) || 0));
  const safeRoiDmgDeduction = Math.max(0, Math.round(Number(roiDamagesDeduction) || 0));
  const previewProfitAmount = Math.max(
    0,
    previewGrossProfitAmount - safeRoiDepDeduction - safeRoiDmgDeduction
  );

  const previewRoiPct = useMemo(() => {
    if (!activeRoiVenture || activeRoiVenture.capital <= 0) return 0;
    return Number(((previewProfitAmount / activeRoiVenture.capital) * 100).toFixed(2));
  }, [activeRoiVenture, previewProfitAmount]);

  const previewEqualSharePerMember = Math.round(previewProfitAmount / activeMembersCount);

  const handleRecordRoiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoiVenture || !onRecordRoiReturn || previewProfitAmount <= 0) return;
    setSubmittingRoi(true);
    setRoiStatusMsg(null);
    try {
      await onRecordRoiReturn(activeRoiVenture.id, {
        inputMode: roiInputMode,
        roiRatePct: roiInputMode === 'ROI_Percentage' ? roiRateInput : undefined,
        profitAmount: roiInputMode === 'Profit_Amount' ? roiProfitInput : undefined,
        depreciationDeduction: safeRoiDepDeduction,
        damagesDeduction: safeRoiDmgDeduction,
        notes: roiNotes.trim() || undefined,
        distributeEquallyNow: distributeImmediately,
        creditMode,
      });
      setRoiNotes('');
      setRoiDepreciationDeduction(0);
      setRoiDamagesDeduction(0);
      setShowRoiModal(false);
      setRoiStatusMsg({
        type: 'success',
        text: `Recorded ${formatUGX(previewProfitAmount)} net profit (${previewRoiPct}%) for ${activeRoiVenture.name} — ${formatUGX(previewEqualSharePerMember)} per member${distributeImmediately ? ', shared equally.' : '.'}`,
      });
    } catch (err) {
      setRoiStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to record investment profit.',
      });
    } finally {
      setSubmittingRoi(false);
    }
  };

  const activeDepDmgVenture =
    investments.find((i) => i.id === depDmgTargetId) || investments[0];

  const openDepDmgModalFor = (inv: Investment) => {
    setDepDmgTargetId(inv.id);
    setDepDmgMode('add');
    setDepAmountInput(0);
    setDmgAmountInput(0);
    setDepRateInput(Number(inv.depreciationRatePct || 0));
    setDepDmgNotesInput(inv.depreciationAndDamagesNotes || '');
    setDepDmgError(null);
    setShowDepDmgModal(true);
  };

  const depDmgPreview = useMemo(() => {
    if (!activeDepDmgVenture) {
      return {
        grossProfit: 0,
        nextDep: 0,
        nextDmg: 0,
        nextNetProfit: 0,
        nextNetBookValue: 0,
        nextRoiPct: 0,
        nextMemberShare: 0,
      };
    }
    const prevDep = Math.max(0, Math.round(activeDepDmgVenture.depreciationAmount || 0));
    const prevDmg = Math.max(0, Math.round(activeDepDmgVenture.damagesLossAmount || 0));
    const grossProfit = Math.max(
      activeDepDmgVenture.profit,
      Math.round(activeDepDmgVenture.grossProfit ?? activeDepDmgVenture.profit + prevDep + prevDmg)
    );
    const depIn = Math.max(0, Math.round(Number(depAmountInput) || 0));
    const dmgIn = Math.max(0, Math.round(Number(dmgAmountInput) || 0));
    const nextDep = depDmgMode === 'set' ? depIn : prevDep + depIn;
    const nextDmg = depDmgMode === 'set' ? dmgIn : prevDmg + dmgIn;
    const nextNetProfit = Math.max(0, grossProfit - nextDep - nextDmg);
    const nextNetBookValue = Math.max(0, activeDepDmgVenture.capital - nextDep - nextDmg);
    const nextRoiPct =
      activeDepDmgVenture.capital > 0
        ? Number(((nextNetProfit / activeDepDmgVenture.capital) * 100).toFixed(2))
        : 0;
    const nextMemberShare = Math.round(nextNetProfit / activeMembersCount);
    return {
      grossProfit,
      nextDep,
      nextDmg,
      nextNetProfit,
      nextNetBookValue,
      nextRoiPct,
      nextMemberShare,
    };
  }, [activeDepDmgVenture, depDmgMode, depAmountInput, dmgAmountInput, activeMembersCount]);

  const handleDepDmgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDepDmgVenture || !onRecordDepreciationDamages) return;
    setSubmittingDepDmg(true);
    setDepDmgError(null);
    try {
      await onRecordDepreciationDamages(activeDepDmgVenture.id, {
        mode: depDmgMode,
        depreciationAmount: Math.max(0, Math.round(Number(depAmountInput) || 0)),
        damagesLossAmount: Math.max(0, Math.round(Number(dmgAmountInput) || 0)),
        depreciationRatePct: Math.max(0, Math.min(100, Number(depRateInput) || 0)),
        notes: depDmgNotesInput.trim() || undefined,
      });
      setShowDepDmgModal(false);
      setRoiStatusMsg({
        type: 'success',
        text: `Updated wear & damages for ${activeDepDmgVenture.name}. Net profit is now ${formatUGX(depDmgPreview.nextNetProfit)} and current value is ${formatUGX(depDmgPreview.nextNetBookValue)}.`,
      });
    } catch (err) {
      setDepDmgError(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSubmittingDepDmg(false);
    }
  };

  const handleEqualPoolSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDistributeProfitEqually) return;
    const pool = customPoolAmount > 0 ? customPoolAmount : undistributedInvestmentProfit;
    if (pool <= 0) return;
    setSubmittingRoi(true);
    setRoiStatusMsg(null);
    try {
      await onDistributeProfitEqually({
        title: poolTitle.trim() || 'Member Investment Profit Share',
        sourceInvestmentId: 'ALL_UNDISTRIBUTED',
        totalProfitPool: pool,
        creditMode,
        notes: `Equal split across ${activeMembersCount} active members`,
      });
      setShowEqualPoolModal(false);
      setRoiStatusMsg({
        type: 'success',
        text: `Shared ${formatUGX(pool)} equally across ${activeMembersCount} active members (${formatUGX(Math.round(pool / activeMembersCount))} each).`,
      });
    } catch (err) {
      setRoiStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to share profits.',
      });
    } finally {
      setSubmittingRoi(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Clean Page Header & Simplified 4-Tab Navigation */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2 tracking-tight">
              <TrendingUp className="w-5 h-5 text-amber-500" />
              <span>Investments &amp; ROI</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Track group holdings, net returns after wear/repairs, growth forecasts, and equal profit sharing.
            </p>
          </div>

          {canEditInvestments ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onRecordRoiReturn && investments.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRoiInvId(investments[0]?.id || '');
                    setShowRoiModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Coins className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Record Profit</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Investment</span>
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium tabular-nums">
              Equal split across {activeMembersCount} active members
            </div>
          )}
        </div>

        {/* Member-Mode Notice for Committee Officers */}
        {isMemberMode && accountModeContext?.canToggle && (
          <div className="mt-4 bg-amber-500/10 border border-amber-500/35 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <p className="font-bold text-amber-900 dark:text-amber-200">
                  Member Account Active — Management Locked
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  Switch to Management Account mode to add or manage SACCO investments.
                </p>
              </div>
            </div>
            {onSwitchAccountMode && (
              <button
                type="button"
                onClick={() => onSwitchAccountMode('management')}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                Switch to Management Account
              </button>
            )}
          </div>
        )}

        {/* Simplified 4-Tab Bar */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Investment views"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'overview'}
              onClick={() => setSubView('overview')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                subView === 'overview'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-amber-500" />
              <span>Holdings</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                {allInvestments.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'forecast'}
              onClick={() => setSubView('forecast')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                subView === 'forecast'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-blue-500" />
              <span>Forecast</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'calculator'}
              onClick={() => setSubView('calculator')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                subView === 'calculator'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-500" />
              <span>Calculator</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'sharing'}
              onClick={() => setSubView('sharing')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                subView === 'sharing'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-purple-500" />
              <span>Profit Sharing</span>
              {equalProfitDistributions.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-400">
                  {equalProfitDistributions.length}
                </span>
              )}
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            <span>Ready to share: </span>
            <strong className="font-mono text-emerald-600 dark:text-emerald-400">
              {formatUGX(undistributedInvestmentProfit)}
            </strong>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {roiStatusMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            roiStatusMsg.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{roiStatusMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setRoiStatusMsg(null)}
            className="text-current opacity-70 hover:opacity-100 p-1"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* VIEW 1: HOLDINGS & SUMMARY */}
      {subView === 'overview' && (
        <div className="space-y-6">
          {/* 4 Plain-English KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-amber-500 text-slate-950 rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs font-semibold text-slate-900/80">Current Investment Value</p>
              <h3 className="text-2xl font-black mt-2 font-mono tabular-nums">
                {formatUGX(portfolioTotals.netBookValue)}
              </h3>
              <p className="text-xs font-medium mt-2 text-slate-900/80 tabular-nums">
                Put in: {formatUGX(portfolioTotals.totalCapital)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Net Profit Earned</p>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 font-mono tabular-nums">
                {formatUGX(portfolioTotals.netProfit)}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                After wear &amp; damage costs
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Wear &amp; Damages</p>
              <h3 className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2 font-mono tabular-nums">
                {portfolioTotals.totalDeductions > 0
                  ? `-${formatUGX(portfolioTotals.totalDeductions)}`
                  : 'UGX 0'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                Wear {formatCompactUGX(portfolioTotals.totalDep)} · Repairs {formatCompactUGX(portfolioTotals.totalDmg)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Each Member&apos;s Share</p>
              <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-2 font-mono tabular-nums">
                {formatUGX(portfolioTotals.profitPerMember)}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                Equal split across {activeMembersCount} members
              </p>
            </div>
          </div>

          {/* Compact Quick Actions & Profit Formula Strip */}
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
              <span className="font-bold text-slate-900 dark:text-white">Net Profit Formula:</span>
              <span>{formatCompactUGX(portfolioTotals.grossProfit)} gross</span>
              <span>−</span>
              <span className="text-rose-600 dark:text-rose-400">
                {formatCompactUGX(portfolioTotals.totalDeductions)} wear/repairs
              </span>
              <span>=</span>
              <strong className="text-emerald-600 dark:text-emerald-400">
                {formatCompactUGX(portfolioTotals.netProfit)}
              </strong>
              <span className="text-slate-400">÷ {activeMembersCount} members</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSubView('forecast')}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:border-blue-500/40 transition"
              >
                Forecast →
              </button>
              <button
                type="button"
                onClick={() => setSubView('calculator')}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/40 transition"
              >
                Calculator →
              </button>
              <button
                type="button"
                onClick={() => setSubView('sharing')}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:border-purple-500/40 transition"
              >
                Profit Sharing →
              </button>
              {canEditInvestments && onRecordDepreciationDamages && investments.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDepDmgTargetId(investments[0]?.id || '');
                    setShowDepDmgModal(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:border-rose-500/40 transition flex items-center gap-1"
                >
                  <Wrench className="w-3 h-3" />
                  <span>Wear / Repairs</span>
                </button>
              )}
            </div>
          </div>

          {/* Simplified Summary Card View with Toggleable Performance Breakdowns */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Where Group Funds Are Invested
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Clean summary of every holding. Toggle any card to inspect full profit, deductions, and member share details.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find investment..."
                    className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white w-44"
                  />
                </div>
                <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(['All', 'Active', 'Matured'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        statusFilter === tab
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                {filteredInvestments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allExpanded = filteredInvestments.every(
                        (item) => expandedInvestmentIds[item.id]
                      );
                      if (allExpanded) {
                        setExpandedInvestmentIds({});
                      } else {
                        const next: Record<string, boolean> = {};
                        filteredInvestments.forEach((item) => {
                          next[item.id] = true;
                        });
                        setExpandedInvestmentIds(next);
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {filteredInvestments.every((item) => expandedInvestmentIds[item.id])
                      ? 'Collapse all'
                      : 'Expand all'}
                  </button>
                )}
              </div>
            </div>

            {filteredInvestments.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                <p>
                  {allInvestments.length === 0
                    ? 'No investment ventures recorded yet.'
                    : 'No investments match your filter.'}
                </p>
                {allInvestments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('All');
                    }}
                    className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/40 dark:bg-slate-950/30">
                {filteredInvestments.map((inv) => {
                  const matInfo = maturityById.get(inv.id);
                  const depAmt = Math.max(0, Math.round(inv.depreciationAmount || 0));
                  const dmgAmt = Math.max(0, Math.round(inv.damagesLossAmount || 0));
                  const totalDed = depAmt + dmgAmt;
                  const netBookValue = Math.max(0, inv.capital - totalDed);
                  const grossProfit = inv.profit + totalDed;
                  const computedPct =
                    inv.roiRatePct ??
                    (inv.capital > 0 ? Number(((inv.profit / inv.capital) * 100).toFixed(1)) : 0);
                  const isSyntheticLoanAsset = inv.id === 'INV-LOANS-001';
                  const isExpanded = Boolean(expandedInvestmentIds[inv.id]);
                  const resolvedMaturity = matInfo?.maturityDate || inv.maturityDate;

                  return (
                    <article
                      key={inv.id}
                      className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors hover:border-slate-300 dark:hover:border-slate-700"
                    >
                      {/* Clean Summary Header */}
                      <div className="p-4 sm:p-5 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                              {inv.name}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                              <span>{inv.type}</span>
                              <span aria-hidden="true"> · </span>
                              <span
                                className={
                                  inv.status === 'Active'
                                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                    : 'font-semibold text-blue-600 dark:text-blue-400'
                                }
                              >
                                {inv.status}
                              </span>
                              {resolvedMaturity && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>Ends {resolvedMaturity}</span>
                                </>
                              )}
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                            {computedPct}% ROI
                          </span>
                        </div>

                        {/* 3 Key Figures */}
                        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Net Value
                            </p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5 truncate">
                              {formatCompactUGX(netBookValue)}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Net Profit
                            </p>
                            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-0.5 truncate">
                              {formatCompactUGX(inv.profit)}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Per Member
                            </p>
                            <p className="text-sm font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums mt-0.5 truncate">
                              {formatCompactUGX(inv.profitPerActiveMember)}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Toggleable Detailed Performance Breakdown */}
                      {isExpanded && (
                        <div className="px-4 sm:px-5 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3 text-xs">
                          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 tabular-nums">
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Capital Put In
                              </span>
                              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                {formatUGX(inv.capital)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Gross Profit
                              </span>
                              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatUGX(grossProfit)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Wear &amp; Depreciation
                              </span>
                              <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                                {depAmt > 0 ? `-${formatUGX(depAmt)}` : 'UGX 0'}
                                {(inv.depreciationRatePct || 0) > 0
                                  ? ` (${inv.depreciationRatePct}%/yr)`
                                  : ''}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Damages &amp; Losses
                              </span>
                              <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                                {dmgAmt > 0 ? `-${formatUGX(dmgAmt)}` : 'UGX 0'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Timeline
                              </span>
                              <span className="font-mono text-slate-700 dark:text-slate-200">
                                {inv.startDate}
                                {resolvedMaturity ? ` → ${resolvedMaturity}` : ''}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Equal Member Split
                              </span>
                              <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                                {formatUGX(inv.profitPerActiveMember)} ({activeMembersCount} members)
                              </span>
                            </div>
                          </div>

                          {matInfo && matInfo.remainingMonths > 0 && (
                            <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                              Remaining horizon: <strong className="text-slate-700 dark:text-slate-200">{matInfo.remainingMonths} month{matInfo.remainingMonths === 1 ? '' : 's'}</strong>
                            </p>
                          )}

                          {inv.description && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-200/70 dark:border-slate-800">
                              {inv.description}
                            </p>
                          )}

                          {inv.depreciationAndDamagesNotes && (
                            <p className="text-rose-600 dark:text-rose-400 leading-relaxed">
                              Deduction note: {inv.depreciationAndDamagesNotes}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Card Footer: Breakdown Toggle + Management Actions */}
                      <div className="mt-auto px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => toggleInvestmentBreakdown(inv.id)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>{isExpanded ? 'Hide breakdown' : 'View breakdown'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {canEditInvestments && (
                          isSyntheticLoanAsset ? (
                            <span className="text-xs text-slate-400 whitespace-nowrap">
                              Managed in Loans
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              {onRecordRoiReturn && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedRoiInvId(inv.id);
                                    setShowRoiModal(true);
                                  }}
                                  className="px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition whitespace-nowrap shrink-0"
                                >
                                  Add Profit
                                </button>
                              )}
                              {onRecordDepreciationDamages && (
                                <button
                                  type="button"
                                  onClick={() => openDepDmgModalFor(inv)}
                                  className="px-2.5 min-h-[34px] rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition whitespace-nowrap shrink-0"
                                >
                                  Wear
                                </button>
                              )}
                              {onDeleteInvestment && (
                                confirmDeleteInvId === inv.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={deletingInvId === inv.id}
                                      onClick={async () => {
                                        setDeletingInvId(inv.id);
                                        try {
                                          const result = await onDeleteInvestment(inv.id);
                                          if (result === false) {
                                            setRoiStatusMsg({
                                              type: 'error',
                                              text: `Could not delete investment "${inv.name}".`,
                                            });
                                          } else {
                                            setRoiStatusMsg({
                                              type: 'success',
                                              text: `Deleted investment "${inv.name}".`,
                                            });
                                          }
                                        } finally {
                                          setDeletingInvId(null);
                                          setConfirmDeleteInvId(null);
                                        }
                                      }}
                                      className="px-2 min-h-[34px] rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 transition whitespace-nowrap"
                                    >
                                      {deletingInvId === inv.id ? 'Deleting...' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={deletingInvId === inv.id}
                                      onClick={() => setConfirmDeleteInvId(null)}
                                      className="px-2 min-h-[34px] rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 transition whitespace-nowrap"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteInvId(inv.id)}
                                    className="p-2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition"
                                    title="System Admin: Delete Investment Venture"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          )
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: GROWTH FORECAST */}
      {subView === 'forecast' && (
        <section
          aria-labelledby="projected-yield-heading"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        >
          <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3
                id="projected-yield-heading"
                className="text-lg font-bold text-slate-900 dark:text-white"
              >
                Expected Investment Growth
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Estimates future earnings based on current asset performance, loan interest, and ongoing wear deductions.
              </p>
            </div>

            <div
              role="group"
              aria-label="Select projection horizon"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit"
            >
              {HORIZON_OPTIONS.map((opt) => {
                const active = forecastHorizonMonths === opt.months;
                return (
                  <button
                    key={opt.months}
                    type="button"
                    onClick={() => setForecastHorizonMonths(opt.months)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Expected Profit ({forecastHorizonMonths} mo)
              </p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono tabular-nums">
                {formatUGX(yieldForecast.projectedTotalProfit)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                +{formatUGX(yieldForecast.projectedIncrementalGain)} new profit
                {yieldForecast.projectedHorizonDepreciationDrag > 0
                  ? ` (after -${formatCompactUGX(yieldForecast.projectedHorizonDepreciationDrag)} wear)`
                  : ''}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Yearly Return Rate
              </p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">
                {yieldForecast.weightedAnnualYieldPct.toFixed(1)}% / year
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Across {yieldForecast.assetProjections.length} holdings
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Estimated Share / Member
              </p>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1.5 font-mono tabular-nums">
                {formatUGX(yieldForecast.projectedProfitPerActiveMember)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                For each active member
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Next Asset Maturity
              </p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500 shrink-0" />
                <span>{yieldForecast.earliestMaturityDate}</span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                Latest ends: {yieldForecast.latestMaturityDate}
              </p>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <div className="mb-3">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Past vs. Expected Profit Trend
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Earned so far · {forecastHorizonMonths}-month outlook
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={yieldForecast.trajectorySeries}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="yieldHistGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="yieldForecastGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis
                      dataKey="period"
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactUGX(Number(v))}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                      formatter={(val: unknown, key?: string | number) => [
                        val != null ? formatUGX(Number(val)) : '—',
                        String(key) === 'historicalProfit' || String(key) === 'Historical Profit'
                          ? 'Earned Profit'
                          : 'Projected Profit',
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="historicalProfit"
                      name="Historical Profit"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fill="url(#yieldHistGrad)"
                      connectNulls
                    />
                    <Area
                      type="monotone"
                      dataKey="projectedProfit"
                      name="Projected Profit"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      strokeDasharray="5 4"
                      fill="url(#yieldForecastGrad)"
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center gap-5 mt-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
                  <span>Earned So Far</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
                  <span>Forecast ({forecastHorizonMonths} mo)</span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 overflow-x-auto">
              <div className="mb-3">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Expected Earnings by Investment
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Estimated net profit and completion timeline for each holding
                </p>
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Investment</th>
                    <th className="py-2.5 px-3 text-right">Yearly Rate</th>
                    <th className="py-2.5 px-3">Ends On</th>
                    <th className="py-2.5 px-3 text-right">In {forecastHorizonMonths} mo</th>
                    <th className="py-2.5 pl-3 text-right">At End Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                  {yieldForecast.assetProjections.map((asset) => (
                    <tr
                      key={asset.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{asset.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          <span>{asset.type}</span>
                          <span aria-hidden="true"> · </span>
                          <span>+{formatUGX(asset.monthlyRunRateProfit)}/mo net</span>
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {asset.annualizedYieldPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                          {asset.maturityDate}
                        </p>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {asset.remainingMonths === 0 ? 'Completed' : `${asset.remainingMonths} mo left`}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {formatUGX(asset.projectedHorizonTotalProfit)}
                        </p>
                        <p className="text-xs text-emerald-600 dark:text-emerald-400">
                          +{formatCompactUGX(asset.projectedHorizonGain)}
                        </p>
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                        {formatUGX(asset.projectedMaturityTotalProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* VIEW 3: INTERACTIVE ROI & CONTRIBUTION GROWTH CALCULATOR */}
      {subView === 'calculator' && (
        <section
          aria-labelledby="roi-calculator-heading"
          className="space-y-6"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {/* Calculator Header */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3
                  id="roi-calculator-heading"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Interactive ROI &amp; Savings Growth Calculator
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  See how increasing your monthly contributions each year boosts your future investment returns.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="Calculation perspective"
                  className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() => handleCalcScopeChange('member')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      calcScope === 'member'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Single Member
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcScopeChange('sacco')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      calcScope === 'sacco'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Whole SACCO Group
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleResetCalculator}
                  className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Controls */}
              <div className="lg:col-span-5 space-y-5">
                {/* Starting Balance */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="roi-calc-starting"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {calcScope === 'member' ? 'Your Starting Investment Share (UGX)' : 'Starting SACCO Capital (UGX)'}
                    </label>
                    {calcHasCustomCapital && (
                      <button
                        type="button"
                        onClick={() => setCalcHasCustomCapital(false)}
                        className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                      >
                        Use live ({formatCompactUGX(suggestedCalcCapital)})
                      </button>
                    )}
                  </div>
                  <FormattedNumberInput
                    id="roi-calc-starting"
                    min={0}
                    value={effectiveCalcCapital}
                    onValueChange={(num) => {
                      setCalcHasCustomCapital(true);
                      setCalcInitialCapital(Math.max(0, num));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums"
                  />
                </div>

                {/* Monthly Contribution */}
                <div>
                  <label
                    htmlFor="roi-calc-monthly"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Starting Monthly Contribution (UGX)
                  </label>
                  <FormattedNumberInput
                    id="roi-calc-monthly"
                    min={0}
                    value={calcMonthlyContribution}
                    onValueChange={(num) => setCalcMonthlyContribution(Math.max(0, num))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(calcScope === 'member'
                      ? [50000, 100000, 150000, 300000, 500000]
                      : [1000000, 2000000, 5000000, 10000000]
                    ).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCalcMonthlyContribution(amt)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition tabular-nums whitespace-nowrap shrink-0 ${
                          calcMonthlyContribution === amt
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {formatCompactUGX(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Variable Contribution Growth Rate Slider */}
                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="roi-calc-contrib-growth"
                      className="text-xs font-bold text-slate-900 dark:text-white"
                    >
                      Contribution Growth Rate (% / year)
                    </label>
                    <span className="font-mono font-black text-sm text-amber-600 dark:text-amber-400 tabular-nums">
                      +{calcContribGrowthPct}% / yr
                    </span>
                  </div>
                  <input
                    id="roi-calc-contrib-growth"
                    type="range"
                    min="0"
                    max="30"
                    step="1"
                    value={calcContribGrowthPct}
                    onChange={(e) => setCalcContribGrowthPct(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[0, 5, 10, 15, 20, 25].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setCalcContribGrowthPct(pct)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition tabular-nums whitespace-nowrap shrink-0 ${
                          calcContribGrowthPct === pct
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {pct === 0 ? '0% Flat' : `+${pct}%`}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    Monthly deposit grows from{' '}
                    <strong>{formatUGX(roiCalculatorResult.baseMonthly)}</strong> today to{' '}
                    <strong>{formatUGX(roiCalculatorResult.finalMonthlyContribution)}</strong> by month{' '}
                    {calcHorizonMonths}.
                  </p>
                </div>

                {/* Expected Annual ROI & Wear Rate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="roi-calc-rate"
                        className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Expected ROI (% / yr)
                      </label>
                      <span className="font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {effectiveCalcRoiPct}%
                      </span>
                    </div>
                    <input
                      id="roi-calc-rate"
                      type="range"
                      min="1"
                      max="40"
                      step="0.5"
                      value={effectiveCalcRoiPct}
                      onChange={(e) => {
                        setCalcHasCustomRoi(true);
                        setCalcExpectedRoiPct(Number(e.target.value));
                      }}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      <span>1%</span>
                      {calcHasCustomRoi ? (
                        <button
                          type="button"
                          onClick={() => setCalcHasCustomRoi(false)}
                          className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                        >
                          Use SACCO ({suggestedSaccoRoiPct}%)
                        </button>
                      ) : (
                        <span>Current SACCO avg</span>
                      )}
                      <span>40%</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="roi-calc-wear"
                        className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Wear / Fees (% / yr)
                      </label>
                      <span className="font-mono font-bold text-xs text-rose-600 dark:text-rose-400 tabular-nums">
                        -{calcWearRatePct}%
                      </span>
                    </div>
                    <input
                      id="roi-calc-wear"
                      type="range"
                      min="0"
                      max="15"
                      step="0.5"
                      value={calcWearRatePct}
                      onChange={(e) => setCalcWearRatePct(Number(e.target.value))}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      <span>0%</span>
                      <span>Net ROI: {roiCalculatorResult.netAnnualRatePct}%/yr</span>
                      <span>15%</span>
                    </div>
                  </div>
                </div>

                {/* Projection Timeframe */}
                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Projection Timeframe
                  </span>
                  <div className="grid grid-cols-5 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {[
                      { months: 6, label: '6M' },
                      { months: 12, label: '1Y' },
                      { months: 24, label: '2Y' },
                      { months: 36, label: '3Y' },
                      { months: 60, label: '5Y' },
                    ].map((h) => (
                      <button
                        key={h.months}
                        type="button"
                        onClick={() => setCalcHorizonMonths(h.months)}
                        className={`py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          calcHorizonMonths === h.months
                            ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Results: KPI Summary + Chart + Checkpoints */}
              <div className="lg:col-span-7 space-y-5">
                {/* 4 Result Cards */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-amber-500 text-slate-950 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-900/80">
                      Projected Total Value
                    </p>
                    <p className="text-xl sm:text-2xl font-black font-mono tabular-nums mt-1">
                      {formatUGX(roiCalculatorResult.finalValue)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-900/80 mt-1 tabular-nums">
                      After {calcHorizonMonths} months at {roiCalculatorResult.netAnnualRatePct}% net ROI
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Net Profit Earned
                    </p>
                    <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                      +{formatUGX(roiCalculatorResult.netProfit)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      +{roiCalculatorResult.totalReturnPct}% gain on total put in
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Total Money Put In
                    </p>
                    <p className="text-lg font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {formatUGX(roiCalculatorResult.totalPutIn)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      Start {formatCompactUGX(roiCalculatorResult.startCap)} + savings
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Boost from +{calcContribGrowthPct}% Growth
                    </p>
                    <p className="text-lg font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                      +{formatUGX(roiCalculatorResult.extraValueFromGrowth)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      vs keeping monthly savings flat (0%)
                    </p>
                  </div>
                </div>

                {/* Growth Curve Chart */}
                <div className="bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Projected Wealth vs. Money Put In
                    </h4>
                    <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
                        <span>Total Value (with ROI)</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-slate-400 inline-block" />
                        <span>Total Put In</span>
                      </span>
                    </div>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={roiCalculatorResult.series}
                        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="roiCalcValGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.03} />
                          </linearGradient>
                          <linearGradient id="roiCalcPutInGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#64748b" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#64748b" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={(v) => formatCompactUGX(Number(v))}
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          axisLine={false}
                          tickLine={false}
                          width={48}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                          formatter={(val: unknown, key?: string | number) => [
                            val != null ? formatUGX(Number(val)) : '—',
                            String(key) === 'projectedValue' || String(key) === 'Total Value'
                              ? 'Projected Total Value'
                              : 'Total Put In',
                          ]}
                        />
                        <Area
                          type="monotone"
                          dataKey="projectedValue"
                          name="Total Value"
                          stroke="#10b981"
                          strokeWidth={2.5}
                          fill="url(#roiCalcValGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="contributed"
                          name="Total Put In"
                          stroke="#64748b"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          fill="url(#roiCalcPutInGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Milestone Checkpoints Table */}
                {roiCalculatorResult.checkpoints.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                      Growth Checkpoints
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-2 px-4 font-semibold">Milestone</th>
                            <th className="py-2 px-4 text-right font-semibold">Monthly Deposit</th>
                            <th className="py-2 px-4 text-right font-semibold">Total Put In</th>
                            <th className="py-2 px-4 text-right font-semibold">Profit Earned</th>
                            <th className="py-2 px-4 text-right font-semibold">Total Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                          {roiCalculatorResult.checkpoints.map((pt) => {
                            const ptProfit = Math.max(0, pt.projectedValue - pt.contributed);
                            return (
                              <tr key={pt.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                <td className="py-2 px-4 font-sans font-semibold text-slate-900 dark:text-white">
                                  {pt.label}
                                </td>
                                <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                                  {formatUGX(pt.monthlyContribution)}
                                </td>
                                <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                                  {formatUGX(pt.contributed)}
                                </td>
                                <td className="py-2 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                                  +{formatUGX(ptProfit)}
                                </td>
                                <td className="py-2 px-4 text-right font-bold text-slate-900 dark:text-white">
                                  {formatUGX(pt.projectedValue)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* VIEW 4: PROFIT SHARING & HISTORY */}
      {subView === 'sharing' && (
        <div className="space-y-6">
          {/* Undistributed Pool Action Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Profit Ready to Share Equally
              </p>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                <h3 className="text-2xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatUGX(undistributedInvestmentProfit)}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  ({formatUGX(Math.round(undistributedInvestmentProfit / activeMembersCount))} for each of {activeMembersCount} active members)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowMemberBreakdown((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{showMemberBreakdown ? 'Hide Member List' : `See ${activeMembersCount} Eligible Members`}</span>
                {showMemberBreakdown ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {canEditInvestments && onDistributeProfitEqually && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomPoolAmount(undistributedInvestmentProfit || 500000);
                    setShowEqualPoolModal(true);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>Share Profit Pool Equally</span>
                </button>
              )}
            </div>
          </div>

          {/* Expandable Equal Member Split Verification List */}
          {showMemberBreakdown && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Equal Member Split ({eligibleActiveMembers.length} Active Members)
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  100% Equal Split · {(100 / activeMembersCount).toFixed(1)}% each
                </span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {eligibleActiveMembers.map((m) => (
                  <div key={m.id} className="px-5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">{m.name}</span>
                      <span className="text-slate-400 ml-2">
                        {m.admissionNo || m.id} · {m.role}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatUGX(Math.round(undistributedInvestmentProfit / activeMembersCount))} ready
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Side-by-Side History Ledgers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Recorded Profits
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Profit returns logged per asset after wear &amp; damages
                  </p>
                </div>
                <span className="text-xs text-slate-400 tabular-nums">
                  {investmentReturns.length} entries
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-96 overflow-y-auto">
                {investmentReturns.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 dark:text-slate-400">
                    No profit entries recorded yet.
                  </div>
                ) : (
                  investmentReturns.map((entry) => {
                    const totalDed =
                      (entry.depreciationDeducted || 0) + (entry.damagesDeducted || 0);
                    return (
                      <div
                        key={entry.id}
                        className="px-5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {entry.investmentName}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            <span>{entry.recordedAt}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{entry.roiRatePct}% net</span>
                            {totalDed > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-rose-500">
                                  -{formatUGX(totalDed)} wear/dmg
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-bold text-emerald-600 dark:text-emerald-400">
                            {formatUGX(entry.profitAmount)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatUGX(entry.equalSharePerMember)} / member
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Member Payout History
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Equal profit payouts shared across active members
                  </p>
                </div>
                <span className="text-xs text-slate-400 tabular-nums">
                  {equalProfitDistributions.length} payouts
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-96 overflow-y-auto">
                {equalProfitDistributions.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 dark:text-slate-400">
                    <p>No equal payouts have been run yet.</p>
                    {canEditInvestments && onDistributeProfitEqually && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPoolAmount(undistributedInvestmentProfit || 500000);
                          setShowEqualPoolModal(true);
                        }}
                        className="mt-2 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        Share Ready Profit Now
                      </button>
                    )}
                  </div>
                ) : (
                  equalProfitDistributions.map((dist) => (
                    <div
                      key={dist.id}
                      className="px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {dist.title}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          <span>{dist.distributedAt}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{dist.eligibleMembersCount} members</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {dist.creditMode === 'Credit_Member_Shares'
                              ? 'Added to Shares'
                              : 'Payout Voucher'}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-bold text-amber-600 dark:text-amber-400">
                          {formatUGX(dist.equalSharePerMember)} each
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Total {formatUGX(dist.totalProfitPool)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: RECORD PROFIT (ROI) */}
      {showRoiModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Record Investment Profit
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Enter profit earned, deduct any wear or repair costs, and split equally.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRoiModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordRoiSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  1. Which Investment?
                </label>
                <select
                  value={selectedRoiInvId}
                  onChange={(e) => setSelectedRoiInvId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
                >
                  {investments.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.name} (Put in: {formatUGX(inv.capital)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  2. How do you want to enter profit?
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setRoiInputMode('ROI_Percentage')}
                    className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition ${
                      roiInputMode === 'ROI_Percentage'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    <span>By Return Rate (%)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoiInputMode('Profit_Amount')}
                    className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition ${
                      roiInputMode === 'Profit_Amount'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>By Cash Amount (UGX)</span>
                  </button>
                </div>
              </div>

              {roiInputMode === 'ROI_Percentage' ? (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Return Rate Earned (%)
                  </label>
                  <div className="relative">
                    <FormattedNumberInput
                      allowDecimals
                      min={0.1}
                      max={1000}
                      required
                      value={roiRateInput}
                      onValueChange={(num) => setRoiRateInput(num)}
                      className="w-full px-3 py-2 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white text-sm"
                    />
                    <span className="absolute right-3 top-2.5 font-bold text-slate-400">%</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[5, 10, 15, 20, 25].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setRoiRateInput(rate)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                          roiRateInput === rate
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Gross Cash Earned (UGX)
                  </label>
                  <FormattedNumberInput
                    min={1000}
                    required
                    value={roiProfitInput}
                    onValueChange={(num) => setRoiProfitInput(num)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white text-sm"
                  />
                </div>
              )}

              <div>
                <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  3. Any Wear or Repair Costs to Subtract? (Optional)
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Depreciation (UGX)
                    </label>
                    <FormattedNumberInput
                      min={0}
                      value={roiDepreciationDeduction}
                      onValueChange={(num) => setRoiDepreciationDeduction(Math.max(0, num))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Damages / Repairs (UGX)
                    </label>
                    <FormattedNumberInput
                      min={0}
                      value={roiDamagesDeduction}
                      onValueChange={(num) => setRoiDamagesDeduction(Math.max(0, num))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Plain Summary Box */}
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>Gross: {formatUGX(previewGrossProfitAmount)}</span>
                  <span>
                    Deductions: -{formatUGX(safeRoiDepDeduction + safeRoiDmgDeduction)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-500/20">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Net Profit to Record
                    </span>
                    <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                      {formatUGX(previewProfitAmount)} ({previewRoiPct}%)
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Each Member Gets ({activeMembersCount})
                    </span>
                    <span className="font-mono font-bold text-sm text-amber-600 dark:text-amber-400">
                      {formatUGX(previewEqualSharePerMember)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Equal Distribution Option */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2">
                <label className="flex items-center space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={distributeImmediately}
                    onChange={(e) => setDistributeImmediately(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-semibold text-slate-900 dark:text-white text-xs">
                    Share equally with all {activeMembersCount} active members now
                  </span>
                </label>
                {distributeImmediately && (
                  <div className="pl-6 space-y-1.5 pt-1">
                    <label className="flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="radio"
                        name="roiCreditMode"
                        value="Record_Payout_Voucher"
                        checked={creditMode === 'Record_Payout_Voucher'}
                        onChange={() => setCreditMode('Record_Payout_Voucher')}
                        className="text-emerald-600"
                      />
                      <span>Issue cash payout vouchers</span>
                    </label>
                    <label className="flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="radio"
                        name="roiCreditMode"
                        value="Credit_Member_Shares"
                        checked={creditMode === 'Credit_Member_Shares'}
                        onChange={() => setCreditMode('Credit_Member_Shares')}
                        className="text-emerald-600"
                      />
                      <span>Add directly to member shares</span>
                    </label>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={roiNotes}
                  onChange={(e) => setRoiNotes(e.target.value)}
                  placeholder="e.g. Quarterly bond interest or rent income"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end space-x-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRoiModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRoi || previewProfitAmount <= 0}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition whitespace-nowrap shrink-0"
                >
                  {submittingRoi ? 'Saving...' : 'Save Profit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SHARE PROFIT POOL EQUALLY */}
      {showEqualPoolModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Share Profit Pool Equally
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Divide available profits evenly across all {activeMembersCount} active members.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEqualPoolModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEqualPoolSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payout Description
                </label>
                <input
                  type="text"
                  required
                  value={poolTitle}
                  onChange={(e) => setPoolTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Total Amount to Share (UGX)
                </label>
                <FormattedNumberInput
                  required
                  min={1000}
                  value={customPoolAmount}
                  onValueChange={(num) => setCustomPoolAmount(num)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                />
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono tabular-nums">
                  Each member receives {formatUGX(Math.round((customPoolAmount || 0) / activeMembersCount))}
                </p>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  How Members Receive It
                </label>
                <select
                  value={creditMode}
                  onChange={(e) =>
                    setCreditMode(e.target.value as 'Record_Payout_Voucher' | 'Credit_Member_Shares')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Record_Payout_Voucher">Issue Cash Payout Vouchers</option>
                  <option value="Credit_Member_Shares">Add to Member Share Capital</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEqualPoolModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRoi}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap shrink-0"
                >
                  {submittingRoi ? 'Sharing...' : 'Confirm Share'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD INVESTMENT */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Add New Investment
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Register a SACCO asset or income-generating holding.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateInvestment} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Investment Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Najjera Commercial Plot"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Type *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => handleTypeOrStartChange(e.target.value, startDate)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  >
                    <option value="Real Estate">Real Estate</option>
                    <option value="Treasury Bonds">Treasury Bonds</option>
                    <option value="Agribusiness">Agribusiness</option>
                    <option value="Fixed Deposit">Fixed Deposit</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Money Put In (UGX) *
                  </label>
                  <FormattedNumberInput
                    required
                    value={capital}
                    onValueChange={(num) => setCapital(num)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Profit Earned So Far (UGX) *
                  </label>
                  <FormattedNumberInput
                    required
                    value={profit}
                    onValueChange={(num) => setProfit(num)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleTypeOrStartChange(type, e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Expected End / Maturity Date
                </label>
                <input
                  type="date"
                  value={maturityDate}
                  onChange={(e) => setMaturityDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              {/* Optional Collapsible Wear & Damages Section */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAddDepSection((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  <span>Include Wear, Depreciation &amp; Damages (Optional)</span>
                  {showAddDepSection ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {showAddDepSection && (
                  <div className="p-3.5 space-y-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Yearly Wear (% p.a.)
                        </label>
                        <FormattedNumberInput
                          allowDecimals
                          min={0}
                          max={100}
                          value={addDepreciationRatePct}
                          onValueChange={(num) =>
                            setAddDepreciationRatePct(Math.max(0, num))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Depreciation (UGX)
                        </label>
                        <FormattedNumberInput
                          min={0}
                          value={addDepreciationAmount}
                          onValueChange={(num) =>
                            setAddDepreciationAmount(Math.max(0, num))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Damages (UGX)
                        </label>
                        <FormattedNumberInput
                          min={0}
                          value={addDamagesLossAmount}
                          onValueChange={(num) =>
                            setAddDamagesLossAmount(Math.max(0, num))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Reason note (e.g. equipment wear or roof repairs)"
                      value={addDepDmgNotes}
                      onChange={(e) => setAddDepDmgNotes(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                      <span>Current Value: {formatUGX(addPreviewNetBookValue)}</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Net Profit: {formatUGX(addPreviewNetProfit)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Short Description (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Brief summary for members..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end space-x-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 whitespace-nowrap shrink-0"
                >
                  Save Investment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: UPDATE WEAR, DEPRECIATION & DAMAGES */}
      {showDepDmgModal && activeDepDmgVenture && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center">
                  <Wrench className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Update Wear, Depreciation &amp; Damages
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Deduct wear or repair costs so asset value and member profits stay accurate.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDepDmgModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDepDmgSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Investment
                </label>
                <select
                  value={activeDepDmgVenture.id}
                  onChange={(e) => {
                    const nextInv = investments.find((i) => i.id === e.target.value);
                    if (nextInv) openDepDmgModalFor(nextInv);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white"
                >
                  {investments.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.name} (Cost: {formatUGX(inv.capital)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setDepDmgMode('add');
                    setDepAmountInput(0);
                    setDmgAmountInput(0);
                  }}
                  className={`py-2 px-3 rounded-lg font-semibold transition ${
                    depDmgMode === 'add'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Add New Cost (+)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDepDmgMode('set');
                    setDepAmountInput(Math.round(activeDepDmgVenture.depreciationAmount || 0));
                    setDmgAmountInput(Math.round(activeDepDmgVenture.damagesLossAmount || 0));
                  }}
                  className={`py-2 px-3 rounded-lg font-semibold transition ${
                    depDmgMode === 'set'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Edit Total Recorded (=)
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Yearly Depreciation Rate (%)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDepAmountInput(
                        Math.round((activeDepDmgVenture.capital * (Number(depRateInput) || 0)) / 100)
                      )
                    }
                    className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Use 1-Yr Amount ({formatUGX(Math.round((activeDepDmgVenture.capital * (Number(depRateInput) || 0)) / 100))})
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <FormattedNumberInput
                    allowDecimals
                    min={0}
                    max={100}
                    value={depRateInput}
                    onValueChange={(num) => setDepRateInput(Math.max(0, num))}
                    className="w-24 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                  />
                  {[0, 2.5, 5, 10].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setDepRateInput(rate)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        depRateInput === rate
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {depDmgMode === 'add' ? 'Add Wear / Depreciation (UGX)' : 'Total Depreciation (UGX)'}
                  </label>
                  <FormattedNumberInput
                    min={0}
                    value={depAmountInput}
                    onValueChange={(num) => setDepAmountInput(Math.max(0, num))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {depDmgMode === 'add' ? 'Add Damages / Repairs (UGX)' : 'Total Damages (UGX)'}
                  </label>
                  <FormattedNumberInput
                    min={0}
                    value={dmgAmountInput}
                    onValueChange={(num) => setDmgAmountInput(Math.max(0, num))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reason / Inspection Note
                </label>
                <input
                  type="text"
                  value={depDmgNotesInput}
                  onChange={(e) => setDepDmgNotesInput(e.target.value)}
                  placeholder="e.g. Fence storm repair or yearly equipment wear"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-rose-500/5 border border-rose-500/20 grid grid-cols-3 gap-2">
                <div>
                  <span className="text-[11px] text-slate-500 block">Updated Value</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatUGX(depDmgPreview.nextNetBookValue)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Updated Net Profit</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatUGX(depDmgPreview.nextNetProfit)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Per Member</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {formatUGX(depDmgPreview.nextMemberShare)}
                  </span>
                </div>
              </div>

              {depDmgError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-medium">
                  {depDmgError}
                </div>
              )}

              <div className="flex justify-end space-x-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowDepDmgModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDepDmg}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition whitespace-nowrap shrink-0"
                >
                  {submittingDepDmg ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
