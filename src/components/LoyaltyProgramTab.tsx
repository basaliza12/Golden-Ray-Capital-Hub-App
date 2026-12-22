import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Crown,
  Gift,
  Plus,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  Contribution,
  CustomLoyaltyAward,
  Loan,
  LoyaltyMilestoneBadge,
  Member,
  MemberLoyaltyProfile,
  PortalRole,
} from '../types';
import { LOYALTY_MILESTONE_CATALOG } from '../utils/loyaltyProgram';
import { SaccoTierProgressionChart } from './SaccoTierProgressionChart';

interface LoyaltyProgramTabProps {
  profiles: MemberLoyaltyProfile[];
  customAwards: CustomLoyaltyAward[];
  currentMemberId: string;
  currentRole: PortalRole;
  canManageLoyalty: boolean;
  members?: Member[];
  contributions?: Contribution[];
  loans?: Loan[];
  onCelebrateMilestone: (memberId: string, badgeTitle?: string, message?: string) => Promise<void>;
  onGrantCustomAward: (payload: {
    memberId: string;
    badgeTitle: string;
    tier: LoyaltyMilestoneBadge['tier'];
    message: string;
  }) => Promise<void>;
}

const TIER_SURFACE: Record<LoyaltyMilestoneBadge['tier'], string> = {
  Diamond: 'bg-cyan-50 dark:bg-cyan-950/30 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800',
  Platinum: 'bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  Gold: 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  Silver: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  Bronze: 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800',
};

export const LoyaltyProgramTab: React.FC<LoyaltyProgramTabProps> = ({
  profiles,
  customAwards,
  currentMemberId,
  canManageLoyalty,
  members = [],
  contributions = [],
  loans = [],
  onCelebrateMilestone,
  onGrantCustomAward,
}) => {
  const eligibleAwardProfiles = useMemo(
    () => profiles.filter((p) => p.memberId !== currentMemberId),
    [profiles, currentMemberId]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [milestoneFilter, setMilestoneFilter] = useState<string>('ALL');
  const [celebratingId, setCelebratingId] = useState<string | null>(null);
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [awardMemberId, setAwardMemberId] = useState(
    () => profiles.find((p) => p.memberId !== currentMemberId)?.memberId || ''
  );
  const [awardTitle, setAwardTitle] = useState('');
  const [awardTier, setAwardTier] = useState<LoyaltyMilestoneBadge['tier']>('Gold');
  const [awardMsg, setAwardMsg] = useState('');
  const [submittingAward, setSubmittingAward] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const visibleProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (milestoneFilter !== 'ALL' && !p.badges.some((b) => b.key === milestoneFilter || b.title === milestoneFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        p.memberName.toLowerCase().includes(q) ||
        p.memberId.toLowerCase().includes(q) ||
        p.badges.some((b) => b.title.toLowerCase().includes(q))
      );
    });
  }, [milestoneFilter, profiles, searchQuery]);

  const fiveYearCount = useMemo(
    () => profiles.filter((p) => p.badges.some((b) => b.key === 'five_year_contributor')).length,
    [profiles]
  );
  const totalBadgesUnlocked = useMemo(
    () => profiles.reduce((sum, p) => sum + p.badges.length, 0),
    [profiles]
  );
  const topProfile = profiles[0];
  const myProfile = profiles.find((p) => p.memberId === currentMemberId);

  const handleCelebrate = async (profile: MemberLoyaltyProfile) => {
    if (profile.memberId === currentMemberId) {
      setToast('A member cannot congratulate themselves.');
      return;
    }
    setCelebratingId(profile.memberId);
    setToast(null);
    try {
      const topBadge = profile.badges[0]?.title || 'Loyal SACCO Member';
      await onCelebrateMilestone(
        profile.memberId,
        topBadge,
        `Congratulations ${profile.memberName}! Recognized for "${topBadge}" (${profile.tenureYears.toFixed(1)} years with Golden Ray Capital Hub).`
      );
      setToast(`Congratulatory milestone notice dispatched for ${profile.memberName}.`);
    } finally {
      setCelebratingId(null);
    }
  };

  const handleAwardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awardMemberId || awardMemberId === currentMemberId || !awardTitle.trim()) return;
    setSubmittingAward(true);
    try {
      await onGrantCustomAward({
        memberId: awardMemberId,
        badgeTitle: awardTitle.trim(),
        tier: awardTier,
        message: awardMsg.trim(),
      });
      setShowAwardModal(false);
      setAwardTitle('');
      setAwardMsg('');
      setToast('Congratulatory loyalty badge conferred and published to Members Ledger.');
    } finally {
      setSubmittingAward(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">5-Year Contributors</span>
            <Crown className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {fiveYearCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Heritage members (5+ yrs tenure)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Badges Unlocked</span>
            <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {totalBadgesUnlocked}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Auto-synced to Members Ledger
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Top Loyalty Score</span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {topProfile ? topProfile.loyaltyPoints.toLocaleString() : '0'} pts
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {topProfile ? topProfile.memberName : 'No member data'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Special Recognitions</span>
            <Gift className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {customAwards.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Committee &amp; Admin conferred awards
          </div>
        </div>
      </div>

      {/* Personal Milestone Spotlight (shown only for shareholding members, never System Admin) */}
      {myProfile && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Your Loyalty Standing · {myProfile.loyaltyRank}
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {myProfile.congratulatoryHeadline}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tenure: <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{myProfile.tenureYears.toFixed(1)} yrs</span> · Next Milestone: <span className="font-semibold text-slate-700 dark:text-slate-200">{myProfile.nextMilestoneTitle}</span> ({myProfile.nextMilestoneProgressPct}%)
              </p>
            </div>
            <div className="w-full md:w-64 shrink-0">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                <span>Milestone Progress</span>
                <span>{myProfile.nextMilestoneProgressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all"
                  style={{ width: `${myProfile.nextMilestoneProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Loyalty Points Earning History Section */}
      {myProfile && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Detailed Loyalty Points Earning History ({myProfile.memberName})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Itemized log of all loyalty points earned across milestone badges, tenure bonuses, and verified contribution activity.
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-3 py-1 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
              Total: {myProfile.loyaltyPoints.toLocaleString()} pts
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="p-3">Earned Date</th>
                  <th className="p-3">Activity / Milestone Type</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Point Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {myProfile.badges.map((b, idx) => (
                  <tr key={`badge-hist-${idx}`} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{b.earnedAt || myProfile.joinedDate}</td>
                    <td className="p-3 font-semibold text-slate-900 dark:text-white flex items-center space-x-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{b.title}</span>
                    </td>
                    <td className="p-3 text-slate-500">{b.category} Badge</td>
                    <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">+{b.points} pts</td>
                  </tr>
                ))}
                <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{myProfile.joinedDate} onwards</td>
                  <td className="p-3 font-semibold text-slate-900 dark:text-white">Verified Contributions Bonus ({myProfile.verifiedContributionsCount} records)</td>
                  <td className="p-3 text-slate-500">Savings Activity</td>
                  <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">+{myProfile.verifiedContributionsCount * 10} pts</td>
                </tr>
                <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  <td className="p-3 font-mono text-slate-600 dark:text-slate-300">Continuous</td>
                  <td className="p-3 font-semibold text-slate-900 dark:text-white">Tenure Standing ({myProfile.tenureYears.toFixed(1)} years active)</td>
                  <td className="p-3 text-slate-500">Tenure Multiplier</td>
                  <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">+{Math.round(myProfile.tenureYears * 40)} pts</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Visual Breakdown Chart — Members Progressing Across SACCO Tiers & Loyalty Ranks */}
      <SaccoTierProgressionChart
        defaultMode="loyalty"
        members={members}
        contributions={contributions}
        loans={loans}
        loyaltyProfiles={profiles}
        currentMemberId={currentMemberId}
        title="Member Progression Across SACCO Tiers &amp; Loyalty Ranks"
        subtitle="See how members advance from Rising Saver to Heritage Patron, and toggle between Standing Tiers and Weekly Share Tiers."
      />

      {/* Milestone Catalog Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              SACCO Loyalty Milestone Program Catalog
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any milestone to filter members who have unlocked its congratulatory badge.
            </p>
          </div>
          {canManageLoyalty && (
            <button
              type="button"
              onClick={() => {
                if ((!awardMemberId || awardMemberId === currentMemberId) && eligibleAwardProfiles[0]) {
                  setAwardMemberId(eligibleAwardProfiles[0].memberId);
                }
                setShowAwardModal(true);
              }}
              disabled={eligibleAwardProfiles.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-95 disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Confer Congratulatory Badge
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {LOYALTY_MILESTONE_CATALOG.map((spec) => {
            const count = profiles.filter((p) => p.badges.some((b) => b.key === spec.key)).length;
            const active = milestoneFilter === spec.key;
            return (
              <button
                key={spec.key}
                type="button"
                onClick={() => setMilestoneFilter(active ? 'ALL' : spec.key)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${TIER_SURFACE[spec.tier]}`}>
                    {spec.tier}
                  </span>
                  <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
                    {count} {count === 1 ? 'member' : 'members'}
                  </span>
                </div>
                <div className="mt-2 text-xs font-bold text-slate-900 dark:text-white">{spec.title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{spec.criteriaLabel}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Member Loyalty Leaderboard & Automated Badges Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Member Milestone Achievements &amp; Automated Congratulatory Badges
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Long-term engagement tracker across all active SACCO members.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {milestoneFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setMilestoneFilter('ALL')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Clear Filter
              </button>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search member or badge..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white w-56"
              />
            </div>
          </div>
        </div>

        {visibleProfiles.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No member loyalty profiles match your current search or milestone filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Rank &amp; Member</th>
                  <th className="py-2.5 px-3">Tenure</th>
                  <th className="py-2.5 px-3">Automated Congratulatory Badges</th>
                  <th className="py-2.5 px-3">Next Milestone</th>
                  <th className="py-2.5 px-3 text-right">Loyalty Score</th>
                  {canManageLoyalty && <th className="py-2.5 px-4 text-right">Recognition</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {visibleProfiles.map((p, idx) => (
                  <tr key={p.memberId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 align-top">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono font-bold text-slate-400 w-5">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{p.memberName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {p.admissionNo || p.memberId} · {p.role}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top font-mono tabular-nums">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {p.tenureYears.toFixed(1)} yrs
                      </div>
                      <div className="text-[11px] text-slate-400">Since {p.joinedDate}</div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      {p.badges.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Building toward first milestone</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {p.badges.map((b, bIdx) => (
                            <span
                              key={`${p.memberId}-${b.key}-${bIdx}`}
                              title={b.congratulatoryMessage}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${TIER_SURFACE[b.tier]}`}
                            >
                              <Award className="w-3 h-3 shrink-0" />
                              {b.title}
                            </span>
                          ))}
                        </div>
                      )}
                      {p.badges.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {p.congratulatoryHeadline}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 align-top min-w-[160px]">
                      <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
                        {p.nextMilestoneTitle}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full"
                            style={{ width: `${p.nextMilestoneProgressPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500">
                          {p.nextMilestoneProgressPct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {p.loyaltyPoints.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {p.loyaltyRank}
                      </div>
                    </td>
                    {canManageLoyalty && (
                      <td className="py-3 px-4 align-top text-right">
                        {p.memberId === currentMemberId ? (
                          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            Your Profile
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCelebrate(p)}
                            disabled={celebratingId === p.memberId}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3 text-amber-500" />
                            {celebratingId === p.memberId ? 'Sending...' : 'Congratulate'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confer Custom Congratulatory Badge Modal */}
      {showAwardModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Confer Congratulatory Loyalty Badge
              </h4>
              <button
                type="button"
                onClick={() => setShowAwardModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAwardSubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Member
                </label>
                <select
                  value={awardMemberId}
                  onChange={(e) => setAwardMemberId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  required
                >
                  {eligibleAwardProfiles.map((p) => (
                    <option key={p.memberId} value={p.memberId}>
                      {p.memberName} ({p.memberId} · {p.tenureYears.toFixed(1)} yrs)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Badge Title
                  </label>
                  <input
                    type="text"
                    value={awardTitle}
                    onChange={(e) => setAwardTitle(e.target.value)}
                    placeholder="e.g. Punctual Saver Star"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Badge Tier
                  </label>
                  <select
                    value={awardTier}
                    onChange={(e) => setAwardTier(e.target.value as LoyaltyMilestoneBadge['tier'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Diamond">Diamond</option>
                    <option value="Platinum">Platinum</option>
                    <option value="Gold">Gold</option>
                    <option value="Silver">Silver</option>
                    <option value="Bronze">Bronze</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Congratulatory Note
                </label>
                <textarea
                  rows={3}
                  value={awardMsg}
                  onChange={(e) => setAwardMsg(e.target.value)}
                  placeholder="Optional custom congratulatory message published to the SACCO feed..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAwardModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAward}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-bold"
                >
                  {submittingAward ? 'Conferring...' : 'Award Badge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
