import type {
  Contribution,
  Member,
  MemberShareTier,
  VoucherSourceCategory,
} from '../types.ts';

export interface AnnualContributionMonthRow {
  monthIndex: number;
  monthKey: string;
  monthLabel: string;
  entriesCount: number;
  onTimeCount: number;
  lateCount: number;
  shareCapital: number;
  insuranceFund: number;
  penalties: number;
  annualRetainers: number;
  otherFees: number;
  totalAmount: number;
}

export interface AnnualMemberContributionSummaryRow {
  memberId: string;
  memberName: string;
  role: string;
  tier: MemberShareTier;
  entriesCount: number;
  onTimeCount: number;
  lateCount: number;
  compliancePct: number;
  shareCapital: number;
  insuranceFund: number;
  penalties: number;
  annualRetainers: number;
  otherFees: number;
  totalAmount: number;
  latestContributionDate: string;
}

export interface AnnualContributionsReportData {
  scope: 'individual' | 'sacco';
  year: number;
  generatedAt: string;
  memberId?: string;
  memberName?: string;
  memberTier?: MemberShareTier;
  memberRole?: string;
  activeMembersContributing: number;
  totalEntries: number;
  onTimeEntries: number;
  lateEntries: number;
  compliancePct: number;
  totalShareCapital: number;
  totalInsuranceFund: number;
  totalPenalties: number;
  totalAnnualRetainers: number;
  totalOtherFees: number;
  grandTotalContributed: number;
  monthlyBreakdown: AnnualContributionMonthRow[];
  memberBreakdown: AnnualMemberContributionSummaryRow[];
  transactions: Contribution[];
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function canUserAccessWholeSaccoReports(user?: {
  id?: string;
  role?: string;
} | null): boolean {
  if (!user) return false;
  return user.role === 'Treasurer' || user.role === 'System Admin' || user.id === 'SYSADMIN';
}

export function canUserAccessIndividualReportFor(
  viewer?: { id?: string; role?: string } | null,
  targetMemberId?: string
): boolean {
  if (!viewer) return false;
  if (viewer.role === 'System Admin' || viewer.id === 'SYSADMIN') return true;
  if (!targetMemberId) return true;
  return viewer.id === targetMemberId;
}

function classifyContributionCategory(c: Contribution): VoucherSourceCategory {
  if (c.voucherCategory) return c.voucherCategory;
  const rcpt = (c.receiptNumber || '').toUpperCase();
  const desc = (c.paymentDescription || '').toLowerCase();
  if (c.loanId || rcpt.startsWith('LREP-')) return 'Loan Repayment';
  if (rcpt.startsWith('RET-') || rcpt.startsWith('RCPT-RET') || c.retainerYear || desc.includes('retainer')) {
    return 'Annual Retainer Fee';
  }
  if (rcpt.startsWith('REG-') || rcpt.startsWith('RCPT-REG') || desc.includes('registration')) {
    return 'Registration Fee';
  }
  if (rcpt.startsWith('LPF-') || rcpt.startsWith('RCPT-LPF') || desc.includes('processing')) {
    return 'Loan Processing Fee';
  }
  if (rcpt.startsWith('FIN-') || desc.includes('fine')) return 'Meeting & Late Fine';
  if ((c.shareAmount || 0) > 0 && (c.insuranceAmount || 0) > 0) return 'Share & Insurance';
  if ((c.shareAmount || 0) > 0) return 'Share Contribution';
  if ((c.insuranceAmount || 0) > 0) return 'Insurance Fund';
  return 'Other Payment';
}

function getContributionTotal(c: Contribution): number {
  if (typeof c.amountPaid === 'number' && !Number.isNaN(c.amountPaid)) {
    return Math.max(0, c.amountPaid);
  }
  return Math.max(0, (c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0));
}

export function getAvailableContributionYears(
  contributions: Contribution[],
  referenceDate = new Date()
): number[] {
  const yearSet = new Set<number>([referenceDate.getFullYear()]);
  for (const c of contributions) {
    if (typeof c.date === 'string' && /^\d{4}/.test(c.date)) {
      const yr = Number(c.date.slice(0, 4));
      if (Number.isInteger(yr) && yr >= 2020 && yr <= 2100) {
        yearSet.add(yr);
      }
    }
  }
  return Array.from(yearSet).sort((a, b) => b - a);
}

export function buildAnnualContributionsReport(params: {
  scope: 'individual' | 'sacco';
  year: number;
  contributions: Contribution[];
  members: Member[];
  targetMember?: Member | null;
}): AnnualContributionsReportData {
  const { scope, year, contributions, members, targetMember } = params;
  const yearPrefix = `${year}-`;

  const yearContributions = contributions
    .filter((c) => {
      if (typeof c.date !== 'string' || !c.date.startsWith(yearPrefix)) return false;
      if (scope === 'individual') {
        if (!targetMember?.id) return false;
        return c.memberId === targetMember.id;
      }
      return c.memberId !== 'SYSADMIN';
    })
    .sort((a, b) => {
      const kA = `${a.date}T${a.paymentTime || '00:00'}`;
      const kB = `${b.date}T${b.paymentTime || '00:00'}`;
      return kB.localeCompare(kA);
    });

  const monthlyBreakdown: AnnualContributionMonthRow[] = MONTH_LABELS.map((monthLabel, idx) => ({
    monthIndex: idx,
    monthKey: `${year}-${String(idx + 1).padStart(2, '0')}`,
    monthLabel: `${monthLabel} ${year}`,
    entriesCount: 0,
    onTimeCount: 0,
    lateCount: 0,
    shareCapital: 0,
    insuranceFund: 0,
    penalties: 0,
    annualRetainers: 0,
    otherFees: 0,
    totalAmount: 0,
  }));

  let totalShareCapital = 0;
  let totalInsuranceFund = 0;
  let totalPenalties = 0;
  let totalAnnualRetainers = 0;
  let totalOtherFees = 0;
  let grandTotalContributed = 0;
  let onTimeEntries = 0;
  let lateEntries = 0;

  const memberMap = new Map<string, AnnualMemberContributionSummaryRow>();
  if (scope === 'sacco') {
    for (const m of members) {
      if (m.id === 'SYSADMIN' || m.role === 'System Admin' || m.isConfidentialMasked) continue;
      memberMap.set(m.id, {
        memberId: m.id,
        memberName: m.name,
        role: m.role,
        tier: m.tier,
        entriesCount: 0,
        onTimeCount: 0,
        lateCount: 0,
        compliancePct: 0,
        shareCapital: 0,
        insuranceFund: 0,
        penalties: 0,
        annualRetainers: 0,
        otherFees: 0,
        totalAmount: 0,
        latestContributionDate: '',
      });
    }
  }

  for (const c of yearContributions) {
    const monthPart = Number(c.date.slice(5, 7));
    const mIdx = monthPart >= 1 && monthPart <= 12 ? monthPart - 1 : -1;
    const category = classifyContributionCategory(c);
    const total = getContributionTotal(c);
    const shares = Math.max(0, c.shareAmount || 0);
    const ins = Math.max(0, c.insuranceAmount || 0);
    const pen = Math.max(0, c.penaltyAmount || 0);
    const retainer = category === 'Annual Retainer Fee' ? total : 0;
    const other =
      category === 'Annual Retainer Fee'
        ? 0
        : Math.max(0, total - (shares + ins + pen));
    const isLate = c.status === 'Late';

    totalShareCapital += shares;
    totalInsuranceFund += ins;
    totalPenalties += pen;
    totalAnnualRetainers += retainer;
    totalOtherFees += other;
    grandTotalContributed += total;
    if (isLate) {
      lateEntries += 1;
    } else {
      onTimeEntries += 1;
    }

    if (mIdx >= 0) {
      const row = monthlyBreakdown[mIdx];
      row.entriesCount += 1;
      if (isLate) row.lateCount += 1;
      else row.onTimeCount += 1;
      row.shareCapital += shares;
      row.insuranceFund += ins;
      row.penalties += pen;
      row.annualRetainers += retainer;
      row.otherFees += other;
      row.totalAmount += total;
    }

    if (scope === 'sacco') {
      const matchedMember = members.find((m) => m.id === c.memberId);
      const existing = memberMap.get(c.memberId) || {
        memberId: c.memberId,
        memberName: c.memberName || matchedMember?.name || c.memberId,
        role: matchedMember?.role || 'Member',
        tier: matchedMember?.tier || 'BRONZE',
        entriesCount: 0,
        onTimeCount: 0,
        lateCount: 0,
        compliancePct: 0,
        shareCapital: 0,
        insuranceFund: 0,
        penalties: 0,
        annualRetainers: 0,
        otherFees: 0,
        totalAmount: 0,
        latestContributionDate: '',
      };
      existing.entriesCount += 1;
      if (isLate) existing.lateCount += 1;
      else existing.onTimeCount += 1;
      existing.shareCapital += shares;
      existing.insuranceFund += ins;
      existing.penalties += pen;
      existing.annualRetainers += retainer;
      existing.otherFees += other;
      existing.totalAmount += total;
      if (!existing.latestContributionDate || c.date > existing.latestContributionDate) {
        existing.latestContributionDate = c.date;
      }
      memberMap.set(c.memberId, existing);
    }
  }

  const totalEntries = yearContributions.length;
  const compliancePct =
    totalEntries > 0 ? Math.round((onTimeEntries / totalEntries) * 1000) / 10 : 100;

  const memberBreakdown = Array.from(memberMap.values())
    .map((row) => ({
      ...row,
      compliancePct:
        row.entriesCount > 0 ? Math.round((row.onTimeCount / row.entriesCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount || a.memberName.localeCompare(b.memberName));

  const activeMembersContributing =
    scope === 'sacco'
      ? new Set(yearContributions.map((c) => c.memberId)).size
      : totalEntries > 0
        ? 1
        : 0;

  return {
    scope,
    year,
    generatedAt: new Date().toISOString().split('T')[0],
    memberId: scope === 'individual' ? targetMember?.id : undefined,
    memberName: scope === 'individual' ? targetMember?.name : undefined,
    memberTier: scope === 'individual' ? targetMember?.tier : undefined,
    memberRole: scope === 'individual' ? targetMember?.role : undefined,
    activeMembersContributing,
    totalEntries,
    onTimeEntries,
    lateEntries,
    compliancePct,
    totalShareCapital,
    totalInsuranceFund,
    totalPenalties,
    totalAnnualRetainers,
    totalOtherFees,
    grandTotalContributed,
    monthlyBreakdown,
    memberBreakdown,
    transactions: yearContributions,
  };
}
