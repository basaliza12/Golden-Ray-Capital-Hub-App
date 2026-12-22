import type { Loan, RepaymentInstallment } from '../types.ts';

export function addMonthsSafe(isoDate: string, monthsToAdd: number): string {
  const parts = isoDate.split('-').map(Number);
  const year = parts[0] || 2026;
  const monthIndex = (parts[1] || 1) - 1;
  const day = parts[2] || 1;
  const targetMonth = monthIndex + monthsToAdd;
  const date = new Date(Date.UTC(year, targetMonth, 1));
  const lastDayOfTargetMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDayOfTargetMonth));
  return date.toISOString().split('T')[0];
}

export function subtractDaysIso(isoDate: string, days: number): string {
  const safeDays = Math.max(0, Math.round(days || 0));
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  date.setUTCDate(date.getUTCDate() - safeDays);
  return date.toISOString().split('T')[0];
}

export function computeReducingBalanceSchedule(
  principalAmount: number,
  monthlyRatePct: number,
  repaymentPeriodMonths: number,
  startIsoDate?: string,
  totalRepaidAmount = 0,
  referenceIsoDate?: string
): RepaymentInstallment[] {
  const months = Math.max(1, Math.round(repaymentPeriodMonths || 1));
  const principal = Math.max(0, Math.round(principalAmount || 0));
  const monthlyRateDecimal = Math.max(0, Number(monthlyRatePct || 0)) / 100;
  const basePrincipalPerMonth = Math.round((principal / months) * 100) / 100;
  const baseStartIso = startIsoDate || new Date().toISOString().split('T')[0];
  const todayIso = referenceIsoDate || new Date().toISOString().split('T')[0];

  let remainingPrincipal = principal;
  let remainingRepaidPool = Math.max(0, totalRepaidAmount || 0);
  let cumulativeInterest = 0;

  const rows: RepaymentInstallment[] = [];
  for (let i = 1; i <= months; i++) {
    const isLast = i === months;
    const openingPrincipal = Math.round(remainingPrincipal);
    const principalDue = isLast ? Math.round(remainingPrincipal) : Math.round(basePrincipalPerMonth);
    const monthlyInterest = Math.round(openingPrincipal * monthlyRateDecimal);
    cumulativeInterest += monthlyInterest;
    const totalInstallment = principalDue + monthlyInterest;
    remainingPrincipal = Math.max(0, remainingPrincipal - principalDue);

    const appliedToRow = Math.min(totalInstallment, remainingRepaidPool);
    remainingRepaidPool = Math.max(0, remainingRepaidPool - appliedToRow);

    const expectedDate = addMonthsSafe(baseStartIso, i);
    let status: RepaymentInstallment['status'] = 'Upcoming';
    if (appliedToRow >= totalInstallment - 1) {
      status = 'Paid';
    } else if (expectedDate < todayIso) {
      status = 'Overdue';
    } else if (appliedToRow > 0) {
      status = 'Partial';
    }

    rows.push({
      installmentNumber: i,
      expectedDate,
      openingPrincipal,
      principalDue,
      monthlyInterest,
      cumulativeInterest,
      totalInstallment,
      remainingBalance: Math.round(remainingPrincipal),
      amountPaidTowardInstallment: Math.round(appliedToRow),
      status,
    });
  }
  return rows;
}

/**
 * Optional Flat-Rate Interest schedule generator (used only when an AGM-approved loan product
 * explicitly selects flat interest; existing reducing-balance loans remain untouched).
 */
export function computeFlatInterestSchedule(
  principalAmount: number,
  monthlyRatePct: number,
  repaymentPeriodMonths: number,
  startIsoDate?: string,
  totalRepaidAmount = 0,
  referenceIsoDate?: string
): RepaymentInstallment[] {
  const months = Math.max(1, Math.round(repaymentPeriodMonths || 1));
  const principal = Math.max(0, Math.round(principalAmount || 0));
  const monthlyRateDecimal = Math.max(0, Number(monthlyRatePct || 0)) / 100;
  const fixedMonthlyInterest = Math.round(principal * monthlyRateDecimal);
  const basePrincipalPerMonth = Math.round((principal / months) * 100) / 100;
  const baseStartIso = startIsoDate || new Date().toISOString().split('T')[0];
  const todayIso = referenceIsoDate || new Date().toISOString().split('T')[0];

  let remainingPrincipal = principal;
  let remainingRepaidPool = Math.max(0, totalRepaidAmount || 0);
  let cumulativeInterest = 0;

  const rows: RepaymentInstallment[] = [];
  for (let i = 1; i <= months; i++) {
    const isLast = i === months;
    const openingPrincipal = Math.round(remainingPrincipal);
    const principalDue = isLast ? Math.round(remainingPrincipal) : Math.round(basePrincipalPerMonth);
    cumulativeInterest += fixedMonthlyInterest;
    const totalInstallment = principalDue + fixedMonthlyInterest;
    remainingPrincipal = Math.max(0, remainingPrincipal - principalDue);

    const appliedToRow = Math.min(totalInstallment, remainingRepaidPool);
    remainingRepaidPool = Math.max(0, remainingRepaidPool - appliedToRow);

    const expectedDate = addMonthsSafe(baseStartIso, i);
    let status: RepaymentInstallment['status'] = 'Upcoming';
    if (appliedToRow >= totalInstallment - 1) {
      status = 'Paid';
    } else if (expectedDate < todayIso) {
      status = 'Overdue';
    } else if (appliedToRow > 0) {
      status = 'Partial';
    }

    rows.push({
      installmentNumber: i,
      expectedDate,
      openingPrincipal,
      principalDue,
      monthlyInterest: fixedMonthlyInterest,
      cumulativeInterest,
      totalInstallment,
      remainingBalance: Math.round(remainingPrincipal),
      amountPaidTowardInstallment: Math.round(appliedToRow),
      status,
    });
  }
  return rows;
}

export function buildLoanRepaymentSchedule(
  loan: Loan,
  referenceIsoDate?: string
): RepaymentInstallment[] {
  // The loan starts running on the date of final approval and funds disbursement
  const startIsoDate =
    loan.disbursementDate ||
    loan.decisionDate ||
    loan.chairpersonApprovedDate ||
    loan.applicationDate;
  return computeReducingBalanceSchedule(
    loan.amountRequested || 0,
    loan.interestRateMonthly || 0,
    loan.repaymentPeriodMonths || 1,
    startIsoDate,
    loan.totalRepaid || 0,
    referenceIsoDate
  );
}

export function getLoanTotals(loan: Loan) {
  const principal = Math.max(0, loan.amountRequested || 0);
  const schedule = buildLoanRepaymentSchedule(loan);
  const totalInterest = schedule.reduce((sum, row) => sum + row.monthlyInterest, 0);
  const penaltiesAccrued = Math.max(0, loan.penaltyAmountAccrued || 0);
  const totalRepayableWithPenalties = principal + totalInterest + penaltiesAccrued;
  const totalRepaid = Math.max(0, loan.totalRepaid || 0);
  const outstandingBalance = Math.max(0, totalRepayableWithPenalties - totalRepaid);
  const nextUnpaidRow = schedule.find((row) => row.status !== 'Paid');
  const firstMonthInterest = schedule[0]?.monthlyInterest || 0;
  const avgMonthlyInterest =
    schedule.length > 0 ? Math.round(totalInterest / schedule.length) : 0;

  return {
    principal,
    totalInterest,
    firstMonthInterest,
    avgMonthlyInterest,
    nextInstallmentInterest: nextUnpaidRow?.monthlyInterest ?? firstMonthInterest,
    nextInstallmentAmountDue: nextUnpaidRow
      ? Math.max(0, Math.round(nextUnpaidRow.totalInstallment - nextUnpaidRow.amountPaidTowardInstallment))
      : 0,
    penaltiesAccrued,
    totalRepayableBase: principal + totalInterest,
    totalRepayableWithPenalties,
    totalRepaid,
    outstandingBalance,
  };
}

export interface UpcomingLoanInstallmentAlert {
  loanId: string;
  borrowerId?: string;
  borrowerName: string;
  installmentNumber: number;
  totalInstallments: number;
  dueDate: string;
  daysUntilDue: number;
  installmentAmountDue: number;
  principalDue: number;
  monthlyInterest: number;
  interestAccrued: number;
  remainingBalance: number;
  remainingPrincipalAfterInstallment: number;
}

function diffDaysUtcIso(targetIso: string, baseIso: string): number {
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [by, bm, bd] = baseIso.split('-').map(Number);
  if (!ty || !tm || !td || !by || !bm || !bd) return 9999;
  const targetMs = Date.UTC(ty, tm - 1, td);
  const baseMs = Date.UTC(by, bm - 1, bd);
  return Math.round((targetMs - baseMs) / (24 * 60 * 60 * 1000));
}

/**
 * Finds unpaid repayment installments for active issued loans due within `maxDays` (default 7 days),
 * returning exact installment amount due, accrued interest, and remaining loan balance.
 */
export function findUpcomingLoanInstallmentsWithinDays(
  loans: Loan[],
  maxDays = 7,
  referenceDate = new Date()
): UpcomingLoanInstallmentAlert[] {
  const todayIso = referenceDate.toISOString().split('T')[0];
  const alerts: UpcomingLoanInstallmentAlert[] = [];

  for (const loan of loans) {
    const isActiveIssued =
      (loan.chairpersonApproved || loan.workflowStage === 'Processing_Form_Issued') &&
      loan.workflowStage !== 'Completed' &&
      loan.workflowStage !== 'Rejected' &&
      loan.workflowStage !== 'Voided' &&
      loan.workflowStage !== 'Declined' &&
      loan.workflowStage !== 'Waived';
    if (!isActiveIssued) continue;

    const totals = getLoanTotals(loan);
    if (totals.outstandingBalance <= 0) continue;

    const schedule = buildLoanRepaymentSchedule(loan, todayIso);
    for (const row of schedule) {
      if (row.status === 'Paid') continue;
      const daysUntilDue = diffDaysUtcIso(row.expectedDate, todayIso);
      if (daysUntilDue < 0 || daysUntilDue > maxDays) continue;

      const installmentAmountDue = Math.max(
        0,
        Math.round(row.totalInstallment - row.amountPaidTowardInstallment)
      );
      if (installmentAmountDue <= 0) continue;

      alerts.push({
        loanId: loan.id,
        borrowerId: loan.borrowerId,
        borrowerName: loan.borrowerName,
        installmentNumber: row.installmentNumber,
        totalInstallments: schedule.length,
        dueDate: row.expectedDate,
        daysUntilDue,
        installmentAmountDue,
        principalDue: row.principalDue,
        monthlyInterest: row.monthlyInterest,
        interestAccrued: row.cumulativeInterest,
        remainingBalance: totals.outstandingBalance,
        remainingPrincipalAfterInstallment: row.remainingBalance,
      });
    }
  }

  return alerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue || a.loanId.localeCompare(b.loanId));
}

