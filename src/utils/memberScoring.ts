import type {
  Contribution,
  Loan,
  Meeting,
  Member,
  MemberAttendanceSummary,
  MemberEngagementMetrics,
  MemberTierLevel,
  MemberTierScoreResult,
  MonthlySavingsMandate,
} from '../types.ts';
import { getLoanTotals } from './loanSchedule.ts';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Computes automated Member Standing Tier Score (Bronze, Silver, Gold, Platinum)
 * from lifetime savings + verified contributions and loan repayment track record.
 */
export function computeMemberTierScore(
  member: Member,
  contributions: Contribution[],
  loans: Loan[]
): MemberTierScoreResult {
  const memberContribs = contributions.filter((c) => c.memberId === member.id && c.status !== 'Pending');
  const recordedContribTotal = memberContribs.reduce(
    (sum, c) => sum + (c.shareAmount || 0) + (c.insuranceAmount || 0),
    0
  );
  const lifetimeSavings = Math.max(member.sharesTotal || 0, recordedContribTotal);

  const memberLoans = loans.filter(
    (l) =>
      (l.borrowerId === member.id || l.borrowerName.toLowerCase() === member.name.toLowerCase()) &&
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Waived'
  );
  const completedLoansCount = memberLoans.filter((l) => l.workflowStage === 'Completed').length;
  const penaltiesCount =
    memberLoans.filter((l) => l.defaultPenaltyApplied || (l.penaltyAmountAccrued || 0) > 0).length +
    memberContribs.filter((c) => c.status === 'Late' || (c.penaltyAmount || 0) > 0).length;

  const avgRepayProgress =
    memberLoans.length > 0
      ? memberLoans.reduce((sum, l) => {
          const totals = getLoanTotals(l);
          const ratio = totals.totalRepayableWithPenalties > 0 ? (l.totalRepaid || 0) / totals.totalRepayableWithPenalties : 1;
          return sum + Math.min(1, ratio);
        }, 0) / memberLoans.length
      : 1;

  // Fallback when confidential details are masked for regular member peers
  if (member.isConfidentialMasked && member.standingTier) {
    return {
      tier: member.standingTier,
      score: member.standingScore ?? 65,
      lifetimeSavings,
      completedLoansCount,
      penaltiesOrDefaultsCount: penaltiesCount,
      summaryLabel: `${member.standingTier} Member Standing`,
    };
  }

  // Savings component (up to 65 pts, scaled at 5M UGX reference)
  const savingsPoints = Math.min(65, Math.round((lifetimeSavings / 5000000) * 65));
  // Repayment history component (up to 35 pts)
  const baseRepayment = Math.round(avgRepayProgress * 25) + Math.min(10, completedLoansCount * 5);
  const penaltyDeduction = Math.min(25, penaltiesCount * 6);
  const rawScore = Math.max(0, Math.min(100, savingsPoints + baseRepayment - penaltyDeduction));

  let tier: MemberTierLevel = 'Bronze';
  if (rawScore >= 80 && lifetimeSavings >= 3000000 && penaltiesCount === 0) {
    tier = 'Platinum';
  } else if (rawScore >= 60 && lifetimeSavings >= 1500000) {
    tier = 'Gold';
  } else if (rawScore >= 35 || lifetimeSavings >= 500000) {
    tier = 'Silver';
  }

  return {
    tier,
    score: rawScore,
    lifetimeSavings,
    completedLoansCount,
    penaltiesOrDefaultsCount: penaltiesCount,
    summaryLabel: `${tier} (${rawScore}/100)`,
  };
}

/**
 * Computes member attendance percentage from explicit check-in lists on logged meetings.
 */
export function computeMemberAttendanceScore(memberId: string, meetings: Meeting[]): MemberAttendanceSummary {
  const trackedMeetings = meetings.filter((m) => Array.isArray(m.attendeeMemberIds));
  if (trackedMeetings.length === 0) {
    return {
      memberId,
      attendedCount: 0,
      totalMeetings: meetings.length,
      attendanceScore: 0,
    };
  }
  const attendedCount = trackedMeetings.filter((m) => m.attendeeMemberIds!.includes(memberId)).length;
  const attendanceScore = Math.round((attendedCount / trackedMeetings.length) * 100);
  return {
    memberId,
    attendedCount,
    totalMeetings: trackedMeetings.length,
    attendanceScore,
  };
}

/**
 * Computes unified Member Activity & Engagement scores across Attendance, Contribution Consistency,
 * and Loan Repayment Timeliness for the Member Performance dashboard.
 */
export function computeMemberActivityMetrics(
  members: Member[],
  contributions: Contribution[],
  loans: Loan[],
  meetings: Meeting[],
  savingsMandates: MonthlySavingsMandate[] = []
): MemberEngagementMetrics[] {
  const recentMonthsCount = Math.max(1, new Set(contributions.map((c) => c.date.slice(0, 7))).size);

  return members
    .filter((m) => m.role !== 'System Admin')
    .map((m) => {
      const tierScore = computeMemberTierScore(m, contributions, loans);
      const attendance = computeMemberAttendanceScore(m.id, meetings);

      const memberContribs = contributions.filter((c) => c.memberId === m.id);
      const distinctContribMonths = new Set(memberContribs.map((c) => c.date.slice(0, 7))).size;
      const lateContribs = memberContribs.filter((c) => c.status === 'Late' || (c.penaltyAmount || 0) > 0).length;
      const mandate = savingsMandates.find((sm) => sm.memberId === m.id);
      const mandateMissedPenalty = mandate ? Math.min(35, mandate.consecutiveMissedMonths * 15) : 0;

      const rawConsistency =
        memberContribs.length === 0
          ? m.sharesTotal > 0
            ? 65
            : 25
          : Math.min(100, Math.round((distinctContribMonths / recentMonthsCount) * 85) + 15);
      const contributionConsistency = Math.max(0, Math.min(100, rawConsistency - lateContribs * 10 - mandateMissedPenalty));

      const memberLoans = loans.filter(
        (l) =>
          (l.borrowerId === m.id || l.borrowerName.toLowerCase() === m.name.toLowerCase()) &&
          l.workflowStage !== 'Rejected' &&
          l.workflowStage !== 'Waived'
      );
      let loanTimeliness = 100;
      if (memberLoans.length > 0) {
        const loanAvg =
          memberLoans.reduce((sum, l) => {
            const totals = getLoanTotals(l);
            const ratio = totals.totalRepayableWithPenalties > 0 ? Math.min(1, (l.totalRepaid || 0) / totals.totalRepayableWithPenalties) : 1;
            const penaltyHit = l.defaultPenaltyApplied || (l.penaltyAmountAccrued || 0) > 0 ? 22 : 0;
            return sum + Math.max(20, Math.round(ratio * 100) - penaltyHit);
          }, 0) / memberLoans.length;
        loanTimeliness = Math.round(loanAvg);
      }

      const overallEngagementScore = Math.round(
        attendance.attendanceScore * 0.35 + contributionConsistency * 0.35 + loanTimeliness * 0.3
      );

      const leadershipCandidate =
        m.status === 'Active' &&
        overallEngagementScore >= 75 &&
        attendance.attendanceScore >= 65 &&
        tierScore.penaltiesOrDefaultsCount === 0;

      return {
        memberId: m.id,
        memberName: m.name,
        role: m.role,
        tier: m.tier,
        tierScore,
        attendanceScore: attendance.attendanceScore,
        attendedMeetings: attendance.attendedCount,
        totalMeetings: attendance.totalMeetings,
        contributionConsistency,
        loanTimeliness,
        overallEngagementScore,
        leadershipCandidate,
      };
    })
    .sort((a, b) => b.overallEngagementScore - a.overallEngagementScore);
}

export interface LoanRepaymentVsTargetPoint {
  month: string;
  projectedTarget: number;
  actualRepaid: number;
  recoveryRatePct: number;
}

/**
 * Generates a 12-month Loan Repayment vs Projection Target comparison series from actual loan records.
 */
export function computeMonthlyLoanRepaymentVsTarget(loans: Loan[]): LoanRepaymentVsTargetPoint[] {
  const now = new Date();
  const buckets: { key: string; label: string }[] = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
      label: `${MONTH_LABELS[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`,
    });
  }

  const eligibleLoans = loans.filter(
    (l) => l.workflowStage !== 'Rejected' && l.workflowStage !== 'Waived'
  );

  return buckets.map((b) => {
    let projectedTarget = 0;
    let actualRepaid = 0;

    for (const loan of eligibleLoans) {
      const startKey = (loan.applicationDate || '').slice(0, 7);
      if (!startKey || startKey > b.key) continue;

      const [sy, sm] = startKey.split('-').map(Number);
      const [by, bm] = b.key.split('-').map(Number);
      const monthOffset = (by - sy) * 12 + (bm - sm);
      const duration = Math.max(1, loan.repaymentPeriodMonths || 1);

      if (monthOffset >= 0 && monthOffset < duration) {
        const totals = getLoanTotals(loan);
        const monthlyInstallment = totals.totalRepayableWithPenalties / duration;
        projectedTarget += monthlyInstallment;

        // Allocate recorded cumulative repayments across active installments chronologically
        const paidSoFarBeforeThisMonth = monthOffset * monthlyInstallment;
        const paidIntoThisMonth = Math.max(
          0,
          Math.min(monthlyInstallment, (loan.totalRepaid || 0) - paidSoFarBeforeThisMonth)
        );
        actualRepaid += paidIntoThisMonth;
      }
    }

    const roundedTarget = Math.round(projectedTarget);
    const roundedActual = Math.round(actualRepaid);
    const recoveryRatePct =
      roundedTarget > 0 ? Math.min(100, Math.round((roundedActual / roundedTarget) * 100)) : 0;

    return {
      month: b.label,
      projectedTarget: roundedTarget,
      actualRepaid: roundedActual,
      recoveryRatePct,
    };
  });
}

export interface LoanPortfolioGrowthPoint {
  month: string;
  monthKey: string;
  cumulativeApprovedPrincipal: number;
  cumulativeTotalPipelinePrincipal: number;
  activeOutstandingBalance: number;
  monthlyNewOriginations: number;
  cumulativeApprovedCount: number;
  cumulativePipelineCount: number;
  momGrowthPct: number;
}

/**
 * Computes a dynamic 12-month Loan Portfolio Growth series from live SACCO loan records,
 * tracking cumulative approved principal, total pipeline (incl. pending), and net outstanding balance.
 */
export function computeMonthlyLoanPortfolioGrowth(loans: Loan[]): LoanPortfolioGrowthPoint[] {
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const buckets: { key: string; label: string }[] = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
      label: `${MONTH_LABELS[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`,
    });
  }

  const eligibleLoans = loans.filter(
    (l) => l.workflowStage !== 'Rejected' && l.workflowStage !== 'Waived'
  );

  const isApprovedLoan = (l: Loan) =>
    Boolean(
      l.chairpersonApproved ||
        l.workflowStage === 'Processing_Form_Issued' ||
        l.workflowStage === 'Completed'
    );

  let prevApprovedTotal = 0;

  return buckets.map((b, idx) => {
    const [by, bm] = b.key.split('-').map(Number);
    let cumulativeApprovedPrincipal = 0;
    let cumulativeTotalPipelinePrincipal = 0;
    let activeOutstandingBalance = 0;
    let monthlyNewOriginations = 0;
    let cumulativeApprovedCount = 0;
    let cumulativePipelineCount = 0;

    for (const loan of eligibleLoans) {
      const rawDate = (loan.applicationDate || '').slice(0, 7);
      const startKey = /^\d{4}-\d{2}$/.test(rawDate) ? rawDate : currentMonthKey;
      const effectiveKey = startKey > currentMonthKey ? currentMonthKey : startKey;

      if (effectiveKey > b.key) continue;

      const principal = Number(loan.amountRequested) || 0;
      cumulativeTotalPipelinePrincipal += principal;
      cumulativePipelineCount += 1;

      if (effectiveKey === b.key) {
        monthlyNewOriginations += principal;
      }

      if (isApprovedLoan(loan)) {
        cumulativeApprovedPrincipal += principal;
        cumulativeApprovedCount += 1;

        const [sy, sm] = effectiveKey.split('-').map(Number);
        const monthsElapsed = Math.max(1, (by - sy) * 12 + (bm - sm) + 1);
        const duration = Math.max(1, loan.repaymentPeriodMonths || 1);
        const totals = getLoanTotals(loan);
        const totalObligation = totals.totalRepayableWithPenalties;
        const paidTotal = Number(loan.totalRepaid) || 0;

        const paidByThisMonth =
          b.key === currentMonthKey
            ? paidTotal
            : Math.min(paidTotal, (totalObligation / duration) * monthsElapsed);

        const outstanding =
          b.key === currentMonthKey && loan.workflowStage === 'Completed'
            ? 0
            : Math.max(0, totalObligation - paidByThisMonth);
        activeOutstandingBalance += outstanding;
      }
    }

    const roundedApproved = Math.round(cumulativeApprovedPrincipal);
    const roundedPipeline = Math.round(cumulativeTotalPipelinePrincipal);
    const roundedOutstanding = Math.round(activeOutstandingBalance);
    const roundedNew = Math.round(monthlyNewOriginations);

    let momGrowthPct = 0;
    if (idx > 0 && prevApprovedTotal > 0) {
      momGrowthPct =
        Math.round(((roundedApproved - prevApprovedTotal) / prevApprovedTotal) * 1000) / 10;
    } else if (idx > 0 && prevApprovedTotal === 0 && roundedApproved > 0) {
      momGrowthPct = 100;
    }
    prevApprovedTotal = roundedApproved;

    return {
      month: b.label,
      monthKey: b.key,
      cumulativeApprovedPrincipal: roundedApproved,
      cumulativeTotalPipelinePrincipal: roundedPipeline,
      activeOutstandingBalance: roundedOutstanding,
      monthlyNewOriginations: roundedNew,
      cumulativeApprovedCount,
      cumulativePipelineCount,
      momGrowthPct,
    };
  });
}

export interface LoanDisbursementVsRepaymentPoint {
  month: string;
  monthKey: string;
  disbursedAmount: number;
  repaidAmount: number;
  netCashFlow: number;
  cumulativeDisbursed: number;
  cumulativeRepaid: number;
  disbursedCount: number;
  repaymentCount: number;
}

/**
 * Computes monthly loan disbursements vs actual borrower repayments over the past N months (default 12).
 * Uses exact repayment log dates when present and chronologically attributes any unlogged legacy totalRepaid.
 */
export function computeMonthlyLoanDisbursementVsRepayment(
  loans: Loan[],
  monthsCount = 12
): LoanDisbursementVsRepaymentPoint[] {
  const safeMonths = Math.max(3, Math.min(24, Math.round(monthsCount || 12)));
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const buckets: { key: string; label: string }[] = [];
  for (let i = safeMonths - 1; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
      label: `${MONTH_LABELS[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`,
    });
  }

  const bucketMap = new Map<
    string,
    { disbursedAmount: number; repaidAmount: number; disbursedCount: number; repaymentCount: number }
  >();
  for (const b of buckets) {
    bucketMap.set(b.key, { disbursedAmount: 0, repaidAmount: 0, disbursedCount: 0, repaymentCount: 0 });
  }

  const eligibleLoans = loans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Declined' &&
      l.workflowStage !== 'Voided' &&
      l.workflowStage !== 'Waived'
  );

  for (const loan of eligibleLoans) {
    const isDisbursed = Boolean(
      loan.chairpersonApproved ||
        loan.workflowStage === 'Processing_Form_Issued' ||
        loan.workflowStage === 'Completed'
    );

    const rawDisbDate =
      loan.decisionDate && /^\d{4}-\d{2}/.test(loan.decisionDate)
        ? loan.decisionDate.slice(0, 7)
        : (loan.applicationDate || '').slice(0, 7);
    const disbKey = /^\d{4}-\d{2}$/.test(rawDisbDate)
      ? rawDisbDate > currentMonthKey
        ? currentMonthKey
        : rawDisbDate
      : currentMonthKey;

    if (isDisbursed) {
      const entry = bucketMap.get(disbKey);
      if (entry) {
        entry.disbursedAmount += Number(loan.amountRequested) || 0;
        entry.disbursedCount += 1;
      }
    }

    let loggedRepaidSum = 0;
    if (Array.isArray(loan.repayments) && loan.repayments.length > 0) {
      for (const rep of loan.repayments) {
        const amt = Number(rep.amount) || 0;
        if (amt <= 0) continue;
        loggedRepaidSum += amt;
        const repKey = (rep.date || '').slice(0, 7);
        const entry = bucketMap.get(repKey);
        if (entry) {
          entry.repaidAmount += amt;
          entry.repaymentCount += 1;
        }
      }
    }

    const unloggedRepaid = Math.max(0, (Number(loan.totalRepaid) || 0) - loggedRepaidSum);
    if (unloggedRepaid > 0) {
      const rawStart = (loan.applicationDate || '').slice(0, 7);
      const startKey = /^\d{4}-\d{2}$/.test(rawStart)
        ? rawStart > currentMonthKey
          ? currentMonthKey
          : rawStart
        : currentMonthKey;
      const [sy, sm] = startKey.split('-').map(Number);
      const duration = Math.max(1, loan.repaymentPeriodMonths || 1);
      const totals = getLoanTotals(loan);
      const monthlyInstallment = Math.max(
        1,
        totals.totalRepayableWithPenalties / duration
      );

      let remainingUnlogged = unloggedRepaid;
      for (const b of buckets) {
        if (remainingUnlogged <= 0) break;
        if (b.key < startKey || b.key > currentMonthKey) continue;
        const [by, bm] = b.key.split('-').map(Number);
        const offset = (by - sy) * 12 + (bm - sm);
        if (offset >= 0 && offset < duration) {
          const slice = Math.min(remainingUnlogged, monthlyInstallment);
          const entry = bucketMap.get(b.key);
          if (entry && slice > 0) {
            entry.repaidAmount += slice;
            entry.repaymentCount += 1;
            remainingUnlogged -= slice;
          }
        }
      }
      if (remainingUnlogged > 0) {
        const fallbackEntry = bucketMap.get(disbKey) || bucketMap.get(currentMonthKey);
        if (fallbackEntry) {
          fallbackEntry.repaidAmount += remainingUnlogged;
          fallbackEntry.repaymentCount += 1;
        }
      }
    }
  }

  let runningDisbursed = 0;
  let runningRepaid = 0;

  return buckets.map((b) => {
    const raw = bucketMap.get(b.key)!;
    const disbursedAmount = Math.round(raw.disbursedAmount);
    const repaidAmount = Math.round(raw.repaidAmount);
    runningDisbursed += disbursedAmount;
    runningRepaid += repaidAmount;
    return {
      month: b.label,
      monthKey: b.key,
      disbursedAmount,
      repaidAmount,
      netCashFlow: repaidAmount - disbursedAmount,
      cumulativeDisbursed: runningDisbursed,
      cumulativeRepaid: runningRepaid,
      disbursedCount: raw.disbursedCount,
      repaymentCount: raw.repaymentCount,
    };
  });
}
