import React, { useMemo, useState } from 'react';
import { Member, Contribution, Loan, Meeting, MonthlySavingsMandate, EqualProfitDistribution } from '../types';
import {
  TrendingUp,
  Lock,
  Activity,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Award,
  Wallet,
  Crown,
  Medal,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { buildLoanRepaymentSchedule } from '../utils/loanSchedule';
import { evaluateMandateProgress } from '../utils/savingsMandates';
import {
  computeMemberActivityMetrics,
  computeMemberTierScore,
  computeMonthlyLoanDisbursementVsRepayment,
} from '../utils/memberScoring';
import { SaccoTierProgressionChart } from './SaccoTierProgressionChart';
import { MemberShareGrowthChart } from './MemberShareGrowthChart';

interface MemberPerformanceTabProps {
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  contributions: Contribution[];
  loans: Loan[];
  meetings: Meeting[];
  savingsMandates?: MonthlySavingsMandate[];
  equalProfitDistributions?: EqualProfitDistribution[];
}

interface MemberHealthMetrics {
  member: Member;
  attendanceScore: number; // max 30
  loanScore: number; // max 35
  contributionScore: number; // max 35
  healthIndex: number; // 0-100
  attendedMeetings: number;
  totalMeetings: number;
  attendancePct: number;
  overdueInstallments: number;
  penaltiesCount: number;
  activeOrCompletedLoans: number;
  contributionsCount: number;
  lateContributionsCount: number;
  consecutiveMissedMonths: number;
  standing: 'Healthy' | 'Watchlist' | 'At-Risk';
  riskReasons: string[];
}

export const MemberPerformanceTab: React.FC<MemberPerformanceTabProps> = ({
  members,
  currentMember,
  isCommittee,
  contributions,
  loans,
  meetings,
  savingsMandates = [],
  equalProfitDistributions = [],
}) => {
  const isSystemAdminViewer =
    currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin';
  const selectableMembers = useMemo(() => {
    const base = members.filter(
      (m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin'
    );
    if (isSystemAdminViewer) {
      return [
        { ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, isSystemAdminViewer, currentMember]);

  const firstSelectableId = selectableMembers[0]?.id || currentMember.id;
  const [selectedMemberId, setSelectedMemberId] = useState(
    currentMember.id === 'SYSADMIN' ? firstSelectableId : currentMember.id
  );
  const [healthFilter, setHealthFilter] = useState<'ALL' | 'AT_RISK'>('ALL');
  const [loanTrendMonths, setLoanTrendMonths] = useState<6 | 12>(12);
  const [loanTrendScope, setLoanTrendScope] = useState<'PORTFOLIO' | 'MEMBER'>(
    isCommittee ? 'PORTFOLIO' : 'MEMBER'
  );

  const todayIso = new Date().toISOString().split('T')[0];

  const healthMetricsList: MemberHealthMetrics[] = useMemo(() => {
    const totalMeetings = meetings.length;

    return selectableMembers.map((m) => {
      const riskReasons: string[] = [];

      // 1. Attendance Score (0 - 30 pts)
      const attendedMeetings = meetings.filter(
        (mt) => Array.isArray(mt.attendeeMemberIds) && mt.attendeeMemberIds.includes(m.id)
      ).length;
      const attendancePct =
        totalMeetings > 0 ? Math.round((attendedMeetings / totalMeetings) * 100) : 100;
      const attendanceScore =
        totalMeetings > 0 ? Math.round((attendedMeetings / totalMeetings) * 30) : 30;
      if (totalMeetings > 0 && attendancePct < 60) {
        riskReasons.push(`Low Attendance (${attendancePct}%)`);
      }

      // 2. Loan Repayment Punctuality (0 - 35 pts)
      const mLoans = loans.filter(
        (l) =>
          (l.borrowerId === m.id || l.borrowerName === m.name) &&
          l.workflowStage !== 'Rejected' &&
          l.workflowStage !== 'Waived'
      );
      let overdueInstallments = 0;
      let penaltiesCount = 0;
      for (const l of mLoans) {
        if (l.workflowStage === 'Processing_Form_Issued' || l.workflowStage === 'Completed') {
          const schedule = buildLoanRepaymentSchedule(l, todayIso);
          overdueInstallments += schedule.filter((row) => row.status === 'Overdue').length;
        }
        penaltiesCount += l.penaltyHistory?.length || (l.defaultPenaltyApplied ? 1 : 0);
      }
      const loanDeduction = Math.min(35, overdueInstallments * 10 + penaltiesCount * 5);
      const loanScore = Math.max(0, 35 - loanDeduction);
      if (overdueInstallments > 0) {
        riskReasons.push(`${overdueInstallments} Overdue Loan Installment(s)`);
      }
      if (penaltiesCount > 0) {
        riskReasons.push(`${penaltiesCount} Penalty Applied`);
      }

      // 3. Contribution Consistency (0 - 35 pts)
      const mContribs = contributions.filter((c) => c.memberId === m.id);
      const lateContributionsCount = mContribs.filter((c) => c.status === 'Late').length;
      const activeMandate = savingsMandates.find(
        (sm) => sm.memberId === m.id && sm.status === 'Active'
      );
      const mandateEval = activeMandate
        ? evaluateMandateProgress(activeMandate, contributions)
        : undefined;
      const consecutiveMissedMonths = mandateEval
        ? mandateEval.consecutiveMissedMonths
        : activeMandate?.consecutiveMissedMonths || 0;

      let contributionScore = 35;
      if (mContribs.length === 0 && !activeMandate) {
        contributionScore = 20;
        riskReasons.push('No Share Deposits Recorded Yet');
      } else {
        const missedPenalty = Math.min(25, consecutiveMissedMonths * 12);
        const latePenalty = Math.min(10, lateContributionsCount * 3);
        contributionScore = Math.max(0, 35 - missedPenalty - latePenalty);
        if (consecutiveMissedMonths >= 2) {
          riskReasons.push(`${consecutiveMissedMonths} Consecutive Missed Savings Months`);
        } else if (consecutiveMissedMonths === 1) {
          riskReasons.push('1 Missed Mandate Month');
        }
        if (lateContributionsCount >= 2) {
          riskReasons.push(`${lateContributionsCount} Late Deposits`);
        }
      }

      if (m.status === 'Suspended' || m.status === 'Blacklisted') {
        riskReasons.push(`Register Status: ${m.status}`);
      }

      const healthIndex = Math.max(0, Math.min(100, attendanceScore + loanScore + contributionScore));

      let standing: MemberHealthMetrics['standing'] = 'Healthy';
      if (
        healthIndex < 60 ||
        consecutiveMissedMonths >= 2 ||
        overdueInstallments >= 2 ||
        m.status === 'Suspended' ||
        m.status === 'Blacklisted'
      ) {
        standing = 'At-Risk';
      } else if (healthIndex < 80 || overdueInstallments > 0 || attendancePct < 75) {
        standing = 'Watchlist';
      }

      return {
        member: m,
        attendanceScore,
        loanScore,
        contributionScore,
        healthIndex,
        attendedMeetings,
        totalMeetings,
        attendancePct,
        overdueInstallments,
        penaltiesCount,
        activeOrCompletedLoans: mLoans.length,
        contributionsCount: mContribs.length,
        lateContributionsCount,
        consecutiveMissedMonths,
        standing,
        riskReasons,
      };
    });
  }, [selectableMembers, meetings, loans, contributions, savingsMandates, todayIso]);

  const effectiveId = isCommittee
    ? selectableMembers.some((m) => m.id === selectedMemberId)
      ? selectedMemberId
      : firstSelectableId
    : currentMember.id;

  const focusedMetrics =
    healthMetricsList.find((hm) => hm.member.id === effectiveId) || healthMetricsList[0];

  const member = focusedMetrics?.member || currentMember;
  const memContributions = contributions.filter((c) => c.memberId === member.id);
  const memLoans = loans.filter(
    (l) => l.borrowerId === member.id || l.borrowerName === member.name
  );

  const atRiskMembers = healthMetricsList.filter((hm) => hm.standing === 'At-Risk');
  const watchlistMembers = healthMetricsList.filter((hm) => hm.standing === 'Watchlist');
  const healthyMembers = healthMetricsList.filter((hm) => hm.standing === 'Healthy');
  const avgHealthIndex =
    healthMetricsList.length > 0
      ? Math.round(
          healthMetricsList.reduce((sum, hm) => sum + hm.healthIndex, 0) / healthMetricsList.length
        )
      : 0;

  const displayedRows =
    healthFilter === 'AT_RISK'
      ? healthMetricsList.filter((hm) => hm.standing !== 'Healthy')
      : healthMetricsList;

  const memberChartData = useMemo(() => {
    if (!focusedMetrics) return [];
    return [
      {
        name: 'Attendance (30)',
        score: focusedMetrics.attendanceScore,
        max: 30,
      },
      {
        name: 'Loan Punctuality (35)',
        score: focusedMetrics.loanScore,
        max: 35,
      },
      {
        name: 'Savings Consistency (35)',
        score: focusedMetrics.contributionScore,
        max: 35,
      },
    ];
  }, [focusedMetrics]);

  const committeeChartData = useMemo(() => {
    return healthMetricsList.slice(0, 14).map((hm) => ({
      name: hm.member.name.split(' ')[0] + ` (${hm.member.id.slice(-3)})`,
      Attendance: hm.attendanceScore,
      'Loan Punctuality': hm.loanScore,
      'Savings Consistency': hm.contributionScore,
      total: hm.healthIndex,
    }));
  }, [healthMetricsList]);

  const activityMetrics = useMemo(
    () =>
      computeMemberActivityMetrics(
        selectableMembers,
        contributions,
        loans,
        meetings,
        savingsMandates
      ),
    [selectableMembers, contributions, loans, meetings, savingsMandates]
  );

  const engagementChartData = useMemo(() => {
    const source = isCommittee
      ? activityMetrics.slice(0, 12)
      : activityMetrics.filter((a) => a.memberId === effectiveId);
    return source.map((a) => ({
      name: a.memberName.split(' ')[0] + ` (${a.memberId.slice(-3)})`,
      'Attendance %': a.attendanceScore,
      'Contribution Consistency %': a.contributionConsistency,
      'Loan Timeliness %': a.loanTimeliness,
      overallScore: a.overallEngagementScore,
    }));
  }, [activityMetrics, isCommittee, effectiveId]);

  const leadershipCandidates = useMemo(
    () => activityMetrics.filter((a) => a.leadershipCandidate),
    [activityMetrics]
  );

  const effectiveLoanTrendScope = isCommittee ? loanTrendScope : 'MEMBER';
  const scopedTrendLoans = useMemo(() => {
    if (effectiveLoanTrendScope === 'PORTFOLIO') return loans;
    return loans.filter(
      (l) => l.borrowerId === member.id || l.borrowerName === member.name
    );
  }, [effectiveLoanTrendScope, loans, member.id, member.name]);

  const loanDisbursementVsRepaymentData = useMemo(
    () => computeMonthlyLoanDisbursementVsRepayment(scopedTrendLoans, loanTrendMonths),
    [scopedTrendLoans, loanTrendMonths]
  );

  const loanTrendTotals = useMemo(() => {
    const totalDisbursed = loanDisbursementVsRepaymentData.reduce((s, p) => s + p.disbursedAmount, 0);
    const totalRepaid = loanDisbursementVsRepaymentData.reduce((s, p) => s + p.repaidAmount, 0);
    const repaymentRatioPct =
      totalDisbursed > 0 ? Math.round((totalRepaid / totalDisbursed) * 100) : totalRepaid > 0 ? 100 : 0;
    return { totalDisbursed, totalRepaid, repaymentRatioPct };
  }, [loanDisbursementVsRepaymentData]);

  const formatUGX = (amount: number) => 'UGX ' + amount.toLocaleString();

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Selector */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Activity className="w-6 h-6 mr-2 text-amber-500" />
            Member Activity Dashboard &amp; Health Index
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Unified engagement trends, Attendance Score (%), Health Index (100 pts), Tier standing, and Committee leadership readiness.
          </p>
        </div>
        {isCommittee ? (
          selectableMembers.length > 0 && (
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-500">Inspect Member:</span>
              <select
                value={effectiveId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {selectableMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id})
                  </option>
                ))}
              </select>
            </div>
          )
        ) : (
          <span className="inline-flex items-center space-x-1.5 text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/30 px-3 py-2 rounded-xl">
            <Lock className="w-3.5 h-3.5" />
            <span>Personal Health Record ({currentMember.id})</span>
          </span>
        )}
      </div>

      {healthMetricsList.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-2">
          <Activity className="w-8 h-8 text-amber-500 mx-auto opacity-80" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Member Records to Score Yet</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Register SACCO members or approve membership applications first. As contributions, meetings, and loans are recorded, Member Health Index scores will populate automatically.
          </p>
        </div>
      ) : (
        <>
          {/* Committee Health Summary Banner */}
          {isCommittee && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <p className="text-[11px] font-bold uppercase text-slate-400">Portfolio Health Index Avg</p>
                <p className="text-3xl font-black text-amber-500 mt-1 tabular-nums">{avgHealthIndex} / 100</p>
                <p className="text-[11px] text-slate-500 mt-1">Across {healthMetricsList.length} registered members</p>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-emerald-500/30 shadow-sm">
                <p className="text-[11px] font-bold uppercase text-emerald-500 flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Healthy Standing (&ge;80)</span>
                </p>
                <p className="text-3xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                  {healthyMembers.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">Compliant &amp; punctual</p>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-amber-500/30 shadow-sm">
                <p className="text-[11px] font-bold uppercase text-amber-500">Watchlist (60–79 / Minor Delays)</p>
                <p className="text-3xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                  {watchlistMembers.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">Early committee follow-up recommended</p>
              </div>
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-rose-500/40 shadow-sm">
                <p className="text-[11px] font-bold uppercase text-rose-500 flex items-center space-x-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>At-Risk Members</span>
                </p>
                <p className="text-3xl font-black text-rose-500 mt-1 tabular-nums">
                  {atRiskMembers.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">Overdue loans, missed mandates, or &lt;60 score</p>
              </div>
            </div>
          )}

          {/* At-Risk Alert Panel */}
          {isCommittee && atRiskMembers.length > 0 && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2 text-rose-400 font-bold text-sm">
                  <AlertTriangle className="w-5 h-5" />
                  <span>At-Risk Members Requiring Committee Intervention ({atRiskMembers.length})</span>
                </div>
                <span className="text-[11px] text-rose-300 font-semibold">
                  Triggered by score &lt; 60, overdue installments, or 2+ missed savings mandate months
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {atRiskMembers.map((hm) => (
                  <button
                    key={hm.member.id}
                    type="button"
                    onClick={() => setSelectedMemberId(hm.member.id)}
                    className="text-left bg-slate-900/90 hover:bg-slate-900 border border-rose-500/40 rounded-xl p-3.5 transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-white truncate">
                        {hm.member.name} ({hm.member.id})
                      </span>
                      <span className="font-mono text-xs font-black text-rose-400 tabular-nums">
                        {hm.healthIndex}/100
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-300 leading-snug">
                      {hm.riskReasons.join(' • ') || 'Below health threshold'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Visualization Chart */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center space-x-2">
                  <TrendingUp className="w-4 h-4 text-amber-500" />
                  <span>
                    {isCommittee
                      ? 'Member Health Index Component Breakdown (Max 100 pts)'
                      : 'Your 3-Pillar Health Index Score Breakdown'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Attendance (30 pts) + Loan Punctuality (35 pts) + Contribution Consistency (35 pts)
                </p>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {isCommittee ? (
                  <BarChart data={committeeChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                      formatter={(val: unknown, name?: string | number) => [`${val} pts`, String(name ?? '')]}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Attendance" stackId="health" fill="#3b82f6" />
                    <Bar dataKey="Loan Punctuality" stackId="health" fill="#10b981" />
                    <Bar dataKey="Savings Consistency" stackId="health" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <BarChart data={memberChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis domain={[0, 40]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                      formatter={(val: unknown) => [`${val} pts`, 'Earned Score']}
                    />
                    <Bar dataKey="score" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Interactive Individual Member Share Growth Trend */}
          <MemberShareGrowthChart
            member={member}
            allMembers={members}
            contributions={contributions}
            equalProfitDistributions={equalProfitDistributions}
            isCommittee={isCommittee}
            selectableMembers={selectableMembers}
            onSelectMember={isCommittee ? (id) => setSelectedMemberId(id) : undefined}
          />

          {/* Visual SACCO Tier Progression Breakdown */}
          <SaccoTierProgressionChart
            defaultMode="standing"
            members={selectableMembers}
            contributions={contributions}
            loans={loans}
            currentMemberId={currentMember.id}
            onSelectMember={isCommittee ? (id) => setSelectedMemberId(id) : undefined}
            title="SACCO Member Tier Progression Breakdown"
            subtitle="Track how members advance from Bronze through Silver, Gold, and Platinum standing tiers, or switch to weekly share tiers."
          />

          {/* Merged Member Activity Dashboard & Leadership Readiness */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center space-x-2">
                  <Users className="w-4 h-4 text-emerald-500" />
                  <span>Member Activity Dashboard — Engagement &amp; Leadership Readiness (%)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compares Attendance Frequency (%), Contribution Consistency (%), and Loan Repayment Timeliness (%) to surface reliable leadership candidates.
                </p>
              </div>
              {isCommittee && (
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 self-start sm:self-center">
                  {leadershipCandidates.length} Leadership Candidate(s)
                </span>
              )}
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={engagementChartData} margin={{ top: 8, right: 16, left: 0, bottom: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                    formatter={(val: unknown, name?: string | number) => [`${val}%`, String(name ?? '')]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Attendance %" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Contribution Consistency %" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Loan Timeliness %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {isCommittee && leadershipCandidates.length > 0 && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-500 flex items-center space-x-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  <span>Highly Active Members — Potential Leadership Roles</span>
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {leadershipCandidates.slice(0, 6).map((cand) => (
                    <button
                      key={cand.memberId}
                      type="button"
                      onClick={() => setSelectedMemberId(cand.memberId)}
                      className="text-left p-3.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 transition space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {cand.memberName} ({cand.memberId})
                        </span>
                        <span className="text-[11px] font-mono font-extrabold text-emerald-500 tabular-nums">
                          {cand.overallEngagementScore}%
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cand.tierScore.tier} Standing • Attendance {cand.attendanceScore}% • {cand.role}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Monthly Loan Disbursement vs Repayment Trends (Recharts) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center space-x-2">
                  <Wallet className="w-4 h-4 text-indigo-500" />
                  <span>
                    Monthly Loan Disbursement vs. Repayment Trends (
                    {effectiveLoanTrendScope === 'PORTFOLIO'
                      ? 'SACCO Portfolio'
                      : member.name}
                    )
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compares monthly approved loan principal disbursed against actual borrower repayments over the past {loanTrendMonths} months.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isCommittee && (
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs">
                    <button
                      type="button"
                      onClick={() => setLoanTrendScope('PORTFOLIO')}
                      className={`px-2.5 py-1 rounded-lg font-bold transition ${
                        effectiveLoanTrendScope === 'PORTFOLIO'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      SACCO Portfolio
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoanTrendScope('MEMBER')}
                      className={`px-2.5 py-1 rounded-lg font-bold transition ${
                        effectiveLoanTrendScope === 'MEMBER'
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {member.name.split(' ')[0]} Only
                    </button>
                  </div>
                )}

                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs">
                  <button
                    type="button"
                    onClick={() => setLoanTrendMonths(6)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition ${
                      loanTrendMonths === 6
                        ? 'bg-slate-900 dark:bg-slate-700 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    6M
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoanTrendMonths(12)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition ${
                      loanTrendMonths === 12
                        ? 'bg-slate-900 dark:bg-slate-700 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    12M
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-indigo-500/10 border border-indigo-500/25 rounded-xl px-4 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                  Disbursed ({loanTrendMonths}M)
                </span>
                <strong className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                  {formatUGX(loanTrendTotals.totalDisbursed)}
                </strong>
              </div>
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-4 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                  Repaid ({loanTrendMonths}M)
                </span>
                <strong className="font-mono font-black text-emerald-600 dark:text-emerald-300 tabular-nums">
                  {formatUGX(loanTrendTotals.totalRepaid)}
                </strong>
              </div>
              <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-amber-600 dark:text-amber-300">
                  Repayment / Disbursement Ratio
                </span>
                <strong className="font-mono font-black text-amber-600 dark:text-amber-300 tabular-nums">
                  {loanTrendTotals.repaymentRatioPct}%
                </strong>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={loanDisbursementVsRepaymentData}
                  margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
                  <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(val) => {
                      const num = Number(val || 0);
                      if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
                      if (num >= 1000) return `${Math.round(num / 1000)}k`;
                      return `${num}`;
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                    formatter={(val: unknown, name?: string | number) => [
                      formatUGX(Number(val || 0)),
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="disbursedAmount"
                    name="Monthly Disbursed"
                    fill="#6366f1"
                    radius={[5, 5, 0, 0]}
                  />
                  <Bar
                    dataKey="repaidAmount"
                    name="Monthly Repaid"
                    fill="#10b981"
                    radius={[5, 5, 0, 0]}
                  />
                  <Line
                    type="monotone"
                    dataKey="repaidAmount"
                    name="Repayment Trend"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#f59e0b' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Focused Member Score & Overview */}
          {focusedMetrics && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
              <div
                className={`rounded-2xl p-6 shadow-lg flex flex-col justify-between ${
                  focusedMetrics.standing === 'At-Risk'
                    ? 'bg-gradient-to-br from-rose-600 to-rose-700 text-white'
                    : focusedMetrics.standing === 'Watchlist'
                    ? 'bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950'
                    : 'bg-gradient-to-br from-emerald-500 to-emerald-600 text-slate-950'
                }`}
              >
                <div className="flex items-center space-x-3">
                  {member.avatarUrl && member.avatarUrl.startsWith('data:image/') ? (
                    <img
                      src={member.avatarUrl}
                      alt={member.name}
                      className="w-11 h-11 rounded-xl object-cover border border-white/40 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-slate-950/20 font-black text-base flex items-center justify-center flex-shrink-0">
                      {member.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider bg-slate-950/15 px-2 py-0.5 rounded">
                      Health Index • {focusedMetrics.standing}
                    </span>
                    <h3 className="text-3xl font-black mt-1 tabular-nums">{focusedMetrics.healthIndex} / 100</h3>
                  </div>
                </div>
                <p className="text-xs font-bold mt-3">
                  {member.name} ({member.id})
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
                <p className="text-xs font-bold text-slate-400 uppercase flex items-center space-x-1.5">
                  <Wallet className="w-3.5 h-3.5 text-amber-500" />
                  <span>Savings Consistency ({focusedMetrics.contributionScore}/35)</span>
                </p>
                <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {formatUGX(member.sharesTotal)}
                </p>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  {focusedMetrics.contributionsCount} deposit(s) • {focusedMetrics.consecutiveMissedMonths} missed month(s)
                </span>
              </div>

              <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
                <p className="text-xs font-bold text-slate-400 uppercase flex items-center space-x-1.5">
                  <Award className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Loan Punctuality ({focusedMetrics.loanScore}/35)</span>
                </p>
                <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {focusedMetrics.activeOrCompletedLoans} Loans
                </p>
                <span
                  className={`text-xs font-semibold ${
                    focusedMetrics.overdueInstallments > 0 ? 'text-rose-500' : 'text-emerald-500'
                  }`}
                >
                  {focusedMetrics.overdueInstallments === 0
                    ? '0 overdue installments'
                    : `${focusedMetrics.overdueInstallments} overdue installment(s)`}
                </span>
              </div>

              <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
                <p className="text-xs font-bold text-slate-400 uppercase flex items-center space-x-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-500" />
                  <span>Meeting Attendance ({focusedMetrics.attendanceScore}/30)</span>
                </p>
                <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {focusedMetrics.attendancePct}%
                </p>
                <span className="text-xs text-blue-500 font-semibold">
                  {focusedMetrics.totalMeetings === 0
                    ? 'No SACCO meetings logged yet'
                    : `${focusedMetrics.attendedMeetings} of ${focusedMetrics.totalMeetings} meetings attended`}
                </span>
              </div>
            </div>
          )}

          {/* Full Committee Health Ranking Matrix */}
          {isCommittee && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                    <span>Committee Health Index Registry</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Click any row to inspect that member’s detailed contribution and loan ledger below.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setHealthFilter('ALL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      healthFilter === 'ALL'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-white'
                    }`}
                  >
                    All ({healthMetricsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHealthFilter('AT_RISK')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      healthFilter === 'AT_RISK'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-rose-400 hover:bg-rose-500/20'
                    }`}
                  >
                    At-Risk &amp; Watchlist ({atRiskMembers.length + watchlistMembers.length})
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase font-bold">
                      <th className="p-3.5">Member &amp; Standing Tier</th>
                      <th className="p-3.5">Attendance Score</th>
                      <th className="p-3.5">Loan Punctuality (35)</th>
                      <th className="p-3.5">Savings Consistency (35)</th>
                      <th className="p-3.5">Health Index</th>
                      <th className="p-3.5">Standing &amp; Risk Signals</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedRows.map((hm) => {
                      const tierRes = computeMemberTierScore(hm.member, contributions, loans);
                      const standingTier = hm.member.standingTier || tierRes.tier;
                      const TierBadgeIcon =
                        standingTier === 'Platinum' || standingTier === 'Gold'
                          ? Crown
                          : standingTier === 'Silver'
                            ? Award
                            : Medal;
                      const tierStyle =
                        standingTier === 'Platinum'
                          ? 'bg-cyan-500/15 text-cyan-500'
                          : standingTier === 'Gold'
                            ? 'bg-amber-500/15 text-amber-500'
                            : standingTier === 'Silver'
                              ? 'bg-slate-400/20 text-slate-400'
                              : 'bg-orange-500/15 text-orange-400';

                      return (
                      <tr
                        key={hm.member.id}
                        onClick={() => setSelectedMemberId(hm.member.id)}
                        className={`cursor-pointer transition ${
                          hm.member.id === effectiveId
                            ? 'bg-amber-500/10'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="p-3.5">
                          <div className="flex items-center space-x-2.5">
                            {hm.member.avatarUrl && hm.member.avatarUrl.startsWith('data:image/') ? (
                              <img
                                src={hm.member.avatarUrl}
                                alt={hm.member.name}
                                className="w-8 h-8 rounded-lg object-cover border border-amber-500/30"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 font-bold flex items-center justify-center">
                                {hm.member.name.charAt(0)}
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <span>{hm.member.name}</span>
                                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${tierStyle}`}>
                                  <TierBadgeIcon className="w-2.5 h-2.5" />
                                  <span>{standingTier}</span>
                                </span>
                              </p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {hm.member.id} • {hm.member.tier} Weekly
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <strong className="text-blue-500">{hm.attendancePct}%</strong> ({hm.attendanceScore}/30)
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {hm.loanScore}/35
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {hm.contributionScore}/35
                        </td>
                        <td className="p-3.5 font-mono font-black text-sm tabular-nums text-slate-900 dark:text-white">
                          {hm.healthIndex} / 100
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                                hm.standing === 'Healthy'
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : hm.standing === 'Watchlist'
                                  ? 'bg-amber-500/15 text-amber-500'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {hm.standing}
                            </span>
                            {hm.riskReasons.length > 0 && (
                              <span className="text-[11px] text-slate-400">
                                {hm.riskReasons.join(' • ')}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Member Details & History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Contribution History — {member.name}
              </h3>
              <div className="space-y-2">
                {memContributions.length === 0 ? (
                  <p className="text-xs text-slate-400">No recorded contributions found.</p>
                ) : (
                  memContributions.map((c) => (
                    <div
                      key={c.id}
                      className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl flex justify-between items-center text-xs"
                    >
                      <div>
                        <span className="font-bold text-amber-600">{c.receiptNumber}</span> • {c.date}
                      </div>
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatUGX(c.shareAmount + c.insuranceAmount + c.penaltyAmount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Loan History &amp; Standing — {member.name}
              </h3>
              <div className="space-y-2">
                {memLoans.length === 0 ? (
                  <p className="text-xs text-slate-400">No loan records found.</p>
                ) : (
                  memLoans.map((l) => (
                    <div
                      key={l.id}
                      className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl flex justify-between items-center text-xs"
                    >
                      <div>
                        <span className="font-bold text-purple-500">{l.id}</span> • {l.purpose} (
                        {formatUGX(l.amountRequested)})
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          l.workflowStage === 'Rejected'
                            ? 'bg-rose-500/15 text-rose-500'
                            : l.workflowStage === 'Waived'
                            ? 'bg-cyan-500/15 text-cyan-400'
                            : 'bg-emerald-500/10 text-emerald-500'
                        }`}
                      >
                        {l.workflowStage}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
