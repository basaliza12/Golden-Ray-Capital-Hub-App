import type { Contribution, MonthlySavingsMandate } from '../types.ts';

export function listCompletedMonthsRange(startMonth: string, endMonthInclusive: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(startMonth) || !/^\d{4}-\d{2}$/.test(endMonthInclusive)) {
    return [];
  }
  if (startMonth > endMonthInclusive) return [];
  const [startY, startM] = startMonth.split('-').map(Number);
  const [endY, endM] = endMonthInclusive.split('-').map(Number);
  const result: string[] = [];

  let curY = startY;
  let curM = startM;
  let guard = 0;
  while ((curY < endY || (curY === endY && curM <= endM)) && guard < 120) {
    result.push(`${curY}-${String(curM).padStart(2, '0')}`);
    curM += 1;
    if (curM > 12) {
      curM = 1;
      curY += 1;
    }
    guard += 1;
  }
  return result;
}

export function getPreviousMonthKey(referenceDate = new Date()): string {
  const d = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentMonthKey(referenceDate = new Date()): string {
  return `${referenceDate.getUTCFullYear()}-${String(referenceDate.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface SavingsMandateEvaluation {
  consecutiveMissedMonths: number;
  missedMonthKeys: string[];
  lastEvaluatedMonth: string;
  lastMetMonth?: string;
  currentMonthContributed: number;
  currentMonthProgressPct: number;
}

export function evaluateMandateProgress(
  mandate: MonthlySavingsMandate,
  allContributions: Contribution[],
  referenceDate = new Date()
): SavingsMandateEvaluation {
  const memberContribs = allContributions.filter((c) => c.memberId === mandate.memberId);
  const currentMonthKey = getCurrentMonthKey(referenceDate);
  const lastCompletedMonthKey = getPreviousMonthKey(referenceDate);

  const monthTotals = new Map<string, number>();
  for (const c of memberContribs) {
    const mKey = (c.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(mKey)) {
      monthTotals.set(mKey, (monthTotals.get(mKey) || 0) + (c.shareAmount || 0));
    }
  }

  const completedMonths = listCompletedMonthsRange(mandate.startMonth, lastCompletedMonthKey);
  const allMissedMonths: string[] = [];
  let lastMetMonth: string | undefined = undefined;

  for (const mKey of completedMonths) {
    const contributed = monthTotals.get(mKey) || 0;
    if (contributed >= mandate.monthlyTargetAmount) {
      lastMetMonth = mKey;
    } else {
      allMissedMonths.push(mKey);
    }
  }

  // Trailing consecutive missed completed months ending at lastCompletedMonthKey
  let consecutiveMissedMonths = 0;
  const trailingMissedKeys: string[] = [];
  for (let i = completedMonths.length - 1; i >= 0; i--) {
    const mKey = completedMonths[i];
    const contributed = monthTotals.get(mKey) || 0;
    if (contributed >= mandate.monthlyTargetAmount) {
      break;
    }
    consecutiveMissedMonths += 1;
    trailingMissedKeys.unshift(mKey);
  }

  const currentMonthContributed = monthTotals.get(currentMonthKey) || 0;
  const currentMonthProgressPct =
    mandate.monthlyTargetAmount > 0
      ? Math.min(100, Math.round((currentMonthContributed / mandate.monthlyTargetAmount) * 100))
      : 0;

  return {
    consecutiveMissedMonths,
    missedMonthKeys: trailingMissedKeys.length > 0 ? trailingMissedKeys : allMissedMonths.slice(-2),
    lastEvaluatedMonth: lastCompletedMonthKey,
    lastMetMonth,
    currentMonthContributed,
    currentMonthProgressPct,
  };
}
