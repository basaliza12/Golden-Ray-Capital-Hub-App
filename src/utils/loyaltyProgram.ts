import type {
  Contribution,
  CustomLoyaltyAward,
  Loan,
  LoyaltyMilestoneBadge,
  LoyaltyMilestoneKey,
  Meeting,
  Member,
  MemberLoyaltyProfile,
} from '../types.ts';

export interface LoyaltyMilestoneSpec {
  key: LoyaltyMilestoneKey;
  title: string;
  tier: LoyaltyMilestoneBadge['tier'];
  category: LoyaltyMilestoneBadge['category'];
  points: number;
  criteriaLabel: string;
  congratulatoryTemplate: string;
}

export const LOYALTY_MILESTONE_CATALOG: LoyaltyMilestoneSpec[] = [
  {
    key: 'five_year_contributor',
    title: '5-Year Contributor',
    tier: 'Diamond',
    category: 'Tenure',
    points: 500,
    criteriaLabel: '5+ years active membership',
    congratulatoryTemplate:
      'Congratulations on 5+ years of steadfast commitment and wealth building with Golden Ray Capital Hub.',
  },
  {
    key: 'three_year_steward',
    title: '3-Year Core Steward',
    tier: 'Platinum',
    category: 'Tenure',
    points: 300,
    criteriaLabel: '3+ years continuous membership',
    congratulatoryTemplate:
      'Honoring 3+ years of trusted stewardship, cooperative discipline, and shared SACCO growth.',
  },
  {
    key: 'one_year_saver',
    title: '1-Year Faithful Saver',
    tier: 'Gold',
    category: 'Tenure',
    points: 150,
    criteriaLabel: '1+ year active SACCO tenure',
    congratulatoryTemplate:
      'Celebrating your first full year milestone as a dedicated Golden Ray Capital Hub saver.',
  },
  {
    key: 'millionaire_shareholder',
    title: 'Millionaire Shareholder',
    tier: 'Diamond',
    category: 'Savings',
    points: 400,
    criteriaLabel: 'UGX 1,000,000+ cumulative share capital',
    congratulatoryTemplate:
      'Outstanding financial discipline — your SACCO share capital has surpassed UGX 1,000,000.',
  },
  {
    key: 'half_million_builder',
    title: 'Half-Million Builder',
    tier: 'Silver',
    category: 'Savings',
    points: 200,
    criteriaLabel: 'UGX 500,000+ cumulative share capital',
    congratulatoryTemplate:
      'Well done reaching UGX 500,000+ in member share capital toward your annual dividend pool.',
  },
  {
    key: 'zero_default_borrower',
    title: 'Zero-Default Borrower',
    tier: 'Gold',
    category: 'Credit',
    points: 250,
    criteriaLabel: 'Completed loan(s) with 0 default penalties',
    congratulatoryTemplate:
      'Exemplary credit integrity — recognized for completing SACCO credit facilities with zero default penalties.',
  },
  {
    key: 'governance_anchor',
    title: 'Governance Anchor',
    tier: 'Gold',
    category: 'Governance',
    points: 200,
    criteriaLabel: '75%+ meeting attendance or Executive service',
    congratulatoryTemplate:
      'Thank you for championing cooperative quorum, participation, and transparent SACCO governance.',
  },
  {
    key: 'founding_pioneer',
    title: 'Founding Pioneer',
    tier: 'Platinum',
    category: 'Governance',
    points: 350,
    criteriaLabel: 'Member No. M0001–M0005 or Founding Assembly',
    congratulatoryTemplate:
      'Recognized among the Founding Pioneers who laid the cornerstone of Golden Ray Capital Hub.',
  },
];

function computeTenureYears(joinedDateStr: string, now: Date): number {
  const joined = new Date(joinedDateStr);
  if (Number.isNaN(joined.getTime())) return 0;
  const diffMs = Math.max(0, now.getTime() - joined.getTime());
  return diffMs / (365.25 * 24 * 60 * 60 * 1000);
}

export function computeMemberLoyaltyProfiles(
  members: Member[],
  contributions: Contribution[],
  loans: Loan[],
  meetings: Meeting[],
  customAwards: CustomLoyaltyAward[] = [],
  nowDate: Date = new Date()
): MemberLoyaltyProfile[] {
  const nonAdminMembers = members.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'
  );
  const trackedMeetings = meetings.filter((mt) => mt.date <= nowDate.toISOString().split('T')[0]);
  const totalMeetingDenominator = Math.max(1, trackedMeetings.length);

  return nonAdminMembers
    .map((member) => {
      const tenureYearsExact = computeTenureYears(member.joinedDate, nowDate);
      const tenureYears = Math.floor(tenureYearsExact * 10) / 10;

      const memberContribs = contributions.filter((c) => c.memberId === member.id);
      const verifiedContribsCount = memberContribs.filter((c) => c.status === 'Verified').length;

      const memberLoans = loans.filter(
        (l) => l.borrowerId === member.id || l.borrowerName.toLowerCase() === member.name.toLowerCase()
      );
      const completedCleanLoans = memberLoans.filter(
        (l) => l.workflowStage === 'Completed' && !l.defaultPenaltyApplied
      ).length;

      const attendedMeetings = trackedMeetings.filter((mt) =>
        (mt.attendeeMemberIds || []).includes(member.id)
      ).length;
      const attendanceRate = trackedMeetings.length > 0
        ? Math.round((attendedMeetings / totalMeetingDenominator) * 100)
        : 100;

      const unlockedKeys = new Set<LoyaltyMilestoneKey>();
      if (tenureYearsExact >= 5) unlockedKeys.add('five_year_contributor');
      if (tenureYearsExact >= 3) unlockedKeys.add('three_year_steward');
      if (tenureYearsExact >= 1) unlockedKeys.add('one_year_saver');
      if (member.sharesTotal >= 1_000_000) unlockedKeys.add('millionaire_shareholder');
      if (member.sharesTotal >= 500_000) unlockedKeys.add('half_million_builder');
      if (completedCleanLoans > 0) unlockedKeys.add('zero_default_borrower');
      if (
        attendanceRate >= 75 ||
        ['Chairperson', 'Vice Chairperson', 'Secretary', 'Treasurer', 'Coordinator'].includes(member.role)
      ) {
        unlockedKeys.add('governance_anchor');
      }
      const admissionNum = Number(String(member.admissionNo || '').replace(/\D/g, ''));
      if (
        (admissionNum >= 1 && admissionNum <= 5) ||
        (member.recommenderName || '').toLowerCase().includes('founding')
      ) {
        unlockedKeys.add('founding_pioneer');
      }

      const badges: LoyaltyMilestoneBadge[] = LOYALTY_MILESTONE_CATALOG.filter((spec) =>
        unlockedKeys.has(spec.key)
      ).map((spec) => ({
        key: spec.key,
        title: spec.title,
        tier: spec.tier,
        category: spec.category,
        points: spec.points,
        earnedAt: member.joinedDate,
        congratulatoryMessage: `${member.name}: ${spec.congratulatoryTemplate}`,
      }));

      const memberCustomAwards = customAwards.filter((a) => a.memberId === member.id);
      for (const award of memberCustomAwards) {
        badges.push({
          key: 'custom_award',
          title: award.badgeTitle,
          tier: award.tier,
          category: 'Recognition',
          points: 200,
          earnedAt: award.awardedAt,
          congratulatoryMessage: award.message,
        });
      }

      const loyaltyPoints =
        badges.reduce((sum, b) => sum + b.points, 0) +
        verifiedContribsCount * 10 +
        Math.round(tenureYearsExact * 40);

      let nextMilestoneTitle = 'All Tenure Tiers Unlocked';
      let nextMilestoneProgressPct = 100;
      if (tenureYearsExact < 1) {
        nextMilestoneTitle = '1-Year Faithful Saver';
        nextMilestoneProgressPct = Math.min(99, Math.max(5, Math.round((tenureYearsExact / 1) * 100)));
      } else if (tenureYearsExact < 3) {
        nextMilestoneTitle = '3-Year Core Steward';
        nextMilestoneProgressPct = Math.min(99, Math.max(10, Math.round((tenureYearsExact / 3) * 100)));
      } else if (tenureYearsExact < 5) {
        nextMilestoneTitle = '5-Year Contributor';
        nextMilestoneProgressPct = Math.min(99, Math.max(15, Math.round((tenureYearsExact / 5) * 100)));
      } else if (member.sharesTotal < 1_000_000) {
        nextMilestoneTitle = 'Millionaire Shareholder (UGX 1M)';
        nextMilestoneProgressPct = Math.min(99, Math.round((member.sharesTotal / 1_000_000) * 100));
      }

      let loyaltyRank: MemberLoyaltyProfile['loyaltyRank'] = 'Rising Saver';
      if (unlockedKeys.has('five_year_contributor') || loyaltyPoints >= 1200) {
        loyaltyRank = 'Heritage Patron';
      } else if (unlockedKeys.has('three_year_steward') || loyaltyPoints >= 750) {
        loyaltyRank = 'Legacy Steward';
      } else if (badges.length >= 2 || loyaltyPoints >= 400) {
        loyaltyRank = 'Committed Builder';
      }

      const primaryBadge = badges[0];
      const congratulatoryHeadline = primaryBadge
        ? `Congratulations ${member.name} — ${primaryBadge.title} (${badges.length} milestone${badges.length === 1 ? '' : 's'} unlocked)`
        : `Keep building with Golden Ray — ${nextMilestoneProgressPct}% toward ${nextMilestoneTitle}`;

      return {
        memberId: member.id,
        memberName: member.name,
        admissionNo: member.admissionNo,
        role: member.role,
        tier: member.tier,
        joinedDate: member.joinedDate,
        tenureYears,
        loyaltyPoints,
        loyaltyRank,
        badges,
        nextMilestoneTitle,
        nextMilestoneProgressPct,
        congratulatoryHeadline,
        verifiedContributionsCount: verifiedContribsCount,
        sharesTotal: member.sharesTotal,
      };
    })
    .sort((a, b) => b.loyaltyPoints - a.loyaltyPoints || b.sharesTotal - a.sharesTotal);
}
