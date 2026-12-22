import React, { useState, useRef } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  BirthdayCelebrant,
  BirthdayEmailLog,
  Member,
  Contribution,
  Loan,
  WelfareClaim,
  Meeting,
  MonthlyContributionTrendPoint,
  MonthlyLoanTrendPoint,
  WelfareExpenditure,
  MemberComplianceSignature,
  SaccoContactInfo,
  ConstitutionRatificationCycle,
  CONSTITUTION_RATIFICATION_ORDER,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  SaccoStatementSummary,
} from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import {
  TrendingUp,
  ShieldAlert,
  Award,
  Sliders,
  Download,
  Printer,
  CreditCard,
  X,
  Lock,
  BarChart3,
  Cake,
  Send,
  CheckCircle2,
  Sparkles,
  Coins,
  Mail,
  RefreshCw,
  Calendar,
  Clock,
  FileText,
  PlusCircle,
  HeartHandshake,
  ShieldCheck,
  ArrowRight,
  ClipboardCheck,
  Receipt,
  Camera,
  User,
  FileSignature,
  QrCode,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Cr80IdCardModal } from './Cr80IdCardModal';
import { MemberQrModal } from './MemberQrModal';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';
import { ExecutiveSummaryModal } from './ExecutiveSummaryModal';
import { downloadPersonalReportPdf } from '../utils/pdfExport';
import {
  computeMemberWalletBreakdown,
  formatContributionDateTimeLabel,
  getLatestContributionEntry,
  getSaccoFinancialYearSchedule,
} from '../utils/financialYear';
import { computeMemberLoyaltyProfiles } from '../utils/loyaltyProgram';
import { getPortalAccessFlags, PortalAccessFlags } from '../utils/memberRights';
import {
  SwipeableKpiDeck,
  ContributionAnalyticsDeck,
} from './MemberContributionWidgets';
import { MemberShareGrowthChart } from './MemberShareGrowthChart';

interface DashboardProps {
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  meetings: Meeting[];
  currentMember: Member;
  isCommittee: boolean;
  monthlyContributionTrends: MonthlyContributionTrendPoint[];
  loanPortfolioTrends: MonthlyLoanTrendPoint[];
  currentMonthBirthdays?: BirthdayCelebrant[];
  birthdayEmailLogs?: BirthdayEmailLog[];
  aggregateTotals?: {
    totalSharePool: number;
    totalInsurancePool: number;
    totalSaccoPool?: number;
    activeMembersCount: number;
  };
  onNavigateTab: (tab: string) => void;
  onOpenPayModal: () => void;
  onOpenLoanModal: () => void;
  onOpenWelfareModal: () => void;
  onSendBirthdayWish?: (memberId: string, message?: string) => Promise<boolean> | void;
  onRunDailyBirthdayEmails?: () => Promise<{ sentCount: number; checkedMembersCount: number } | null>;
  onOpenPassbook?: () => void;
  onOpenDividendEngine?: () => void;
  onOpenComplianceScanner?: () => void;
  accessFlags?: PortalAccessFlags;
  pendingLoansCount?: number;
  pendingMembershipAppsCount?: number;
  pendingWelfareCount?: number;
  unverifiedContribsCount?: number;
  myPendingRequestsCount?: number;
  onOpenMyRights?: () => void;
  saccoStartDate?: string;
  onUpdateSaccoStartDate?: (nextDate: string) => void;
  onUpdateMember?: (updatedMember: Member) => Promise<boolean> | void;
  isManagementAccount?: boolean;
  complianceSignatures?: MemberComplianceSignature[];
  saccoContactInfo?: SaccoContactInfo;
  ratificationCycles?: ConstitutionRatificationCycle[];
  constitutionVersion?: string;
  onOpenConstitution?: () => void;
  onOpenNoticeBoard?: () => void;
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  saccoStatementSummary?: SaccoStatementSummary | null;
}

export const Dashboard: React.FC<DashboardProps> = ({
  members,
  contributions,
  loans,
  welfareClaims = [],
  welfareExpenditures = [],
  currentMember,
  isCommittee,
  monthlyContributionTrends,
  loanPortfolioTrends,
  currentMonthBirthdays = [],
  birthdayEmailLogs = [],
  aggregateTotals,
  onNavigateTab,
  onOpenPayModal,
  onOpenLoanModal,
  onOpenWelfareModal,
  onSendBirthdayWish,
  onRunDailyBirthdayEmails,
  onOpenPassbook,
  onOpenDividendEngine,
  onOpenComplianceScanner,
  accessFlags,
  pendingLoansCount = 0,
  pendingMembershipAppsCount = 0,
  pendingWelfareCount = 0,
  unverifiedContribsCount = 0,
  myPendingRequestsCount = 0,
  onOpenMyRights,
  saccoStartDate: propSaccoStartDate,
  onUpdateSaccoStartDate,
  onUpdateMember,
  isManagementAccount = false,
  complianceSignatures = [],
  saccoContactInfo,
  ratificationCycles = [],
  constitutionVersion = '2026.1',
  onOpenConstitution,
  onOpenNoticeBoard,
  equalProfitDistributions = [],
  investmentReturns = [],
  saccoStatementSummary,
}) => {
  const brand = resolveSaccoBrand(saccoContactInfo);
  const resolvedAccess =
    accessFlags ||
    getPortalAccessFlags(
      currentMember.role,
      currentMember.effectiveRights,
      currentMember.id
    );
  const isSystemAdmin = resolvedAccess.isSystemAdmin;
  const [totalAnnualProfit, setTotalAnnualProfit] = useState<number>(0);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showExecutiveSummaryModal, setShowExecutiveSummaryModal] = useState(false);
  const [showIdCardModal, setShowIdCardModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [sendingBirthdayId, setSendingBirthdayId] = useState<string | null>(null);
  const [customWishMemberId, setCustomWishMemberId] = useState<string | null>(null);
  const [customWishText, setCustomWishText] = useState('');
  const [runningDailyEmails, setRunningDailyEmails] = useState(false);
  const [dailyEmailStatusNote, setDailyEmailStatusNote] = useState<string | null>(null);
  const [activeAnalyticsChart, setActiveAnalyticsChart] = useState<
    'combined' | 'contributions' | 'loans'
  >('combined');
  const dashboardSelectableMembers = React.useMemo(() => {
    const base = members.filter(
      (m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin'
    );
    if (isSystemAdmin) {
      return [
        { ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, isSystemAdmin, currentMember]);
  const [dashboardShareMemberId, setDashboardShareMemberId] = useState<string>(currentMember.id);
  const dashboardShareMember = React.useMemo(() => {
    if (!isCommittee && !isSystemAdmin) return currentMember;
    return (
      dashboardSelectableMembers.find((m) => m.id === dashboardShareMemberId) ||
      (isSystemAdmin ? dashboardSelectableMembers[1] || currentMember : currentMember)
    );
  }, [isCommittee, isSystemAdmin, dashboardSelectableMembers, dashboardShareMemberId, currentMember]);

  const memberLoyaltyProfile = React.useMemo(() => {
    const profiles = computeMemberLoyaltyProfiles([currentMember], contributions, loans, []);
    return profiles[0] || { loyaltyPoints: 0, loyaltyRank: 'Rising Saver', unlockedMilestones: [] };
  }, [currentMember, contributions, loans]);

  const [localSaccoStartDate, setLocalSaccoStartDate] = useState<string>(propSaccoStartDate || '2025-01-01');
  const saccoStartDate = propSaccoStartDate || localSaccoStartDate;
  const setSaccoStartDate = (nextDate: string) => {
    if (!isSystemAdmin) return;
    setLocalSaccoStartDate(nextDate);
    onUpdateSaccoStartDate?.(nextDate);
  };
  const [editingStartDate, setEditingStartDate] = useState(false);
  const [startDateInput, setStartDateInput] = useState(saccoStartDate);

  const passportFileInputRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const handlePassportPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a PNG, JPG, or WEBP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          onUpdateMember?.({ ...currentMember, avatarUrl: compressed });
        } else {
          onUpdateMember?.({ ...currentMember, avatarUrl: result });
        }
      };
      img.onerror = () => setPhotoError('Failed to process image file.');
      img.src = result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const fySchedule = getSaccoFinancialYearSchedule(new Date(), saccoStartDate);

  // Aggregate SACCO pool stats (safe for all members)
  const totalShares =
    aggregateTotals?.totalSharePool ??
    members.reduce((acc, m) => acc + (m.isConfidentialMasked ? 0 : m.sharesTotal), 0);
  const totalInsurance =
    aggregateTotals?.totalInsurancePool ??
    members.reduce((acc, m) => acc + (m.isConfidentialMasked ? 0 : m.insuranceFundTotal), 0);
  const totalSaccoPool =
    aggregateTotals?.totalSaccoPool ??
    saccoStatementSummary?.saccoPoolTotal ??
    0;
  const activeMembersCount = aggregateTotals?.activeMembersCount ?? members.length;

  // Logged-in user personal stats (3 strict pools)
  const memberContributions = contributions.filter((c) => c.memberId === currentMember.id);
  const memberLoans = loans.filter(
    (l) => l.borrowerId === currentMember.id || l.borrowerName === currentMember.name
  );
  const memberWallet = computeMemberWalletBreakdown({
    member: currentMember,
    contributions,
    loans,
    equalProfitDistributions,
    investmentReturns,
  });

  const projectedDividendRate = 0.125;
  const memberProjectedDividend = memberWallet.individualWalletTotal * projectedDividendRate;

  // 12-Month Trend Metrics
  const total12MoContributions = monthlyContributionTrends.reduce(
    (sum, pt) => sum + pt.totalContributions,
    0
  );
  const latestMonthContribution =
    monthlyContributionTrends[monthlyContributionTrends.length - 1]?.totalContributions || 0;

  const firstLoanPortfolio = loanPortfolioTrends[0]?.disbursedPortfolio || 0;
  const latestLoanPoint = loanPortfolioTrends[loanPortfolioTrends.length - 1];
  const latestLoanPortfolio = latestLoanPoint?.disbursedPortfolio || 0;
  const portfolioGrowthPct =
    firstLoanPortfolio > 0
      ? Math.round(((latestLoanPortfolio - firstLoanPortfolio) / firstLoanPortfolio) * 100)
      : latestLoanPortfolio > 0
        ? 100
        : 0;

  // Combined 12-Month Growth Trajectory (MonthlyContributionTrendPoint + MonthlyLoanTrendPoint)
  const combined12MonthGrowthData = monthlyContributionTrends.map((contribPt, idx) => {
    const loanPt =
      loanPortfolioTrends.find((lp) => lp.month === contribPt.month) ||
      loanPortfolioTrends[idx];
    return {
      month: contribPt.month,
      shareCapital: contribPt.shareCapital,
      insuranceAndPenalties: contribPt.insuranceAndPenalties,
      totalContributions: contribPt.totalContributions,
      disbursedPortfolio: loanPt?.disbursedPortfolio ?? 0,
      repaidAmount: loanPt?.repaidAmount ?? 0,
      activeOutstanding: loanPt?.activeOutstanding ?? 0,
    };
  });

  const visibleDividendMembers = isCommittee
    ? members.filter((m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin')
    : [currentMember];

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();
  const formatCompactUGX = (val: number) => {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `${Math.round(val / 1000)}k`;
    return `${val}`;
  };

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Executive Workspace Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
        <div className="flex items-start sm:items-center gap-4 sm:gap-5 min-w-0">
          {/* Member Passport Photo / Admin SACCO Logo on Top Left of Dashboard */}
          <div className="relative shrink-0 flex flex-col items-center">
            {isSystemAdmin ? (
              <>
                <div
                  className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-2 border-amber-500/80 shadow-md overflow-hidden bg-slate-950 flex items-center justify-center"
                  title={`${brand.name} Official Logo — System Admin Profile Picture`}
                >
                  <img
                    src={currentMember.avatarUrl || '/icon.svg'}
                    alt={`${brand.name} Logo`}
                    className="w-full h-full object-cover"
                  />
                  {/* Online status indicator dot */}
                  <span
                    title={currentMember.isOnline ? 'Online Now' : 'Offline'}
                    className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full border-2 border-slate-950 ${
                      currentMember.isOnline
                        ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                        : 'bg-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-[8px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    SACCO Logo
                  </span>
                </div>
              </>
            ) : (
              <>
                <div
                  onClick={() => setShowIdCardModal(true)}
                  className="relative w-16 h-20 sm:w-20 sm:h-24 rounded-xl border-2 border-amber-500/80 shadow-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center group/passport cursor-pointer transition-transform hover:scale-[1.02]"
                  title={
                    currentMember.avatarUrl
                      ? `${currentMember.name} Passport Photo — Click to view Digital ID Card`
                      : 'Click to view Digital ID Card or click camera icon to upload passport photo'
                  }
                >
                  {currentMember.avatarUrl && currentMember.avatarUrl.startsWith('data:image/') ? (
                    <img
                      src={currentMember.avatarUrl}
                      alt={`${currentMember.name} passport photo`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-amber-500/15 via-slate-100 to-slate-200 dark:from-amber-500/15 dark:via-slate-800 dark:to-slate-900 text-slate-400 dark:text-slate-500 p-1 text-center">
                      <User className="w-7 h-7 sm:w-8 sm:h-8 text-amber-500 mb-0.5" />
                      <span className="text-[10px] font-black tracking-wider text-slate-800 dark:text-slate-200">
                        {currentMember.name ? currentMember.name.charAt(0).toUpperCase() : 'M'}
                      </span>
                      <span className="text-[7.5px] font-mono uppercase text-slate-400 dark:text-slate-500 font-bold">
                        No Photo
                      </span>
                    </div>
                  )}

                  {/* Online status indicator dot */}
                  <span
                    title={currentMember.isOnline ? 'Online Now' : 'Offline'}
                    className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${
                      currentMember.isOnline
                        ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                        : 'bg-slate-400'
                    }`}
                    aria-hidden="true"
                  />

                  {/* Hover / tap overlay to change photo */}
                  {onUpdateMember && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        passportFileInputRef.current?.click();
                      }}
                      title="Upload or change member passport photo"
                      className="absolute inset-0 bg-slate-950/65 opacity-0 group-hover/passport:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-bold gap-1"
                    >
                      <Camera className="w-4 h-4 text-amber-400" />
                      <span>{currentMember.avatarUrl ? 'Change' : 'Upload'}</span>
                    </button>
                  )}
                </div>

                <input
                  type="file"
                  ref={passportFileInputRef}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handlePassportPhotoUpload}
                  className="hidden"
                  aria-label="Upload Member Passport Photo"
                />

                <div className="flex items-center gap-1 mt-1">
                  <span className="text-[8px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    Passport Photo
                  </span>
                  {onUpdateMember && (
                    <button
                      type="button"
                      onClick={() => passportFileInputRef.current?.click()}
                      className="text-slate-400 hover:text-amber-600 dark:hover:text-amber-400"
                      title="Change Passport Photo"
                    >
                      <Camera className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
                {photoError && (
                  <span className="text-[8px] text-rose-500 max-w-[85px] text-center leading-tight">
                    {photoError}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {currentMember.role === 'Coordinator' ? 'Coordinator/Publicity Officer' : currentMember.role}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isCommittee ? 'Committee Oversight' : 'Member Portal'}</span>
              {!isSystemAdmin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium tabular-nums">
                    {currentMember.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {currentMember.tier} Tier
                  </span>
                </>
              )}
              {onOpenMyRights && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenMyRights}
                    className="text-amber-600 dark:text-amber-400 hover:underline font-medium transition"
                  >
                    Access Rights
                  </button>
                </>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
              Welcome back, {currentMember.name}
            </h2>
            <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1 max-w-2xl">
              {isSystemAdmin
                ? `Universal governance and member rights administration console for ${brand.displayTitle}.`
                : `Your ${brand.shortName} overview across savings, loans, and SACCO pool performance (${brand.location}).`}
            </p>
          </div>
        </div>

        {/* Restrained Primary & Secondary Actions */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 print:hidden shrink-0">
          <div className="bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-mono font-medium text-slate-600 dark:text-slate-300 flex items-center space-x-1.5">
            <span className="text-amber-500 font-bold">SACCO Start Date:</span>
            {editingStartDate && isSystemAdmin ? (
              <div className="inline-flex items-center space-x-1">
                <input
                  type="date"
                  value={startDateInput}
                  onChange={(e) => setStartDateInput(e.target.value)}
                  className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-xs font-semibold"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (isSystemAdmin && /^\d{4}-\d{2}-\d{2}$/.test(startDateInput)) {
                      setSaccoStartDate(startDateInput);
                    }
                    setEditingStartDate(false);
                  }}
                  className="px-2 py-0.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded text-[10px] transition"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStartDate(false)}
                  className="px-1.5 py-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-[10px]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <span
                onClick={() => {
                  if (isSystemAdmin) {
                    setStartDateInput(saccoStartDate);
                    setEditingStartDate(true);
                  }
                }}
                className={`${isSystemAdmin ? 'cursor-pointer hover:underline text-amber-600 dark:text-amber-400 font-bold' : 'font-bold text-slate-800 dark:text-slate-200'}`}
                title={isSystemAdmin ? 'Click to edit SACCO start date (System Administrator only)' : 'SACCO Start Date (Managed exclusively by System Administrator)'}
              >
                {saccoStartDate}
                {isSystemAdmin && (
                  <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400 font-sans font-semibold">
                    (Edit)
                  </span>
                )}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenPayModal}
              className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-4 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Record Savings</span>
            </button>

          {!isSystemAdmin && (
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Personal Report</span>
            </button>
          )}

          {!isSystemAdmin && (
            <button
              type="button"
              onClick={() => setShowIdCardModal(true)}
              className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
            >
              <CreditCard className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Digital ID</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
            title="Generate scannable Member QR Code for quick verification & check-in"
          >
            <QrCode className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Member QR</span>
          </button>

          {(currentMember.role === 'Treasurer' || isSystemAdmin) && (
            <button
              type="button"
              onClick={() => setShowExecutiveSummaryModal(true)}
              className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
              title="Export Executive Dashboard Summary as a professionally formatted PDF report"
            >
              <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Financial Summary PDF</span>
            </button>
          )}
          </div>
        </div>
      </div>

      {/* Official SACCO Cap: Constitution Ratification Banner */}
      {(() => {
        const pendingCycle = ratificationCycles.find((c) => c.status === 'Pending_Ratification');
        const latestRatified = ratificationCycles.find((c) => c.status === 'Ratified');
        const activeCycle = pendingCycle || latestRatified;
        if (!activeCycle) return null;

        const nextRole = activeCycle.requiredOrder.find(
          (role) => !activeCycle.signatures.some((s) => s.role === role)
        );
        const signedCount = activeCycle.signatures.length;
        const totalSteps = activeCycle.requiredOrder.length || CONSTITUTION_RATIFICATION_ORDER.length;

        if (activeCycle.status === 'Ratified') {
          return (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      SACCO Cap · Ratified Constitution
                    </span>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                      v{activeCycle.charterVersion || constitutionVersion}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {brand.name} Constitution Ratified &amp; Posted on SACCO Cap
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {activeCycle.title} · Signed in sequence by Coordinator/Publicity Officer → Treasurer → Secretary → Vice Chairperson → Chairperson
                    {activeCycle.ratifiedAt ? ` on ${activeCycle.ratifiedAt.split('T')[0]}` : ''}. Archived in Secretary&apos;s Vault.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onOpenNoticeBoard && (
                  <button
                    type="button"
                    onClick={onOpenNoticeBoard}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition whitespace-nowrap shrink-0"
                  >
                    View SACCO Cap
                  </button>
                )}
                {onOpenConstitution && (
                  <button
                    type="button"
                    onClick={onOpenConstitution}
                    className="px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500/40 text-slate-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/10 transition whitespace-nowrap shrink-0"
                  >
                    Read Constitution
                  </button>
                )}
              </div>
            </div>
          );
        }

        return (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <FileSignature className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Constitution Ratification In Progress ({signedCount}/{totalSteps})
                  </span>
                  <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                    v{activeCycle.charterVersion || constitutionVersion}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeCycle.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Sequential Committee Sign-Off Order: Coordinator/Publicity Officer → Treasurer → Secretary → Vice Chairperson → Chairperson.
                  {nextRole ? (
                    <>
                      {' '}
                      <strong className="text-amber-700 dark:text-amber-300">
                        Next Required Signer: Step {signedCount + 1} ({nextRole === 'Coordinator' ? 'Coordinator/Publicity Officer' : nextRole})
                      </strong>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
            {onOpenConstitution && (
              <button
                type="button"
                onClick={onOpenConstitution}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition whitespace-nowrap shrink-0"
              >
                Open Ratification Charter
              </button>
            )}
          </div>
        );
      })()}

      {/* System Admin Oversight Strip */}
      {isSystemAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>System Administrator Oversight</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Excluded from member shareholding, equal ROI splits, and loyalty badges while holding full module governance rights.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('member_rights')}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs transition whitespace-nowrap"
            >
              Member Rights
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('investments')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold text-xs transition whitespace-nowrap"
            >
              Investments &amp; ROI
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('loyalty')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold text-xs transition whitespace-nowrap"
            >
              Loyalty Program
            </button>
          </div>
        </div>
      )}

      {/* Annual Code of Conduct & Conflict of Interest Reminder */}
      {!isSystemAdmin &&
        (() => {
          const year = new Date().getFullYear();
          const cocSig = complianceSignatures.find(
            (s) =>
              s.signerId === currentMember.id &&
              s.documentType === 'CODE_OF_CONDUCT' &&
              s.complianceYear === year
          );
          const coiSig = complianceSignatures.find(
            (s) =>
              s.signerId === currentMember.id &&
              s.documentType === 'CONFLICT_OF_INTEREST' &&
              s.complianceYear === year
          );
          const needsCoc = !cocSig || cocSig.validationStatus === 'Rejected';
          const needsCoi = !coiSig || coiSig.validationStatus === 'Rejected';
          if (!needsCoc && !needsCoi) return null;
          const missingLabels = [
            needsCoc ? 'Members Code of Conduct' : null,
            needsCoi ? 'Conflict of Interest Declaration' : null,
          ]
            .filter(Boolean)
            .join(' & ');
          return (
            <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
              <div className="flex items-start gap-3">
                <FileSignature className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    Annual Governance Attestation Due ({year})
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Pending digital signature for: <strong className="text-amber-700 dark:text-amber-300">{missingLabels}</strong>. Signed declarations go to the Treasurer / Compliance Officer for validation and vault archiving.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('compliance_docs')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition whitespace-nowrap shrink-0"
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span>Review &amp; Sign Now</span>
              </button>
            </div>
          );
        })()}

      {/* Mobile-Optimized Swipeable Live KPI Cards */}
      <SwipeableKpiDeck
        currentMember={currentMember}
        contributions={contributions}
        loans={loans}
        totalShares={totalShares}
        totalInsurance={totalInsurance}
        saccoPoolTotal={totalSaccoPool}
        activeMembersCount={activeMembersCount}
        isSystemAdmin={isSystemAdmin}
        isCommittee={isCommittee}
        equalProfitDistributions={equalProfitDistributions}
        investmentReturns={investmentReturns}
        onOpenPassbook={onOpenPassbook}
        onOpenPayModal={onOpenPayModal}
      />

      {/* Quick Actions & Officer Review Queue */}
      <section
        aria-label="Quick Actions and Pending Reviews"
        className="bg-white dark:bg-slate-900/95 rounded-xl border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] p-5 space-y-4 print:hidden"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Quick Actions
          </h3>
          {isCommittee && (onOpenComplianceScanner || onOpenDividendEngine) && (
            <div className="flex flex-wrap items-center gap-2">
              {onOpenComplianceScanner && (
                <button
                  type="button"
                  onClick={onOpenComplianceScanner}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                  <span>Standing Order Audit</span>
                </button>
              )}
              {onOpenDividendEngine && (
                <button
                  type="button"
                  onClick={onOpenDividendEngine}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  <Coins className="w-3.5 h-3.5 text-amber-500" />
                  <span>Dividend Engine</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {isManagementAccount ? (
            <button
              type="button"
              onClick={() => onNavigateTab('status_tracker')}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
              title="Management accounts cannot apply for loans — review and approve pending requests"
            >
              <span className="flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-purple-500 shrink-0" />
                <span className="truncate">Review Loans</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenLoanModal}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
            >
              <span className="flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-purple-500 shrink-0" />
                <span className="truncate">Request a Loan</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}

          {isManagementAccount ? (
            <button
              type="button"
              onClick={() => onNavigateTab('status_tracker')}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
              title="Management accounts cannot submit welfare claims — review and approve pending claims"
            >
              <span className="flex items-center gap-2 min-w-0">
                <HeartHandshake className="w-4 h-4 text-rose-500 shrink-0" />
                <span className="truncate">Review Claims</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenWelfareModal}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
            >
              <span className="flex items-center gap-2 min-w-0">
                <HeartHandshake className="w-4 h-4 text-rose-500 shrink-0" />
                <span className="truncate">Welfare Claim</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab('investments')}
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
          >
            <span className="flex items-center gap-2 min-w-0">
              <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">Investments &amp; ROI</span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('status_tracker')}
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs transition text-left"
          >
            <span className="flex items-center gap-2 min-w-0">
              <ClipboardCheck className="w-4 h-4 text-sky-500 shrink-0" />
              <span className="truncate">
                Track Requests{myPendingRequestsCount > 0 ? ` (${myPendingRequestsCount})` : ''}
              </span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </div>

        {(resolvedAccess.canApproveLoans ||
          resolvedAccess.canApproveMembershipApps ||
          resolvedAccess.canManageWelfareClaims ||
          resolvedAccess.canManageFinanceAndVouchers ||
          resolvedAccess.canManageInvestmentsAndRoi ||
          resolvedAccess.canManageMeetingsAndComms) && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
              Officer Queue
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {resolvedAccess.canApproveLoans && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('status_tracker')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Loan Sign-offs
                  </span>
                  <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {pendingLoansCount} pending
                  </span>
                </button>
              )}

              {resolvedAccess.canApproveMembershipApps && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('status_tracker')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Membership Apps
                  </span>
                  <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                    {pendingMembershipAppsCount} awaiting
                  </span>
                </button>
              )}

              {resolvedAccess.canManageWelfareClaims && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('welfare')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Welfare Claims
                  </span>
                  <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {pendingWelfareCount} pending
                  </span>
                </button>
              )}

              {resolvedAccess.canManageFinanceAndVouchers && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('vouchers')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Vouchers &amp; Ledger
                  </span>
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5" />
                    {unverifiedContribsCount > 0 ? `${unverifiedContribsCount} flagged` : 'Open'}
                  </span>
                </button>
              )}

              {resolvedAccess.canManageInvestmentsAndRoi && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('investments')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Manage Investments
                  </span>
                  <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                </button>
              )}

              {resolvedAccess.canManageMeetingsAndComms && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('meetings')}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500/40 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Meetings &amp; Alerts
                  </span>
                  <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Interactive Real-Time Contribution Analytics Widgets (Swipeable on Mobile) */}
      <ContributionAnalyticsDeck
        currentMember={currentMember}
        contributions={contributions}
        isCommittee={isCommittee}
        onOpenPayModal={onOpenPayModal}
        onOpenPassbook={onOpenPassbook}
        onNavigateTab={onNavigateTab}
      />

      {/* Unified 12-Month Financial Analytics Card */}
      <div className="bg-white dark:bg-slate-900/95 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-500" />
              <span>12-Month Financial Performance</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              12-Mo Contributions: <strong className="text-slate-800 dark:text-slate-200">{formatUGX(total12MoContributions)}</strong>
              <span className="mx-1.5" aria-hidden="true">·</span>
              Latest Loan Portfolio: <strong className="text-slate-800 dark:text-slate-200">{formatUGX(latestLoanPortfolio)}</strong> ({portfolioGrowthPct >= 0 ? `+${portfolioGrowthPct}%` : `${portfolioGrowthPct}%`})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {[
                { id: 'combined', label: 'Combined' },
                { id: 'contributions', label: 'Contributions' },
                { id: 'loans', label: 'Loan Portfolio' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setActiveAnalyticsChart(tab.id as 'combined' | 'contributions' | 'loans')
                  }
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                    activeAnalyticsChart === tab.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(currentMember.role === 'Treasurer' || isSystemAdmin) && (
              <button
                type="button"
                onClick={() => setShowExecutiveSummaryModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs transition shrink-0"
                title="Export Executive Dashboard Summary as a PDF report"
              >
                <FileText className="w-3.5 h-3.5 text-amber-500" />
                <span>Export PDF</span>
              </button>
            )}
          </div>
        </div>

        <div className="h-72 sm:h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {activeAnalyticsChart === 'contributions' ? (
              <BarChart
                data={monthlyContributionTrends}
                margin={{ top: 10, right: 12, left: 4, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.18} />
                <XAxis dataKey="month" stroke="#8595ab" fontSize={11} />
                <YAxis
                  stroke="#8595ab"
                  fontSize={11}
                  tickFormatter={(val) => `UGX ${formatCompactUGX(Number(val))}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#192233',
                    borderColor: '#36465f',
                    borderRadius: '0.625rem',
                    color: '#e2e8f0',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) => [
                    formatUGX(Number(value)),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar
                  dataKey="shareCapital"
                  name="Share Capital"
                  stackId="contrib"
                  fill="#d9a13b"
                  radius={[0, 0, 4, 4]}
                />
                <Bar
                  dataKey="insuranceAndPenalties"
                  name="Insurance & Penalties"
                  stackId="contrib"
                  fill="#44a883"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            ) : activeAnalyticsChart === 'loans' ? (
              <AreaChart
                data={loanPortfolioTrends}
                margin={{ top: 10, right: 12, left: 4, bottom: 5 }}
              >
                <defs>
                  <linearGradient id="loanDisbursedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8d7bd1" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#8d7bd1" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="loanOutstandingGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d9a13b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#d9a13b" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="loanRepaidGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#44a883" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#44a883" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.18} />
                <XAxis dataKey="month" stroke="#8595ab" fontSize={11} />
                <YAxis
                  stroke="#8595ab"
                  fontSize={11}
                  tickFormatter={(val) => `UGX ${formatCompactUGX(Number(val))}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#192233',
                    borderColor: '#36465f',
                    borderRadius: '0.625rem',
                    color: '#e2e8f0',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) => [
                    formatUGX(Number(value)),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Area
                  type="monotone"
                  dataKey="disbursedPortfolio"
                  name="Cumulative Disbursed"
                  stroke="#8d7bd1"
                  strokeWidth={2}
                  fill="url(#loanDisbursedGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="activeOutstanding"
                  name="Active Outstanding"
                  stroke="#d9a13b"
                  strokeWidth={2}
                  fill="url(#loanOutstandingGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="repaidAmount"
                  name="Cumulative Repaid"
                  stroke="#44a883"
                  strokeWidth={2}
                  fill="url(#loanRepaidGrad)"
                />
              </AreaChart>
            ) : (
              <LineChart
                data={combined12MonthGrowthData}
                margin={{ top: 10, right: 16, left: 4, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" opacity={0.18} />
                <XAxis dataKey="month" stroke="#8595ab" fontSize={11} />
                <YAxis
                  stroke="#8595ab"
                  fontSize={11}
                  tickFormatter={(val) => `UGX ${formatCompactUGX(Number(val))}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#192233',
                    borderColor: '#36465f',
                    borderRadius: '0.625rem',
                    color: '#e2e8f0',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) => [
                    formatUGX(Number(value)),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Line
                  type="monotone"
                  dataKey="totalContributions"
                  name="Total Contributions"
                  stroke="#d9a13b"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                  activeDot={{ r: 4.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="shareCapital"
                  name="Monthly Share Capital"
                  stroke="#44a883"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="disbursedPortfolio"
                  name="Disbursed Loan Portfolio"
                  stroke="#609fd1"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                  activeDot={{ r: 4.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="repaidAmount"
                  name="Repaid Loans"
                  stroke="#a083d1"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="activeOutstanding"
                  name="Active Loan Balance"
                  stroke="#cf6f82"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
          <span>
            Latest Month Inflow:{' '}
            <strong className="text-slate-900 dark:text-white">{formatUGX(latestMonthContribution)}</strong>
          </span>
          <span>
            Active Loan Balance:{' '}
            <strong className="text-amber-600 dark:text-amber-400">
              {formatUGX(latestLoanPoint?.activeOutstanding || 0)}
            </strong>{' '}
            · Repaid:{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatUGX(latestLoanPoint?.repaidAmount || 0)}
            </strong>
          </span>
        </div>
      </div>

      {/* Individual Member Share Growth Trend */}
      <div className="print:hidden">
        <MemberShareGrowthChart
          member={dashboardShareMember}
          allMembers={members}
          contributions={contributions}
          equalProfitDistributions={equalProfitDistributions}
          isCommittee={isCommittee || isSystemAdmin}
          selectableMembers={isCommittee || isSystemAdmin ? dashboardSelectableMembers : undefined}
          onSelectMember={
            isCommittee || isSystemAdmin ? (id) => setDashboardShareMemberId(id) : undefined
          }
          compact
        />
      </div>

      {/* Two-Column Governance Schedule & Member Birthdays */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:hidden">
        {/* Left: Loyalty Standing & Financial Year Schedule */}
        <div className="bg-white dark:bg-slate-900/95 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Loyalty &amp; Financial Year Schedule
                </h3>
              </div>
              <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 tabular-nums">
                FY {fySchedule.financialYear}
              </span>
            </div>

            {/* Loyalty Key-Value Row */}
            <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div className="p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Loyalty Rank
                </p>
                <p className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {memberLoyaltyProfile.loyaltyRank}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Loyalty Points
                </p>
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {memberLoyaltyProfile.loyaltyPoints.toLocaleString()} pts
                </p>
              </div>
            </div>

            {/* Financial Year Dates */}
            {editingStartDate && isSystemAdmin ? (
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-lg border border-amber-500/40 space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Set SACCO Start Date
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    required
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (/^\d{4}-\d{2}-\d{2}$/.test(startDateInput)) {
                        setSaccoStartDate(startDateInput);
                        setEditingStartDate(false);
                      }
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-3 py-1.5 rounded-lg text-xs"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingStartDate(false)}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 text-xs px-2 py-1"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs border-t border-slate-100 dark:border-slate-800">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">SACCO Start Date</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    {saccoStartDate}
                    {isSystemAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setStartDateInput(saccoStartDate);
                          setEditingStartDate(true);
                        }}
                        className="text-amber-600 dark:text-amber-400 hover:underline font-sans font-semibold"
                      >
                        Edit
                      </button>
                    )}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Annual Voting Date</span>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                    {fySchedule.votingDate}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Committee Handover</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {fySchedule.committeeHandoverDate}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                    <span>FY Period</span>
                  </span>
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                    {fySchedule.fyStartDate} – {fySchedule.fyEndDate}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('loyalty')}
            className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold py-2 px-4 rounded-lg text-xs flex items-center justify-center gap-1.5 transition"
          >
            <Award className="w-4 h-4 text-amber-500" />
            <span>View Loyalty Milestones &amp; Rewards</span>
          </button>
        </div>

        {/* Right: Current Month Birthdays & Daily Email Service */}
        <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cake className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {new Date().toLocaleString('en-US', { month: 'long' })} Birthdays
                </h3>
              </div>
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {currentMonthBirthdays.length} Celebrating
              </span>
            </div>

            {currentMonthBirthdays.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No member birthdays fall within the current month.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto pr-1">
                {currentMonthBirthdays.map((b) => {
                  const isSending = sendingBirthdayId === b.id;
                  const isComposingCustom = customWishMemberId === b.id;

                  return (
                    <div key={b.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center text-xs shrink-0">
                            {b.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-slate-900 dark:text-white truncate flex items-center gap-1">
                              <span>{b.name}</span>
                              {b.isToday && (
                                <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {b.role} · {b.tier} Tier
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                            b.isToday
                              ? 'text-amber-600 dark:text-amber-400 font-bold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {b.isToday ? `Today (${b.birthdayLabel})` : b.birthdayLabel}
                        </span>
                      </div>

                      {isCommittee && onSendBirthdayWish && b.id !== currentMember.id && (
                        <div>
                          {isComposingCustom ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                placeholder={`Write a wish for ${b.name}...`}
                                value={customWishText}
                                onChange={(e) => setCustomWishText(e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomWishMemberId(null);
                                    setCustomWishText('');
                                  }}
                                  className="px-2.5 py-1 rounded-md text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={async () => {
                                    setSendingBirthdayId(b.id);
                                    try {
                                      await onSendBirthdayWish(b.id, customWishText.trim() || undefined);
                                      setCustomWishMemberId(null);
                                      setCustomWishText('');
                                    } finally {
                                      setSendingBirthdayId(null);
                                    }
                                  }}
                                  className="px-3 py-1 rounded-md text-[11px] font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 inline-flex items-center gap-1"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{isSending ? 'Sending...' : 'Send Wish'}</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              {b.wishedThisMonth ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Celebration Sent</span>
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">Ready to celebrate</span>
                              )}
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomWishMemberId(b.id);
                                    setCustomWishText(
                                      `Happy Birthday, ${b.name}! Wishing you prosperity and joy from Golden Ray Capital Hub SACCO.`
                                    );
                                  }}
                                  className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                                >
                                  Customize
                                </button>
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={async () => {
                                    setSendingBirthdayId(b.id);
                                    try {
                                      await onSendBirthdayWish(b.id);
                                    } finally {
                                      setSendingBirthdayId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 inline-flex items-center gap-1 transition disabled:opacity-60"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>
                                    {isSending
                                      ? 'Sending...'
                                      : b.wishedThisMonth
                                        ? 'Send Again'
                                        : 'Celebrate'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {(isCommittee || birthdayEmailLogs.length > 0) && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Mail className="w-3.5 h-3.5 text-amber-500" />
                  <span>Daily Birthday Email Dispatch</span>
                </div>
                {isCommittee && onRunDailyBirthdayEmails && (
                  <button
                    type="button"
                    disabled={runningDailyEmails}
                    onClick={async () => {
                      setRunningDailyEmails(true);
                      setDailyEmailStatusNote(null);
                      try {
                        const result = await onRunDailyBirthdayEmails();
                        if (result) {
                          setDailyEmailStatusNote(
                            result.sentCount > 0
                              ? `Dispatched ${result.sentCount} birthday email(s) across ${result.checkedMembersCount} active members.`
                              : `Checked ${result.checkedMembersCount} active members — no birthday emails due today.`
                          );
                        }
                      } finally {
                        setRunningDailyEmails(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${runningDailyEmails ? 'animate-spin' : ''}`} />
                    <span>{runningDailyEmails ? 'Checking...' : 'Run Email Check'}</span>
                  </button>
                )}
              </div>

              {dailyEmailStatusNote && (
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {dailyEmailStatusNote}
                </p>
              )}

              {birthdayEmailLogs.length > 0 && (
                <div className="space-y-1.5">
                  {birthdayEmailLogs.slice(0, 2).map((log) => (
                    <div
                      key={log.id}
                      className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        To <strong className="text-slate-700 dark:text-slate-300">{log.memberName}</strong> ({log.recipientEmail})
                      </span>
                      <span className="font-mono shrink-0">{log.sentAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Article 14 Annual Profit & Dividend Distribution Calculator */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-500" />
              <span>
                {isCommittee
                  ? 'Annual Profit & Dividend Distribution Calculator'
                  : 'My Annual Dividend Estimate'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isCommittee
                ? 'Input total SACCO annual profit to project individual member dividend payouts proportional to share ownership.'
                : 'Estimate your personal dividend payout based on your share capital.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Annual Profit (UGX):
            </label>
            <FormattedNumberInput
              value={totalAnnualProfit}
              onValueChange={(num) => setTotalAnnualProfit(Math.max(0, num))}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-bold text-amber-600 dark:text-amber-400 w-40 tabular-nums"
            />
          </div>
        </div>

        {!isCommittee && (
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>
              Privacy protection active: only your share capital and estimated dividend payout are displayed.
            </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Member</th>
                <th className="py-2.5 px-3">Share Tier</th>
                <th className="py-2.5 px-3 text-right">Share Capital</th>
                <th className="py-2.5 px-3 text-right">Share %</th>
                <th className="py-2.5 px-3 text-right">Projected Dividend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {visibleDividendMembers.map((m) => {
                const sharePct = m.sharesTotal / (totalShares || 1);
                const payout = totalAnnualProfit * sharePct;
                const isCurrent = m.id === currentMember.id;
                return (
                  <tr
                    key={m.id}
                    className={
                      isCurrent
                        ? 'bg-amber-500/5 dark:bg-amber-500/10 font-semibold'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors'
                    }
                  >
                    <td className="py-2.5 px-3">
                      <span className="text-slate-900 dark:text-white">{m.name}</span>
                      {isCurrent && (
                        <span className="ml-1.5 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                          · You
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {m.tier}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white text-right tabular-nums">
                      {formatUGX(m.sharesTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 text-right tabular-nums">
                      {(sharePct * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-bold text-right tabular-nums">
                      {formatUGX(payout)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Personal Report Modal / PDF Export View */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-3xl w-full p-8 shadow-2xl border border-slate-300 max-h-[90vh] overflow-y-auto print:shadow-none print:border-none">
            <SaccoPrintLetterhead
              documentTitle="Personal Member Financial Report"
              documentSubtitle={`Member ID: ${currentMember.id}`}
              rightSlot={
                <div className="flex space-x-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      const fySchedule = getSaccoFinancialYearSchedule();
                      const latestContrib = getLatestContributionEntry(memberContributions);
                      const compliance =
                        memberContributions.length > 0
                          ? Math.round(
                              (memberContributions.filter((c) => c.status !== 'Late').length /
                                memberContributions.length) *
                                1000
                            ) / 10
                          : 100;
                      const fines = memberWallet.finesPaid;
                      downloadPersonalReportPdf(
                        currentMember,
                        memberContributions,
                        memberLoans,
                        memberProjectedDividend,
                        {
                          lastPayDate: formatContributionDateTimeLabel(latestContrib),
                          paymentCompliance: compliance,
                          totalFines: fines,
                          insurancePayoutDate: fySchedule.insurancePayoutDate,
                          expectedInsurancePayout: memberWallet.insurancePoolBalance,
                          sharesPayoutDate: fySchedule.sharesPayoutDate,
                          expectedSharesPayout: memberWallet.individualWalletTotal + memberProjectedDividend,
                          balanceCarriedForward:
                            memberWallet.individualWalletTotal +
                            memberWallet.insurancePoolBalance +
                            memberProjectedDividend,
                          weeklySavings: memberWallet.weeklySavings,
                          sharedInvestmentProfits: memberWallet.sharedInvestmentProfitsTotal,
                          individualWalletTotal: memberWallet.individualWalletTotal,
                          insurancePoolBalance: memberWallet.insurancePoolBalance,
                          registrationFeePaid: memberWallet.registrationFeePaid,
                          saccoPoolTotalRemitted: memberWallet.saccoPoolTotalRemitted,
                        }
                      );
                    }}
                    className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintReport}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReportModal(false)}
                    className="bg-slate-200 hover:bg-slate-300 text-slate-700 p-1.5 rounded-xl"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              }
            />

            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6 text-xs sm:text-sm">
              <div><strong className="text-slate-500">Member Name:</strong> {currentMember.name}</div>
              <div><strong className="text-slate-500">Member ID:</strong> {currentMember.id}</div>
              <div><strong className="text-slate-500">Role / Tier:</strong> {currentMember.role} ({currentMember.tier})</div>
              <div><strong className="text-slate-500">Joined Date:</strong> {currentMember.joinedDate}</div>
              <div><strong className="text-slate-500">Next of Kin:</strong> {currentMember.nextOfKinName} ({currentMember.nextOfKinRelation})</div>
              <div><strong className="text-slate-500">Phone:</strong> {currentMember.phone}</div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200 text-center">
                <p className="text-[11px] text-slate-600 font-bold uppercase">Individual Wallet</p>
                <p className="text-base sm:text-lg font-black text-amber-700 mt-1">{formatUGX(memberWallet.individualWalletTotal)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Weekly {formatUGX(memberWallet.weeklySavings)} + Inv. Profits</p>
              </div>
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 text-center">
                <p className="text-[11px] text-slate-600 font-bold uppercase">Insurance Pool</p>
                <p className="text-base sm:text-lg font-black text-blue-700 mt-1">{formatUGX(memberWallet.insurancePoolBalance)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Specific Pool (Excluded from Wallet)</p>
              </div>
              <div className="bg-purple-50 p-4 rounded-xl border border-purple-200 text-center">
                <p className="text-[11px] text-slate-600 font-bold uppercase">SACCO Pool Paid</p>
                <p className="text-base sm:text-lg font-black text-purple-700 mt-1">{formatUGX(memberWallet.saccoPoolTotalRemitted)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Reg Fee &amp; Fines (Non-Savings)</p>
              </div>
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200 text-center">
                <p className="text-[11px] text-slate-600 font-bold uppercase">Est. Dividend</p>
                <p className="text-base sm:text-lg font-black text-emerald-700 mt-1">{formatUGX(memberProjectedDividend)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">FY End Projection</p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-200 pb-1">
                Recent Contribution History
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600">
                      <th className="p-2">Receipt #</th>
                      <th className="p-2">Date</th>
                      <th className="p-2">Share Amount</th>
                      <th className="p-2">Insurance</th>
                      <th className="p-2">Mode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {memberContributions.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2 font-mono font-bold text-amber-700">{c.receiptNumber}</td>
                        <td className="p-2">{c.date}</td>
                        <td className="p-2 font-semibold">{formatUGX(c.shareAmount)}</td>
                        <td className="p-2">{formatUGX(c.insuranceAmount)}</td>
                        <td className="p-2">{c.paymentMode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-200 pb-1">
                Active Loans & Workflow Status
              </h4>
              {memberLoans.length === 0 ? (
                <p className="text-xs text-slate-500">No active loans.</p>
              ) : (
                <div className="space-y-2">
                  {memberLoans.map((l) => (
                    <div
                      key={l.id}
                      className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs flex justify-between items-center"
                    >
                      <div>
                        <span className="font-bold text-purple-700">{l.id}</span> - {l.purpose} ({formatUGX(l.amountRequested)})
                      </div>
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">
                        Stage: {l.workflowStage}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CR80 Digital ID Card Modal */}
      <Cr80IdCardModal
        member={currentMember}
        isOpen={showIdCardModal}
        onClose={() => setShowIdCardModal(false)}
      />

      {/* Member QR Verification Modal */}
      <MemberQrModal
        member={currentMember}
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        saccoName={brand.displayTitle}
      />

      {/* Executive Summary PDF Report Modal (Treasurer & System Admin Only) */}
      {(currentMember.role === 'Treasurer' || isSystemAdmin) && (
        <ExecutiveSummaryModal
          isOpen={showExecutiveSummaryModal}
          onClose={() => setShowExecutiveSummaryModal(false)}
          members={members}
          contributions={contributions}
          loans={loans}
          welfareClaims={welfareClaims}
          welfareExpenditures={welfareExpenditures}
          currentMember={currentMember}
          monthlyContributionTrends={monthlyContributionTrends}
          loanPortfolioTrends={loanPortfolioTrends}
          aggregateTotals={aggregateTotals}
          saccoStatementSummary={saccoStatementSummary}
        />
      )}
    </div>
  );
};
