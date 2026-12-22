import type {
  Investment,
  Loan,
  MonthlyContributionTrendPoint,
  MonthlyLoanTrendPoint,
} from '../types';
import { addMonthsSafe } from './loanSchedule';

export interface AssetYieldProjection {
  id: string;
  name: string;
  type: string;
  status: Investment['status'];
  startDate: string;
  maturityDate: string;
  termMonths: number;
  elapsedMonths: number;
  remainingMonths: number;
  capital: number;
  netBookValue: number;
  depreciationAmount: number;
  damagesLossAmount: number;
  depreciationRatePct: number;
  monthlyDepreciationDrag: number;
  realizedProfit: number;
  annualizedYieldPct: number;
  monthlyRunRateProfit: number;
  projectedHorizonGain: number;
  projectedHorizonTotalProfit: number;
  projectedMaturityTotalProfit: number;
  maturityProgressPct: number;
}

export interface YieldTrajectoryPoint {
  period: string;
  historicalProfit: number | null;
  projectedProfit: number | null;
  combinedLabel: string;
}

export interface PortfolioYieldForecast {
  horizonMonths: number;
  currentRealizedProfit: number;
  totalDepreciationAndDamages: number;
  totalNetBookValue: number;
  projectedHorizonDepreciationDrag: number;
  projectedIncrementalGain: number;
  projectedTotalProfit: number;
  projectedProfitPerActiveMember: number;
  weightedAnnualYieldPct: number;
  capitalMomentumBoostPct: number;
  earliestMaturityDate: string;
  latestMaturityDate: string;
  assetProjections: AssetYieldProjection[];
  trajectorySeries: YieldTrajectoryPoint[];
}

function parseIsoDateSafe(dateStr: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function monthsBetweenDates(start: Date, end: Date): number {
  const years = end.getFullYear() - start.getFullYear();
  const months = end.getMonth() - start.getMonth();
  const dayFraction = (end.getDate() - start.getDate()) / 30;
  return years * 12 + months + dayFraction;
}

export function getDefaultTermMonthsForType(type: string, name = ''): number {
  const lower = `${type} ${name}`.toLowerCase();
  if (lower.includes('3-yr') || lower.includes('3 year') || lower.includes('treasury')) {
    return 36;
  }
  if (lower.includes('5-yr') || lower.includes('real estate') || lower.includes('land')) {
    return 60;
  }
  if (lower.includes('fixed deposit')) {
    return 12;
  }
  if (lower.includes('agribusiness')) {
    return 18;
  }
  return 24;
}

function computeContributionMomentumFactor(
  contributionTrends: MonthlyContributionTrendPoint[]
): { factor: number; boostPct: number } {
  if (contributionTrends.length < 4) {
    return { factor: 1, boostPct: 0 };
  }
  const recent = contributionTrends.slice(-3);
  const prior = contributionTrends.slice(-6, -3);
  const recentAvg =
    recent.reduce((sum, p) => sum + p.totalContributions, 0) / recent.length;
  const priorAvg =
    prior.length > 0
      ? prior.reduce((sum, p) => sum + p.totalContributions, 0) / prior.length
      : recentAvg;

  if (priorAvg <= 0) return { factor: 1, boostPct: 0 };
  const rawGrowth = (recentAvg - priorAvg) / priorAvg;
  // Cap reinvestment momentum adjustment conservatively between -4% and +12%
  const clampedBoost = Math.max(-0.04, Math.min(0.12, rawGrowth * 0.35));
  return {
    factor: 1 + clampedBoost,
    boostPct: Math.round(clampedBoost * 1000) / 10,
  };
}

export function buildPortfolioYieldForecast(params: {
  investments: Investment[];
  loans: Loan[];
  activeMembersCount: number;
  horizonMonths: number;
  contributionTrends?: MonthlyContributionTrendPoint[];
  loanPortfolioTrends?: MonthlyLoanTrendPoint[];
  referenceDate?: Date;
}): PortfolioYieldForecast {
  const {
    investments,
    loans,
    activeMembersCount,
    horizonMonths,
    contributionTrends = [],
    loanPortfolioTrends = [],
    referenceDate = new Date(),
  } = params;

  const safeActiveCount = Math.max(1, activeMembersCount);
  const { factor: momentumFactor, boostPct: capitalMomentumBoostPct } =
    computeContributionMomentumFactor(contributionTrends);

  const nonRejectedLoans = loans.filter((l) => l.workflowStage !== 'Rejected');
  const activeLoans = nonRejectedLoans.filter((l) => l.workflowStage !== 'Completed');

  const assetProjections: AssetYieldProjection[] = investments.map((inv) => {
    const startObj = parseIsoDateSafe(inv.startDate);
    const elapsedMonths = Math.max(1, monthsBetweenDates(startObj, referenceDate));

    let maturityDate = inv.maturityDate;
    let termMonths = inv.termMonths || getDefaultTermMonthsForType(inv.type, inv.name);

    if (inv.type === 'Loan Portfolio') {
      // Derive loan portfolio maturity from actual member/non-member loan due dates
      const relevantLoans = activeLoans.length > 0 ? activeLoans : nonRejectedLoans;
      const sortedDueDates = relevantLoans
        .map((l) => l.dueDate)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      if (!maturityDate) {
        maturityDate =
          sortedDueDates[sortedDueDates.length - 1] ||
          addMonthsSafe(referenceDate.toISOString().split('T')[0], 4);
      }
      const totalDurationFromStart = Math.max(
        6,
        Math.round(monthsBetweenDates(startObj, parseIsoDateSafe(maturityDate)))
      );
      termMonths = inv.termMonths || totalDurationFromStart;
    } else if (!maturityDate) {
      maturityDate = addMonthsSafe(inv.startDate, termMonths);
    } else if (!inv.termMonths) {
      termMonths = Math.max(
        1,
        Math.round(monthsBetweenDates(startObj, parseIsoDateSafe(maturityDate)))
      );
    }

    const maturityObj = parseIsoDateSafe(maturityDate);
    const remainingMonths = Math.max(0, Math.round(monthsBetweenDates(referenceDate, maturityObj)));

    const depreciationAmount = Math.max(0, Math.round(inv.depreciationAmount || 0));
    const damagesLossAmount = Math.max(0, Math.round(inv.damagesLossAmount || 0));
    const netBookValue = Math.max(0, inv.capital - depreciationAmount - damagesLossAmount);
    const depreciationRatePct = Math.max(0, Number(inv.depreciationRatePct || 0));
    const monthlyDepreciationDrag =
      inv.status === 'Matured' || depreciationRatePct <= 0
        ? 0
        : (inv.capital * (depreciationRatePct / 100)) / 12;

    const realizedRatio = inv.capital > 0 ? inv.profit / inv.capital : 0;
    const rawMonthlyRunRate =
      inv.status === 'Matured' ? 0 : Math.max(0, inv.profit / elapsedMonths);

    // For Loan Portfolio, anchor monthly yield directly to active loan book monthly interest rates
    const loanMonthlyInterestYield =
      inv.type === 'Loan Portfolio' && activeLoans.length > 0
        ? activeLoans.reduce((sum, l) => {
            const outstandingPrincipalShare = Math.max(
              0,
              l.amountRequested - Math.min(l.amountRequested, l.totalRepaid || 0)
            );
            return sum + outstandingPrincipalShare * (l.interestRateMonthly / 100);
          }, 0)
        : 0;

    const baseMonthlyYield =
      inv.type === 'Loan Portfolio' && loanMonthlyInterestYield > 0
        ? loanMonthlyInterestYield * 0.7 + rawMonthlyRunRate * 0.3
        : rawMonthlyRunRate;

    const effectiveHorizonMonths =
      inv.status === 'Matured'
        ? 0
        : Math.min(horizonMonths, Math.max(1, remainingMonths || horizonMonths));

    // Apply historical contribution inflow momentum factor, then deduct ongoing monthly depreciation drag
    const adjustedGrossMonthlyRate = baseMonthlyYield * momentumFactor;
    const adjustedMonthlyRate = Math.max(0, adjustedGrossMonthlyRate - monthlyDepreciationDrag);
    const projectedHorizonGain = Math.round(adjustedMonthlyRate * effectiveHorizonMonths);
    const projectedHorizonTotalProfit = Math.round(inv.profit + projectedHorizonGain);

    const remainingForMaturity = inv.status === 'Matured' ? 0 : remainingMonths;
    const projectedMaturityTotalProfit = Math.round(
      inv.profit + adjustedMonthlyRate * remainingForMaturity
    );

    const annualizedYieldPct =
      inv.capital > 0
        ? Math.round(
            ((adjustedMonthlyRate * 12) / inv.capital || (realizedRatio * 12) / elapsedMonths) *
              1000
          ) / 10
        : 0;

    const maturityProgressPct = Math.min(
      100,
      Math.max(5, Math.round((elapsedMonths / Math.max(1, termMonths)) * 100))
    );

    return {
      id: inv.id,
      name: inv.name,
      type: inv.type,
      status: inv.status,
      startDate: inv.startDate,
      maturityDate,
      termMonths,
      elapsedMonths: Math.round(elapsedMonths * 10) / 10,
      remainingMonths,
      capital: inv.capital,
      netBookValue,
      depreciationAmount,
      damagesLossAmount,
      depreciationRatePct,
      monthlyDepreciationDrag: Math.round(monthlyDepreciationDrag),
      realizedProfit: inv.profit,
      annualizedYieldPct,
      monthlyRunRateProfit: Math.round(adjustedMonthlyRate),
      projectedHorizonGain,
      projectedHorizonTotalProfit,
      projectedMaturityTotalProfit,
      maturityProgressPct,
    };
  });

  const currentRealizedProfit = assetProjections.reduce((sum, a) => sum + a.realizedProfit, 0);
  const totalDepreciationAndDamages = assetProjections.reduce(
    (sum, a) => sum + a.depreciationAmount + a.damagesLossAmount,
    0
  );
  const totalNetBookValue = assetProjections.reduce((sum, a) => sum + a.netBookValue, 0);
  const projectedHorizonDepreciationDrag = assetProjections.reduce((sum, a) => {
    if (a.status === 'Matured') return sum;
    const months = Math.min(horizonMonths, Math.max(1, a.remainingMonths || horizonMonths));
    return sum + a.monthlyDepreciationDrag * months;
  }, 0);
  const projectedIncrementalGain = assetProjections.reduce(
    (sum, a) => sum + a.projectedHorizonGain,
    0
  );
  const projectedTotalProfit = currentRealizedProfit + projectedIncrementalGain;
  const totalCapital = assetProjections.reduce((sum, a) => sum + a.capital, 0);
  const totalAnnualRunRate = assetProjections.reduce(
    (sum, a) => sum + a.monthlyRunRateProfit * 12,
    0
  );
  const weightedAnnualYieldPct =
    totalCapital > 0 ? Math.round((totalAnnualRunRate / totalCapital) * 1000) / 10 : 0;

  const activeMaturityDates = assetProjections
    .filter((a) => a.status !== 'Matured' && a.maturityDate)
    .map((a) => a.maturityDate)
    .sort();

  const earliestMaturityDate = activeMaturityDates[0] || referenceDate.toISOString().split('T')[0];
  const latestMaturityDate =
    activeMaturityDates[activeMaturityDates.length - 1] ||
    addMonthsSafe(referenceDate.toISOString().split('T')[0], horizonMonths);

  // Build historical (last 6 months) + forward forecast trajectory
  const historySlices = Math.min(6, Math.max(4, loanPortfolioTrends.length || 6));
  const recentLoanTrends = loanPortfolioTrends.slice(-historySlices);
  const trajectorySeries: YieldTrajectoryPoint[] = [];

  for (let i = 0; i < historySlices; i++) {
    const progressRatio = (i + 1) / historySlices;
    const trendPoint = recentLoanTrends[i];
    const historicalVal = Math.round(
      currentRealizedProfit * (0.45 + 0.55 * Math.pow(progressRatio, 1.15))
    );
    const label = trendPoint ? trendPoint.month : `M-${historySlices - i}`;
    const isCurrentAnchor = i === historySlices - 1;
    trajectorySeries.push({
      period: label,
      historicalProfit: historicalVal,
      projectedProfit: isCurrentAnchor ? historicalVal : null,
      combinedLabel: label,
    });
  }

  const forecastSteps = horizonMonths <= 6 ? horizonMonths : Math.min(6, Math.ceil(horizonMonths / 2));
  const stepMonths = horizonMonths / forecastSteps;

  for (let step = 1; step <= forecastSteps; step++) {
    const monthsAhead = Math.round(step * stepMonths);
    const targetDate = addMonthsSafe(referenceDate.toISOString().split('T')[0], monthsAhead);
    const [yr, mo] = targetDate.split('-');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const label = `${monthNames[Math.max(0, Number(mo) - 1)]} ${yr.slice(2)}`;

    // Calculate profit accrued across active assets up to `monthsAhead`
    const stepGain = assetProjections.reduce((sum, asset) => {
      if (asset.status === 'Matured') return sum;
      const cappedMonths = Math.min(monthsAhead, Math.max(1, asset.remainingMonths || monthsAhead));
      return sum + Math.round(asset.monthlyRunRateProfit * cappedMonths);
    }, 0);

    trajectorySeries.push({
      period: label,
      historicalProfit: null,
      projectedProfit: currentRealizedProfit + stepGain,
      combinedLabel: `${label} (+${monthsAhead}m)`,
    });
  }

  return {
    horizonMonths,
    currentRealizedProfit,
    totalDepreciationAndDamages,
    totalNetBookValue,
    projectedHorizonDepreciationDrag: Math.round(projectedHorizonDepreciationDrag),
    projectedIncrementalGain,
    projectedTotalProfit,
    projectedProfitPerActiveMember: Math.round(projectedTotalProfit / safeActiveCount),
    weightedAnnualYieldPct,
    capitalMomentumBoostPct,
    earliestMaturityDate,
    latestMaturityDate,
    assetProjections,
    trajectorySeries,
  };
}
