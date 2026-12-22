import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AttachmentFile,
  AuthStatusBlockDetails,
  AuthUser,
  BirthdayCelebrant,
  BirthdayEmailLog,
  Contribution,
  DirectoryMemberEntry,
  DocumentCategory,
  GovernanceAuditLogEntry,
  Loan,
  LoanPenaltyPolicy,
  LoanPenaltyRecord,
  LoanRepaymentRecord,
  LoanRepaymentSubmission,
  LoanWorkflowStage,
  Meeting,
  CalendarCustomEvent,
  MeetingEmailDispatchLog,
  Member,
  MemberDocument,
  MemberPresenceStatus,
  MembershipApplication,
  MembershipWorkflowStage,
  MonthlyContributionTrendPoint,
  MonthlyLoanTrendPoint,
  MonthlySavingsMandate,
  SACCONotification,
  SaccoStatementSummary,
  SmsDispatchLog,
  WelfareClaim,
  WelfareExpenditure,
  WelfareExpenditureCategory,
  MemberBudgetPreferences,
  WelfareWorkflowStage,
  Investment,
  InternalMessage,
  InvestmentReturnEntry,
  EqualProfitDistribution,
  CustomLoyaltyAward,
  LoyaltyMilestoneBadge,
  MemberLoyaltyProfile,
  MemberRightsMap,
  MemberRightsRecord,
  MemberRole,
  PortalAccountMode,
  PortalRole,
  AccountModeContext,
  AdminViewContext,
  COMMITTEE_ROLES,
  ANNUAL_RETAINER_FEE,
  REGISTRATION_FEE,
  MANDATORY_INSURANCE_FEE,
  getShareTierAmount,
  YearEndReconciliationReport,
  NoticeBoardPoll,
  NoticeBoardPost,
  NoticeBoardReply,
  ComplianceDocumentType,
  ComplianceSigningContext,
  MemberComplianceSignature,
  SaccoContactInfo,
} from './types';
import { INITIAL_INVESTMENTS, INITIAL_MESSAGES, SACCO_CONTACT_INFO } from './data/mockData';
import { resolveSaccoBrand, setActiveSaccoContactInfo, setActiveSaccoMembers } from './utils/saccoLetterhead';
import { AuthScreen } from './components/AuthScreen';
import { CredentialsModal } from './components/CredentialsModal';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { MembersLedger } from './components/MembersLedger';
import { MembershipTab } from './components/MembershipTab';
import { ContributionsTab } from './components/ContributionsTab';
import { PaymentVouchersTab } from './components/PaymentVouchersTab';
import { MemberPerformanceTab } from './components/MemberPerformanceTab';
import { LoansTab } from './components/LoansTab';
import { WelfareTab } from './components/WelfareTab';
import { DocumentRepositoryTab } from './components/DocumentRepositoryTab';
import { ConstitutionViewer } from './components/ConstitutionViewer';
import { ComplianceDocsTab } from './components/ComplianceDocsTab';
import { MeetingsTab } from './components/MeetingsTab';
import { FinancialStatementsTab } from './components/FinancialStatementsTab';
import { InvestmentsTab } from './components/InvestmentsTab';
import { BudgetPlannerTab } from './components/BudgetPlannerTab';
import { LoyaltyProgramTab } from './components/LoyaltyProgramTab';
import { MailboxTab } from './components/MailboxTab';
import { ManagementCommitteeTab } from './components/ManagementCommitteeTab';
import { VotingTab } from './components/VotingTab';
import { FloatingAiAssistant } from './components/FloatingAiAssistant';
import { DividendEngineModal } from './components/DividendEngineModal';
import { ComplianceScannerModal } from './components/ComplianceScannerModal';
import { DigitalPassbookModal } from './components/DigitalPassbookModal';
import { QuickSearchActionItem, QuickSearchModal } from './components/QuickSearchModal';
import { MyAccessRightsModal } from './components/MyAccessRightsModal';
import { ApplicationStatusTracker } from './components/ApplicationStatusTracker';
import { MembersDirectoryTab } from './components/MembersDirectoryTab';
import { SaccoCalendarTab } from './components/SaccoCalendarTab';
import { NoticeBoardTab } from './components/NoticeBoardTab';
import { BASE_MEMBER_RIGHTS, getPortalAccessFlags } from './utils/memberRights';
import { computeSaccoStatementSummary } from './utils/financialYear';
import { evaluateMemberLoginStatus } from './utils/memberStatus';
import {
  getCommitteeRoutingFlags,
  getInitialWelfareWorkflowState,
  getNextLoanStageAfterGuarantor,
  getNextMembershipStageAfterRecommender,
  getNextMembershipStageAfterTreasurer,
  getNextWelfareStageAfterCoordinator,
  resolveLoanApplicantRole,
  resolveMembershipApplicantRole,
  resolveWelfareApplicantRole,
} from './utils/approvalRouting';
import { getLoanTotals } from './utils/loanSchedule';
import { trigger24HourCommitteeAlertScan } from './services/meetingReminderService';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  enqueueOfflineMutation,
  flushOfflineSyncQueue,
  getQueuedMutations,
  getQueuedResourceIds,
  listCachedProfiles,
  listOfflineAuthCredentials,
  loadAllPortalSnapshots,
  loadPortalSnapshot,
  loadPublicRecommendersCache,
  normalizeOfflineLookupIdentifier,
  saveOfflineAuthCredential,
  savePortalSnapshot,
  savePublicRecommendersCache,
  verifyOfflineAuthCredential,
} from './services/offlineSyncService';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  DollarSign,
  TrendingUp,
  Award,
  HeartHandshake,
  FolderLock,
  BookOpen,
  Calendar,
  Loader2,
  AlertCircle,
  CheckCircle2,
  WifiOff,
  X,
  Mail,
  Vote,
  FileSearch,
  Contact,
  CalendarDays,
  Megaphone,
  FileText,
  Calculator,
  ShieldCheck,
  ChevronRight,
  FileSignature,
} from 'lucide-react';

interface PortalPayload {
  user: AuthUser;
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  membershipApps: MembershipApplication[];
  meetings: Meeting[];
  calendarEvents?: CalendarCustomEvent[];
  dismissedCalendarEventIds?: string[];
  investments?: Investment[];
  notifications: SACCONotification[];
  internalMessages?: InternalMessage[];
  memberDocuments?: MemberDocument[];
  meetingEmailLogs?: MeetingEmailDispatchLog[];
  smsLogs?: SmsDispatchLog[];
  loanPenaltyPolicy?: LoanPenaltyPolicy;
  loanPenaltyLogs?: LoanPenaltyRecord[];
  savingsMandates?: MonthlySavingsMandate[];
  governanceAuditLogs?: GovernanceAuditLogEntry[];
  presence?: MemberPresenceStatus[];
  monthlyContributionTrends: MonthlyContributionTrendPoint[];
  loanPortfolioTrends: MonthlyLoanTrendPoint[];
  currentMonthBirthdays?: BirthdayCelebrant[];
  birthdayEmailLogs?: BirthdayEmailLog[];
  directoryMembers?: DirectoryMemberEntry[];
  saccoStatementSummary?: SaccoStatementSummary;
  investmentReturns?: InvestmentReturnEntry[];
  equalProfitDistributions?: EqualProfitDistribution[];
  customLoyaltyAwards?: CustomLoyaltyAward[];
  loyaltyProfiles?: MemberLoyaltyProfile[];
  memberRights?: MemberRightsRecord[];
  yearEndReconciliationReports?: YearEndReconciliationReport[];
  noticeBoardPosts?: NoticeBoardPost[];
  memberComplianceSignatures?: MemberComplianceSignature[];
  adminViewContext?: AdminViewContext;
  accountModeContext?: AccountModeContext;
  aggregateTotals: {
    totalSharePool: number;
    totalInsurancePool: number;
    totalSaccoPool?: number;
    activeMembersCount: number;
  };
}

export default function App() {
  const isOnline = useOnlineStatus();

  // Authentication & Session State (token kept strictly in React memory)
  const [authStatusLoaded, setAuthStatusLoaded] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState(false);
  const [passcodeConfigured, setPasscodeConfigured] = useState(false);
  const [hasMembers, setHasMembers] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [trueAuthUser, setTrueAuthUser] = useState<AuthUser | null>(null);
  const [adminViewAsId, setAdminViewAsId] = useState<string | null>(null);
  const [adminViewContext, setAdminViewContext] = useState<AdminViewContext | null>(null);
  const [accountMode, setAccountMode] = useState<PortalAccountMode>('management');
  const [accountModeContext, setAccountModeContext] = useState<AccountModeContext | null>(null);
  const [isSwitchingAccountMode, setIsSwitchingAccountMode] = useState(false);
  const [isOfflineSession, setIsOfflineSession] = useState(false);

  // Light / Dark Theme State (persisted in localStorage)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('grch_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      document.documentElement.style.colorScheme = theme;
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('grch_theme', theme);
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Offline cache & sync queue state
  const [cachedProfiles, setCachedProfiles] = useState<
    { userId: string; userName: string; userRole: string; savedAt: string }[]
  >([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [queuedResourceIds, setQueuedResourceIds] = useState<Set<string>>(new Set());
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Public Prospective Member Applicant Mode
  const [publicMode, setPublicMode] = useState<'membership_app' | 'status_tracker' | null>(null);
  const [publicRecommenders, setPublicRecommenders] = useState<DirectoryMemberEntry[]>([]);
  const [saccoContactInfo, setSaccoContactInfo] = useState<SaccoContactInfo>(SACCO_CONTACT_INFO);

  useEffect(() => {
    fetch('/api/constitution')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.contactInfo && typeof data.contactInfo === 'object') {
          setSaccoContactInfo(data.contactInfo);
          setActiveSaccoContactInfo(data.contactInfo);
        }
      })
      .catch(() => {});
  }, []);

  // Role-filtered Portal State
  const [loadingPortal, setLoadingPortal] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [directoryMembers, setDirectoryMembers] = useState<DirectoryMemberEntry[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [welfareClaims, setWelfareClaims] = useState<WelfareClaim[]>([]);
  const [welfareExpenditures, setWelfareExpenditures] = useState<WelfareExpenditure[]>([]);
  const [membershipApps, setMembershipApps] = useState<MembershipApplication[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarCustomEvent[]>([]);
  const [dismissedCalendarEventIds, setDismissedCalendarEventIds] = useState<string[]>([]);
  const [investments, setInvestments] = useState<Investment[]>(INITIAL_INVESTMENTS);
  const [messages, setMessages] = useState<InternalMessage[]>(INITIAL_MESSAGES);
  const [notifications, setNotifications] = useState<SACCONotification[]>([]);
  const [memberDocuments, setMemberDocuments] = useState<MemberDocument[]>([]);
  const [meetingEmailLogs, setMeetingEmailLogs] = useState<MeetingEmailDispatchLog[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsDispatchLog[]>([]);
  const [loanPenaltyPolicy, setLoanPenaltyPolicy] = useState<LoanPenaltyPolicy>({
    enabled: true,
    mode: 'Percentage',
    percentageRate: 5,
    flatFeeAmount: 25000,
    gracePeriodDays: 0,
  });
  const [loanPenaltyLogs, setLoanPenaltyLogs] = useState<LoanPenaltyRecord[]>([]);
  const [savingsMandates, setSavingsMandates] = useState<MonthlySavingsMandate[]>([]);
  const [governanceAuditLogs, setGovernanceAuditLogs] = useState<GovernanceAuditLogEntry[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [authBlockedNotice, setAuthBlockedNotice] = useState<{
    error: string;
    statusDetails?: AuthStatusBlockDetails | null;
  } | null>(null);
  const [monthlyContributionTrends, setMonthlyContributionTrends] = useState<
    MonthlyContributionTrendPoint[]
  >([]);
  const [loanPortfolioTrends, setLoanPortfolioTrends] = useState<MonthlyLoanTrendPoint[]>([]);
  const [currentMonthBirthdays, setCurrentMonthBirthdays] = useState<BirthdayCelebrant[]>([]);
  const [birthdayEmailLogs, setBirthdayEmailLogs] = useState<BirthdayEmailLog[]>([]);
  const [saccoStatementSummary, setSaccoStatementSummary] = useState<SaccoStatementSummary | undefined>(undefined);
  const [investmentReturns, setInvestmentReturns] = useState<InvestmentReturnEntry[]>([]);
  const [equalProfitDistributions, setEqualProfitDistributions] = useState<EqualProfitDistribution[]>([]);
  const [customLoyaltyAwards, setCustomLoyaltyAwards] = useState<CustomLoyaltyAward[]>([]);
  const [loyaltyProfiles, setLoyaltyProfiles] = useState<MemberLoyaltyProfile[]>([]);
  const [memberRights, setMemberRights] = useState<MemberRightsRecord[]>([]);
  const [yearEndReconciliationReports, setYearEndReconciliationReports] = useState<YearEndReconciliationReport[]>([]);
  const [noticeBoardPosts, setNoticeBoardPosts] = useState<NoticeBoardPost[]>([]);
  const [complianceSignatures, setComplianceSignatures] = useState<MemberComplianceSignature[]>([]);
  const [eligibleVotersCount, setEligibleVotersCount] = useState<number>(0);
  const [aggregateTotals, setAggregateTotals] = useState<{
    totalSharePool: number;
    totalInsurancePool: number;
    totalSaccoPool?: number;
    activeMembersCount: number;
  }>({ totalSharePool: 0, totalInsurancePool: 0, totalSaccoPool: 0, activeMembersCount: 0 });

  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [expandedNavGroup, setExpandedNavGroup] = useState<'members' | 'contributions' | 'governance' | null>(null);
  const [saccoStartDate, setSaccoStartDate] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('grch_sacco_start_date');
      return saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : '2025-01-01';
    } catch {
      return '2025-01-01';
    }
  });
  const handleUpdateSaccoStartDate = useCallback((nextDate: string) => {
    const isSysAdmin =
      authUser?.role === 'System Admin' ||
      authUser?.id === 'SYSADMIN';
    if (!isSysAdmin) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setSaccoStartDate(nextDate);
    try {
      localStorage.setItem('grch_sacco_start_date', nextDate);
    } catch {
      // ignore storage quota errors
    }
  }, [authUser]);
  const [membersSubTab, setMembersSubTab] = useState<'register' | 'directory' | 'committee'>('directory');
  const [requestedCommitteeSubTab, setRequestedCommitteeSubTab] = useState<
    'officers' | 'activation_codes' | 'audit_log' | 'member_rights' | undefined
  >(undefined);
  const [financeSubTab, setFinanceSubTab] = useState<'contributions' | 'vouchers' | 'statements' | 'investments' | 'budget_planner'>('contributions');
  const [governanceSubTab, setGovernanceSubTab] = useState<'voting' | 'welfare' | 'documents' | 'constitution' | 'compliance_docs' | 'mailbox'>('voting');
  const [requestedVotingSubTab, setRequestedVotingSubTab] = useState<'ballot' | 'agm_polls' | undefined>(undefined);

  const navigateToSection = useCallback((target: string) => {
    if (target === 'member_rights') {
      setActiveTab('members');
      setMembersSubTab('committee');
      setRequestedCommitteeSubTab('member_rights');
      setExpandedNavGroup('members');
      return;
    }
    if (target === 'management_committee') {
      setActiveTab('members');
      setMembersSubTab('committee');
      setRequestedCommitteeSubTab('officers');
      setExpandedNavGroup('members');
      return;
    }
    if (target === 'directory') {
      setActiveTab('members');
      setMembersSubTab('directory');
      setExpandedNavGroup('members');
      return;
    }
    if (target === 'members') {
      setActiveTab('members');
      setMembersSubTab('register');
      setExpandedNavGroup('members');
      return;
    }
    if (target === 'performance' || target === 'loyalty') {
      setActiveTab(target);
      setExpandedNavGroup('members');
      return;
    }
    if (target === 'vouchers' || target === 'statements' || target === 'investments' || target === 'budget_planner') {
      setActiveTab('contributions');
      setFinanceSubTab(target);
      setExpandedNavGroup('contributions');
      return;
    }
    if (target === 'contributions') {
      setActiveTab('contributions');
      setFinanceSubTab('contributions');
      setExpandedNavGroup('contributions');
      return;
    }
    if (
      target === 'voting' ||
      target === 'welfare' ||
      target === 'documents' ||
      target === 'constitution' ||
      target === 'compliance_docs' ||
      target === 'mailbox'
    ) {
      if (target === 'voting') setRequestedVotingSubTab(undefined);
      setActiveTab('governance');
      setGovernanceSubTab(target);
      setExpandedNavGroup('governance');
      return;
    }
    if (target === 'settings') {
      setActiveTab('dashboard');
      setExpandedNavGroup(null);
      return;
    }
    setActiveTab(target);
    setExpandedNavGroup(null);
  }, []);

  const handleMainNavGroupClick = useCallback(
    (group: 'members' | 'contributions' | 'governance') => {
      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
      if (group === 'members') {
        const alreadyInMembersGroup =
          activeTab === 'members' || activeTab === 'performance' || activeTab === 'loyalty';
        if (!alreadyInMembersGroup || isMobileViewport) {
          setActiveTab('members');
          setExpandedNavGroup('members');
          return;
        }
      } else if (group === 'contributions') {
        if (activeTab !== 'contributions' || isMobileViewport) {
          setActiveTab('contributions');
          setExpandedNavGroup('contributions');
          return;
        }
      } else if (group === 'governance') {
        if (activeTab !== 'governance' || isMobileViewport) {
          setActiveTab('governance');
          setExpandedNavGroup('governance');
          return;
        }
      }
      setExpandedNavGroup((prev) => (prev === group ? null : group));
    },
    [activeTab]
  );

  // Modal states
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [isWelfareModalOpen, setIsWelfareModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isCredentialsModalOpen, setIsCredentialsModalOpen] = useState(false);
  const [isDividendModalOpen, setIsDividendModalOpen] = useState(false);
  const [isComplianceModalOpen, setIsComplianceModalOpen] = useState(false);
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [isMyRightsModalOpen, setIsMyRightsModalOpen] = useState(false);
  const [passbookTargetMember, setPassbookTargetMember] = useState<Member | null>(null);

  // Global Ctrl+K / Cmd+K Quick Search Shortcut Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing inside an open textarea/contenteditable unless they explicitly press Ctrl+K/Cmd+K
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const refreshOfflineMeta = useCallback(async () => {
    const [profiles, queue, ids] = await Promise.all([
      listCachedProfiles(),
      getQueuedMutations(),
      getQueuedResourceIds(),
    ]);
    setCachedProfiles(profiles);
    setPendingSyncCount(queue.length);
    setQueuedResourceIds(ids);
  }, []);

  const getAuthHeaders = useCallback(
    (
      token: string,
      includeJson = false,
      viewAsOverride?: string | null,
      accountModeOverride?: PortalAccountMode
    ): Record<string, string> => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      if (includeJson) {
        headers['Content-Type'] = 'application/json';
      }
      const effectiveViewAs = viewAsOverride !== undefined ? viewAsOverride : adminViewAsId;
      if (trueAuthUser?.role === 'System Admin' && effectiveViewAs && effectiveViewAs !== 'SYSADMIN') {
        headers['X-Admin-View-As'] = effectiveViewAs;
      }
      const effectiveMode = accountModeOverride !== undefined ? accountModeOverride : accountMode;
      headers['X-Portal-Account-Mode'] = effectiveMode;
      return headers;
    },
    [adminViewAsId, trueAuthUser, accountMode]
  );

  const applyPortalPayload = useCallback(
    (data: PortalPayload, persist = true) => {
      setAuthUser(data.user);
      setAdminViewContext(data.adminViewContext || null);
      setAccountModeContext(data.accountModeContext || null);
      if (data.accountModeContext) {
        setAccountMode(data.accountModeContext.activeMode);
      } else {
        setAccountMode(
          data.user?.role === 'System Admin' || data.user?.id === 'SYSADMIN'
            ? 'management'
            : 'member'
        );
      }
      if (data.adminViewContext?.isSystemAdmin) {
        setAdminViewAsId(
          data.adminViewContext.isImpersonating ? data.adminViewContext.activeViewId : null
        );
      } else {
        setAdminViewAsId(null);
      }
      setMembers(data.members);
      setActiveSaccoMembers(data.members);
      setContributions(data.contributions);
      setLoans(data.loans);
      setWelfareClaims(data.welfareClaims);
      setWelfareExpenditures(data.welfareExpenditures || []);
      setMembershipApps(data.membershipApps);
      setMeetings(data.meetings);
      setCalendarEvents(data.calendarEvents || []);
      setDismissedCalendarEventIds(data.dismissedCalendarEventIds || []);
      if (Array.isArray(data.investments)) setInvestments(data.investments);
      setNotifications(data.notifications);
      if (Array.isArray(data.internalMessages)) setMessages(data.internalMessages);
      setMemberDocuments(data.memberDocuments || []);
      setMeetingEmailLogs(data.meetingEmailLogs || []);
      setSmsLogs(data.smsLogs || []);
      if (data.loanPenaltyPolicy) setLoanPenaltyPolicy(data.loanPenaltyPolicy);
      setLoanPenaltyLogs(data.loanPenaltyLogs || []);
      setSavingsMandates(data.savingsMandates || []);
      setGovernanceAuditLogs(data.governanceAuditLogs || []);
      setMonthlyContributionTrends(data.monthlyContributionTrends);
      setLoanPortfolioTrends(data.loanPortfolioTrends);
      setCurrentMonthBirthdays(data.currentMonthBirthdays || []);
      setBirthdayEmailLogs(data.birthdayEmailLogs || []);
      setDirectoryMembers(data.directoryMembers || []);
      setSaccoStatementSummary(data.saccoStatementSummary);
      setInvestmentReturns(data.investmentReturns || []);
      setEqualProfitDistributions(data.equalProfitDistributions || []);
      setCustomLoyaltyAwards(data.customLoyaltyAwards || []);
      setLoyaltyProfiles(data.loyaltyProfiles || []);
      setMemberRights(data.memberRights || []);
      setYearEndReconciliationReports(data.yearEndReconciliationReports || []);
      setNoticeBoardPosts(data.noticeBoardPosts || []);
      setComplianceSignatures(data.memberComplianceSignatures || []);
      setEligibleVotersCount(
        data.members.filter((m) => m.status === 'Active' && m.role !== 'System Admin').length
      );
      setAggregateTotals(data.aggregateTotals);

      if (
        persist &&
        data.user &&
        !data.adminViewContext?.isImpersonating &&
        data.accountModeContext?.activeMode !== 'member'
      ) {
        savePortalSnapshot({
          userId: data.user.id,
          userName: data.user.name,
          userRole: data.user.role,
          payload: data,
          savedAt: new Date().toISOString(),
        }).then(() => {
          refreshOfflineMeta();
        });
      }
    },
    [refreshOfflineMeta]
  );

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = await res.json();
        setAdminClaimed(Boolean(data.adminClaimed));
        setPasscodeConfigured(Boolean(data.passcodeConfigured));
        setHasMembers(Boolean(data.hasMembers));
      }
    } catch {
      // Offline startup: allow cached profiles / offline credentials / public offline mode without blocking UI
      const [profiles, creds] = await Promise.all([
        listCachedProfiles(),
        listOfflineAuthCredentials(),
      ]);
      if (profiles.length > 0 || creds.length > 0) {
        setAdminClaimed(true);
        setHasMembers(true);
      }
    } finally {
      setAuthStatusLoaded(true);
    }
  }, []);

  const fetchPortalData = useCallback(
    async (
      token: string,
      viewAsOverride?: string | null,
      accountModeOverride?: PortalAccountMode
    ) => {
      setLoadingPortal(true);
      try {
        const res = await fetch('/api/portal-data', {
          headers: getAuthHeaders(token, false, viewAsOverride, accountModeOverride),
        });
        if (res.ok) {
          const data: PortalPayload = await res.json();
          applyPortalPayload(data);
        } else if (res.status === 401 || res.status === 403) {
          const errData = await res.json().catch(() => null);
          if (res.status === 403 && errData?.error) {
            setAuthBlockedNotice({
              error: errData.error,
              statusDetails: errData.statusDetails || null,
            });
          }
          setAuthToken(null);
          setAuthUser(null);
          setTrueAuthUser(null);
          setAdminViewAsId(null);
          setAdminViewContext(null);
          setAccountMode('management');
          setAccountModeContext(null);
        }
      } catch {
        // Ignore transient network errors when offline
      } finally {
        setLoadingPortal(false);
      }
    },
    [applyPortalPayload, getAuthHeaders]
  );

  const isSyncingRef = useRef(false);

  const handleRunSync = useCallback(
    async (tokenOverride?: string | null) => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : authToken;
      setIsSyncing(true);
      try {
        const result = await flushOfflineSyncQueue(effectiveToken);
        setPendingSyncCount(result.remainingCount);
        if (result.latestPortalData && typeof result.latestPortalData === 'object' && 'members' in result.latestPortalData) {
          applyPortalPayload(result.latestPortalData as PortalPayload);
        } else if (result.syncedCount > 0 && effectiveToken) {
          await fetchPortalData(effectiveToken);
        }

        if (result.syncedCount > 0) {
          setSyncNotice(
            `Automatically synced ${result.syncedCount} offline ${
              result.syncedCount === 1 ? 'change' : 'changes'
            } with the SACCO server.`
          );
        } else if (result.lastError) {
          setSyncNotice(result.lastError);
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
        await refreshOfflineMeta();
      }
    },
    [authToken, applyPortalPayload, fetchPortalData, refreshOfflineMeta]
  );

  const applyPresenceList = useCallback((presenceList: MemberPresenceStatus[]) => {
    if (!Array.isArray(presenceList)) return;
    const byId = new Map<string, MemberPresenceStatus>();
    for (const item of presenceList) {
      byId.set(item.memberId, item);
    }
    setMembers((prev) => {
      let changed = false;
      const next = prev.map((m) => {
        const p = byId.get(m.id);
        if (!p) return m;
        if (m.isOnline === p.isOnline && m.lastSeenAt === p.lastSeenAt) {
          return m;
        }
        changed = true;
        return { ...m, isOnline: p.isOnline, lastSeenAt: p.lastSeenAt };
      });
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    fetchAuthStatus();
    refreshOfflineMeta();
  }, [fetchAuthStatus, refreshOfflineMeta]);

  useEffect(() => {
    if (!isOnline) return;
    fetchAuthStatus();
    getQueuedMutations().then((queue) => {
      if (queue.length > 0 && (authToken || queue.some((q) => q.isPublic))) {
        handleRunSync(authToken);
      }
    });
  }, [isOnline, authToken, fetchAuthStatus, handleRunSync]);

  // Real-time Member Online Status stream (SSE over authenticated fetch) + 25s heartbeat
  useEffect(() => {
    if (!isOnline || !authToken || isOfflineSession) {
      setMembers((prev) =>
        prev.some((m) => m.isOnline)
          ? prev.map((m) => (m.isOnline ? { ...m, isOnline: false } : m))
          : prev
      );
      return;
    }
    const controller = new AbortController();

    const startStream = async () => {
      try {
        const res = await fetch('/api/presence/stream', {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((line) => line.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine.slice(6));
              if (Array.isArray(parsed?.presence)) {
                applyPresenceList(parsed.presence);
              }
            } catch {
              // ignore malformed SSE frame
            }
          }
        }
      } catch {
        // aborted or disconnected
      }
    };

    void startStream();

    const heartbeatTimer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/presence/heartbeat', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.presence)) {
            applyPresenceList(data.presence);
          }
        }
      } catch {
        // transient network hiccup
      }
    }, 25000);

    return () => {
      controller.abort();
      window.clearInterval(heartbeatTimer);
    };
  }, [isOnline, authToken, isOfflineSession, applyPresenceList]);

  const handleAuthSuccess = async (token: string, user: AuthUser) => {
    setAuthBlockedNotice(null);
    setAuthToken(token);
    setAuthUser(user);
    setTrueAuthUser(user);
    setAdminViewAsId(null);
    setAdminViewContext(null);
    setAccountMode('management');
    setAccountModeContext(null);
    setIsOfflineSession(false);
    setPublicMode(null);
    setAdminClaimed(true);
    setActiveTab('dashboard');
    setExpandedNavGroup(null);

    const queue = await getQueuedMutations();
    if (queue.length > 0) {
      await handleRunSync(token);
    }
    await fetchPortalData(token, null, 'management');
  };

  const handleEnterOfflineProfile = async (userId: string) => {
    const snapshot = await loadPortalSnapshot<PortalPayload>(userId);
    if (!snapshot) {
      setApiError('Cached offline snapshot could not be loaded for this account.');
      return;
    }
    const cachedMember = snapshot.payload.members?.find((m) => m.id === userId);
    if (userId !== 'SYSADMIN' && cachedMember) {
      const statusCheck = evaluateMemberLoginStatus(cachedMember);
      if (!statusCheck.allowed) {
        setAuthBlockedNotice({
          error: statusCheck.error,
          statusDetails: statusCheck.details,
        });
        return;
      }
    }
    setAuthBlockedNotice(null);
    setAuthToken(null);
    setTrueAuthUser(snapshot.payload.user);
    setAdminViewAsId(null);
    setAdminViewContext(null);
    setAccountMode('management');
    setAccountModeContext(null);
    setIsOfflineSession(true);
    setPublicMode(null);
    setActiveTab('dashboard');
    setExpandedNavGroup(null);
    applyPortalPayload(snapshot.payload, false);
    setSyncNotice(
      `Loaded cached offline portal snapshot (${new Date(snapshot.savedAt).toLocaleString()}). Any updates you make will sync automatically once reconnected.`
    );
  };

  const handleOfflineLogin = async (
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; statusDetails?: AuthStatusBlockDetails | null }> => {
    const verification = await verifyOfflineAuthCredential(identifier, password);

    if (verification.status === 'wrong_password') {
      return {
        ok: false,
        error:
          'Incorrect password for offline login. Please enter the password last used online on this device.',
      };
    }

    const allSnapshots = await loadAllPortalSnapshots<PortalPayload>();

    if (verification.status === 'not_found') {
      if (allSnapshots.length === 0) {
        return {
          ok: false,
          error:
            'No cached offline portal data found on this device. Connect online once and sign in to enable offline login.',
        };
      }
      const candidates = normalizeOfflineLookupIdentifier(identifier);
      const isSysAdminAttempt = candidates.some((c) => c.toUpperCase() === 'SYSADMIN');
      const knownMember = allSnapshots
        .flatMap((snap) => snap.payload.members || [])
        .find((m) =>
          candidates.some(
            (c) =>
              c.toUpperCase() === m.id.toUpperCase() ||
              (m.email && c.toLowerCase() === m.email.toLowerCase()) ||
              (m.admissionNo && c.toUpperCase() === m.admissionNo.toUpperCase())
          )
        );
      if (isSysAdminAttempt || knownMember) {
        return {
          ok: false,
          error:
            'This account is not yet unlocked for offline password sign-in on this device. Connect online and sign in once (or open one of the cached offline profiles below).',
        };
      }
      return {
        ok: false,
        error:
          'No offline login credentials found for that ID on this device. Connect online to verify or sign in with a previously synced account.',
      };
    }

    const cred = verification.credential!;
    const snapshot = await loadPortalSnapshot<PortalPayload>(cred.userId);
    let snapshotSavedAt = snapshot?.savedAt || new Date().toISOString();
    let targetPayload: PortalPayload | null = snapshot?.payload || null;

    if (!targetPayload) {
      const donorSnapshot = allSnapshots[0];
      if (!donorSnapshot) {
        return {
          ok: false,
          error:
            'Credentials verified, but no cached SACCO portal snapshot is stored on this device yet. Connect online once to download portal data.',
        };
      }
      snapshotSavedAt = donorSnapshot.savedAt;
      const donor = donorSnapshot.payload;
      const matchedMember = donor.members?.find(
        (m) => m.id.toUpperCase() === cred.userId.toUpperCase()
      );
      const resolvedRole = (matchedMember?.role || cred.userRole || 'Member') as PortalRole;
      const isCommitteeRole =
        resolvedRole === 'System Admin' || COMMITTEE_ROLES.includes(resolvedRole as MemberRole);
      const matchedRightsRecord = donor.memberRights?.find(
        (r) => r.memberId.toUpperCase() === cred.userId.toUpperCase()
      );
      const syntheticUser: AuthUser = {
        id: cred.userId,
        name: matchedMember?.name || cred.userName || cred.userId,
        role: resolvedRole,
        email: matchedMember?.email || cred.email || '',
        isCommittee: isCommitteeRole,
        effectiveRights:
          resolvedRole === 'System Admin'
            ? undefined
            : matchedMember?.effectiveRights ||
              matchedRightsRecord?.rights ||
              BASE_MEMBER_RIGHTS,
      };

      if (cred.userId === 'SYSADMIN' || isCommitteeRole) {
        targetPayload = {
          ...donor,
          user: syntheticUser,
          adminViewContext: undefined,
          accountModeContext: undefined,
        };
      } else {
        const upperId = cred.userId.toUpperCase();
        targetPayload = {
          ...donor,
          user: syntheticUser,
          contributions: (donor.contributions || []).filter(
            (c) => c.memberId.toUpperCase() === upperId
          ),
          loans: (donor.loans || []).filter(
            (l) =>
              l.borrowerId?.toUpperCase() === upperId ||
              l.guarantorId?.toUpperCase() === upperId ||
              l.submittedById?.toUpperCase() === upperId
          ),
          welfareClaims: (donor.welfareClaims || []).filter(
            (w) => w.memberId.toUpperCase() === upperId
          ),
          savingsMandates: (donor.savingsMandates || []).filter(
            (m) => m.memberId.toUpperCase() === upperId
          ),
          adminViewContext: undefined,
          accountModeContext: undefined,
        };
      }

      await savePortalSnapshot({
        userId: syntheticUser.id,
        userName: syntheticUser.name,
        userRole: syntheticUser.role,
        payload: targetPayload,
        savedAt: snapshotSavedAt,
      });
      await refreshOfflineMeta();
    }

    const targetMember = targetPayload.members?.find(
      (m) => m.id.toUpperCase() === cred.userId.toUpperCase()
    );
    if (cred.userId !== 'SYSADMIN' && targetMember) {
      const statusCheck = evaluateMemberLoginStatus(targetMember);
      if (!statusCheck.allowed) {
        setAuthBlockedNotice({
          error: statusCheck.error,
          statusDetails: statusCheck.details,
        });
        return {
          ok: false,
          error: statusCheck.error,
          statusDetails: statusCheck.details,
        };
      }
    }

    setAuthBlockedNotice(null);
    setAuthToken(null);
    setTrueAuthUser(targetPayload.user);
    setAdminViewAsId(null);
    setAdminViewContext(null);
    setAccountMode('management');
    setAccountModeContext(null);
    setIsOfflineSession(true);
    setPublicMode(null);
    setAdminClaimed(true);
    setHasMembers(true);
    setActiveTab('dashboard');
    setExpandedNavGroup(null);
    applyPortalPayload(targetPayload, false);
    setSyncNotice(
      `Signed in offline as ${targetPayload.user.name} (${targetPayload.user.id}) using cached SACCO data from ${new Date(snapshotSavedAt).toLocaleString()}. Any changes made will sync automatically when online.`
    );
    return { ok: true };
  };

  const handleEnterPublicPortal = async (tab: 'membership_app' | 'status_tracker') => {
    setPublicMode(tab);
    setActiveTab(tab);
    try {
      const res = await fetch('/api/public/recommenders');
      if (res.ok) {
        const data = await res.json();
        const recs = data.recommenders || [];
        setPublicRecommenders(recs);
        await savePublicRecommendersCache(recs);
        return;
      }
    } catch {
      // Offline fallback below
    }
    const cachedRecs = await loadPublicRecommendersCache<DirectoryMemberEntry>();
    setPublicRecommenders(cachedRecs);
  };

  const handleLogout = () => {
    if (authToken && navigator.onLine && !isOfflineSession) {
      fetch('/api/presence/offline', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setAuthUser(null);
    setTrueAuthUser(null);
    setAdminViewAsId(null);
    setAdminViewContext(null);
    setAccountMode('management');
    setAccountModeContext(null);
    setYearEndReconciliationReports([]);
    setNoticeBoardPosts([]);
    setComplianceSignatures([]);
    setIsOfflineSession(false);
    setPublicMode(null);
    setMembers([]);
    setDirectoryMembers([]);
    setContributions([]);
    setLoans([]);
    setWelfareClaims([]);
    setMembershipApps([]);
    setMeetings([]);
    setCalendarEvents([]);
    setDismissedCalendarEventIds([]);
    setNotifications([]);
    setMemberDocuments([]);
    setMeetingEmailLogs([]);
    setSmsLogs([]);
    setLoanPenaltyLogs([]);
    setSavingsMandates([]);
    setBirthdayEmailLogs([]);
    setApiError(null);
    setAuthBlockedNotice(null);
    setSyncNotice(null);
    setIsCredentialsModalOpen(false);
    fetchAuthStatus();
    refreshOfflineMeta();
  };

  const handleSwitchAdminView = async (targetMemberId: string | null) => {
    if (!authToken || trueAuthUser?.role !== 'System Admin') return;
    const normalizedTarget = targetMemberId && targetMemberId !== 'SYSADMIN' ? targetMemberId : null;
    setApiError(null);
    setAdminViewAsId(normalizedTarget);
    setAccountMode('management');
    await fetchPortalData(authToken, normalizedTarget, 'management');
  };

  const handleSwitchAccountMode = async (targetMode: PortalAccountMode) => {
    const canToggle =
      Boolean(accountModeContext?.canToggle) ||
      Boolean(trueAuthUser && COMMITTEE_ROLES.includes(trueAuthUser.role as MemberRole));
    if (!canToggle) return;
    if (targetMode === accountMode && accountModeContext?.activeMode === targetMode) return;

    setApiError(null);
    if (targetMode === 'management') {
      setIsLoanModalOpen(false);
      setIsWelfareModalOpen(false);
    }
    if (authToken && navigator.onLine && !isOfflineSession) {
      setIsSwitchingAccountMode(true);
      setAccountMode(targetMode);
      try {
        await fetchPortalData(authToken, adminViewAsId, targetMode);
      } finally {
        setIsSwitchingAccountMode(false);
      }
      return;
    }

    // Offline snapshot fallback: preserve member vs management rights cleanly
    if (!authUser) return;
    const committeeRole =
      accountModeContext?.committeeRole ||
      (trueAuthUser && COMMITTEE_ROLES.includes(trueAuthUser.role as MemberRole)
        ? trueAuthUser.role
        : authUser.role);
    const committeeRights =
      accountModeContext?.committeeRights ||
      trueAuthUser?.effectiveRights ||
      authUser.effectiveRights ||
      { ...BASE_MEMBER_RIGHTS };

    setAccountMode(targetMode);
    setAccountModeContext({
      canToggle: true,
      activeMode: targetMode,
      committeeRole,
      committeeRights,
      memberRights: { ...BASE_MEMBER_RIGHTS },
    });
    if (targetMode === 'member') {
      setAuthUser({
        ...authUser,
        role: 'Member',
        isCommittee: false,
        effectiveRights: { ...BASE_MEMBER_RIGHTS },
      });
    } else {
      setAuthUser({
        ...authUser,
        role: committeeRole,
        isCommittee: true,
        effectiveRights: { ...committeeRights },
      });
    }
  };

  const applyOptimisticMutation = (url: string, method: string, body?: unknown) => {
    let nextMembers = members;
    let nextContributions = contributions;
    let nextLoans = loans;
    let nextWelfare = welfareClaims;
    let nextApps = membershipApps;
    let nextWelfareExp = welfareExpenditures;
    let nextMeetings = meetings;
    let nextCalendarEvents = calendarEvents;
    let nextDismissedCalendarIds = dismissedCalendarEventIds;
    let nextNotifications = notifications;
    let nextDocs = memberDocuments;
    let nextSmsLogs = smsLogs;
    let nextSavingsMandates = savingsMandates;
    let nextTotals = aggregateTotals;

    if (url === '/api/members' && method === 'POST' && body && typeof body === 'object') {
      const payloadMem = body as Partial<Member> & { starterPassword?: string };
      const nextNum = members.filter((m) => m.id !== 'SYSADMIN').length + 1;
      const roleVal = (payloadMem.role || 'Member') as Member['role'];
      const tierVal = (payloadMem.tier || 'GOLD') as Member['tier'];
      const isCommitteeRole = COMMITTEE_ROLES.includes(roleVal as MemberRole);
      const shouldRecordFee = Boolean(payloadMem.registrationPaid ?? true);
      const shouldRecordWeekly = Boolean(isCommitteeRole || payloadMem.firstWeeklyPaymentPaid);
      const weeklyShareAmt = shouldRecordWeekly
        ? Number(payloadMem.firstWeeklyPaymentAmount) > 0
          ? Number(payloadMem.firstWeeklyPaymentAmount)
          : getShareTierAmount(tierVal)
        : 0;
      const weeklyInsAmt = shouldRecordWeekly ? MANDATORY_INSURANCE_FEE : 0;
      const feeAmt = shouldRecordFee
        ? Number(payloadMem.membershipFeeAmount) || REGISTRATION_FEE
        : 0;
      const todayIso = new Date().toISOString().split('T')[0];

      const newMem: Member = {
        id: payloadMem.id || `GRCH-${String(nextNum).padStart(3, '0')}`,
        name: payloadMem.name || 'New Member',
        email: payloadMem.email || '',
        phone: payloadMem.phone || '',
        role: roleVal,
        tier: tierVal,
        sharesTotal: (Number(payloadMem.sharesTotal) || 0) + weeklyShareAmt,
        insuranceFundTotal: (Number(payloadMem.insuranceFundTotal) || 0) + weeklyInsAmt,
        registrationPaid: shouldRecordFee,
        membershipFeeAmount: shouldRecordFee ? feeAmt : 0,
        membershipFeePaymentDate: payloadMem.membershipFeePaymentDate,
        membershipFeeReference: payloadMem.membershipFeeReference,
        membershipFeePopAttachment: payloadMem.membershipFeePopAttachment,
        firstWeeklyPaymentPaid: shouldRecordWeekly,
        firstWeeklyPaymentAmount: shouldRecordWeekly ? weeklyShareAmt : payloadMem.firstWeeklyPaymentAmount,
        firstWeeklyInsuranceIncluded: shouldRecordWeekly,
        firstWeeklyInsuranceAmount: shouldRecordWeekly ? weeklyInsAmt : payloadMem.firstWeeklyInsuranceAmount,
        firstWeeklyPaymentDate: payloadMem.firstWeeklyPaymentDate,
        firstWeeklyPaymentReference: payloadMem.firstWeeklyPaymentReference,
        firstWeeklyPopAttachment: payloadMem.firstWeeklyPopAttachment,
        nextOfKinName: payloadMem.nextOfKinName || 'Not Declared',
        nextOfKinRelation: payloadMem.nextOfKinRelation || 'Next of Kin',
        nextOfKinPhone: payloadMem.nextOfKinPhone || '',
        joinedDate: payloadMem.joinedDate || todayIso,
        status: payloadMem.status || 'Active',
        avatarUrl: payloadMem.avatarUrl,
        admissionNo: payloadMem.admissionNo || `M${String(nextNum).padStart(4, '0')}`,
      };
      nextMembers = [newMem, ...members];
      setMembers(nextMembers);

      if (shouldRecordFee || shouldRecordWeekly) {
        const stamp = Date.now();
        const feeDate = payloadMem.membershipFeePaymentDate || newMem.joinedDate || todayIso;
        const wk1Date = payloadMem.firstWeeklyPaymentDate || newMem.joinedDate || todayIso;
        const feeRef = payloadMem.membershipFeeReference?.trim() || `REG-${newMem.id}`;
        const wk1Ref = payloadMem.firstWeeklyPaymentReference?.trim() || `WK1-${newMem.id}`;
        const methodText = String(payloadMem.paymentMethod || '').toLowerCase();
        const paymentMode: Contribution['paymentMode'] = methodText.includes('airtel')
          ? 'Airtel Money'
          : methodText.includes('mobile') || methodText.includes('mtn')
          ? 'MTN Mobile Money'
          : methodText === 'cash'
          ? 'Cash'
          : 'Bank Transfer';

        const addedContribs: Contribution[] = [];
        if (shouldRecordFee) {
          addedContribs.push({
            id: `CON-REG-OFFLINE-${stamp}`,
            memberId: newMem.id,
            memberName: newMem.name,
            date: feeDate,
            shareAmount: 0,
            insuranceAmount: 0,
            penaltyAmount: 0,
            amountPaid: feeAmt,
            voucherCategory: 'Registration Fee',
            paymentDescription: `Onboarding Membership Fee (${newMem.role})`,
            paymentMode,
            receiptNumber: `RCT-REG-${String(stamp).slice(-6)}`,
            status: 'Verified',
            transactionId: feeRef,
            proofAttachment: payloadMem.membershipFeePopAttachment,
            proofPaymentDate: feeDate,
            proofTallied: true,
            submittedById: authUser?.id || 'SYSADMIN',
            submittedByName: authUser?.name || 'System Administrator',
            submittedByRole: authUser?.role || 'System Admin',
          });
        }
        if (shouldRecordWeekly) {
          addedContribs.unshift({
            id: `CON-WK1-OFFLINE-${stamp}`,
            memberId: newMem.id,
            memberName: newMem.name,
            date: wk1Date,
            shareAmount: weeklyShareAmt,
            insuranceAmount: weeklyInsAmt,
            penaltyAmount: 0,
            amountPaid: weeklyShareAmt + weeklyInsAmt,
            voucherCategory: 'Share & Insurance',
            paymentDescription: `First Weekly ${newMem.tier} Share Contribution + Mandatory Weekly Insurance (${newMem.role} Onboarding)`,
            paymentMode,
            receiptNumber: `RCT-WK1-${String(stamp).slice(-6)}`,
            status: 'Verified',
            transactionId: wk1Ref === feeRef ? `${wk1Ref}-WK1` : wk1Ref,
            proofAttachment: payloadMem.firstWeeklyPopAttachment,
            proofPaymentDate: wk1Date,
            proofTallied: true,
            submittedById: authUser?.id || 'SYSADMIN',
            submittedByName: authUser?.name || 'System Administrator',
            submittedByRole: authUser?.role || 'System Admin',
          });
        }

        nextContributions = [...addedContribs, ...contributions];
        setContributions(nextContributions);

        nextTotals = {
          ...aggregateTotals,
          totalSharePool: aggregateTotals.totalSharePool + weeklyShareAmt,
          totalInsurancePool: aggregateTotals.totalInsurancePool + weeklyInsAmt,
          totalSaccoPool: (aggregateTotals.totalSaccoPool || 0) + (shouldRecordFee ? feeAmt : 0),
          activeMembersCount:
            aggregateTotals.activeMembersCount + (newMem.status === 'Active' ? 1 : 0),
        };
        setAggregateTotals(nextTotals);

        const popDocs: MemberDocument[] = [];
        if (shouldRecordWeekly && payloadMem.firstWeeklyPopAttachment) {
          popDocs.push({
            id: `DOC-POP-WK1-OFFLINE-${stamp + 1}`,
            memberId: newMem.id,
            memberName: newMem.name,
            title: `First Weekly ${newMem.tier} Share POP — ${newMem.name} (${newMem.role})`,
            category: 'Proof of Payment',
            file: payloadMem.firstWeeklyPopAttachment,
            uploadedById: authUser?.id || 'SYSADMIN',
            uploadedByName: authUser?.name || 'System Administrator',
            uploadedAt: wk1Date,
          });
        }
        if (shouldRecordFee && payloadMem.membershipFeePopAttachment) {
          popDocs.push({
            id: `DOC-POP-REG-OFFLINE-${stamp}`,
            memberId: newMem.id,
            memberName: newMem.name,
            title: `Membership Fee POP — ${newMem.name} (${newMem.role})`,
            category: 'Proof of Payment',
            file: payloadMem.membershipFeePopAttachment,
            uploadedById: authUser?.id || 'SYSADMIN',
            uploadedByName: authUser?.name || 'System Administrator',
            uploadedAt: feeDate,
          });
        }
        if (popDocs.length > 0) {
          nextDocs = [...popDocs, ...memberDocuments];
          setMemberDocuments(nextDocs);
        }
      }

      void saveOfflineAuthCredential(
        {
          userId: newMem.id,
          userName: newMem.name,
          userRole: newMem.role,
          email: newMem.email,
          admissionNo: newMem.admissionNo,
        },
        payloadMem.starterPassword || 'GoldenRay@2026'
      );
    } else if (url.startsWith('/api/members/') && method === 'PATCH' && body && typeof body === 'object') {
      const updated = body as Member;
      nextMembers = members.map((m) => (m.id === updated.id ? { ...m, ...updated } : m));
      setMembers(nextMembers);
    } else if (url.startsWith('/api/members/') && method === 'DELETE') {
      const targetId = url.split('/api/members/')[1];
      nextMembers = members.filter((m) => m.id !== targetId);
      setMembers(nextMembers);
    } else if (url.endsWith('/birthday-wish') && method === 'POST') {
      const targetId = url.split('/api/members/')[1]?.split('/')[0];
      const memberName = members.find((m) => m.id === targetId)?.name || targetId;
      const newNotif: SACCONotification = {
        id: `NOTIF-OFFLINE-${Date.now()}`,
        title: `Birthday Celebration: ${memberName}`,
        message: 'Queued offline — celebration message will deliver on reconnect.',
        date: new Date().toISOString().split('T')[0],
        read: false,
        type: 'general',
      };
      nextNotifications = [newNotif, ...notifications];
      setNotifications(nextNotifications);
    } else if (url === '/api/membership-apps' && method === 'POST' && body) {
      const incoming = body as MembershipApplication;
      const appObj: MembershipApplication = {
        ...incoming,
        applicantRole: resolveMembershipApplicantRole(incoming, members),
        submittedById: incoming.submittedById || authUser?.id,
        submittedByName: incoming.submittedByName || authUser?.name,
      };
      nextApps = [appObj, ...membershipApps];
      setMembershipApps(nextApps);
    } else if (url.startsWith('/api/membership-apps/') && !url.endsWith('/stage') && !url.endsWith('/decision') && method === 'PUT' && body) {
      const appId = url.split('/api/membership-apps/')[1];
      const updates = body as Partial<MembershipApplication>;
      const todayIso = new Date().toISOString().split('T')[0];
      nextApps = membershipApps.map((a) =>
        a.id === appId && a.workflowStage === 'Returned_For_Fixes'
          ? {
              ...a,
              ...updates,
              workflowStage: 'Pending_Recommender',
              recommenderApproved: false,
              treasurerValidated: false,
              viceChairApproved: false,
              chairpersonApproved: false,
              correctionComment: undefined,
              correctionRequestedBy: undefined,
              correctionRequestedDate: undefined,
              returnedReason: undefined,
              returnedDate: undefined,
              resubmittedAt: todayIso,
            }
          : a
      );
      setMembershipApps(nextApps);
    } else if (url.startsWith('/api/membership-apps/') && url.endsWith('/stage') && method === 'PATCH' && body) {
      const appId = url.split('/api/membership-apps/')[1].split('/')[0];
      const payloadBody = body as {
        stage: MembershipWorkflowStage;
        approvals: {
          recommender?: boolean;
          treasurer?: boolean;
          viceChairperson?: boolean;
          chairperson?: boolean;
          finalize?: boolean;
        };
      };
      const todayIso = new Date().toISOString().split('T')[0];
      let newlyEnrolledMember: Member | null = null;

      nextApps = membershipApps.map((a) => {
        if (a.id !== appId) return a;
        const applicantRole = resolveMembershipApplicantRole(a, members);
        let nextStage = payloadBody.stage;
        let nextTreasurer = payloadBody.approvals.treasurer ?? a.treasurerValidated;
        if (payloadBody.approvals.recommender) {
          const transition = getNextMembershipStageAfterRecommender(applicantRole);
          nextStage = transition.nextStage;
          if (transition.autoSkippedTreasurer) {
            nextTreasurer = true;
          }
        }

        const isTreasurerApproved = Boolean(payloadBody.approvals.treasurer || nextTreasurer);
        const receiptNum = isTreasurerApproved
          ? a.paymentReference || `RCT-MEM-OFFLINE-${Date.now().toString().slice(-5)}`
          : a.paymentReference;

        const isFinalApproval = Boolean(
          payloadBody.approvals.finalize ||
          payloadBody.approvals.chairperson ||
          nextStage === 'Completed_Approved'
        );

        if (isFinalApproval) {
          nextStage = 'Completed_Approved';
        }

        let assignedId = a.assignedMemberId;
        let enrolledShareAmt = 0;
        let enrolledInsAmt = 0;
        if (isFinalApproval && !assignedId) {
          const count = members.filter((m) => m.id !== 'SYSADMIN').length + 1;
          assignedId = `GRCH-${String(count).padStart(3, '0')}`;
          const enrolledTier = a.shareTier || 'BRONZE';
          enrolledShareAmt = getShareTierAmount(enrolledTier);
          enrolledInsAmt = MANDATORY_INSURANCE_FEE;
          newlyEnrolledMember = {
            id: assignedId,
            name: a.fullName,
            firstName: a.firstName,
            middleName: a.middleName,
            surname: a.surname,
            nin: a.nin,
            email: a.email,
            phone: a.phone,
            role: 'Member',
            tier: enrolledTier,
            sharesTotal: enrolledShareAmt,
            insuranceFundTotal: enrolledInsAmt,
            registrationPaid: true,
            membershipFeeAmount: a.registrationFeeAmount || REGISTRATION_FEE,
            firstWeeklyPaymentPaid: true,
            firstWeeklyPaymentAmount: enrolledShareAmt,
            firstWeeklyInsuranceIncluded: true,
            firstWeeklyInsuranceAmount: enrolledInsAmt,
            nextOfKinName: a.nokName || 'N/A',
            nextOfKinRelation: a.nokRelation || 'N/A',
            nextOfKinPhone: a.nokPhone || '+256 700 000000',
            joinedDate: todayIso,
            status: 'Active',
            admissionNo: a.admissionNo || `M${String(count).padStart(4, '0')}`,
          };
        }

        return {
          ...a,
          workflowStage: nextStage,
          recommenderApproved: payloadBody.approvals.recommender ?? a.recommenderApproved,
          treasurerValidated: nextTreasurer,
          treasurerValidationDate: isTreasurerApproved ? (a.treasurerValidationDate || todayIso) : a.treasurerValidationDate,
          registrationFeePaid: isTreasurerApproved ? true : a.registrationFeePaid,
          paymentReference: receiptNum,
          viceChairApproved: payloadBody.approvals.viceChairperson ?? a.viceChairApproved,
          viceChairApprovedDate: payloadBody.approvals.viceChairperson ? (a.viceChairApprovedDate || todayIso) : a.viceChairApprovedDate,
          chairpersonApproved: isFinalApproval ? true : a.chairpersonApproved,
          chairpersonApprovedDate: isFinalApproval ? (a.chairpersonApprovedDate || todayIso) : a.chairpersonApprovedDate,
          assignedMemberId: assignedId,
        };
      });
      setMembershipApps(nextApps);

      const enrolledMember = newlyEnrolledMember as Member | null;
      if (enrolledMember) {
        const alreadyExists = members.some((m) => m.id === enrolledMember.id);
        if (!alreadyExists) {
          nextMembers = [enrolledMember, ...members];
          setMembers(nextMembers);

          const stamp = Date.now();
          const feeAmt = enrolledMember.membershipFeeAmount || REGISTRATION_FEE;
          const wk1Share = enrolledMember.sharesTotal || 0;
          const wk1Ins = enrolledMember.insuranceFundTotal || MANDATORY_INSURANCE_FEE;
          const regContrib: Contribution = {
            id: `CON-REG-APP-${enrolledMember.id}-${stamp}`,
            memberId: enrolledMember.id,
            memberName: enrolledMember.name,
            date: enrolledMember.joinedDate,
            shareAmount: 0,
            insuranceAmount: 0,
            penaltyAmount: 0,
            amountPaid: feeAmt,
            voucherCategory: 'Registration Fee',
            paymentDescription: 'Onboarding Membership Fee (Member Application)',
            paymentMode: 'MTN Mobile Money',
            receiptNumber: `RCT-REG-${String(stamp).slice(-6)}`,
            status: 'Verified',
            transactionId: `REG-${enrolledMember.id}`,
            proofTallied: true,
            submittedById: authUser?.id || 'COMMITTEE',
            submittedByName: authUser?.name || 'Committee Officer',
            submittedByRole: authUser?.role || 'Committee',
          };
          const wk1Contrib: Contribution = {
            id: `CON-WK1-APP-${enrolledMember.id}-${stamp}`,
            memberId: enrolledMember.id,
            memberName: enrolledMember.name,
            date: enrolledMember.joinedDate,
            shareAmount: wk1Share,
            insuranceAmount: wk1Ins,
            penaltyAmount: 0,
            amountPaid: wk1Share + wk1Ins,
            voucherCategory: 'Share & Insurance',
            paymentDescription: `First Weekly ${enrolledMember.tier} Share Contribution + Mandatory Weekly Insurance`,
            paymentMode: 'MTN Mobile Money',
            receiptNumber: `RCT-WK1-${String(stamp).slice(-6)}`,
            status: 'Verified',
            transactionId: `WK1-${enrolledMember.id}`,
            proofTallied: true,
            submittedById: authUser?.id || 'COMMITTEE',
            submittedByName: authUser?.name || 'Committee Officer',
            submittedByRole: authUser?.role || 'Committee',
          };
          nextContributions = [wk1Contrib, regContrib, ...nextContributions];
          setContributions(nextContributions);

          nextTotals = {
            ...nextTotals,
            totalSharePool: nextTotals.totalSharePool + wk1Share,
            totalInsurancePool: nextTotals.totalInsurancePool + wk1Ins,
            activeMembersCount: nextTotals.activeMembersCount + 1,
          };
          setAggregateTotals(nextTotals);
        }
        void saveOfflineAuthCredential(
          {
            userId: enrolledMember.id,
            userName: enrolledMember.name,
            userRole: enrolledMember.role,
            email: enrolledMember.email,
            admissionNo: enrolledMember.admissionNo,
          },
          'GoldenRay@2026'
        );
      }
    } else if (url.startsWith('/api/membership-apps/') && url.endsWith('/decision') && method === 'PATCH' && body) {
      const appId = url.split('/api/membership-apps/')[1].split('/')[0];
      const payloadBody = body as {
        action: 'Probation' | 'Reject' | 'Decline' | 'Restore_Review' | 'Send_Back' | 'Void' | 'Waive';
        comment: string;
        probationUntil?: string;
      };
      const todayIso = new Date().toISOString().split('T')[0];
      if (payloadBody.action === 'Reject' || payloadBody.action === 'Decline') {
        const targetApp = membershipApps.find((a) => a.id === appId);
        if (targetApp) {
          const archivedDoc: MemberDocument = {
            id: `DOC-REJ-APP-OFFLINE-${Date.now().toString().slice(-4)}`,
            memberId: targetApp.id,
            memberName: targetApp.fullName,
            title: `Declined Membership Application — ${targetApp.fullName} (${targetApp.id})`,
            category: 'Rejected Application',
            file: {
              name: `Declined_Membership_${targetApp.id}.pdf`,
              mimeType: 'application/pdf',
              size: 'Archived Offline',
              category: 'Rejected Application',
            },
            uploadedById: authUser?.id || 'COMMITTEE',
            uploadedByName: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
            uploadedAt: todayIso,
            notes: `Archived when declined. Reason: ${payloadBody.comment}`,
            committeeOnly: true,
            applicationType: 'Membership',
            applicationId: targetApp.id,
            rejectionReason: payloadBody.comment,
            rejectedBy: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
            rejectedAt: todayIso,
            rejectionStage: targetApp.workflowStage.replace(/_/g, ' '),
            archivedAttachments: targetApp.attachments || [],
          };
          nextDocs = [archivedDoc, ...nextDocs];
          setMemberDocuments(nextDocs);
        }
        nextApps = membershipApps.filter((a) => a.id !== appId);
        setMembershipApps(nextApps);
      } else {
        nextApps = membershipApps.map((a) => {
          if (a.id !== appId) return a;
          const applicantRole = resolveMembershipApplicantRole(a, members);
          const flags = getCommitteeRoutingFlags(applicantRole);
          const restored: MembershipWorkflowStage = a.chairpersonApproved
            ? 'Completed_Approved'
            : a.viceChairApproved && flags.requiresViceChairBeforeChair
              ? 'Pending_Chairperson'
              : a.treasurerValidated
                ? getNextMembershipStageAfterTreasurer(applicantRole)
                : a.recommenderApproved
                  ? getNextMembershipStageAfterRecommender(applicantRole).nextStage
                  : 'Pending_Recommender';
          const nextStage: MembershipWorkflowStage =
            payloadBody.action === 'Send_Back'
              ? 'Returned_For_Fixes'
              : payloadBody.action === 'Void'
                ? 'Voided'
                : payloadBody.action === 'Waive'
                  ? 'Waived'
                  : payloadBody.action === 'Probation'
                    ? 'On_Probation'
                    : restored;
          return {
            ...a,
            workflowStage: nextStage,
            ...(payloadBody.action === 'Send_Back'
              ? {
                  recommenderApproved: false,
                  treasurerValidated: false,
                  viceChairApproved: false,
                  chairpersonApproved: false,
                  correctionComment: payloadBody.comment,
                  correctionRequestedBy: `${authUser?.name || 'Reviewer'} (${authUser?.role || 'Member'})`,
                  correctionRequestedDate: todayIso,
                  returnedReason: payloadBody.comment,
                  returnedDate: todayIso,
                }
              : {}),
            decisionComment: payloadBody.comment,
            decisionBy: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
            decisionDate: todayIso,
            probationUntil: payloadBody.action === 'Probation' ? payloadBody.probationUntil : undefined,
          };
        });
        setMembershipApps(nextApps);
      }
    } else if (url.startsWith('/api/membership-apps/') && method === 'DELETE') {
      const appId = url.split('/api/membership-apps/')[1];
      nextApps = membershipApps.filter((a) => a.id !== appId);
      setMembershipApps(nextApps);
    } else if (url.startsWith('/api/contributions/') && method === 'PATCH' && body && typeof body === 'object') {
      const contribId = url.split('/api/contributions/')[1];
      const existing = contributions.find((c) => c.id === contribId);
      const updates = body as Partial<Contribution>;
      if (existing) {
        const nextShare = updates.shareAmount ?? existing.shareAmount;
        const nextInsurance = updates.insuranceAmount ?? existing.insuranceAmount;
        const shareDelta = nextShare - existing.shareAmount;
        const insDelta = nextInsurance - existing.insuranceAmount;
        nextContributions = contributions.map((c) => (c.id === contribId ? { ...c, ...updates } : c));
        setContributions(nextContributions);
        nextMembers = members.map((m) =>
          m.id === existing.memberId
            ? {
                ...m,
                sharesTotal: Math.max(0, m.sharesTotal + shareDelta),
                insuranceFundTotal: Math.max(0, m.insuranceFundTotal + insDelta),
              }
            : m
        );
        setMembers(nextMembers);
        nextTotals = {
          ...aggregateTotals,
          totalSharePool: Math.max(0, aggregateTotals.totalSharePool + shareDelta),
          totalInsurancePool: Math.max(0, aggregateTotals.totalInsurancePool + insDelta),
        };
        setAggregateTotals(nextTotals);
      }
    } else if (url.startsWith('/api/contributions/') && method === 'DELETE') {
      const contribId = url.split('/api/contributions/')[1];
      const existing = contributions.find((c) => c.id === contribId);
      if (existing) {
        nextContributions = contributions.filter((c) => c.id !== contribId);
        setContributions(nextContributions);
        nextMembers = members.map((m) =>
          m.id === existing.memberId
            ? {
                ...m,
                sharesTotal: Math.max(0, m.sharesTotal - existing.shareAmount),
                insuranceFundTotal: Math.max(0, m.insuranceFundTotal - existing.insuranceAmount),
              }
            : m
        );
        setMembers(nextMembers);
        nextTotals = {
          ...aggregateTotals,
          totalSharePool: Math.max(0, aggregateTotals.totalSharePool - existing.shareAmount),
          totalInsurancePool: Math.max(0, aggregateTotals.totalInsurancePool - existing.insuranceAmount),
        };
        setAggregateTotals(nextTotals);
      }
    } else if (url === '/api/contributions' && method === 'POST' && body) {
      const newContrib = body as Contribution;
      const cat = newContrib.voucherCategory;
      const isFeeOnly =
        cat === 'Annual Retainer Fee' ||
        cat === 'Registration Fee' ||
        cat === 'Loan Processing Fee' ||
        cat === 'Meeting & Late Fine' ||
        cat === 'Other Payment';

      nextContributions = [newContrib, ...contributions];
      setContributions(nextContributions);
      const contribMember = members.find((m) => m.id === newContrib.memberId);
      const addShare = isFeeOnly ? 0 : (newContrib.shareAmount || 0);
      const addIns = isFeeOnly ? 0 : (newContrib.insuranceAmount || 0);
      const updatedShares = (contribMember?.sharesTotal || 0) + addShare;
      const retainerYr = newContrib.retainerYear || newContrib.date.slice(0, 4) || String(new Date().getFullYear());
      const totalPaid =
        newContrib.amountPaid ??
        ((newContrib.shareAmount || 0) +
          (newContrib.insuranceAmount || 0) +
          (newContrib.penaltyAmount || 0));

      nextMembers = members.map((m) => {
        if (m.id !== newContrib.memberId) return m;
        if (cat === 'Annual Retainer Fee') {
          return {
            ...m,
            retainerPaidYear: retainerYr,
            retainerPaidDate: newContrib.date,
            retainerAmountPaid: totalPaid || ANNUAL_RETAINER_FEE,
          };
        }
        if (cat === 'Registration Fee') {
          return {
            ...m,
            registrationPaid: true,
          };
        }
        if (isFeeOnly) return m;
        return {
          ...m,
          sharesTotal: m.sharesTotal + addShare,
          insuranceFundTotal: m.insuranceFundTotal + addIns,
        };
      });
      setMembers(nextMembers);

      if (!isFeeOnly) {
        nextTotals = {
          ...aggregateTotals,
          totalSharePool: aggregateTotals.totalSharePool + addShare,
          totalInsurancePool: aggregateTotals.totalInsurancePool + addIns,
          totalSaccoPool: (aggregateTotals.totalSaccoPool || 0) + (newContrib.penaltyAmount || 0),
        };
        setAggregateTotals(nextTotals);
      } else {
        nextTotals = {
          ...aggregateTotals,
          totalSaccoPool: (aggregateTotals.totalSaccoPool || 0) + totalPaid,
        };
        setAggregateTotals(nextTotals);
      }

      if (contribMember) {
        const feeDesc =
          cat === 'Annual Retainer Fee'
            ? `Annual Retainer Fee (FY ${retainerYr})`
            : cat === 'Registration Fee'
            ? `Registration Fee (UGX ${REGISTRATION_FEE.toLocaleString()})`
            : cat === 'Loan Processing Fee'
            ? 'Loan Processing Fee'
            : cat === 'Meeting & Late Fine' || cat === 'Other Payment'
            ? newContrib.paymentDescription || cat
            : 'Weekly Share & Insurance';
        const smsMsg = isFeeOnly
          ? `Golden Ray SACCO Receipt #${newContrib.receiptNumber}: UGX ${totalPaid.toLocaleString()} received for ${feeDesc} via ${newContrib.paymentMode} on ${newContrib.date}${newContrib.paymentTime ? ` at ${newContrib.paymentTime}` : ''}.`
          : `Golden Ray SACCO Receipt #${newContrib.receiptNumber}: UGX ${totalPaid.toLocaleString()} received via ${newContrib.paymentMode} on ${newContrib.date}${newContrib.paymentTime ? ` at ${newContrib.paymentTime}` : ''}. Shares Balance: UGX ${updatedShares.toLocaleString()}.`;
        const offlineSms: SmsDispatchLog = {
          id: `SMS-OFFLINE-${Date.now()}`,
          memberId: contribMember.id,
          recipientName: contribMember.name,
          recipientPhone: contribMember.phone || '+256 700 000000',
          eventType: 'Payment_Receipt',
          referenceId: newContrib.receiptNumber,
          message: smsMsg,
          sentAt: new Date().toISOString(),
          deliveryChannel: 'SMS + In-App Notification',
          status: 'Queued_Gateway',
          providerMode: 'Local_SACCO_Outbox',
        };
        nextSmsLogs = [offlineSms, ...smsLogs];
        setSmsLogs(nextSmsLogs);
        const offlineNotif: SACCONotification = {
          id: `NOTIF-SMS-${Date.now()}`,
          title: `SMS Payment Receipt Queued (#${newContrib.receiptNumber})`,
          message: smsMsg,
          date: new Date().toISOString().split('T')[0],
          read: false,
          type: 'general',
        };
        nextNotifications = [offlineNotif, ...notifications];
        setNotifications(nextNotifications);
      }
    } else if (url === '/api/loans' && method === 'POST' && body) {
      const incoming = body as Loan;
      const resolvedRole = resolveLoanApplicantRole(incoming, members);
      const loanObj: Loan = {
        ...incoming,
        borrowerRole: resolvedRole || incoming.borrowerRole,
        submittedById: incoming.submittedById || authUser?.id,
        submittedByName: incoming.submittedByName || authUser?.name,
      };
      nextLoans = [loanObj, ...loans];
      setLoans(nextLoans);
    } else if (url.startsWith('/api/loans/') && !url.endsWith('/stage') && !url.endsWith('/decision') && method === 'PUT' && body) {
      const loanId = url.split('/api/loans/')[1];
      const updates = body as Partial<Loan>;
      const todayIso = new Date().toISOString().split('T')[0];
      nextLoans = loans.map((l) =>
        l.id === loanId && l.workflowStage === 'Returned_For_Correction'
          ? {
              ...l,
              ...updates,
              workflowStage: 'Pending_Guarantor',
              guarantorApproved: false,
              treasurerValidated: false,
              viceChairpersonApproved: false,
              chairpersonApproved: false,
              correctionComment: undefined,
              correctionRequestedBy: undefined,
              correctionRequestedDate: undefined,
              resubmittedAt: todayIso,
            }
          : l
      );
      setLoans(nextLoans);
    } else if (url.startsWith('/api/loans/') && url.endsWith('/stage') && method === 'PATCH' && body) {
      const loanId = url.split('/api/loans/')[1].split('/')[0];
      const payloadBody = body as {
        stage: LoanWorkflowStage;
        approvals: {
          guarantor?: boolean;
          treasurer?: boolean;
          viceChairperson?: boolean;
          chairperson?: boolean;
        };
        guarantorAttachments?: AttachmentFile[];
      };
      const todayIso = new Date().toISOString().split('T')[0];
      nextLoans = loans.map((l) => {
        if (l.id !== loanId) return l;
        const applicantRole = resolveLoanApplicantRole(l, members);
        let nextStage = payloadBody.stage;
        let nextTreasurer = payloadBody.approvals.treasurer ?? l.treasurerValidated;
        if (payloadBody.approvals.guarantor) {
          const transition = getNextLoanStageAfterGuarantor(applicantRole);
          nextStage = transition.nextStage;
          if (transition.autoSkippedTreasurer) {
            nextTreasurer = true;
          }
        }
        const incomingAtts = Array.isArray(payloadBody.guarantorAttachments)
          ? payloadBody.guarantorAttachments
          : [];
        const existingAtts = Array.isArray(l.attachments) ? l.attachments : [];
        const mergedAttachments =
          incomingAtts.length > 0
            ? [
                ...existingAtts.filter(
                  (a) => !incomingAtts.some((g) => g.category === a.category && g.name === a.name)
                ),
                ...incomingAtts,
              ]
            : l.attachments;

        const isGuarApproved = Boolean(payloadBody.approvals.guarantor ?? l.guarantorApproved);
        const isTreasApproved = Boolean(nextTreasurer);
        const isVcApproved = Boolean(payloadBody.approvals.viceChairperson ?? l.viceChairpersonApproved);
        const isFullyApproved = Boolean(
          nextStage === 'Completed' ||
          nextStage === 'Processing_Form_Issued' ||
          payloadBody.approvals.chairperson ||
          (payloadBody.approvals.viceChairperson && l.borrowerRole === 'Chairperson')
        );

        return {
          ...l,
          attachments: mergedAttachments,
          workflowStage: isFullyApproved ? (nextStage === 'Completed' ? 'Completed' : 'Processing_Form_Issued') : nextStage,
          guarantorApproved: isGuarApproved,
          treasurerValidated: isTreasApproved,
          viceChairpersonApproved: isVcApproved,
          viceChairpersonApprovedDate: isVcApproved ? (l.viceChairpersonApprovedDate || todayIso) : l.viceChairpersonApprovedDate,
          chairpersonApproved: isFullyApproved ? true : (payloadBody.approvals.chairperson ?? l.chairpersonApproved),
          chairpersonApprovedDate: isFullyApproved ? (l.chairpersonApprovedDate || todayIso) : l.chairpersonApprovedDate,
          decisionDate: isFullyApproved ? (l.decisionDate || todayIso) : l.decisionDate,
          disbursementDate: isFullyApproved ? (l.disbursementDate || todayIso) : l.disbursementDate,
        };
      });
      setLoans(nextLoans);
    } else if (url.startsWith('/api/loans/') && url.endsWith('/repayments') && method === 'POST' && body) {
      const loanId = url.split('/api/loans/')[1].split('/')[0];
      const payloadRep = body as LoanRepaymentSubmission;
      const repaidAmt = Number(payloadRep.amount) || 0;
      const targetLoan = loans.find((l) => l.id === loanId);
      const todayIso = new Date().toISOString().split('T')[0];
      if (targetLoan) {
        const nextRepaid = (targetLoan.totalRepaid || 0) + repaidAmt;
        const receiptNum = payloadRep.receiptNumber || `RCT-REP-OFFLINE-${Date.now().toString().slice(-5)}`;
        const updatedTotals = getLoanTotals({ ...targetLoan, totalRepaid: nextRepaid });
        const nextCompleted = updatedTotals.outstandingBalance <= 0;

        const repRecord: LoanRepaymentRecord = {
          id: `REP-OFFLINE-${Date.now()}`,
          loanId,
          amount: repaidAmt,
          date: payloadRep.repaymentDate || todayIso,
          paymentTime: new Date().toTimeString().slice(0, 5),
          paymentMode: payloadRep.paymentMode || 'Bank Transfer',
          receiptNumber: receiptNum,
          transactionId: payloadRep.transactionId,
          notes: payloadRep.notes,
          proofAttachment: payloadRep.proofAttachment,
          recordedBy: authUser?.name || 'Officer',
          submittedById: authUser?.id,
          submittedByRole: authUser?.role,
          outstandingBalanceAfter: updatedTotals.outstandingBalance,
        };

        const existingReps = Array.isArray(targetLoan.repayments) ? targetLoan.repayments : [];
        const nextRepayments = [repRecord, ...existingReps];

        nextLoans = loans.map((l) =>
          l.id === loanId
            ? {
                ...l,
                totalRepaid: nextRepaid,
                workflowStage: nextCompleted ? 'Completed' : l.workflowStage,
                repayments: nextRepayments,
              }
            : l
        );
        setLoans(nextLoans);

        const repContrib: Contribution = {
          id: `CON-REP-OFFLINE-${Date.now()}`,
          memberId: targetLoan.borrowerId || 'MEMBER',
          memberName: targetLoan.borrowerName,
          date: payloadRep.repaymentDate || todayIso,
          shareAmount: 0,
          insuranceAmount: 0,
          penaltyAmount: 0,
          amountPaid: repaidAmt,
          paymentMode: payloadRep.paymentMode || 'Bank Transfer',
          receiptNumber: receiptNum,
          status: 'Verified',
          voucherCategory: 'Loan Repayment',
          loanId,
        };
        nextContributions = [repContrib, ...contributions];
        setContributions(nextContributions);
      }
    } else if (url.startsWith('/api/loans/') && url.endsWith('/decision') && method === 'PATCH' && body) {
      const loanId = url.split('/api/loans/')[1].split('/')[0];
      const payloadBody = body as {
        action: 'Waive' | 'Reject' | 'Decline' | 'Send_Back' | 'Void';
        comment: string;
      };
      const todayIso = new Date().toISOString().split('T')[0];
      if (payloadBody.action === 'Reject' || payloadBody.action === 'Decline') {
        const targetLoan = loans.find((l) => l.id === loanId);
        if (targetLoan) {
          const archivedDoc: MemberDocument = {
            id: `DOC-REJ-LOAN-OFFLINE-${Date.now().toString().slice(-4)}`,
            memberId: targetLoan.borrowerId || targetLoan.id,
            memberName: targetLoan.borrowerName,
            title: `Declined Loan Application — ${targetLoan.borrowerName} (${targetLoan.id})`,
            category: 'Rejected Application',
            file: {
              name: `Declined_Loan_${targetLoan.id}.pdf`,
              mimeType: 'application/pdf',
              size: 'Archived Offline',
              category: 'Rejected Application',
            },
            uploadedById: authUser?.id || 'COMMITTEE',
            uploadedByName: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
            uploadedAt: todayIso,
            notes: `Archived when declined. Reason: ${payloadBody.comment}`,
            committeeOnly: true,
            applicationType: 'Loan',
            applicationId: targetLoan.id,
            rejectionReason: payloadBody.comment,
            rejectedBy: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
            rejectedAt: todayIso,
            rejectionStage: targetLoan.workflowStage.replace(/_/g, ' '),
            archivedAttachments: targetLoan.attachments || [],
          };
          nextDocs = [archivedDoc, ...nextDocs];
          setMemberDocuments(nextDocs);
        }
        nextLoans = loans.filter((l) => l.id !== loanId);
        setLoans(nextLoans);
      } else {
        const nextStage: LoanWorkflowStage =
          payloadBody.action === 'Send_Back'
            ? 'Returned_For_Correction'
            : payloadBody.action === 'Void'
              ? 'Voided'
              : 'Waived';
        nextLoans = loans.map((l) =>
          l.id === loanId
            ? {
                ...l,
                workflowStage: nextStage,
                ...(payloadBody.action === 'Send_Back'
                  ? {
                      guarantorApproved: false,
                      treasurerValidated: false,
                      viceChairpersonApproved: false,
                      chairpersonApproved: false,
                      correctionComment: payloadBody.comment,
                      correctionRequestedBy: `${authUser?.name || 'Reviewer'} (${authUser?.role || 'Member'})`,
                      correctionRequestedDate: todayIso,
                    }
                  : {}),
                decisionComment: payloadBody.comment,
                decisionBy: `${authUser?.name || 'Committee'} (${authUser?.role || 'Officer'})`,
                decisionDate: todayIso,
              }
            : l
        );
        setLoans(nextLoans);
      }
    } else if (url.startsWith('/api/loans/') && method === 'DELETE') {
      const loanId = url.split('/api/loans/')[1];
      nextLoans = loans.filter((l) => l.id !== loanId);
      setLoans(nextLoans);
    } else if (url === '/api/welfare' && method === 'POST' && body) {
      const incoming = body as WelfareClaim;
      const applicantRole = resolveWelfareApplicantRole(incoming, members);
      const initState = getInitialWelfareWorkflowState(applicantRole);
      const claimObj: WelfareClaim = {
        ...incoming,
        applicantRole: applicantRole || incoming.applicantRole,
        workflowStage: initState.workflowStage,
        coordinatorReviewed: initState.coordinatorReviewed,
        treasurerValidated: initState.treasurerValidated,
        viceChairpersonApproved: initState.viceChairpersonApproved,
        chairpersonApproved: initState.chairpersonApproved,
        submittedById: incoming.submittedById || authUser?.id,
        submittedByName: incoming.submittedByName || authUser?.name,
      };
      nextWelfare = [claimObj, ...welfareClaims];
      setWelfareClaims(nextWelfare);
    } else if (url.startsWith('/api/welfare/') && !url.endsWith('/stage') && !url.endsWith('/decision') && method === 'PUT' && body) {
      const claimId = url.split('/api/welfare/')[1];
      const updatedClaim = body as WelfareClaim;
      const todayIso = new Date().toISOString().split('T')[0];
      nextWelfare = welfareClaims.map((w) => {
        if (w.id !== claimId || w.workflowStage !== 'Returned_For_Correction') return w;
        const applicantRole = resolveWelfareApplicantRole({ ...w, ...updatedClaim }, members);
        const initState = getInitialWelfareWorkflowState(applicantRole);
        return {
          ...w,
          ...updatedClaim,
          applicantRole: applicantRole || w.applicantRole,
          workflowStage: initState.workflowStage,
          coordinatorReviewed: initState.coordinatorReviewed,
          treasurerValidated: initState.treasurerValidated,
          viceChairpersonApproved: initState.viceChairpersonApproved,
          chairpersonApproved: initState.chairpersonApproved,
          status: 'Submitted',
          correctionComment: undefined,
          correctionRequestedBy: undefined,
          correctionRequestedDate: undefined,
          resubmittedAt: todayIso,
        };
      });
      setWelfareClaims(nextWelfare);
    } else if (url.startsWith('/api/welfare/') && method === 'DELETE') {
      const claimId = url.split('/api/welfare/')[1];
      nextWelfare = welfareClaims.filter((w) => w.id !== claimId);
      setWelfareClaims(nextWelfare);
    } else if (url.startsWith('/api/welfare/') && url.endsWith('/stage') && method === 'PATCH' && body) {
      const claimId = url.split('/api/welfare/')[1].split('/')[0];
      const payloadBody = body as {
        stage: WelfareWorkflowStage;
        approvals: {
          coordinator?: boolean;
          treasurer?: boolean;
          viceChairperson?: boolean;
          chairperson?: boolean;
        };
      };
      const todayIso = new Date().toISOString().split('T')[0];
      nextWelfare = welfareClaims.map((w) => {
        if (w.id !== claimId) return w;
        const applicantRole = resolveWelfareApplicantRole(w, members);
        let nextStage = payloadBody.stage;
        let nextTreasurer = payloadBody.approvals.treasurer ?? w.treasurerValidated;
        if (payloadBody.approvals.coordinator) {
          const transition = getNextWelfareStageAfterCoordinator(applicantRole);
          nextStage = transition.nextStage;
          if (transition.autoSkippedTreasurer) {
            nextTreasurer = true;
          }
        }
        const isApproved = Boolean(payloadBody.approvals.chairperson || nextStage === 'Approved_Paid');
        return {
          ...w,
          workflowStage: isApproved ? 'Approved_Paid' : nextStage,
          status: isApproved ? 'Approved' : (nextTreasurer ? 'Verified' : w.status),
          amountApproved: isApproved ? (w.amountApproved || w.amountRequested || 0) : w.amountApproved,
          decisionDate: isApproved ? (w.decisionDate || todayIso) : w.decisionDate,
          coordinatorReviewed: payloadBody.approvals.coordinator ?? w.coordinatorReviewed,
          treasurerValidated: nextTreasurer,
          viceChairpersonApproved:
            payloadBody.approvals.viceChairperson ?? w.viceChairpersonApproved,
          viceChairpersonApprovedDate: payloadBody.approvals.viceChairperson ? (w.viceChairpersonApprovedDate || todayIso) : w.viceChairpersonApprovedDate,
          chairpersonApproved: isApproved ? true : (payloadBody.approvals.chairperson ?? w.chairpersonApproved),
        };
      });
      setWelfareClaims(nextWelfare);
    } else if (url.startsWith('/api/welfare/') && url.endsWith('/decision') && method === 'PATCH' && body) {
      const claimId = url.split('/api/welfare/')[1].split('/')[0];
      const payloadBody = body as { action: 'Send_Back' | 'Void' | 'Waive' | 'Decline'; comment: string };
      const todayIso = new Date().toISOString().split('T')[0];
      const nextStage: WelfareWorkflowStage =
        payloadBody.action === 'Send_Back'
          ? 'Returned_For_Correction'
          : payloadBody.action === 'Void'
            ? 'Voided'
            : payloadBody.action === 'Waive'
              ? 'Waived'
              : 'Declined';
      const nextStatus: WelfareClaim['status'] =
        payloadBody.action === 'Send_Back'
          ? 'Returned'
          : payloadBody.action === 'Void'
            ? 'Voided'
            : payloadBody.action === 'Waive'
              ? 'Waived'
              : 'Declined';
      nextWelfare = welfareClaims.map((w) =>
        w.id === claimId
          ? {
              ...w,
              workflowStage: nextStage,
              status: nextStatus,
              ...(payloadBody.action === 'Send_Back'
                ? {
                    coordinatorReviewed: false,
                    treasurerValidated: false,
                    viceChairpersonApproved: false,
                    chairpersonApproved: false,
                    correctionComment: payloadBody.comment,
                    correctionRequestedBy: `${authUser?.name || 'Reviewer'} (${authUser?.role || 'Member'})`,
                    correctionRequestedDate: todayIso,
                  }
                : {}),
              decisionComment: payloadBody.comment,
              decisionBy: `${authUser?.name || 'Reviewer'} (${authUser?.role || 'Member'})`,
              decisionDate: todayIso,
            }
          : w
      );
      setWelfareClaims(nextWelfare);
    } else if (url === '/api/welfare-expenditures' && method === 'POST' && body) {
      const b = body as Partial<WelfareExpenditure>;
      const newExp: WelfareExpenditure = {
        id: b.id || `WEXP-OFFLINE-${Date.now().toString().slice(-5)}`,
        title: b.title || 'SACCO Welfare Expenditure',
        category: b.category || 'General Welfare',
        amount: Number(b.amount) || 0,
        date: b.date || new Date().toISOString().split('T')[0],
        receiptAttachment: b.receiptAttachment,
        notes: b.notes,
        offsetFromYearEndPool: Boolean(b.offsetFromYearEndPool),
        recordedById: authUser?.id || 'COMMITTEE',
        recordedByName: authUser?.name || 'Management Committee',
        createdAt: new Date().toISOString(),
      };
      nextWelfareExp = [newExp, ...welfareExpenditures];
      setWelfareExpenditures(nextWelfareExp);
    } else if (url.startsWith('/api/welfare-expenditures/') && method === 'DELETE') {
      const expId = url.split('/api/welfare-expenditures/')[1];
      nextWelfareExp = welfareExpenditures.filter((e) => e.id !== expId);
      setWelfareExpenditures(nextWelfareExp);
    } else if (url === '/api/meetings' && method === 'POST' && body) {
      nextMeetings = [body as Meeting, ...meetings];
      setMeetings(nextMeetings);
    } else if (url.startsWith('/api/meetings/') && !url.endsWith('/send-committee-alert') && method === 'PATCH' && body) {
      const meetingId = url.split('/api/meetings/')[1];
      const updates = body as Partial<Meeting>;
      nextMeetings = meetings.map((m) => (m.id === meetingId ? { ...m, ...updates } : m));
      setMeetings(nextMeetings);
    } else if (url.startsWith('/api/meetings/') && method === 'DELETE') {
      const meetingId = url.split('/api/meetings/')[1];
      nextMeetings = meetings.filter((m) => m.id !== meetingId);
      setMeetings(nextMeetings);
    } else if (url === '/api/calendar-events' && method === 'POST' && body && typeof body === 'object') {
      const b = body as Partial<CalendarCustomEvent>;
      const created: CalendarCustomEvent = {
        id: b.id || `custom-offline-${Date.now()}`,
        title: b.title || 'SACCO Event',
        date: b.date || new Date().toISOString().split('T')[0],
        category: b.category || 'Meeting',
        description: b.description || 'Scheduled SACCO event.',
        location: b.location || 'Najjera Headquarters',
      };
      nextCalendarEvents = [created, ...calendarEvents];
      setCalendarEvents(nextCalendarEvents);
    } else if (url === '/api/calendar-events/dismiss' && method === 'POST' && body && typeof body === 'object') {
      const eventId = String((body as { eventId?: string }).eventId || '');
      if (eventId && !dismissedCalendarEventIds.includes(eventId)) {
        nextDismissedCalendarIds = [...dismissedCalendarEventIds, eventId];
        setDismissedCalendarEventIds(nextDismissedCalendarIds);
      }
    } else if (url.startsWith('/api/calendar-events/') && method === 'DELETE') {
      const eventId = url.split('/api/calendar-events/')[1];
      nextCalendarEvents = calendarEvents.filter((ev) => ev.id !== eventId);
      setCalendarEvents(nextCalendarEvents);
      if (eventId && !dismissedCalendarEventIds.includes(eventId)) {
        nextDismissedCalendarIds = [...dismissedCalendarEventIds, eventId];
        setDismissedCalendarEventIds(nextDismissedCalendarIds);
      }
    } else if (url === '/api/documents' && method === 'POST' && body) {
      const payloadDoc = body as {
        memberId: string;
        title: string;
        category: DocumentCategory;
        file: AttachmentFile;
        notes?: string;
      };
      const targetMember = members.find((m) => m.id === payloadDoc.memberId);
      const optimisticDoc: MemberDocument = {
        id: `DOC-OFFLINE-${Date.now()}`,
        memberId: payloadDoc.memberId,
        memberName: targetMember?.name || payloadDoc.memberId,
        title: payloadDoc.title,
        category: payloadDoc.category,
        uploadedById: authUser?.id || 'MEMBER',
        uploadedByName: authUser?.name || 'Member',
        uploadedAt: new Date().toISOString().split('T')[0],
        file: payloadDoc.file,
        notes: payloadDoc.notes,
      };
      nextDocs = [optimisticDoc, ...memberDocuments];
      setMemberDocuments(nextDocs);
    } else if (url.startsWith('/api/documents/') && method === 'DELETE') {
      const docId = url.split('/api/documents/')[1];
      nextDocs = memberDocuments.filter((d) => d.id !== docId);
      setMemberDocuments(nextDocs);
    } else if (url === '/api/savings-mandates' && method === 'POST' && body && typeof body === 'object') {
      const b = body as {
        memberId: string;
        monthlyTargetAmount: number;
        startMonth: string;
        dueDayOfMonth: number;
        preferredChannel: Contribution['paymentMode'];
        autoRemind: boolean;
        notes?: string;
      };
      const targetMem = members.find((m) => m.id === b.memberId) || authUser;
      const nowIso = new Date().toISOString();
      const existingIdx = savingsMandates.findIndex((m) => m.memberId === b.memberId);
      if (existingIdx !== -1) {
        nextSavingsMandates = savingsMandates.map((m, idx) =>
          idx === existingIdx ? { ...m, ...b, updatedAt: nowIso } : m
        );
      } else {
        const created: MonthlySavingsMandate = {
          id: `MAND-OFFLINE-${Date.now().toString().slice(-4)}`,
          memberId: b.memberId,
          memberName: targetMem?.name || b.memberId,
          monthlyTargetAmount: b.monthlyTargetAmount,
          startMonth: b.startMonth,
          dueDayOfMonth: b.dueDayOfMonth,
          preferredChannel: b.preferredChannel,
          status: 'Active',
          autoRemind: b.autoRemind,
          consecutiveMissedMonths: 0,
          missedMonthKeys: [],
          notes: b.notes,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextSavingsMandates = [created, ...savingsMandates];
      }
      setSavingsMandates(nextSavingsMandates);
    } else if (url.startsWith('/api/savings-mandates/') && method === 'PATCH' && body && typeof body === 'object') {
      const id = url.split('/api/savings-mandates/')[1];
      nextSavingsMandates = savingsMandates.map((m) =>
        m.id === id ? { ...m, ...(body as Partial<MonthlySavingsMandate>) } : m
      );
      setSavingsMandates(nextSavingsMandates);
    } else if (url.startsWith('/api/savings-mandates/') && method === 'DELETE') {
      const id = url.split('/api/savings-mandates/')[1];
      nextSavingsMandates = savingsMandates.filter((m) => m.id !== id);
      setSavingsMandates(nextSavingsMandates);
    }

    const nextSummary = computeSaccoStatementSummary({
      members: nextMembers,
      contributions: nextContributions,
      loans: nextLoans,
      welfareClaims: nextWelfare,
      investments,
      welfareExpenditures: nextWelfareExp,
      equalProfitDistributions,
      investmentReturns,
    });
    nextTotals = {
      ...nextTotals,
      totalSaccoPool: nextSummary.saccoPoolTotal || 0,
    };
    setAggregateTotals(nextTotals);
    setSaccoStatementSummary(nextSummary);

    if (authUser) {
      const updatedSnapshot: PortalPayload = {
        user: authUser,
        members: nextMembers,
        contributions: nextContributions,
        loans: nextLoans,
        welfareClaims: nextWelfare,
        welfareExpenditures: nextWelfareExp,
        membershipApps: nextApps,
        meetings: nextMeetings,
        calendarEvents: nextCalendarEvents,
        dismissedCalendarEventIds: nextDismissedCalendarIds,
        notifications: nextNotifications,
        memberDocuments: nextDocs,
        meetingEmailLogs,
        smsLogs: nextSmsLogs,
        loanPenaltyPolicy,
        loanPenaltyLogs,
        savingsMandates: nextSavingsMandates,
        monthlyContributionTrends,
        loanPortfolioTrends,
        currentMonthBirthdays,
        directoryMembers,
        noticeBoardPosts,
        saccoStatementSummary: nextSummary,
        aggregateTotals: nextTotals,
      };
      savePortalSnapshot({
        userId: authUser.id,
        userName: authUser.name,
        userRole: authUser.role,
        payload: updatedSnapshot,
        savedAt: new Date().toISOString(),
      }).then(() => refreshOfflineMeta());
    }
  };

  const authedFetchWithData = async (
    url: string,
    method: string,
    body?: unknown,
    actionLabel?: string
  ): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string; offline?: boolean }> => {
    setApiError(null);

    const queueOfflineAction = async () => {
      await enqueueOfflineMutation({
        userId: authUser?.id || 'MEMBER',
        isPublic: false,
        url,
        method,
        body,
        label: actionLabel || `${method} ${url}`,
      });
      applyOptimisticMutation(url, method, body);
      await refreshOfflineMeta();
      setSyncNotice(
        'Saved offline in local storage. This change will automatically sync once internet connection is restored.'
      );
      return { ok: true, offline: true };
    };

    if (!navigator.onLine || !authToken || isOfflineSession) {
      return queueOfflineAction();
    }

    try {
      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(authToken, true),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.members) {
          applyPortalPayload(data);
        } else if (data && data.portalData && data.portalData.members) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return { ok: true, data };
      }
      if (res.status === 401) {
        handleLogout();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const errData = await res.json().catch(() => ({}));
      const msg = errData.error || `Request failed (${res.status}).`;
      setApiError(msg);
      return { ok: false, error: msg };
    } catch {
      return queueOfflineAction();
    }
  };

  const authedFetch = async (url: string, method: string, body?: unknown, actionLabel?: string): Promise<boolean> => {
    const result = await authedFetchWithData(url, method, body, actionLabel);
    return result.ok;
  };

  // Handlers
  const handleAddMember = async (newMember: Partial<Member> & { starterPassword?: string }) => {
    const res = await authedFetchWithData(
      '/api/members',
      'POST',
      newMember,
      `Register member ${newMember.name || ''}`
    );
    if (res.ok && !res.offline) {
      const payloadMembers = Array.isArray(res.data?.members)
        ? (res.data.members as Member[])
        : [];
      const created =
        payloadMembers.find((m) => newMember.id && m.id === newMember.id) ||
        payloadMembers.find(
          (m) => newMember.email && m.email.toLowerCase() === newMember.email.toLowerCase()
        ) ||
        payloadMembers.find((m) => newMember.name && m.name === newMember.name);
      if (created) {
        await saveOfflineAuthCredential(
          {
            userId: created.id,
            userName: created.name,
            userRole: created.role,
            email: created.email,
            admissionNo: created.admissionNo,
          },
          newMember.starterPassword || 'GoldenRay@2026'
        );
      }
    }
    return res.ok;
  };

  const handleUpdateMember = (updatedMember: Member) => {
    return authedFetch(`/api/members/${updatedMember.id}`, 'PATCH', updatedMember, `Update member ${updatedMember.id}`);
  };

  const handleDeleteMember = (memberId: string) => {
    return authedFetch(`/api/members/${memberId}`, 'DELETE', undefined, `Delete member ${memberId}`);
  };

  const handleSendBirthdayWish = (memberId: string, message?: string) => {
    if (
      memberId === currentMember?.id ||
      memberId === authUser?.id ||
      (trueAuthUser && memberId === trueAuthUser.id)
    ) {
      setApiError('A member cannot send a birthday congratulation to themselves.');
      return Promise.resolve(false);
    }
    return authedFetch(`/api/members/${memberId}/birthday-wish`, 'POST', { message }, `Send birthday wish`);
  };

  const handleRunDailyBirthdayEmails = async (): Promise<{
    sentCount: number;
    checkedMembersCount: number;
  } | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Running daily birthday email checks requires an active online session.');
      return null;
    }
    try {
      const res = await fetch('/api/birthdays/send-daily-emails', {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return {
          sentCount: Number(data.sentCount) || 0,
          checkedMembersCount: Number(data.checkedMembersCount) || 0,
        };
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to dispatch birthday emails (${res.status}).`);
      return null;
    } catch {
      setApiError('Unable to reach the SACCO birthday email server right now.');
      return null;
    }
  };

  const handleAddMembershipApp = async (newApp: MembershipApplication): Promise<string | null> => {
    if (publicMode) {
      if (navigator.onLine) {
        try {
          const res = await fetch('/api/public/membership-apps', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newApp),
          });
          if (res.ok) {
            const data = await res.json().catch(() => ({}));
            const issuedId = String(data?.issuedApplicationId || data?.applicationId || newApp.id);
            setSyncNotice(
              `Membership application submitted successfully! Your issued Application ID is ${issuedId}. Use it in Application Tracker.`
            );
            return issuedId;
          }
          const errData = await res.json().catch(() => ({}));
          setApiError(errData.error || `Membership application failed (${res.status}).`);
          return null;
        } catch {
          // fall through to offline queue
        }
      }
      await enqueueOfflineMutation({
        userId: 'PUBLIC',
        isPublic: true,
        url: '/api/public/membership-apps',
        method: 'POST',
        body: newApp,
        label: 'Public Membership Application',
      });
      await refreshOfflineMeta();
      setSyncNotice(
        `Membership application (${newApp.id}) saved offline and queued to submit automatically when back online.`
      );
      return newApp.id;
    }
    const isAdminUser = authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN';
    const isMgmt = !isAdminUser && Boolean(authUser?.isCommittee) && accountMode !== 'member';
    if (isMgmt) {
      setApiError(
        'Governance Restriction: Management accounts cannot submit membership applications. Management mandate is restricted to reviewing and approving applications.'
      );
      return null;
    }
    const result = await authedFetchWithData('/api/membership-apps', 'POST', newApp, 'Submit membership application');
    if (!result.ok) return null;
    const issuedId = String(result.data?.issuedApplicationId || newApp.id);
    if (!result.offline) {
      setSyncNotice(
        `Membership application submitted! Issued Application ID: ${issuedId}. View and track it in Application Tracker.`
      );
    }
    return issuedId;
  };

  const handleEditMembershipApp = async (appId: string, updates: Partial<MembershipApplication>) => {
    const isAdminUser = authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN';
    const existing = membershipApps.find((a) => a.id === appId);
    if (!isAdminUser && existing && existing.workflowStage !== 'Returned_For_Fixes') {
      setApiError('Submitted membership applications are locked and can only be edited after being returned for review.');
      return false;
    }
    return authedFetch(`/api/membership-apps/${appId}`, 'PUT', updates, `Edit membership application ${appId}`);
  };

  const handleUpdateMembershipStage = async (
    appId: string,
    stage: MembershipWorkflowStage,
    approvals: {
      recommender?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
      finalize?: boolean;
    }
  ) => {
    const result = await authedFetchWithData(
      `/api/membership-apps/${appId}/stage`,
      'PATCH',
      { stage, approvals },
      `Update application ${appId}`
    );
    if (result.ok && result.data?.generatedReceiptNumber) {
      setSyncNotice(
        `Treasurer validated ${appId}. Official receipt ${String(result.data.generatedReceiptNumber)} was generated & sent to the applicant with a copy sent to the Recommender.`
      );
    }
    return result.ok;
  };

  const handleDecisionMembershipApp = (
    appId: string,
    action: 'Probation' | 'Reject' | 'Decline' | 'Restore_Review' | 'Send_Back' | 'Void' | 'Waive',
    comment: string,
    probationUntil?: string
  ) => {
    return authedFetch(
      `/api/membership-apps/${appId}/decision`,
      'PATCH',
      { action, comment, probationUntil },
      `${action} application ${appId}`
    );
  };

  const handleDeleteMembershipApp = (appId: string) => {
    return authedFetch(
      `/api/membership-apps/${appId}`,
      'DELETE',
      undefined,
      `Delete membership application ${appId}`
    );
  };

  const handleAddContribution = async (newContrib: Contribution) => {
    const res = await authedFetchWithData('/api/contributions', 'POST', newContrib, 'Record contribution');
    if (!res.ok) {
      return { ok: false, error: res.error || 'Could not record contribution.' };
    }
    return { ok: true };
  };

  const handleSaveBudgetPreferences = async (
    memberId: string,
    payload: MemberBudgetPreferences & { applyTier?: boolean }
  ) => {
    const res = await authedFetchWithData(
      `/api/members/${encodeURIComponent(memberId)}/budget`,
      'PATCH',
      payload,
      'Save personal budget & SACCO tier'
    );
    return Boolean(res.ok);
  };

  const handleUpdateContribution = (contribId: string, updates: Partial<Contribution>) => {
    return authedFetch(
      `/api/contributions/${contribId}`,
      'PATCH',
      updates,
      `Update contribution ${contribId}`
    );
  };

  const handleDeleteContribution = (contribId: string) => {
    return authedFetch(
      `/api/contributions/${contribId}`,
      'DELETE',
      undefined,
      `Delete contribution ${contribId}`
    );
  };

  const handleAddLoan = async (newLoan: Loan): Promise<{ id: string | null; error?: string }> => {
    if (publicMode) {
      const msg =
        'Direct non-member loan applications are not permitted under the SACCO Constitution. Please apply for SACCO membership first.';
      setApiError(msg);
      return { id: null, error: msg };
    }
    const isAdminUser = authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN';
    const isMgmt = !isAdminUser && Boolean(authUser?.isCommittee) && accountMode !== 'member';
    if (isMgmt) {
      const msg =
        'Governance Restriction: Management accounts cannot apply for loans. Management mandate is restricted to reviewing and approving applications and claims.';
      setApiError(msg);
      return { id: null, error: msg };
    }
    const result = await authedFetchWithData('/api/loans', 'POST', newLoan, 'Submit loan application');
    if (!result.ok) return { id: null, error: result.error };
    const issuedId = String(result.data?.issuedApplicationId || newLoan.id);
    if (!result.offline) {
      setSyncNotice(
        `Loan application submitted! Issued Application ID: ${issuedId}. Track and approve queued loans in Application Tracker.`
      );
    }
    return { id: issuedId };
  };

  const handleEditLoan = async (loanId: string, updates: Partial<Loan>) => {
    const isAdminUser = authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN';
    const existing = loans.find((l) => l.id === loanId);
    if (!isAdminUser && existing && existing.workflowStage !== 'Returned_For_Correction') {
      setApiError('Submitted loan applications are locked and can only be edited after being returned for review.');
      return false;
    }
    return authedFetch(`/api/loans/${loanId}`, 'PUT', updates, `Edit loan application ${loanId}`);
  };

  const handleUpdateLoanStage = (
    loanId: string,
    stage: LoanWorkflowStage,
    approvals: {
      guarantor?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
    },
    guarantorAttachments?: AttachmentFile[]
  ) => {
    return authedFetch(
      `/api/loans/${loanId}/stage`,
      'PATCH',
      { stage, approvals, guarantorAttachments },
      `Update loan ${loanId}`
    );
  };

  const handleDecisionLoan = (
    loanId: string,
    action: 'Waive' | 'Reject' | 'Decline' | 'Send_Back' | 'Void',
    comment: string
  ) => {
    return authedFetch(
      `/api/loans/${loanId}/decision`,
      'PATCH',
      { action, comment },
      `${action} loan ${loanId}`
    );
  };

  const handleDeleteLoan = (loanId: string) => {
    return authedFetch(
      `/api/loans/${loanId}`,
      'DELETE',
      undefined,
      `Delete loan application ${loanId}`
    );
  };

  const handleAddWelfareClaim = (newClaim: WelfareClaim) => {
    const isAdminUser = authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN';
    const isMgmt = !isAdminUser && Boolean(authUser?.isCommittee) && accountMode !== 'member';
    if (isMgmt) {
      setApiError(
        'Governance Restriction: Management accounts cannot apply for welfare claims. Management mandate is restricted to reviewing and approving applications and claims.'
      );
      return;
    }
    authedFetch('/api/welfare', 'POST', newClaim, 'Submit welfare claim');
  };

  const handleUpdateWelfareStage = (
    claimId: string,
    stage: WelfareWorkflowStage,
    approvals: {
      coordinator?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
    }
  ) => {
    return authedFetch(`/api/welfare/${claimId}/stage`, 'PATCH', { stage, approvals }, `Update welfare claim ${claimId}`);
  };

  const handleUpdateWelfareClaim = async (updatedClaim: WelfareClaim) => {
    const existing = welfareClaims.find((w) => w.id === updatedClaim.id);
    if (existing && existing.workflowStage !== 'Returned_For_Correction') {
      setApiError('Submitted welfare claims are locked and can only be edited after being returned for review.');
      return false;
    }
    return authedFetch(`/api/welfare/${updatedClaim.id}`, 'PUT', updatedClaim, `Update welfare claim ${updatedClaim.id}`);
  };

  const handleDecisionWelfareClaim = (
    claimId: string,
    action: 'Send_Back' | 'Void' | 'Waive' | 'Decline',
    comment: string
  ) => {
    return authedFetch(
      `/api/welfare/${claimId}/decision`,
      'PATCH',
      { action, comment },
      `${action} welfare claim ${claimId}`
    );
  };

  const handleDeleteWelfareClaim = (claimId: string) => {
    return authedFetch(`/api/welfare/${claimId}`, 'DELETE', undefined, `Delete welfare claim ${claimId}`);
  };

  const handleAddWelfareExpenditure = async (exp: {
    title: string;
    category: WelfareExpenditureCategory;
    amount: number;
    date: string;
    receiptAttachment?: AttachmentFile;
    notes?: string;
    offsetFromYearEndPool?: boolean;
  }) => {
    const res = await authedFetchWithData(
      '/api/welfare-expenditures',
      'POST',
      exp,
      `Record welfare expenditure ${exp.title}`
    );
    if (!res.ok) {
      throw new Error(res.error || 'Failed to record welfare expenditure.');
    }
    return true;
  };

  const handleDeleteWelfareExpenditure = (id: string) => {
    return authedFetch(
      `/api/welfare-expenditures/${id}`,
      'DELETE',
      undefined,
      `Delete welfare expenditure ${id}`
    );
  };

  const handleAddMeeting = (newMeeting: Meeting) => {
    authedFetch('/api/meetings', 'POST', newMeeting, 'Schedule meeting');
  };

  const handleUpdateMeeting = (meetingId: string, updates: Partial<Meeting>) => {
    return authedFetch(`/api/meetings/${meetingId}`, 'PATCH', updates, `Update meeting ${meetingId}`);
  };

  const handleDeleteMeeting = (meetingId: string) => {
    return authedFetch(`/api/meetings/${meetingId}`, 'DELETE', undefined, `Delete meeting ${meetingId}`);
  };

  const handleAddCalendarEvent = (event: {
    title: string;
    date: string;
    category: CalendarCustomEvent['category'];
    description: string;
    location: string;
  }) => {
    return authedFetch('/api/calendar-events', 'POST', event, `Add calendar event`);
  };

  const handleDeleteCalendarEvent = (eventId: string) => {
    return authedFetch(`/api/calendar-events/${eventId}`, 'DELETE', undefined, `Delete calendar event ${eventId}`);
  };

  const handleDismissCalendarEvent = (eventId: string) => {
    return authedFetch('/api/calendar-events/dismiss', 'POST', { eventId }, `Remove calendar event ${eventId}`);
  };

  const handleSendCommitteeAlert = (meetingId: string, customNote?: string) => {
    return authedFetch(
      `/api/meetings/${meetingId}/send-committee-alert`,
      'POST',
      { customNote },
      `Send committee alert`
    );
  };

  const handleResendSmsReceipt = async (contribId: string) => {
    setApiError(null);
    const targetContrib = contributions.find((c) => c.id === contribId);
    const targetMember = targetContrib
      ? members.find((m) => m.id === targetContrib.memberId)
      : undefined;

    if (!navigator.onLine || !authToken || isOfflineSession) {
      if (targetContrib && targetMember) {
        const totalPaid =
          targetContrib.shareAmount +
          targetContrib.insuranceAmount +
          targetContrib.penaltyAmount;
        const msg = `Golden Ray SACCO Receipt #${targetContrib.receiptNumber}: UGX ${totalPaid.toLocaleString()} received via ${targetContrib.paymentMode} on ${targetContrib.date}. Shares Balance: UGX ${targetMember.sharesTotal.toLocaleString()}.`;
        const queuedSms: SmsDispatchLog = {
          id: `SMS-OFFLINE-${Date.now()}`,
          memberId: targetMember.id,
          recipientName: targetMember.name,
          recipientPhone: targetMember.phone || '+256 700 000000',
          eventType: 'Payment_Receipt',
          referenceId: targetContrib.receiptNumber,
          message: msg,
          sentAt: new Date().toISOString(),
          deliveryChannel: 'SMS + In-App Notification',
          status: 'Queued_Gateway',
          providerMode: 'Local_SACCO_Outbox',
        };
        setSmsLogs((prev) => [queuedSms, ...prev]);
        setNotifications((prev) => [
          {
            id: `NOTIF-SMS-${Date.now()}`,
            title: `SMS Payment Receipt Queued (#${targetContrib.receiptNumber})`,
            message: msg,
            date: new Date().toISOString().split('T')[0],
            read: false,
            type: 'general',
          },
          ...prev,
        ]);
        setSyncNotice('SMS payment receipt recorded locally while offline.');
      }
      return;
    }

    try {
      const res = await fetch(`/api/contributions/${contribId}/resend-sms-receipt`, {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        setApiError(err.error || `Failed to dispatch SMS receipt (${res.status}).`);
      }
    } catch {
      setApiError('Unable to reach the SACCO SMS server right now.');
    }
  };

  const handleSendMemberSmsReminder = async (
    meetingId: string,
    customNote?: string
  ): Promise<number | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Bulk member SMS meeting reminders require an active online session.');
      return null;
    }
    try {
      const res = await fetch(`/api/meetings/${meetingId}/send-member-sms-reminder`, {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
        body: JSON.stringify({ customNote }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return typeof data.sentCount === 'number' ? data.sentCount : 0;
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to send member SMS reminders (${res.status}).`);
      return null;
    } catch {
      setApiError('Unable to reach the SACCO SMS server right now.');
      return null;
    }
  };

  const handleSendCustomSms = async (
    memberId: string,
    message: string
  ): Promise<number | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Sending custom member SMS broadcasts requires an active online session.');
      return null;
    }
    try {
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
        body: JSON.stringify({
          memberId,
          message,
          eventType: 'Manual_Broadcast',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return typeof data.sentCount === 'number' ? data.sentCount : 0;
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to send SMS (${res.status}).`);
      return null;
    } catch {
      setApiError('Unable to reach the SACCO SMS server right now.');
      return null;
    }
  };

  const handleUpdatePenaltyPolicy = async (policy: Partial<LoanPenaltyPolicy>): Promise<boolean> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Updating automated penalty policy requires an active online session.');
      return false;
    }
    try {
      const res = await fetch('/api/loans/penalty-policy', {
        method: 'PATCH',
        headers: getAuthHeaders(authToken, true),
        body: JSON.stringify(policy),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return true;
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to save penalty policy (${res.status}).`);
      return false;
    } catch {
      setApiError('Unable to reach the SACCO server right now.');
      return false;
    }
  };

  const handleScanOverduePenalties = async (): Promise<number | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Scanning overdue loan installments requires an active online session.');
      return null;
    }
    try {
      const res = await fetch('/api/loans/penalties/scan', {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return typeof data.appliedCount === 'number' ? data.appliedCount : 0;
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to scan overdue installments (${res.status}).`);
      return null;
    } catch {
      setApiError('Unable to reach the SACCO server right now.');
      return null;
    }
  };

  const handleRecordLoanRepayment = async (
    loanId: string,
    payload: LoanRepaymentSubmission | number
  ): Promise<{
    ok: boolean;
    outstandingBalance?: number;
    totalRepaid?: number;
    creditedAmount?: number;
    receiptNumber?: string;
    completed?: boolean;
    error?: string;
    offline?: boolean;
  }> => {
    const normalizedPayload: LoanRepaymentSubmission =
      typeof payload === 'number'
        ? { amount: payload, paymentMode: 'Bank Transfer' }
        : payload;

    setApiError(null);
    const targetLoan = loans.find((l) => l.id === loanId);
    const repaidAmt = Number(normalizedPayload.amount) || 0;
    const loanTotals = targetLoan ? getLoanTotals(targetLoan) : { outstandingBalance: 0, totalRepaid: 0 };
    const estOutstanding = Math.max(0, loanTotals.outstandingBalance - repaidAmt);

    const result = await authedFetchWithData(
      `/api/loans/${loanId}/repayments`,
      'POST',
      normalizedPayload,
      `Record loan repayment of UGX ${repaidAmt.toLocaleString()} for loan ${loanId}`
    );

    if (!result.ok) {
      return { ok: false, error: result.error || 'Failed to record loan repayment.' };
    }

    const summary = (result.data?.repaymentSummary || {}) as {
      outstandingBalance?: number;
      totalRepaid?: number;
      creditedAmount?: number;
      receiptNumber?: string;
      completed?: boolean;
    };

    const receiptNum =
      summary.receiptNumber ||
      normalizedPayload.receiptNumber ||
      `RCT-REP-OFFLINE-${Date.now().toString().slice(-5)}`;

    if (result.offline) {
      setSyncNotice(
        `Loan repayment of UGX ${repaidAmt.toLocaleString()} saved offline! Receipt #${receiptNum} generated & queued to sync when online.`
      );
    }

    return {
      ok: true,
      outstandingBalance: summary.outstandingBalance ?? estOutstanding,
      totalRepaid: summary.totalRepaid ?? ((targetLoan?.totalRepaid || 0) + repaidAmt),
      creditedAmount: summary.creditedAmount ?? repaidAmt,
      receiptNumber: receiptNum,
      completed: summary.completed ?? (estOutstanding <= 0),
      offline: result.offline,
    };
  };

  const handleSaveSavingsMandate = async (payload: {
    memberId: string;
    monthlyTargetAmount: number;
    startMonth: string;
    dueDayOfMonth: number;
    preferredChannel: Contribution['paymentMode'];
    autoRemind: boolean;
    notes?: string;
  }): Promise<boolean> => {
    return authedFetch(
      '/api/savings-mandates',
      'POST',
      payload,
      `Configure monthly savings mandate`
    );
  };

  const handleToggleSavingsMandateStatus = async (
    mandateId: string,
    status: 'Active' | 'Paused'
  ): Promise<boolean> => {
    return authedFetch(
      `/api/savings-mandates/${mandateId}`,
      'PATCH',
      { status },
      `${status === 'Paused' ? 'Pause' : 'Resume'} savings mandate`
    );
  };

  const handleDeleteSavingsMandate = async (mandateId: string): Promise<boolean> => {
    return authedFetch(
      `/api/savings-mandates/${mandateId}`,
      'DELETE',
      undefined,
      `Delete savings mandate`
    );
  };

  const handleCheckSavingsMandateDefaults = async (): Promise<number | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Running 2-month savings mandate compliance check requires an active online session.');
      return null;
    }
    try {
      const res = await fetch('/api/savings-mandates/check-defaults', {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.portalData && 'members' in data.portalData) {
          applyPortalPayload(data.portalData as PortalPayload);
        }
        return typeof data.alertsTriggeredCount === 'number' ? data.alertsTriggeredCount : 0;
      }
      const err = await res.json().catch(() => ({}));
      setApiError(err.error || `Failed to run compliance check (${res.status}).`);
      return null;
    } catch {
      setApiError('Unable to reach the SACCO server right now.');
      return null;
    }
  };

  const handleAddInvestment = async (inv: Investment) => {
    const isMgmtCommittee =
      authUser?.role === 'System Admin' ||
      authUser?.id === 'SYSADMIN' ||
      Boolean(authUser?.isCommittee) ||
      Boolean(
        trueAuthUser &&
          (trueAuthUser.role === 'System Admin' ||
            COMMITTEE_ROLES.includes(trueAuthUser.role as MemberRole))
      );
    if (!isMgmtCommittee) {
      setApiError('Restricted Authority: Only Management Committee officers can add investment ventures.');
      return;
    }
    if (accountMode === 'member') {
      setApiError(
        'Restricted Authority: Management Committee members cannot add investments from their member accounts. Switch to your Management Account first.'
      );
      return;
    }
    const ok = await authedFetch('/api/investments', 'POST', inv, `Record investment ${inv.name}`);
    if (ok && (isOfflineSession || !navigator.onLine)) {
      setInvestments((prev) => (prev.some((i) => i.id === inv.id) ? prev : [inv, ...prev]));
    }
  };

  const handleDeleteInvestment = async (investmentId: string) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setInvestments((prev) => prev.filter((i) => i.id !== investmentId));
      return true;
    }
    try {
      const res = await fetch(`/api/investments/${investmentId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(authToken, true),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setApiError(data.error || `Failed to delete investment (${res.status}).`);
        return false;
      }
      if (data?.portalData && 'members' in data.portalData) {
        applyPortalPayload(data.portalData as PortalPayload);
      } else if (data && 'members' in data) {
        applyPortalPayload(data as PortalPayload);
      } else {
        setInvestments((prev) => prev.filter((i) => i.id !== investmentId));
      }
      return true;
    } catch {
      setApiError('Unable to reach the SACCO server right now.');
      return false;
    }
  };

  const handleRecordRoiReturn = async (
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
  ) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Recording ROI returns requires an active online session.');
      return;
    }
    const res = await fetch(`/api/investments/${investmentId}/roi`, {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to record ROI return (${res.status}).`);
      return;
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleRecordInvestmentDepreciationDamages = async (
    investmentId: string,
    payload: {
      mode: 'add' | 'set';
      depreciationAmount: number;
      damagesLossAmount: number;
      depreciationRatePct?: number;
      notes?: string;
    }
  ) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Recording asset depreciation and damages requires an active online session.');
      return;
    }
    const res = await fetch(`/api/investments/${investmentId}/depreciation-damages`, {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to record depreciation & damages (${res.status}).`);
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleDistributeProfitEqually = async (payload: {
    title: string;
    sourceInvestmentId?: string;
    totalProfitPool: number;
    creditMode: 'Record_Payout_Voucher' | 'Credit_Member_Shares';
    notes?: string;
  }) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Equal profit distribution requires an active online session.');
      return;
    }
    const res = await fetch('/api/investments/distribute-equal', {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to distribute profits (${res.status}).`);
      return;
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleSaveMemberRights = async (
    memberId: string,
    payload: {
      rights?: Partial<MemberRightsMap>;
      role?: PortalRole;
      resetToRoleDefaults?: boolean;
    }
  ) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Updating member access rights requires an active online session.');
      return;
    }
    const res = await fetch(`/api/admin/member-rights/${encodeURIComponent(memberId)}`, {
      method: 'PUT',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to save member rights (${res.status}).`);
      throw new Error(data.error || 'Failed to save member rights');
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleCelebrateLoyaltyMilestone = async (
    memberId: string,
    badgeTitle?: string,
    message?: string
  ) => {
    setApiError(null);
    if (
      memberId === currentMember?.id ||
      memberId === authUser?.id ||
      (trueAuthUser && memberId === trueAuthUser.id)
    ) {
      setApiError('A member cannot congratulate themselves.');
      return;
    }
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Sending milestone recognition requires an active online session.');
      return;
    }
    const res = await fetch(`/api/loyalty/celebrate/${encodeURIComponent(memberId)}`, {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify({ badgeTitle, message }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to celebrate milestone (${res.status}).`);
      return;
    }
    if (data && data.members) {
      applyPortalPayload(data as PortalPayload);
    }
  };

  const handleGrantCustomLoyaltyAward = async (payload: {
    memberId: string;
    badgeTitle: string;
    tier: LoyaltyMilestoneBadge['tier'];
    message: string;
  }) => {
    setApiError(null);
    if (
      payload.memberId === currentMember?.id ||
      payload.memberId === authUser?.id ||
      (trueAuthUser && payload.memberId === trueAuthUser.id)
    ) {
      setApiError('A member cannot confer a congratulatory badge to themselves.');
      return;
    }
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setApiError('Granting custom loyalty awards requires an active online session.');
      return;
    }
    const res = await fetch('/api/loyalty/awards', {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to grant loyalty badge (${res.status}).`);
      return;
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleSendMessage = async (msg: InternalMessage) => {
    setMessages((prev) => [msg, ...prev]);
    if (authToken && navigator.onLine && !isOfflineSession) {
      await authedFetch('/api/messages', 'POST', msg, `Send message ${msg.subject}`);
    }
  };

  const handleMarkMessageRead = async (id: string) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, read: true } : m)));
    if (authToken && navigator.onLine && !isOfflineSession) {
      await fetch(`/api/messages/${id}/read`, {
        method: 'PATCH',
        headers: getAuthHeaders(authToken),
      }).catch(() => {});
    }
  };

  const handleScan24hAlerts = async () => {
    if (!authToken || !navigator.onLine) {
      setSyncNotice('24-hour committee email dispatch requires an active online session.');
      return null;
    }
    const res = await trigger24HourCommitteeAlertScan(authToken);
    if (res.error) {
      setApiError(res.error);
      return null;
    }
    if (res.portalData && typeof res.portalData === 'object' && 'members' in res.portalData) {
      applyPortalPayload(res.portalData as PortalPayload);
    }
    return {
      scannedCount: res.scannedCount,
      triggeredCount: res.triggeredCount,
      triggeredMeetingIds: res.triggeredMeetingIds,
    };
  };

  const handleUploadDocument = async (payload: {
    memberId: string;
    title: string;
    category: DocumentCategory;
    file: AttachmentFile;
    notes?: string;
  }) => {
    return authedFetch('/api/documents', 'POST', payload, `Upload document ${payload.title}`);
  };

  const handleDeleteDocument = async (docId: string) => {
    return authedFetch(`/api/documents/${docId}`, 'DELETE', undefined, `Delete document ${docId}`);
  };

  const handleSignComplianceDoc = async (payload: {
    documentType: ComplianceDocumentType;
    complianceYear: number;
    signingContext: ComplianceSigningContext;
    signatureText: string;
    signatureImageUrl?: string;
    conflictDeclared?: boolean;
    conflictDetails?: string;
  }): Promise<boolean> => {
    const result = await authedFetchWithData(
      '/api/compliance-docs/sign',
      'POST',
      payload,
      `Sign ${payload.documentType} (${payload.complianceYear})`
    );
    if (result.ok) {
      if (result.data?.portalData) {
        applyPortalPayload(result.data.portalData as PortalPayload);
      } else if (Array.isArray(result.data?.memberComplianceSignatures)) {
        setComplianceSignatures(
          result.data.memberComplianceSignatures as MemberComplianceSignature[]
        );
      }
    }
    return result.ok;
  };

  const handleValidateComplianceSignature = async (
    signatureId: string,
    notes?: string
  ): Promise<boolean> => {
    const result = await authedFetchWithData(
      `/api/compliance-docs/signatures/${encodeURIComponent(signatureId)}/validate`,
      'POST',
      { notes },
      `Validate compliance signature ${signatureId}`
    );
    if (result.ok) {
      if (result.data?.portalData) {
        applyPortalPayload(result.data.portalData as PortalPayload);
      } else if (Array.isArray(result.data?.memberComplianceSignatures)) {
        setComplianceSignatures(
          result.data.memberComplianceSignatures as MemberComplianceSignature[]
        );
      }
    }
    return result.ok;
  };

  const handleRejectComplianceSignature = async (
    signatureId: string,
    reason: string
  ): Promise<boolean> => {
    const result = await authedFetchWithData(
      `/api/compliance-docs/signatures/${encodeURIComponent(signatureId)}/reject`,
      'POST',
      { reason },
      `Return compliance signature ${signatureId}`
    );
    if (result.ok) {
      if (result.data?.portalData) {
        applyPortalPayload(result.data.portalData as PortalPayload);
      } else if (Array.isArray(result.data?.memberComplianceSignatures)) {
        setComplianceSignatures(
          result.data.memberComplianceSignatures as MemberComplianceSignature[]
        );
      }
    }
    return result.ok;
  };

  const handleRevokeComplianceSignature = async (signatureId: string): Promise<boolean> => {
    const result = await authedFetchWithData(
      `/api/compliance-docs/signatures/${encodeURIComponent(signatureId)}`,
      'DELETE',
      undefined,
      `Revoke compliance signature ${signatureId}`
    );
    if (result.ok) {
      if (result.data?.portalData) {
        applyPortalPayload(result.data.portalData as PortalPayload);
      } else if (Array.isArray(result.data?.memberComplianceSignatures)) {
        setComplianceSignatures(
          result.data.memberComplianceSignatures as MemberComplianceSignature[]
        );
      }
    }
    return result.ok;
  };

  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (authToken && navigator.onLine) {
      await fetch(`/api/notifications/${id}/read`, {
        method: 'PATCH',
        headers: getAuthHeaders(authToken),
      }).catch(() => {});
    }
  };

  const handleScanLoanDueReminders = async (): Promise<{
    checkedAlertsCount: number;
    triggeredCount: number;
  } | null> => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Scanning 7-day loan reminders requires an active online session.');
      return null;
    }
    try {
      const res = await fetch('/api/loans/due-reminders/scan', {
        method: 'POST',
        headers: getAuthHeaders(authToken, true),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setApiError(data.error || `Failed to scan loan due reminders (${res.status}).`);
        return null;
      }
      if (data?.portalData) {
        applyPortalPayload(data.portalData as PortalPayload);
      }
      return {
        checkedAlertsCount: Number(data.checkedAlertsCount) || 0,
        triggeredCount: Number(data.triggeredCount) || 0,
      };
    } catch {
      setApiError('Unable to reach the SACCO server right now.');
      return null;
    }
  };

  const handleGenerateYearEndReport = async (year?: number) => {
    setApiError(null);
    if (!navigator.onLine || !authToken || isOfflineSession) {
      setSyncNotice('Generating the Financial Year-End Reconciliation Report requires an active online session.');
      return;
    }
    const res = await fetch('/api/reports/year-end-reconciliation/generate', {
      method: 'POST',
      headers: getAuthHeaders(authToken, true),
      body: JSON.stringify({ year }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setApiError(data.error || `Failed to generate year-end reconciliation report (${res.status}).`);
      return;
    }
    if (data?.portalData) {
      applyPortalPayload(data.portalData as PortalPayload);
    }
  };

  const handleDispatchNotification = (notif: SACCONotification) => {
    setNotifications((prev) => [notif, ...prev]);
  };

  useEffect(() => {
    const viewingNoticeOrVoting =
      activeTab === 'notice_board' || (activeTab === 'governance' && governanceSubTab === 'voting');
    if (!viewingNoticeOrVoting || !authToken || !navigator.onLine || isOfflineSession) return;
    let cancelled = false;
    const syncBoardPolls = async () => {
      try {
        const res = await fetch('/api/notice-board', {
          headers: getAuthHeaders(authToken),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data && Array.isArray(data.posts)) {
          const nextPosts = data.posts as NoticeBoardPost[];
          setNoticeBoardPosts((prev) => {
            try {
              if (JSON.stringify(prev) === JSON.stringify(nextPosts)) {
                return prev;
              }
            } catch {
              // fallback to updating
            }
            return nextPosts;
          });
          if (typeof data.eligibleVotersCount === 'number') {
            const nextEligible = data.eligibleVotersCount;
            setEligibleVotersCount((prev) => (prev === nextEligible ? prev : nextEligible));
          }
        }
      } catch {
        // ignore transient polling error
      }
    };
    void syncBoardPolls();
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void syncBoardPolls();
      }
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTab, governanceSubTab, authToken, isOfflineSession, getAuthHeaders]);

  const handleCreateNoticePost = async (
    payload: Omit<NoticeBoardPost, 'id' | 'authorId' | 'authorName' | 'authorRole' | 'postedAt'>
  ): Promise<boolean> => {
    const res = await authedFetchWithData('/api/notice-board', 'POST', payload, 'Publish notice board post');
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      const optimistic: NoticeBoardPost = {
        ...payload,
        id: `NOTICE-OFFLINE-${Date.now().toString().slice(-5)}`,
        authorId: authUser?.id || 'MEMBER',
        authorName: authUser?.name || 'SACCO Member',
        authorRole: authUser?.role || 'Member',
        postedAt: new Date().toISOString().split('T')[0],
        acknowledgedByIds: authUser?.id ? [authUser.id] : [],
      };
      setNoticeBoardPosts((prev) => [optimistic, ...prev]);
    }
    return true;
  };

  const handleUpdateNoticePost = async (
    id: string,
    payload: Partial<Omit<NoticeBoardPost, 'attachment' | 'poll'>> & {
      attachment?: AttachmentFile | null;
      poll?: NoticeBoardPoll | null;
    }
  ): Promise<boolean> => {
    const res = await authedFetchWithData(`/api/notice-board/${id}`, 'PATCH', payload, `Update notice ${id}`);
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      setNoticeBoardPosts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const nextAttachment = payload.attachment === null ? undefined : (payload.attachment ?? p.attachment);
          const nextPoll = payload.poll === null ? undefined : (payload.poll ?? p.poll);
          return {
            ...p,
            ...payload,
            attachment: nextAttachment,
            poll: nextPoll,
            updatedAt: new Date().toISOString().split('T')[0],
          };
        })
      );
    }
    return true;
  };

  const handleDeleteNoticePost = async (id: string): Promise<boolean> => {
    const res = await authedFetchWithData(`/api/notice-board/${id}`, 'DELETE', undefined, `Delete notice ${id}`);
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      setNoticeBoardPosts((prev) => prev.filter((p) => p.id !== id));
    }
    return true;
  };

  const handleAcknowledgeNoticePost = async (id: string): Promise<void> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${id}/acknowledge`,
      'POST',
      undefined,
      `Acknowledge notice ${id}`
    );
    if (!res.ok) return;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline && authUser?.id) {
      const uid = authUser.id;
      setNoticeBoardPosts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const existing = p.acknowledgedByIds || [];
          const next = existing.includes(uid) ? existing.filter((x) => x !== uid) : [...existing, uid];
          return { ...p, acknowledgedByIds: next };
        })
      );
    }
  };

  const handleAddNoticeReply = async (postId: string, content: string): Promise<boolean> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${postId}/replies`,
      'POST',
      { content },
      `Reply to notice ${postId}`
    );
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      const offlineReply: NoticeBoardReply = {
        id: `REPLY-OFFLINE-${Date.now().toString().slice(-5)}`,
        authorId: authUser?.id || 'MEMBER',
        authorName: authUser?.name || 'SACCO Member',
        authorRole: authUser?.role || 'Member',
        content,
        postedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
      };
      setNoticeBoardPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, replies: [...(p.replies || []), offlineReply] } : p
        )
      );
    }
    return true;
  };

  const handleDeleteNoticeReply = async (postId: string, replyId: string): Promise<boolean> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${postId}/replies/${replyId}`,
      'DELETE',
      undefined,
      `Delete notice reply ${replyId}`
    );
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      setNoticeBoardPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, replies: (p.replies || []).filter((r) => r.id !== replyId) }
            : p
        )
      );
    }
    return true;
  };

  const handleToggleNoticePin = async (postId: string, pinned: boolean): Promise<boolean> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${postId}/pin`,
      'POST',
      { pinned },
      `${pinned ? 'Pin' : 'Unpin'} notice ${postId}`
    );
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
    } else if (res.offline) {
      setNoticeBoardPosts((prev) =>
        [...prev.map((p) => (p.id === postId ? { ...p, pinned } : p))].sort(
          (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
        )
      );
    }
    return true;
  };

  const handleVoteNoticePoll = async (postId: string, optionId: string): Promise<boolean> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${postId}/poll/vote`,
      'POST',
      { optionId },
      `Vote in notice poll ${postId}`
    );
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
      if (typeof res.data.eligibleVotersCount === 'number') {
        setEligibleVotersCount(res.data.eligibleVotersCount);
      }
    } else if (res.offline && authUser?.id) {
      const uid = authUser.id;
      setNoticeBoardPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId || !p.poll) return p;
          const updatedOptions = p.poll.options.map((opt) => {
            const clean = opt.voterIds.filter((id) => id !== uid);
            return opt.id === optionId ? { ...opt, voterIds: [...clean, uid] } : { ...opt, voterIds: clean };
          });
          return { ...p, poll: { ...p.poll, options: updatedOptions } };
        })
      );
    }
    return true;
  };

  const handleToggleNoticePollClosed = async (postId: string, isClosed: boolean): Promise<boolean> => {
    const res = await authedFetchWithData(
      `/api/notice-board/${postId}/poll/toggle-close`,
      'POST',
      { isClosed },
      `${isClosed ? 'Close' : 'Reopen'} AGM poll ${postId}`
    );
    if (!res.ok) return false;
    if (res.data && Array.isArray(res.data.posts)) {
      setNoticeBoardPosts(res.data.posts as NoticeBoardPost[]);
      if (typeof res.data.eligibleVotersCount === 'number') {
        setEligibleVotersCount(res.data.eligibleVotersCount);
      }
    } else if (res.offline) {
      setNoticeBoardPosts((prev) =>
        prev.map((p) =>
          p.id === postId && p.poll ? { ...p, poll: { ...p.poll, isClosed } } : p
        )
      );
    }
    return true;
  };

  const currentMember = useMemo<Member | undefined>(() => {
    if (!authUser) return undefined;
    const systemAdminProfile: Member | undefined =
      authUser.id === 'SYSADMIN'
        ? {
            id: 'SYSADMIN',
            name: authUser.name || 'System Administrator',
            email: authUser.email || 'admin@goldenray.com',
            phone: '+256 700 000000',
            role: 'System Admin',
            tier: '0',
            sharesTotal: 0,
            insuranceFundTotal: 0,
            registrationPaid: true,
            nextOfKinName: 'IT Governance Office',
            nextOfKinRelation: 'Administration',
            nextOfKinPhone: '+256 700 000000',
            joinedDate: '2026-01-01',
            status: 'Active',
            avatarUrl: '/icon.svg',
            effectiveRights: authUser.effectiveRights,
          }
        : undefined;

    const previewRoleProfile: Member | undefined =
      authUser.id.startsWith('PREVIEW-')
        ? {
            id: authUser.id,
            name: authUser.name || `${authUser.role} Preview`,
            email: authUser.email || 'preview@goldenray.com',
            phone: '+256 700 000000',
            role: authUser.role,
            tier: 'GOLD',
            sharesTotal: 0,
            insuranceFundTotal: 0,
            registrationPaid: true,
            nextOfKinName: 'Role Access Preview',
            nextOfKinRelation: 'Admin View As',
            nextOfKinPhone: '+256 700 000000',
            joinedDate: new Date().toISOString().slice(0, 10),
            status: 'Active',
            avatarUrl: '/icon.svg',
            effectiveRights: authUser.effectiveRights,
          }
        : undefined;

    const matchedMember =
      systemAdminProfile ||
      previewRoleProfile ||
      members.find((m) => m.id === authUser.id) ||
      members[0];
    if (!matchedMember) return undefined;

    const mergedRights = authUser.effectiveRights || matchedMember.effectiveRights;
    if (
      mergedRights === matchedMember.effectiveRights &&
      authUser.role === matchedMember.role
    ) {
      return matchedMember;
    }
    return {
      ...matchedMember,
      role: authUser.role,
      effectiveRights: mergedRights,
    };
  }, [authUser, members]);

  if (!authStatusLoaded) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-200 flex items-center justify-center transition-colors">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }

  // Show Login / First-Run Setup screen when unauthenticated and not in Public or Offline Snapshot mode
  if (!authToken && !isOfflineSession && !publicMode) {
    return (
      <AuthScreen
        adminClaimed={adminClaimed}
        passcodeConfigured={passcodeConfigured}
        hasMembers={hasMembers}
        isOnline={isOnline}
        pendingSyncCount={pendingSyncCount}
        cachedProfiles={cachedProfiles}
        theme={theme}
        externalError={authBlockedNotice?.error || null}
        externalStatusDetails={authBlockedNotice?.statusDetails || null}
        saccoContactInfo={saccoContactInfo}
        onToggleTheme={handleToggleTheme}
        onAuthSuccess={handleAuthSuccess}
        onEnterPublicPortal={handleEnterPublicPortal}
        onEnterOfflineProfile={handleEnterOfflineProfile}
        onOfflineLogin={handleOfflineLogin}
      />
    );
  }

  // Public Non-Member Applicant Portal (No confidential member data loaded)
  if (publicMode && !authToken && !isOfflineSession) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-amber-500/25 selection:text-slate-900 dark:selection:text-amber-100 transition-colors">
        <Navbar
          isPublicMode={true}
          isOnline={isOnline}
          pendingSyncCount={pendingSyncCount}
          isSyncing={isSyncing}
          onManualSync={() => handleRunSync(null)}
          notifications={[]}
          onOpenAiAssistant={() => setIsAiModalOpen(true)}
          onMarkNotificationRead={() => {}}
          onOpenCredentials={() => {}}
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />

        <div className="flex-1 flex flex-col lg:flex-row w-full">
          {/* Left-Aligned Public Navigation Sidebar */}
          <aside className="w-full lg:w-64 lg:shrink-0 bg-white dark:bg-slate-900/95 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700/55 dark:shadow-[4px_0_24px_-16px_rgba(30,41,59,0.55)] print:hidden">
            <div className="lg:sticky lg:top-16 p-3 sm:p-4 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible no-scrollbar">
              <p className="hidden lg:block px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Applicant Portal
              </p>
              <button
                onClick={() => setActiveTab('membership_app')}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                  activeTab === 'membership_app'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Membership Application</span>
              </button>
              <button
                onClick={() => setActiveTab('status_tracker')}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                  activeTab === 'status_tracker'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <FileSearch className="w-4 h-4 shrink-0" />
                <span>Membership Tracker</span>
              </button>
              <button
                onClick={() => setActiveTab('constitution')}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                  activeTab === 'constitution'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Constitution</span>
              </button>
            </div>
          </aside>

          <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-6 pb-10">
            <div className="max-w-[1440px] mx-auto w-full animate-fadeIn">
            {syncNotice && (
              <div className="mb-6 bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-3 print:hidden">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>{syncNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="text-emerald-600 dark:text-emerald-400 hover:text-slate-900 dark:hover:text-white p-0.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {activeTab === 'membership_app' && (
              <MembershipTab
                applications={[]}
                members={[]}
                isPublicMode={true}
                publicRecommenders={publicRecommenders}
                onAddApplication={handleAddMembershipApp}
                onOpenTracker={() => setActiveTab('status_tracker')}
              />
            )}
            {activeTab === 'status_tracker' && (
              <ApplicationStatusTracker
                isPublicMode={true}
                membershipApps={membershipApps}
                members={members}
                queuedResourceIds={queuedResourceIds}
                isOffline={!isOnline || isOfflineSession}
              />
            )}
            {activeTab === 'constitution' && (
              <ConstitutionViewer
                onContactUpdated={(info) => {
                  setSaccoContactInfo(info);
                  setActiveSaccoContactInfo(info);
                }}
              />
            )}
            </div>
          </main>
        </div>

        <FloatingAiAssistant
          context="login"
          saccoContactInfo={saccoContactInfo}
          isOnline={isOnline}
          isOpen={isAiModalOpen}
          onOpenChange={setIsAiModalOpen}
        />

        {(() => {
          const brand = resolveSaccoBrand(saccoContactInfo);
          return (
            <footer className="bg-white dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-700/55 py-5 text-center text-xs text-slate-500 dark:text-slate-400 print:hidden">
              <p>© {new Date().getFullYear()} {brand.name} · {brand.location} · {brand.motto}</p>
            </footer>
          );
        })()}
      </div>
    );
  }

  const isSystemAdminSession =
    (authUser?.role === 'System Admin' || authUser?.id === 'SYSADMIN') &&
    !adminViewContext?.isImpersonating;
  const accessFlags = currentMember
    ? getPortalAccessFlags(
        currentMember.role,
        authUser?.effectiveRights || currentMember.effectiveRights,
        isSystemAdminSession ? 'SYSADMIN' : currentMember.id,
        accountMode
      )
    : undefined;
  const isCommittee = Boolean(authUser?.isCommittee || accessFlags?.isCommittee);
  const isManagementAccount = Boolean(
    !isSystemAdminSession && isCommittee && accountMode !== 'member'
  );
  const canManageInvestmentsAndRoi = Boolean(
    isSystemAdminSession || (isCommittee && accountMode !== 'member' && accessFlags?.canManageInvestmentsAndRoi)
  );
  const canManageLoyaltyRewards = Boolean(accessFlags?.canManageLoyaltyRewards);

  if (!currentMember || !authUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-200 flex flex-col items-center justify-center space-y-3 transition-colors">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {loadingPortal ? 'Loading your encrypted SACCO portal session...' : 'Preparing your SACCO portal session...'}
        </p>
      </div>
    );
  }

  const isTerminalMembershipStage = (stage: MembershipWorkflowStage) =>
    stage === 'Completed_Approved' ||
    stage === 'Waived' ||
    stage === 'Voided' ||
    stage === 'Declined' ||
    stage === 'Rejected';
  const isTerminalWelfareStage = (stage: WelfareWorkflowStage) =>
    stage === 'Approved_Paid' || stage === 'Waived' || stage === 'Voided' || stage === 'Declined';

  const isTerminalLoanStage = (stage: LoanWorkflowStage) =>
    stage === 'Completed' || stage === 'Rejected' || stage === 'Declined' || stage === 'Waived' || stage === 'Voided';

  const pendingLoansCount = loans.filter(
    (l) => !isTerminalLoanStage(l.workflowStage)
  ).length;
  const pendingMembershipAppsCount = membershipApps.filter(
    (a) => !isTerminalMembershipStage(a.workflowStage)
  ).length;
  const pendingWelfareCount = welfareClaims.filter(
    (w) => !isTerminalWelfareStage(w.workflowStage)
  ).length;
  const unverifiedContribsCount = contributions.filter(
    (c) => c.status === 'Late' || c.status === 'Pending'
  ).length;
  const myPendingRequestsCount =
    loans.filter(
      (l) =>
        (l.borrowerId === currentMember.id || l.borrowerName === currentMember.name) &&
        !isTerminalLoanStage(l.workflowStage)
    ).length +
    membershipApps.filter(
      (a) =>
        (a.submittedById === currentMember.id || a.email === currentMember.email) &&
        !isTerminalMembershipStage(a.workflowStage)
    ).length +
    welfareClaims.filter(
      (w) =>
        (w.memberId === currentMember.id || w.submittedById === currentMember.id) &&
        !isTerminalWelfareStage(w.workflowStage)
    ).length;
  const unreadMailboxCount = messages.filter(
    (m) => !m.read && (m.recipientId === currentMember.id || (isCommittee && m.recipientId === 'COMMITTEE'))
  ).length;
  const totalOfficerReviewCount =
    (accessFlags?.canApproveLoans ? pendingLoansCount : 0) +
    (accessFlags?.canApproveMembershipApps ? pendingMembershipAppsCount : 0) +
    (accessFlags?.canManageWelfareClaims ? pendingWelfareCount : 0);

  const quickSearchActions: QuickSearchActionItem[] = [
    {
      id: 'action:pay',
      title: 'Record Weekly Savings / Contribution',
      subtitle: 'Log a share, insurance, or retainer payment with receipt',
      badge: 'PAY',
      keywords: 'deposit savings share insurance fee contribution',
    },
    ...(!isManagementAccount
      ? [
          {
            id: 'action:loan',
            title: 'Request a Loan',
            subtitle: 'Start a new loan application and select guarantor',
            badge: 'LOAN',
            keywords: 'borrow credit apply',
          },
          {
            id: 'action:welfare',
            title: 'Submit Welfare Claim',
            subtitle: 'Request SACCO welfare or support payout',
            badge: 'WELFARE',
            keywords: 'support medical bereavement assistance',
          },
        ]
      : []),
    ...(!isSystemAdminSession
      ? [
          {
            id: 'action:passbook',
            title: 'My Digital Passbook & Mini-Statement',
            subtitle: 'View and print your savings ledger and QR ID card',
            badge: 'PASSBOOK',
            keywords: 'print statement receipt id card',
          },
        ]
      : []),
    {
      id: 'nav:investments',
      title: 'Investments & ROI Calculator',
      subtitle: 'View SACCO holdings, wear deductions, profit splits & ROI simulator',
      badge: 'FINANCE',
      keywords: 'roi calculator profit growth forecast depreciation',
    },
    {
      id: 'nav:statements',
      title: 'Financial Statements & Reconciliation',
      subtitle: 'Personal and SACCO-wide financial reports',
      badge: 'FINANCE',
      keywords: 'report balance sheet year end audit',
    },
    {
      id: 'nav:budget_planner',
      title: 'Budget & Savings Planner',
      subtitle: 'Plan monthly savings targets and mandates',
      badge: 'PLANNER',
      keywords: 'budget mandate savings target',
    },
    {
      id: 'nav:status_tracker',
      title: 'Application & Workflow Tracker',
      subtitle: 'Track or review pending loans, membership & welfare requests',
      badge: 'TRACKER',
      keywords: 'pending approval sign off status stage',
    },
    {
      id: 'nav:voting',
      title: 'Voting & Elections',
      subtitle: 'Cast votes in active SACCO ballots and AGM polls',
      badge: 'GOVERNANCE',
      keywords: 'vote election ballot poll agm',
    },
    {
      id: 'nav:compliance_docs',
      title: 'Code of Conduct & Conflict of Interest',
      subtitle: 'Read & annually sign member governance and conflict declarations',
      badge: 'GOVERNANCE',
      keywords: 'code of conduct conflict interest annual sign ethics attestation',
    },
    ...(accessFlags?.canAccessDocumentVault
      ? [
          {
            id: 'nav:documents',
            title: 'Signed Documents Vault',
            subtitle: 'Executive & validated compliance vault (Chair, Vice Chair, Secretary, Treasurer)',
            badge: 'VAULT',
            keywords: 'documents vault signed declarations archives',
          },
        ]
      : []),
    {
      id: 'nav:meetings',
      title: 'SACCO Meetings & Attendance',
      subtitle: 'View upcoming meetings, minutes, and attendance records',
      badge: 'MEETINGS',
      keywords: 'meeting agenda minutes attendance',
    },
    {
      id: 'nav:my_rights',
      title: 'My Role & Access Rights',
      subtitle: `Check what your ${currentMember.role} account can access`,
      badge: 'ACCESS',
      keywords: 'permissions role rights access control',
    },
    ...(accessFlags?.isSystemAdmin
      ? [
          {
            id: 'nav:member_rights',
            title: 'Member Rights Access Panel',
            subtitle: 'Configure individual member and officer rights',
            badge: 'ADMIN',
            keywords: 'grant revoke permissions admin rbac',
          },
        ]
      : []),
  ];

  const handleBatchCreditDividends = (allocations: { memberId: string; amount: number }[]) => {
    setMembers((prev) =>
      prev.map((m) => {
        const alloc = allocations.find((a) => a.memberId === m.id);
        return alloc ? { ...m, sharesTotal: (m.sharesTotal || 0) + alloc.amount } : m;
      })
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-amber-500/25 selection:text-slate-900 dark:selection:text-amber-100 transition-colors">
      {/* Navbar */}
      <Navbar
        currentMember={currentMember}
        isCommittee={isCommittee}
        isOnline={isOnline}
        isOfflineSession={isOfflineSession}
        pendingSyncCount={pendingSyncCount}
        isSyncing={isSyncing}
        onManualSync={() => handleRunSync(authToken)}
        notifications={notifications}
        onOpenAiAssistant={() => setIsAiModalOpen(true)}
        onMarkNotificationRead={handleMarkNotificationRead}
        onOpenCredentials={() => setIsCredentialsModalOpen(true)}
        onLogout={handleLogout}
        onOpenPassbook={() => setPassbookTargetMember(currentMember)}
        adminViewContext={adminViewContext}
        onSwitchAdminView={handleSwitchAdminView}
        accountModeContext={accountModeContext}
        onSwitchAccountMode={handleSwitchAccountMode}
        isSwitchingAccountMode={isSwitchingAccountMode}
        onOpenStatusTracker={() => setActiveTab('status_tracker')}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
        onOpenMyRights={() => setIsMyRightsModalOpen(true)}
      />

      {/* Left-Aligned Navigation Sidebar + Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row w-full">
        <aside className="w-full lg:w-64 lg:shrink-0 bg-white dark:bg-slate-900/95 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700/55 dark:shadow-[4px_0_24px_-16px_rgba(30,41,59,0.55)] print:hidden">
          <nav
            aria-label="SACCO Main Navigation"
            className="lg:sticky lg:top-16 p-3 sm:p-4 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible no-scrollbar lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto"
          >
            {/* Section 1: Overview */}
            <p className="hidden lg:block px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Overview
            </p>
            <button
              onClick={() => navigateToSection('dashboard')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'dashboard'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>

            <button
              onClick={() => navigateToSection('status_tracker')}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'status_tracker'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FileSearch className="w-4 h-4 shrink-0" />
                <span>Application Tracker</span>
              </span>
              {(totalOfficerReviewCount > 0 || myPendingRequestsCount > 0) && (
                <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {totalOfficerReviewCount > 0 ? totalOfficerReviewCount : myPendingRequestsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => navigateToSection('notice_board')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'notice_board'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>Notice Board</span>
            </button>

            <button
              onClick={() => navigateToSection('sacco_calendar')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'sacco_calendar'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span>SACCO Calendar</span>
            </button>

            {/* Section 2: Members & Credit */}
            <p className="hidden lg:block px-3 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Members &amp; Credit
            </p>
            <div className="flex lg:flex-col gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleMainNavGroupClick('members')}
                aria-expanded={expandedNavGroup === 'members'}
                className={`touch-manipulation flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left shrink-0 ${
                  activeTab === 'members' || activeTab === 'performance' || activeTab === 'loyalty'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 shrink-0" />
                  <span>Members &amp; Directory</span>
                </span>
                <ChevronRight
                  className={`hidden lg:block w-3.5 h-3.5 ml-1.5 transition-transform ${
                    expandedNavGroup === 'members' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedNavGroup === 'members' && (
                <div className="hidden lg:flex flex-col pl-3 ml-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5 py-0.5">
                  <button
                    onClick={() => navigateToSection('directory')}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                      activeTab === 'members' && membersSubTab === 'directory'
                        ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Contact className="w-3.5 h-3.5 shrink-0" />
                    <span>Members Directory</span>
                  </button>
                  <button
                    onClick={() => navigateToSection('members')}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                      activeTab === 'members' && membersSubTab === 'register'
                        ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{isCommittee ? 'Members Register' : 'My Profile & ID'}</span>
                  </button>
                  <button
                    onClick={() => navigateToSection('management_committee')}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                      activeTab === 'members' && membersSubTab === 'committee'
                        ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Management Committee</span>
                  </button>
                  <button
                    onClick={() => navigateToSection('performance')}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                      activeTab === 'performance'
                        ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    <span>Activity &amp; Health</span>
                  </button>
                  <button
                    onClick={() => navigateToSection('loyalty')}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                      activeTab === 'loyalty'
                        ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span>Loyalty Program</span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => navigateToSection('loans')}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'loans'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Award className="w-4 h-4 shrink-0" />
                <span>Loans Desk</span>
              </span>
              {accessFlags?.canApproveLoans && pendingLoansCount > 0 && (
                <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {pendingLoansCount}
                </span>
              )}
            </button>

            <button
              onClick={() => navigateToSection('membership_app')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'membership_app'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Membership Apps</span>
            </button>

            {/* Section 3: Finance & Treasury */}
            <p className="hidden lg:block px-3 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Finance &amp; Treasury
            </p>
            <div className="flex lg:flex-col gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleMainNavGroupClick('contributions')}
                aria-expanded={expandedNavGroup === 'contributions'}
                className={`touch-manipulation flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left shrink-0 ${
                  activeTab === 'contributions'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <DollarSign className="w-4 h-4 shrink-0" />
                  <span>Finance &amp; Treasury</span>
                </span>
                <ChevronRight
                  className={`hidden lg:block w-3.5 h-3.5 ml-1.5 transition-transform ${
                    expandedNavGroup === 'contributions' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedNavGroup === 'contributions' && (
                <div className="hidden lg:flex flex-col pl-3 ml-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5 py-0.5">
                  {[
                    { id: 'contributions', label: 'Contributions & Mandates', icon: DollarSign },
                    { id: 'vouchers', label: 'Payment Vouchers', icon: FileText },
                    { id: 'statements', label: 'Financial Statements', icon: FileText },
                    { id: 'investments', label: 'Investments & ROI', icon: TrendingUp },
                    { id: 'budget_planner', label: 'Budget Planner', icon: Calculator },
                  ].map((sub) => {
                    const SubIcon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => navigateToSection(sub.id)}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                          activeTab === 'contributions' && financeSubTab === sub.id
                            ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 4: Governance & Records */}
            <p className="hidden lg:block px-3 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Governance &amp; Records
            </p>
            <button
              onClick={() => navigateToSection('meetings')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left ${
                activeTab === 'meetings'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Meetings</span>
            </button>

            <div className="flex lg:flex-col gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleMainNavGroupClick('governance')}
                aria-expanded={expandedNavGroup === 'governance'}
                className={`touch-manipulation flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition text-left shrink-0 ${
                  activeTab === 'governance'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Vote className="w-4 h-4 shrink-0" />
                  <span>Governance &amp; Hub</span>
                </span>
                <ChevronRight
                  className={`hidden lg:block w-3.5 h-3.5 ml-1.5 transition-transform ${
                    expandedNavGroup === 'governance' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedNavGroup === 'governance' && (
                <div className="hidden lg:flex flex-col pl-3 ml-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5 py-0.5">
                  {[
                    { id: 'voting', label: 'Voting & Elections', icon: Vote },
                    { id: 'welfare', label: 'Welfare & Expenditures', icon: HeartHandshake },
                    ...(accessFlags?.canAccessDocumentVault
                      ? [{ id: 'documents', label: 'Signed Documents Vault', icon: FolderLock }]
                      : []),
                    { id: 'constitution', label: 'Constitution', icon: BookOpen },
                    { id: 'compliance_docs', label: 'Code of Conduct & COI', icon: FileSignature },
                    { id: 'mailbox', label: 'Mailbox', icon: Mail },
                  ].map((sub) => {
                    const SubIcon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => navigateToSection(sub.id)}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition text-left ${
                          activeTab === 'governance' && governanceSubTab === sub.id
                            ? 'text-amber-700 dark:text-amber-300 font-semibold bg-amber-500/10'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <SubIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{sub.label}</span>
                        </span>
                        {sub.id === 'mailbox' && unreadMailboxCount > 0 && (
                          <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                            {unreadMailboxCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-6 pb-10">
          <div className="max-w-[1440px] mx-auto w-full">
        {isOfflineSession && isOnline && pendingSyncCount > 0 && (
          <div className="mb-6 bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center space-x-2">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span>
                You are viewing a cached offline session with <strong className="tabular-nums">{pendingSyncCount}</strong> queued change(s). Sign Out and sign in online to push them to the SACCO server.
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs transition"
            >
              Sign In &amp; Sync
            </button>
          </div>
        )}
        {syncNotice && (
          <div className="mb-6 bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-3 print:hidden animate-fadeIn">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span>{syncNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-emerald-600 dark:text-emerald-400 hover:text-slate-900 dark:hover:text-white p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {apiError && (
          <div className="mb-6 bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-3 print:hidden animate-fadeIn">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              <span>{apiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              className="text-rose-600 dark:text-rose-400 hover:text-slate-900 dark:hover:text-white p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab !== 'dashboard' && (() => {
          let groupLabel: string | null = null;
          let groupKey: 'members' | 'contributions' | 'governance' | null = null;
          let currentLabel = '';

          if (activeTab === 'members') {
            groupLabel = 'Members & Directory';
            groupKey = 'members';
            currentLabel =
              membersSubTab === 'directory'
                ? 'Members Directory'
                : membersSubTab === 'register'
                ? isCommittee
                  ? 'Members Register'
                  : 'My Profile & ID'
                : 'Management Committee';
          } else if (activeTab === 'performance') {
            groupLabel = 'Members & Directory';
            groupKey = 'members';
            currentLabel = 'Activity & Health';
          } else if (activeTab === 'loyalty') {
            groupLabel = 'Members & Directory';
            groupKey = 'members';
            currentLabel = 'Loyalty Program';
          } else if (activeTab === 'contributions') {
            groupLabel = 'Finance & Treasury';
            groupKey = 'contributions';
            currentLabel =
              financeSubTab === 'contributions'
                ? 'Contributions & Mandates'
                : financeSubTab === 'vouchers'
                ? 'Payment Vouchers'
                : financeSubTab === 'statements'
                ? 'Financial Statements'
                : financeSubTab === 'investments'
                ? 'Investments & ROI'
                : 'Budget Planner';
          } else if (activeTab === 'governance') {
            groupLabel = 'Governance & Hub';
            groupKey = 'governance';
            currentLabel =
              governanceSubTab === 'voting'
                ? 'Voting & Elections'
                : governanceSubTab === 'welfare'
                ? 'Welfare & Expenditures'
                : governanceSubTab === 'documents'
                ? 'Signed Documents Vault'
                : governanceSubTab === 'constitution'
                ? 'Constitution'
                : governanceSubTab === 'compliance_docs'
                ? 'Code of Conduct & Conflict of Interest'
                : 'Mailbox';
          } else if (activeTab === 'membership_app') {
            currentLabel = 'Membership Apps';
          } else if (activeTab === 'status_tracker') {
            currentLabel = 'Application Tracker';
          } else if (activeTab === 'loans') {
            currentLabel = 'Loans Desk';
          } else if (activeTab === 'meetings') {
            currentLabel = 'Meetings';
          } else if (activeTab === 'sacco_calendar') {
            currentLabel = 'SACCO Calendar';
          } else if (activeTab === 'notice_board') {
            currentLabel = 'Notice Board';
          }

          return (
            <div className="mb-5 space-y-3 print:hidden">
              <nav
                aria-label="Breadcrumb"
                className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 dark:text-slate-400"
              >
                <button
                  type="button"
                  onClick={() => navigateToSection('dashboard')}
                  className="hover:text-amber-600 dark:hover:text-amber-400 font-medium transition-colors"
                >
                  Dashboard
                </button>
                {groupLabel && groupKey && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
                    <button
                      type="button"
                      onClick={() => setExpandedNavGroup(groupKey)}
                      className="hover:text-amber-600 dark:hover:text-amber-400 font-medium transition-colors"
                    >
                      {groupLabel}
                    </button>
                  </>
                )}
                {currentLabel && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{currentLabel}</span>
                  </>
                )}
              </nav>

              {/* Inline Segmented Sub-Navigation for Grouped Workspaces */}
              {groupKey === 'members' && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/60 dark:shadow-[0_10px_24px_-14px_rgba(30,41,59,0.5),inset_0_1px_0_rgba(148,163,184,0.08)] overflow-x-auto no-scrollbar w-full sm:w-fit max-w-full">
                  {[
                    { id: 'directory', label: 'Directory', active: activeTab === 'members' && membersSubTab === 'directory', icon: Contact },
                    { id: 'members', label: isCommittee ? 'Register' : 'My Profile & ID', active: activeTab === 'members' && membersSubTab === 'register', icon: Users },
                    { id: 'management_committee', label: 'Committee', active: activeTab === 'members' && membersSubTab === 'committee', icon: ShieldCheck },
                    { id: 'performance', label: 'Activity & Health', active: activeTab === 'performance', icon: TrendingUp },
                    { id: 'loyalty', label: 'Loyalty', active: activeTab === 'loyalty', icon: Award },
                  ].map((sub) => {
                    const SubIcon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => navigateToSection(sub.id)}
                        className={`touch-manipulation flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition ${
                          sub.active
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {groupKey === 'contributions' && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/60 dark:shadow-[0_10px_24px_-14px_rgba(30,41,59,0.5),inset_0_1px_0_rgba(148,163,184,0.08)] overflow-x-auto no-scrollbar w-fit max-w-full">
                  {[
                    { id: 'contributions', label: 'Contributions', icon: DollarSign },
                    { id: 'vouchers', label: 'Vouchers', icon: FileText },
                    { id: 'statements', label: 'Statements', icon: FileText },
                    { id: 'investments', label: 'Investments & ROI', icon: TrendingUp },
                    { id: 'budget_planner', label: 'Budget Planner', icon: Calculator },
                  ].map((sub) => {
                    const SubIcon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => navigateToSection(sub.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                          activeTab === 'contributions' && financeSubTab === sub.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {groupKey === 'governance' && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/60 dark:shadow-[0_10px_24px_-14px_rgba(30,41,59,0.5),inset_0_1px_0_rgba(148,163,184,0.08)] overflow-x-auto no-scrollbar w-fit max-w-full">
                  {[
                    { id: 'voting', label: 'Voting', icon: Vote },
                    { id: 'welfare', label: 'Welfare', icon: HeartHandshake },
                    ...(accessFlags?.canAccessDocumentVault
                      ? [{ id: 'documents', label: 'Signed Vault', icon: FolderLock }]
                      : []),
                    { id: 'constitution', label: 'Constitution', icon: BookOpen },
                    { id: 'compliance_docs', label: 'Code of Conduct & COI', icon: FileSignature },
                    { id: 'mailbox', label: 'Mailbox', icon: Mail },
                  ].map((sub) => {
                    const SubIcon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => navigateToSection(sub.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                          activeTab === 'governance' && governanceSubTab === sub.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{sub.label}</span>
                        {sub.id === 'mailbox' && unreadMailboxCount > 0 && (
                          <span
                            className={`text-[10px] font-mono font-bold tabular-nums ${
                              activeTab === 'governance' && governanceSubTab === sub.id
                                ? 'text-slate-900'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            ({unreadMailboxCount})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        <div
          key={`${activeTab}-${membersSubTab}-${financeSubTab}-${governanceSubTab}`}
          className="animate-fadeIn"
        >

        {activeTab === 'dashboard' && (
          <Dashboard
            members={members}
            contributions={contributions}
            loans={loans}
            welfareClaims={welfareClaims}
            welfareExpenditures={welfareExpenditures}
            meetings={meetings}
            currentMember={currentMember}
            isCommittee={isCommittee}
            monthlyContributionTrends={monthlyContributionTrends}
            loanPortfolioTrends={loanPortfolioTrends}
            currentMonthBirthdays={currentMonthBirthdays}
            birthdayEmailLogs={birthdayEmailLogs}
            aggregateTotals={aggregateTotals}
            onNavigateTab={(tab) => {
              navigateToSection(tab);
              if (tab === 'loans' && !isManagementAccount) setIsLoanModalOpen(true);
              if (tab === 'welfare' && !isManagementAccount) setIsWelfareModalOpen(true);
            }}
            onOpenPayModal={() => setIsPayModalOpen(true)}
            onOpenLoanModal={() => {
              if (!isManagementAccount) {
                navigateToSection('loans');
                setIsLoanModalOpen(true);
              } else {
                navigateToSection('status_tracker');
              }
            }}
            onOpenWelfareModal={() => {
              if (!isManagementAccount) {
                navigateToSection('welfare');
                setIsWelfareModalOpen(true);
              } else {
                navigateToSection('status_tracker');
              }
            }}
            onSendBirthdayWish={handleSendBirthdayWish}
            onRunDailyBirthdayEmails={handleRunDailyBirthdayEmails}
            onOpenPassbook={() => setPassbookTargetMember(currentMember)}
            onOpenDividendEngine={() => setIsDividendModalOpen(true)}
            onOpenComplianceScanner={() => setIsComplianceModalOpen(true)}
            accessFlags={accessFlags}
            pendingLoansCount={pendingLoansCount}
            pendingMembershipAppsCount={pendingMembershipAppsCount}
            pendingWelfareCount={pendingWelfareCount}
            unverifiedContribsCount={unverifiedContribsCount}
            myPendingRequestsCount={myPendingRequestsCount}
            onOpenMyRights={() => setIsMyRightsModalOpen(true)}
            saccoStartDate={saccoStartDate}
            onUpdateSaccoStartDate={handleUpdateSaccoStartDate}
            onUpdateMember={handleUpdateMember}
            isManagementAccount={isManagementAccount}
            complianceSignatures={complianceSignatures}
            equalProfitDistributions={equalProfitDistributions}
            investmentReturns={investmentReturns}
            saccoStatementSummary={saccoStatementSummary}
          />
        )}

        {activeTab === 'members' && (
          <div>

            {membersSubTab === 'directory' ? (
              <MembersDirectoryTab
                members={members}
                directoryMembers={directoryMembers}
                currentMember={currentMember}
                onOpenMailbox={() => {
                  setActiveTab('governance');
                  setGovernanceSubTab('mailbox');
                }}
              />
            ) : membersSubTab === 'register' ? (
              <MembersLedger
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                contributions={contributions}
                loans={loans}
                loyaltyProfiles={loyaltyProfiles}
                equalProfitDistributions={equalProfitDistributions}
                investmentReturns={investmentReturns}
                saccoStatementSummary={saccoStatementSummary}
                onAddMember={handleAddMember}
                onUpdateMember={handleUpdateMember}
                onDeleteMember={isSystemAdminSession ? handleDeleteMember : undefined}
                currentMemberRole={authUser.role}
                onOpenPassbook={(m) => setPassbookTargetMember(m)}
                onOpenCredentials={() => setIsCredentialsModalOpen(true)}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            ) : (
              <ManagementCommitteeTab
                members={members}
                isCommittee={isCommittee}
                currentMemberRole={authUser.role}
                authToken={authToken}
                governanceAuditLogs={governanceAuditLogs}
                memberRights={memberRights}
                onSaveMemberRights={handleSaveMemberRights}
                requestedSubTab={requestedCommitteeSubTab}
                onRefreshPortal={() => {
                  if (authToken) fetchPortalData(authToken);
                }}
              />
            )}
          </div>
        )}

        {activeTab === 'loyalty' && (
          <LoyaltyProgramTab
            profiles={loyaltyProfiles}
            customAwards={customLoyaltyAwards}
            currentMemberId={currentMember.id}
            currentRole={authUser.role}
            canManageLoyalty={canManageLoyaltyRewards}
            members={members}
            contributions={contributions}
            loans={loans}
            onCelebrateMilestone={handleCelebrateLoyaltyMilestone}
            onGrantCustomAward={handleGrantCustomLoyaltyAward}
          />
        )}

        {activeTab === 'performance' && (
          <MemberPerformanceTab
            members={members}
            currentMember={currentMember}
            isCommittee={isCommittee}
            contributions={contributions}
            loans={loans}
            meetings={meetings}
            savingsMandates={savingsMandates}
            equalProfitDistributions={equalProfitDistributions}
          />
        )}

        {activeTab === 'membership_app' && (
          <MembershipTab
            applications={membershipApps}
            members={members}
            directoryMembers={directoryMembers}
            currentMember={currentMember}
            onAddApplication={handleAddMembershipApp}
            onOpenTracker={() => navigateToSection('status_tracker')}
          />
        )}

        {activeTab === 'contributions' && (
          <div>

            {financeSubTab === 'contributions' && (
              <ContributionsTab
                contributions={contributions}
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                isSystemAdmin={isSystemAdminSession}
                onAddContribution={handleAddContribution}
                onUpdateContribution={handleUpdateContribution}
                onDeleteContribution={isSystemAdminSession ? handleDeleteContribution : undefined}
                isPayModalOpen={isPayModalOpen}
                onOpenPayModal={() => setIsPayModalOpen(true)}
                onClosePayModal={() => setIsPayModalOpen(false)}
                smsLogs={smsLogs}
                onResendSmsReceipt={handleResendSmsReceipt}
                savingsMandates={savingsMandates}
                onSaveSavingsMandate={handleSaveSavingsMandate}
                onToggleSavingsMandateStatus={handleToggleSavingsMandateStatus}
                onDeleteSavingsMandate={isSystemAdminSession ? handleDeleteSavingsMandate : undefined}
                onCheckSavingsMandateDefaults={handleCheckSavingsMandateDefaults}
              />
            )}
            {financeSubTab === 'vouchers' && (
              <PaymentVouchersTab
                contributions={contributions}
                loans={loans}
                members={members}
                isCommittee={isCommittee}
                isSystemAdmin={isSystemAdminSession}
                onUpdateContribution={handleUpdateContribution}
                onDeleteContribution={isSystemAdminSession ? handleDeleteContribution : undefined}
              />
            )}
            {financeSubTab === 'statements' && (
              <FinancialStatementsTab
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                contributions={contributions}
                loans={loans}
                welfareClaims={welfareClaims}
                welfareExpenditures={welfareExpenditures}
                investments={investments}
                saccoStatementSummary={saccoStatementSummary}
                equalProfitDistributions={equalProfitDistributions}
                investmentReturns={investmentReturns}
                yearEndReconciliationReports={yearEndReconciliationReports}
                onGenerateYearEndReport={handleGenerateYearEndReport}
              />
            )}
            {financeSubTab === 'investments' && (
              <InvestmentsTab
                investments={investments}
                investmentReturns={investmentReturns}
                equalProfitDistributions={equalProfitDistributions}
                loans={loans}
                members={members}
                isCommittee={isCommittee}
                isSystemAdmin={isSystemAdminSession}
                canManageInvestments={canManageInvestmentsAndRoi}
                accountMode={accountMode}
                accountModeContext={accountModeContext}
                onSwitchAccountMode={handleSwitchAccountMode}
                monthlyContributionTrends={monthlyContributionTrends}
                loanPortfolioTrends={loanPortfolioTrends}
                onAddInvestment={handleAddInvestment}
                onDeleteInvestment={isSystemAdminSession ? handleDeleteInvestment : undefined}
                onRecordRoiReturn={handleRecordRoiReturn}
                onRecordDepreciationDamages={handleRecordInvestmentDepreciationDamages}
                onDistributeProfitEqually={handleDistributeProfitEqually}
              />
            )}
            {financeSubTab === 'budget_planner' && (
              <BudgetPlannerTab
                currentMember={currentMember}
                members={members}
                loans={loans}
                onSaveSavingsMandate={handleSaveSavingsMandate}
                onSaveBudgetPreferences={handleSaveBudgetPreferences}
              />
            )}
          </div>
        )}

        {activeTab === 'loans' && (
          <LoansTab
            loans={loans}
            members={members}
            contributions={contributions}
            equalProfitDistributions={equalProfitDistributions}
            investmentReturns={investmentReturns}
            directoryMembers={directoryMembers}
            currentMember={currentMember}
            isCommittee={isCommittee}
            penaltyPolicy={loanPenaltyPolicy}
            penaltyLogs={loanPenaltyLogs}
            notifications={notifications}
            onAddLoan={handleAddLoan}
            onUpdatePenaltyPolicy={handleUpdatePenaltyPolicy}
            onScanOverduePenalties={handleScanOverduePenalties}
            onScanDueReminders={handleScanLoanDueReminders}
            onRecordLoanRepayment={handleRecordLoanRepayment}
            onDeleteLoan={isSystemAdminSession ? handleDeleteLoan : undefined}
            onOpenTracker={() => navigateToSection('status_tracker')}
            isLoanModalOpen={isLoanModalOpen}
            onOpenLoanModal={() => {
              if (!isManagementAccount) setIsLoanModalOpen(true);
            }}
            onCloseLoanModal={() => setIsLoanModalOpen(false)}
            accountMode={accountMode}
            accountModeContext={accountModeContext}
            onSwitchAccountMode={handleSwitchAccountMode}
          />
        )}

        {activeTab === 'meetings' && (
          <MeetingsTab
            meetings={meetings}
            members={members}
            currentMember={currentMember}
            authToken={authToken}
            isCommittee={isCommittee}
            meetingEmailLogs={meetingEmailLogs}
            smsLogs={smsLogs}
            onAddMeeting={handleAddMeeting}
            onUpdateMeeting={handleUpdateMeeting}
            onDeleteMeeting={isSystemAdminSession ? handleDeleteMeeting : undefined}
            onSendCommitteeAlert={handleSendCommitteeAlert}
            onSendMemberSmsReminder={handleSendMemberSmsReminder}
            onSendCustomSms={handleSendCustomSms}
            onScan24hAlerts={handleScan24hAlerts}
          />
        )}

        {activeTab === 'sacco_calendar' && (
          <SaccoCalendarTab
            currentMember={currentMember}
            isCommittee={isCommittee}
            isSystemAdmin={isSystemAdminSession}
            meetings={meetings}
            customEvents={calendarEvents}
            dismissedEventIds={dismissedCalendarEventIds}
            saccoStartDate={saccoStartDate}
            onAddCalendarEvent={handleAddCalendarEvent}
            onDeleteCalendarEvent={isSystemAdminSession ? handleDeleteCalendarEvent : undefined}
            onDeleteMeeting={isSystemAdminSession ? handleDeleteMeeting : undefined}
            onDismissCalendarEvent={isSystemAdminSession ? handleDismissCalendarEvent : undefined}
          />
        )}

        {activeTab === 'notice_board' && (
          <NoticeBoardTab
            posts={noticeBoardPosts}
            members={members}
            currentMember={currentMember}
            isCommittee={isCommittee}
            eligibleVotersCount={eligibleVotersCount}
            onCreatePost={handleCreateNoticePost}
            onUpdatePost={handleUpdateNoticePost}
            onDeletePost={isSystemAdminSession ? handleDeleteNoticePost : undefined}
            onAcknowledgePost={handleAcknowledgeNoticePost}
            onTogglePin={handleToggleNoticePin}
            onVotePoll={handleVoteNoticePoll}
            onTogglePollClosed={handleToggleNoticePollClosed}
            onAddReply={handleAddNoticeReply}
            onDeleteReply={isSystemAdminSession ? handleDeleteNoticeReply : undefined}
            onNavigateToVoting={(subTab) => {
              setRequestedVotingSubTab(subTab || 'ballot');
              setActiveTab('governance');
              setGovernanceSubTab('voting');
              setExpandedNavGroup(null);
            }}
          />
        )}

        {activeTab === 'governance' && (
          <div>

            {governanceSubTab === 'voting' && (
              <VotingTab
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                authToken={authToken}
                onDispatchNotification={handleDispatchNotification}
                onDispatchSmsLog={(log) => setSmsLogs((prev) => [log, ...prev])}
                noticeBoardPosts={noticeBoardPosts}
                eligibleVotersCount={eligibleVotersCount}
                onCreateNoticePost={handleCreateNoticePost}
                onVoteNoticePoll={handleVoteNoticePoll}
                onToggleNoticePollClosed={handleToggleNoticePollClosed}
                initialSubTab={requestedVotingSubTab}
                onOpenMailbox={() => {
                  setActiveTab('governance');
                  setGovernanceSubTab('mailbox');
                }}
              />
            )}
            {governanceSubTab === 'welfare' && (
              <WelfareTab
                welfareClaims={welfareClaims}
                welfareExpenditures={welfareExpenditures}
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                accountMode={accountMode}
                accountModeContext={accountModeContext}
                onSwitchAccountMode={handleSwitchAccountMode}
                onAddWelfareClaim={handleAddWelfareClaim}
                onUpdateWelfareClaim={handleUpdateWelfareClaim}
                onDecisionWelfareClaim={handleDecisionWelfareClaim}
                onDeleteWelfareClaim={isSystemAdminSession ? handleDeleteWelfareClaim : undefined}
                onUpdateWelfareStage={handleUpdateWelfareStage}
                onAddWelfareExpenditure={
                  isCommittee || isSystemAdminSession ? handleAddWelfareExpenditure : undefined
                }
                onDeleteWelfareExpenditure={isSystemAdminSession ? handleDeleteWelfareExpenditure : undefined}
                isWelfareModalOpen={isWelfareModalOpen}
                onOpenWelfareModal={() => setIsWelfareModalOpen(true)}
                onCloseWelfareModal={() => setIsWelfareModalOpen(false)}
              />
            )}
            {governanceSubTab === 'documents' && (
              accessFlags?.canAccessDocumentVault ? (
                <DocumentRepositoryTab
                  documents={memberDocuments}
                  members={members}
                  loans={loans}
                  currentMember={currentMember}
                  isCommittee={isCommittee}
                  canAccessVault={accessFlags?.canAccessDocumentVault}
                  onUploadDocument={handleUploadDocument}
                  onDeleteDocument={isSystemAdminSession ? handleDeleteDocument : undefined}
                />
              ) : (
                <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/65 dark:shadow-[0_18px_40px_-16px_rgba(30,41,59,0.6),inset_0_1px_0_rgba(148,163,184,0.1)] rounded-2xl p-6 sm:p-8 text-center max-w-2xl mx-auto space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                    <FolderLock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      Restricted Access · Signed Documents Vault
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Apart from the Code of Conduct and Conflict of Interest declarations, all SACCO vault documents can only be accessed by the{' '}
                      <strong className="text-slate-900 dark:text-white">
                        Chairperson, Vice Chairperson, Secretary, and Treasurer
                      </strong>{' '}
                      in Management Account mode.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Current view role: <strong className="font-semibold">{currentMember.role}</strong>
                    </p>
                  </div>
                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() => navigateToSection('compliance_docs')}
                      className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition"
                    >
                      <FileSignature className="w-4 h-4" />
                      <span>Open Code of Conduct &amp; COI</span>
                    </button>
                  </div>
                </div>
              )
            )}
            {governanceSubTab === 'constitution' && (
              <ConstitutionViewer
                currentMemberId={authUser?.id}
                currentMemberName={authUser?.name}
                currentMemberRole={authUser?.role}
                authToken={authToken}
                onContactUpdated={(info) => {
                  setSaccoContactInfo(info);
                  setActiveSaccoContactInfo(info);
                }}
              />
            )}
            {governanceSubTab === 'compliance_docs' && (
              <ComplianceDocsTab
                members={members}
                currentMember={currentMember}
                isCommittee={isCommittee}
                isSystemAdmin={isSystemAdminSession}
                canValidateCompliance={Boolean(accessFlags?.canValidateComplianceDocs)}
                canAccessVault={Boolean(accessFlags?.canAccessDocumentVault)}
                complianceSignatures={complianceSignatures}
                authToken={authToken}
                onSignComplianceDoc={handleSignComplianceDoc}
                onValidateComplianceSignature={handleValidateComplianceSignature}
                onRejectComplianceSignature={handleRejectComplianceSignature}
                onRevokeComplianceSignature={
                  isSystemAdminSession ? handleRevokeComplianceSignature : undefined
                }
                onOpenDocumentVault={
                  accessFlags?.canAccessDocumentVault
                    ? () => navigateToSection('documents')
                    : undefined
                }
              />
            )}
            {governanceSubTab === 'mailbox' && (
              <MailboxTab
                messages={messages}
                currentMember={currentMember}
                members={members}
                isCommittee={isCommittee}
                onSendMessage={handleSendMessage}
                onMarkRead={handleMarkMessageRead}
              />
            )}
          </div>
        )}

        {activeTab === 'status_tracker' && (
          <ApplicationStatusTracker
            isPublicMode={false}
            authToken={authToken}
            accountMode={accountMode}
            accountModeContext={accountModeContext}
            onSwitchAccountMode={handleSwitchAccountMode}
            currentMember={currentMember}
            isCommittee={isCommittee}
            membershipApps={membershipApps}
            loans={loans}
            welfareClaims={welfareClaims}
            members={members}
            queuedResourceIds={queuedResourceIds}
            isOffline={!isOnline || isOfflineSession}
            onEditMembershipApp={handleEditMembershipApp}
            onUpdateMembershipStage={handleUpdateMembershipStage}
            onDecisionMembershipApp={handleDecisionMembershipApp}
            onEditLoan={handleEditLoan}
            onUpdateLoanStage={handleUpdateLoanStage}
            onDecisionLoan={handleDecisionLoan}
            onUpdateWelfareStage={handleUpdateWelfareStage}
            onUpdateWelfareClaim={handleUpdateWelfareClaim}
            onDecisionWelfareClaim={handleDecisionWelfareClaim}
            onDeleteMembershipApp={isSystemAdminSession ? handleDeleteMembershipApp : undefined}
            onDeleteLoan={isSystemAdminSession ? handleDeleteLoan : undefined}
            onDeleteWelfareClaim={isSystemAdminSession ? handleDeleteWelfareClaim : undefined}
          />
        )}
        </div>
        </div>
        </main>
      </div>

      {/* Floating AI Assistant & Contact Management */}
      <FloatingAiAssistant
        context="app"
        authToken={authToken}
        currentMember={currentMember}
        saccoContactInfo={saccoContactInfo}
        isOnline={isOnline}
        isOpen={isAiModalOpen}
        onOpenChange={setIsAiModalOpen}
      />

      {/* Credentials & Access Modal */}
      <CredentialsModal
        isOpen={isCredentialsModalOpen}
        onClose={() => setIsCredentialsModalOpen(false)}
        user={authUser}
        authToken={authToken || ''}
        onPasswordUpdated={(updatedUser) => {
          setAuthUser(updatedUser);
          setTrueAuthUser((prev) => (prev && prev.id === updatedUser.id ? updatedUser : prev));
        }}
      />

      {/* SACCO Automations & Quick Command Palette Modals */}
      <DividendEngineModal
        isOpen={isDividendModalOpen}
        onClose={() => setIsDividendModalOpen(false)}
        members={members}
        investments={investments}
        loans={loans}
        welfareExpenditures={welfareExpenditures}
        onDispatchNotification={handleDispatchNotification}
        onBatchCreditDividends={handleBatchCreditDividends}
      />

      <ComplianceScannerModal
        isOpen={isComplianceModalOpen}
        onClose={() => setIsComplianceModalOpen(false)}
        members={members}
        contributions={contributions}
        onDispatchNotification={handleDispatchNotification}
        onAddContribution={handleAddContribution}
      />

      {passbookTargetMember && (
        <DigitalPassbookModal
          isOpen={true}
          onClose={() => setPassbookTargetMember(null)}
          member={passbookTargetMember}
          contributions={contributions}
          loans={loans}
          equalProfitDistributions={equalProfitDistributions}
          investmentReturns={investmentReturns}
        />
      )}

      {/* Global Quick-Search Command Palette (Ctrl+K or Cmd+K) */}
      <QuickSearchModal
        isOpen={isQuickSearchOpen}
        onClose={() => setIsQuickSearchOpen(false)}
        members={members}
        contributions={contributions}
        loans={loans}
        isCommittee={isCommittee}
        currentMemberId={currentMember.id}
        includeSystemAdmin={isSystemAdminSession && !adminViewContext?.isImpersonating}
        currentMemberProfile={currentMember}
        quickActions={quickSearchActions}
        onSelectQuickAction={(actionId) => {
          if (actionId === 'action:pay') {
            navigateToSection('contributions');
            setIsPayModalOpen(true);
            return;
          }
          if (actionId === 'action:loan') {
            if (isManagementAccount) {
              navigateToSection('status_tracker');
              return;
            }
            navigateToSection('loans');
            setIsLoanModalOpen(true);
            return;
          }
          if (actionId === 'action:welfare') {
            if (isManagementAccount) {
              navigateToSection('status_tracker');
              return;
            }
            navigateToSection('welfare');
            setIsWelfareModalOpen(true);
            return;
          }
          if (actionId === 'action:passbook') {
            setPassbookTargetMember(currentMember);
            return;
          }
          if (actionId === 'nav:my_rights') {
            setIsMyRightsModalOpen(true);
            return;
          }
          if (actionId.startsWith('nav:')) {
            navigateToSection(actionId.slice(4));
          }
        }}
        onSelectMember={(selectedMember) => {
          navigateToSection('directory');
          if (isCommittee || selectedMember.id === currentMember.id) {
            setPassbookTargetMember(selectedMember);
          }
        }}
        onSelectContribution={() => {
          navigateToSection('contributions');
        }}
        onSelectLoan={() => {
          navigateToSection('loans');
        }}
        onOpenPassbook={(targetMember) => {
          if (isCommittee || targetMember.id === currentMember.id) {
            setPassbookTargetMember(targetMember);
          }
        }}
      />

      <MyAccessRightsModal
        isOpen={isMyRightsModalOpen}
        onClose={() => setIsMyRightsModalOpen(false)}
        currentMember={currentMember}
        accessFlags={accessFlags}
        onOpenMemberRightsPanel={
          accessFlags?.isSystemAdmin ? () => navigateToSection('member_rights') : undefined
        }
        accountModeContext={accountModeContext}
        onSwitchAccountMode={handleSwitchAccountMode}
        isSwitchingAccountMode={isSwitchingAccountMode}
      />

      {(trueAuthUser?.mustChangePassword || authUser?.mustChangePassword) &&
        authToken &&
        !isOfflineSession && (
          <ForcePasswordChangeModal
            user={trueAuthUser?.mustChangePassword ? trueAuthUser : authUser}
            authToken={authToken}
            onPasswordChanged={(updatedUser) => {
              setTrueAuthUser(updatedUser);
              setAuthUser(updatedUser);
              setSyncNotice('Your new personal password has been saved. Welcome back!');
            }}
            onLogout={handleLogout}
          />
        )}

      {/* Footer */}
      {(() => {
        const brand = resolveSaccoBrand(saccoContactInfo);
        return (
          <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-5 text-center text-xs text-slate-500 dark:text-slate-400 print:hidden">
            <p>© {new Date().getFullYear()} {brand.name} · {brand.location} · {brand.motto}</p>
          </footer>
        );
      })()}
    </div>
  );
}
