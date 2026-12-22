import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedNumberInput, parseFormattedNumber } from './FormattedNumberInput';
import {
  AccountModeContext,
  AttachmentFile,
  Contribution,
  DirectoryMemberEntry,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  Loan,
  LoanPenaltyPolicy,
  LoanPenaltyRecord,
  LoanRepaymentSubmission,
  Member,
  PortalAccountMode,
  SACCONotification,
  ShareTier,
} from '../types';
import {
  Award,
  Bell,
  Plus,
  CheckCircle2,
  Calculator,
  Printer,
  ArrowRight,
  Paperclip,
  Download,
  Eye,
  CalendarClock,
  AlertTriangle,
  RefreshCw,
  ShieldAlert,
  Banknote,
  FileCheck2,
  FileSearch,
  X,
  TrendingUp,
  Copy,
  Check,
  ShieldCheck,
  Trash2,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Upload,
  Receipt,
  Search,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import { LoanPortfolioRiskPanel } from './LoanPortfolioRiskPanel';
import confetti from 'canvas-confetti';
import {
  downloadLoanApplicationPdf,
  downloadRepaymentSchedulePdf,
  readFileAsAttachment,
} from '../utils/pdfExport';
import {
  addMonthsSafe,
  buildLoanRepaymentSchedule,
  computeReducingBalanceSchedule,
  findUpcomingLoanInstallmentsWithinDays,
  getLoanTotals,
} from '../utils/loanSchedule';
import {
  computeMonthlyLoanPortfolioGrowth,
  computeMonthlyLoanRepaymentVsTarget,
} from '../utils/memberScoring';
import { composeFullName, resolveNameParts } from '../utils/nameParts';

export interface RepaymentActionResult {
  ok: boolean;
  outstandingBalance?: number;
  totalRepaid?: number;
  creditedAmount?: number;
  receiptNumber?: string;
  completed?: boolean;
  error?: string;
  offline?: boolean;
}

interface LoansTabProps {
  loans: Loan[];
  members: Member[];
  contributions?: Contribution[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  directoryMembers?: DirectoryMemberEntry[];
  currentMember: Member | null;
  isCommittee?: boolean;
  isPublicMode?: boolean;
  publicGuarantors?: DirectoryMemberEntry[];
  penaltyPolicy?: LoanPenaltyPolicy;
  penaltyLogs?: LoanPenaltyRecord[];
  notifications?: SACCONotification[];
  onAddLoan: (
    newLoan: Loan
  ) => Promise<{ id: string | null; error?: string } | string | null> | void;
  onUpdatePenaltyPolicy?: (policy: Partial<LoanPenaltyPolicy>) => Promise<boolean> | void;
  onScanOverduePenalties?: () => Promise<number | null> | void;
  onScanDueReminders?: () => Promise<{ checkedAlertsCount: number; triggeredCount: number } | null> | void;
  onRecordLoanRepayment?: (
    loanId: string,
    payload: LoanRepaymentSubmission | number
  ) => Promise<RepaymentActionResult | boolean> | void;
  onDeleteLoan?: (loanId: string) => Promise<boolean> | void;
  onOpenTracker?: () => void;
  isLoanModalOpen: boolean;
  onOpenLoanModal: () => void;
  onCloseLoanModal: () => void;
  accountMode?: PortalAccountMode;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void | Promise<void>;
}

export const LoansTab: React.FC<LoansTabProps> = ({
  loans,
  members,
  contributions = [],
  equalProfitDistributions = [],
  investmentReturns = [],
  directoryMembers = [],
  currentMember,
  isCommittee = false,
  isPublicMode = false,
  publicGuarantors = [],
  penaltyPolicy,
  penaltyLogs = [],
  notifications = [],
  onAddLoan,
  onUpdatePenaltyPolicy,
  onScanOverduePenalties,
  onScanDueReminders,
  onRecordLoanRepayment,
  onDeleteLoan,
  onOpenTracker,
  isLoanModalOpen,
  onOpenLoanModal,
  onCloseLoanModal,
  accountMode,
  accountModeContext = null,
  onSwitchAccountMode,
}) => {
  const [activeSubView, setActiveSubView] = useState<'loans' | 'repayments' | 'schedule' | 'analytics'>('loans');
  const [portfolioChartMode, setPortfolioChartMode] = useState<'all' | 'approved' | 'pipeline'>('all');
  const [selectedScheduleLoanId, setSelectedScheduleLoanId] = useState<string>('');
  const [submittedLoanId, setSubmittedLoanId] = useState<string | null>(null);
  const [showIssuedLoanModal, setShowIssuedLoanModal] = useState(false);
  const [copiedLoanId, setCopiedLoanId] = useState(false);
  const [loanFormError, setLoanFormError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);
  const [printableLoanReceipt, setPrintableLoanReceipt] = useState<OfficialPrintableDocument | null>(null);
  const treasurerDisplayName =
    members.find((m) => m.role === 'Treasurer')?.name || 'SACCO Treasurer';

  // Automated Penalty Policy Config State
  const [policyEnabled, setPolicyEnabled] = useState<boolean>(penaltyPolicy?.enabled ?? true);
  const [policyMode, setPolicyMode] = useState<'Percentage' | 'Flat'>(penaltyPolicy?.mode || 'Percentage');
  const [policyRate, setPolicyRate] = useState<number>(penaltyPolicy?.percentageRate ?? 5);
  const [policyFlatFee, setPolicyFlatFee] = useState<number>(penaltyPolicy?.flatFeeAmount ?? 25000);
  const [policyGraceDays, setPolicyGraceDays] = useState<number>(penaltyPolicy?.gracePeriodDays ?? 0);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [scanningPenalties, setScanningPenalties] = useState(false);
  const [penaltyBanner, setPenaltyBanner] = useState<string | null>(null);
  const [scanningDueReminders, setScanningDueReminders] = useState(false);
  const [dueReminderBanner, setDueReminderBanner] = useState<string | null>(null);

  // Borrower & Officer Repayment Portal State
  const repaymentPortalRef = useRef<HTMLDivElement | null>(null);
  const [selectedPortalLoanId, setSelectedPortalLoanId] = useState<string>('');
  const [repayingLoanId, setRepayingLoanId] = useState<string | null>(null);
  const [repayAmountInput, setRepayAmountInput] = useState<string>('');
  const [repayPaymentMode, setRepayPaymentMode] = useState<Contribution['paymentMode']>('MTN Mobile Money');
  const [repayDateInput, setRepayDateInput] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [repayTxIdInput, setRepayTxIdInput] = useState<string>('');
  const [repayNotesInput, setRepayNotesInput] = useState<string>('');
  const [repayProofAttachment, setRepayProofAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [repayProofError, setRepayProofError] = useState<string | null>(null);
  const [repayConfirmation, setRepayConfirmation] = useState<{
    loanId: string;
    creditedAmount: number;
    outstandingBalance: number;
    receiptNumber?: string;
    completed?: boolean;
    offline?: boolean;
  } | null>(null);
  const [submittingRepayment, setSubmittingRepayment] = useState(false);
  const [repaymentSearchQuery, setRepaymentSearchQuery] = useState('');

  // Approved Loan Read-Only Dossier Modal
  const [reviewLoanId, setReviewLoanId] = useState<string | null>(null);
  const [confirmDeleteLoanId, setConfirmDeleteLoanId] = useState<string | null>(null);
  const [deletingLoanId, setDeletingLoanId] = useState<string | null>(null);
  const [expandedAmortLoanId, setExpandedAmortLoanId] = useState<string | null>(null);
  const [expandedLoanIds, setExpandedLoanIds] = useState<Record<string, boolean>>({});
  const toggleLoanRow = (id: string) => {
    setExpandedLoanIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };
  const [selectedMilestoneByLoan, setSelectedMilestoneByLoan] = useState<Record<string, number>>({});

  const isSystemAdmin = currentMember?.role === 'System Admin' || currentMember?.id === 'SYSADMIN';
  const isChairOrViceChair =
    isSystemAdmin ||
    currentMember?.role === 'Chairperson' ||
    currentMember?.role === 'Vice Chairperson' ||
    Boolean(currentMember?.effectiveRights?.approveLoans);
  const canManageRepayments = isCommittee || isChairOrViceChair;
  const isManagementAccount = Boolean(
    !isPublicMode && !isSystemAdmin && isCommittee && accountMode !== 'member'
  );

  const openLoanReviewModal = (loan: Loan) => {
    setReviewLoanId(loan.id);
  };

  const activeReviewLoan = useMemo(
    () => (reviewLoanId ? loans.find((l) => l.id === reviewLoanId) || null : null),
    [loans, reviewLoanId]
  );

  const repaymentVsTargetData = useMemo(
    () => computeMonthlyLoanRepaymentVsTarget(loans),
    [loans]
  );

  const totalProjected12Mo = useMemo(
    () => repaymentVsTargetData.reduce((s, p) => s + p.projectedTarget, 0),
    [repaymentVsTargetData]
  );
  const totalActualRepaid12Mo = useMemo(
    () => repaymentVsTargetData.reduce((s, p) => s + p.actualRepaid, 0),
    [repaymentVsTargetData]
  );

  const portfolioGrowthData = useMemo(
    () => computeMonthlyLoanPortfolioGrowth(loans),
    [loans]
  );

  const portfolioGrowthMetrics = useMemo(() => {
    const first = portfolioGrowthData[0];
    const latest = portfolioGrowthData[portfolioGrowthData.length - 1];
    const startVal = first?.cumulativeApprovedPrincipal || 0;
    const endVal = latest?.cumulativeApprovedPrincipal || 0;
    const netGrowth = endVal - startVal;
    const netGrowthPct =
      startVal > 0
        ? Math.round((netGrowth / startVal) * 1000) / 10
        : endVal > 0
          ? 100
          : 0;
    return {
      currentApprovedTotal: endVal,
      currentPipelineTotal: latest?.cumulativeTotalPipelinePrincipal || 0,
      currentOutstanding: latest?.activeOutstandingBalance || 0,
      totalOriginatedLoans: latest?.cumulativeApprovedCount || 0,
      netGrowth,
      netGrowthPct,
    };
  }, [portfolioGrowthData]);

  const lastPenaltyPolicyKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!penaltyPolicy) return;
    const nextKey = JSON.stringify({
      enabled: penaltyPolicy.enabled,
      mode: penaltyPolicy.mode,
      percentageRate: penaltyPolicy.percentageRate,
      flatFeeAmount: penaltyPolicy.flatFeeAmount,
      gracePeriodDays: penaltyPolicy.gracePeriodDays,
    });
    if (lastPenaltyPolicyKeyRef.current === nextKey) return;
    lastPenaltyPolicyKeyRef.current = nextKey;
    setPolicyEnabled(penaltyPolicy.enabled);
    setPolicyMode(penaltyPolicy.mode);
    setPolicyRate(penaltyPolicy.percentageRate);
    setPolicyFlatFee(penaltyPolicy.flatFeeAmount);
    setPolicyGraceDays(penaltyPolicy.gracePeriodDays);
  }, [penaltyPolicy]);

  const approvedLoans = useMemo(
    () =>
      loans.filter(
        (l) =>
          l.chairpersonApproved ||
          l.workflowStage === 'Processing_Form_Issued' ||
          l.workflowStage === 'Completed'
      ),
    [loans]
  );

  const myBorrowedLoans = useMemo(() => {
    if (isPublicMode || !currentMember) return [];
    const currentNameNorm = currentMember.name.trim().toLowerCase();
    return approvedLoans.filter(
      (l) =>
        l.workflowStage !== 'Rejected' &&
        l.workflowStage !== 'Waived' &&
        l.workflowStage !== 'Voided' &&
        ((l.borrowerId && l.borrowerId === currentMember.id) ||
          l.borrowerName.trim().toLowerCase() === currentNameNorm)
    );
  }, [approvedLoans, currentMember, isPublicMode]);

  const activePortalLoan = useMemo(() => {
    if (myBorrowedLoans.length === 0) return null;
    if (selectedPortalLoanId) {
      const matched = myBorrowedLoans.find((l) => l.id === selectedPortalLoanId);
      if (matched) return matched;
    }
    return (
      myBorrowedLoans.find((l) => getLoanTotals(l).outstandingBalance > 0) ||
      myBorrowedLoans[0]
    );
  }, [myBorrowedLoans, selectedPortalLoanId]);

  const pendingLoans = useMemo(
    () =>
      loans.filter(
        (l) =>
          !l.chairpersonApproved &&
          l.workflowStage !== 'Completed' &&
          l.workflowStage !== 'Rejected' &&
          l.workflowStage !== 'Waived'
      ),
    [loans]
  );

  const visibleLoans = approvedLoans;

  const selectedScheduleLoan = useMemo(
    () => approvedLoans.find((l) => l.id === selectedScheduleLoanId) || approvedLoans[0] || null,
    [approvedLoans, selectedScheduleLoanId]
  );

  const scheduleRows = useMemo(
    () => (selectedScheduleLoan ? buildLoanRepaymentSchedule(selectedScheduleLoan) : []),
    [selectedScheduleLoan]
  );

  const totalAccruedPenaltiesAllLoans = useMemo(
    () => loans.reduce((sum, l) => sum + (l.penaltyAmountAccrued || 0), 0),
    [loans]
  );

  const upcomingDueInstallments = useMemo(
    () => findUpcomingLoanInstallmentsWithinDays(loans, 7),
    [loans]
  );

  const loanAlertNotifications = useMemo(
    () => notifications.filter((n) => n.type === 'loan' && n.meta?.amountDue !== undefined),
    [notifications]
  );
  // Interactive Loan Scenario Planner State (2.5% member default or custom %)
  const [calcAmount, setCalcAmount] = useState<number>(1000000);
  const [calcMonths, setCalcMonths] = useState<number>(6);
  const [calcInterestRate, setCalcInterestRate] = useState<number>(2.5);
  const [ratePresetMode, setRatePresetMode] = useState<'member' | 'custom'>('member');
  const [showCalcBreakdown, setShowCalcBreakdown] = useState<boolean>(false);
  const [showEmiModal, setShowEmiModal] = useState<boolean>(false);
  const [emiMethod, setEmiMethod] = useState<'reducing_emi' | 'reducing_equal_principal'>('reducing_emi');
  const [emiPrincipal, setEmiPrincipal] = useState<number>(1500000);
  const [emiMonths, setEmiMonths] = useState<number>(6);
  const [emiRateMonthly, setEmiRateMonthly] = useState<number>(2.5);

  const emiProjection = useMemo(() => {
    const safePrincipal = Math.max(0, Number.isFinite(emiPrincipal) ? Math.round(emiPrincipal) : 0);
    const safeMonths = Math.max(1, Math.min(36, Math.round(Number.isFinite(emiMonths) ? emiMonths : 1)));
    const safeRatePct = Math.max(0.25, Math.min(20, Number.isFinite(emiRateMonthly) ? emiRateMonthly : 2.5));
    const r = safeRatePct / 100;
    const todayIso = new Date().toISOString().split('T')[0];

    let remaining = safePrincipal;
    let totalInterest = 0;
    let totalRepayment = 0;

    const factor = Math.pow(1 + r, safeMonths);
    const rawReducingEmi =
      r > 0 && factor > 1 ? (safePrincipal * r * factor) / (factor - 1) : safePrincipal / safeMonths;

    const rows = Array.from({ length: safeMonths }, (_, idx) => {
      const m = idx + 1;
      const isLast = m === safeMonths;
      const openingBalance = Math.max(0, Math.round(remaining));

      let interestPart = Math.round(openingBalance * r);
      let principalPart = 0;
      let payment = 0;

      if (emiMethod === 'reducing_emi') {
        if (isLast) {
          principalPart = openingBalance;
          payment = principalPart + interestPart;
        } else {
          payment = Math.round(rawReducingEmi);
          principalPart = Math.max(0, Math.min(openingBalance, payment - interestPart));
          payment = principalPart + interestPart;
        }
      } else {
        principalPart = isLast
          ? openingBalance
          : Math.min(openingBalance, Math.round(safePrincipal / safeMonths));
        payment = principalPart + interestPart;
      }

      const closingBalance = Math.max(0, openingBalance - principalPart);
      remaining = closingBalance;
      totalInterest += interestPart;
      totalRepayment += payment;

      return {
        month: m,
        dueDate: addMonthsSafe(todayIso, m),
        openingBalance,
        principalPart,
        interestPart,
        payment,
        closingBalance,
      };
    });

    const monthlyPayment = emiMethod === 'reducing_emi' ? Math.round(rawReducingEmi) : rows[0]?.payment || 0;
    const principalPct = totalRepayment > 0 ? Math.round((safePrincipal / totalRepayment) * 1000) / 10 : 100;
    const interestPct = totalRepayment > 0 ? Math.max(0, Math.round((100 - principalPct) * 10) / 10) : 0;

    return {
      safePrincipal,
      safeMonths,
      safeRatePct,
      monthlyPayment,
      totalInterest,
      totalRepayment,
      principalPct,
      interestPct,
      effectiveAnnualRatePct: Math.round(safeRatePct * 12 * 10) / 10,
      rows,
    };
  }, [emiPrincipal, emiMonths, emiRateMonthly, emiMethod]);

  const safeCalcAmount = Math.max(0, Number.isFinite(calcAmount) ? calcAmount : 0);
  const safeCalcMonths = Math.max(1, Math.min(36, Math.round(Number.isFinite(calcMonths) ? calcMonths : 1)));
  const safeCalcRate = Math.max(0.5, Math.min(20, Number.isFinite(calcInterestRate) ? calcInterestRate : 2.5));

  const calcPreviewSchedule = useMemo(
    () =>
      computeReducingBalanceSchedule(
        safeCalcAmount,
        safeCalcRate,
        safeCalcMonths,
        new Date().toISOString().split('T')[0]
      ),
    [safeCalcAmount, safeCalcRate, safeCalcMonths]
  );

  const totalInterest = useMemo(
    () => calcPreviewSchedule.reduce((sum, row) => sum + row.monthlyInterest, 0),
    [calcPreviewSchedule]
  );
  const totalRepayment = safeCalcAmount + totalInterest;
  const firstMonthInterest = calcPreviewSchedule[0]?.monthlyInterest || 0;
  const lastMonthInterest = calcPreviewSchedule[calcPreviewSchedule.length - 1]?.monthlyInterest || 0;
  const firstMonthInstallment = calcPreviewSchedule[0]?.totalInstallment || 0;
  const avgMonthlyInstallment = totalRepayment / safeCalcMonths;
  const monthlyPrincipalPortion = safeCalcAmount / safeCalcMonths;
  const interestToPrincipalPct = safeCalcAmount > 0 ? (totalInterest / safeCalcAmount) * 100 : 0;
  const estimatedMaturityDate = addMonthsSafe(new Date().toISOString().split('T')[0], safeCalcMonths);

  const scenarioComparisonMatrix = useMemo(() => {
    const terms = Array.from(new Set([3, 6, 12, 18, 24, safeCalcMonths])).sort((a, b) => a - b);
    const todayIso = new Date().toISOString().split('T')[0];
    return terms.map((months) => {
      const rows = computeReducingBalanceSchedule(safeCalcAmount, safeCalcRate, months, todayIso);
      const totInterest = rows.reduce((s, r) => s + r.monthlyInterest, 0);
      const totRepayment = safeCalcAmount + totInterest;
      const installment = totRepayment / months;
      return {
        months,
        label: `${months}m`,
        principal: Math.round(safeCalcAmount),
        totalInterest: Math.round(totInterest),
        totalRepayment: Math.round(totRepayment),
        monthlyInstallment: Math.round(installment),
        firstMonthInstallment: rows[0]?.totalInstallment || Math.round(installment),
        isSelected: months === safeCalcMonths,
      };
    });
  }, [safeCalcAmount, safeCalcRate, safeCalcMonths]);

  // Loan Application Form State (Member-only policy; zero hardcoded test PII)
  const [borrowerType, setBorrowerType] = useState<'Member' | 'Non-Member'>('Member');
  const initialBorrowerParts = isPublicMode
    ? { firstName: '', middleName: '', surname: '' }
    : resolveNameParts(currentMember);
  const [firstName, setFirstName] = useState(initialBorrowerParts.firstName);
  const [middleName, setMiddleName] = useState(initialBorrowerParts.middleName);
  const [surname, setSurname] = useState(initialBorrowerParts.surname);
  const [fullName, setFullName] = useState(isPublicMode ? '' : currentMember?.name || '');
  const [contact, setContact] = useState(isPublicMode ? '' : currentMember?.phone || '');
  const [ninNo, setNinNo] = useState(isPublicMode ? '' : currentMember?.nin || '');
  const [address, setAddress] = useState(isPublicMode ? '' : currentMember?.address || '');
  const [dateOfBirth, setDateOfBirth] = useState(isPublicMode ? '' : currentMember?.dateOfBirth || '');
  const [maritalStatus, setMaritalStatus] = useState(isPublicMode ? 'Single' : currentMember?.maritalStatus || 'Single');
  const [email, setEmail] = useState(isPublicMode ? '' : currentMember?.email || '');
  const [occupation, setOccupation] = useState(isPublicMode ? '' : currentMember?.occupation || '');

  // Loan Request Details
  const [amountUgx, setAmountUgx] = useState<number>(1000000);
  const [periodMonths, setPeriodMonths] = useState<number>(3);
  const [purposeOfLoan, setPurposeOfLoan] = useState('Working capital & business expansion');
  const [savingsBal, setSavingsBal] = useState<number>(isPublicMode ? 0 : currentMember?.sharesTotal || 0);
  const [existingLoan, setExistingLoan] = useState('No');
  const [existingLoanAmount, setExistingLoanAmount] = useState('');
  const [collateralPassport, setCollateralPassport] = useState(true);
  const [collateralNationalId, setCollateralNationalId] = useState(true);
  const [collateralProofOfResidence, setCollateralProofOfResidence] = useState(false);
  const [collateralOther, setCollateralOther] = useState(false);
  const [collateralOtherText, setCollateralOtherText] = useState('');

  // Guarantor Details (resolved dynamically from active SACCO members; includes System Admin for test purposes)
  const guarantorOptions: DirectoryMemberEntry[] = useMemo(() => {
    const source: DirectoryMemberEntry[] = isPublicMode
      ? [...publicGuarantors]
      : directoryMembers.length > 0
        ? [...directoryMembers]
        : members
            .filter((m) => m.status === 'Active')
            .map((m) => ({
              id: m.id,
              name: m.name,
              role: m.role,
              tier: m.tier,
              admissionNo: m.admissionNo,
              phone: m.phone,
              email: m.email,
              sharesTotal: m.sharesTotal,
            }));
    if (!source.some((g) => g.id === 'SYSADMIN')) {
      const adminMember = members.find((m) => m.id === 'SYSADMIN' || m.role === 'System Admin');
      source.push({
        id: 'SYSADMIN',
        name: adminMember?.name || 'System Administrator',
        role: 'System Admin',
        tier: adminMember?.tier || '0',
        admissionNo: adminMember?.admissionNo || 'SYS-ADMIN',
        phone: adminMember?.phone || '+256 700 000000',
        email: adminMember?.email || 'admin@goldenray.com',
        status: 'Active',
        sharesTotal: 0,
      });
    }
    if (!isPublicMode && borrowerType === 'Member' && currentMember?.id) {
      return source.filter((g) => g.id !== currentMember.id || g.id === 'SYSADMIN');
    }
    return source;
  }, [isPublicMode, publicGuarantors, directoryMembers, members, borrowerType, currentMember?.id]);

  const [guarantorFullName, setGuarantorFullName] = useState('');
  const [guarantorContact, setGuarantorContact] = useState('');
  const [guarantorMemberId, setGuarantorMemberId] = useState('');
  const [guarantorEmail, setGuarantorEmail] = useState('');
  const [guarantorRole, setGuarantorRole] = useState('');
  const [guarantorAdmissionNo, setGuarantorAdmissionNo] = useState('');
  const [guarantorTier, setGuarantorTier] = useState<ShareTier | undefined>(undefined);
  const [guarantorRelation, setGuarantorRelation] = useState('Member Guarantor');
  const [guarantorDocAttached, setGuarantorDocAttached] = useState('Member ID');

  const applyGuarantorSelection = (entry: DirectoryMemberEntry | null) => {
    if (!entry) {
      setGuarantorMemberId('');
      setGuarantorFullName('');
      setGuarantorContact('');
      setGuarantorEmail('');
      setGuarantorRole('');
      setGuarantorAdmissionNo('');
      setGuarantorTier(undefined);
      setGuarantorRelation('Member Guarantor');
      return;
    }
    setGuarantorMemberId(entry.id);
    setGuarantorFullName(entry.name);
    setGuarantorContact(entry.phone && entry.phone !== 'Confidential (Committee Only)' ? entry.phone : '');
    setGuarantorEmail(entry.email || '');
    setGuarantorRole(entry.role || 'Member');
    setGuarantorAdmissionNo(entry.admissionNo || '');
    setGuarantorTier(entry.tier === '0' ? undefined : entry.tier);
    setGuarantorRelation(entry.role && entry.role !== 'Member' ? `${entry.role} (SACCO Guarantor)` : 'Member Guarantor');
  };

  // Uploaded Digital Attachments State
  const [passportAttachment, setPassportAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [nationalIdAttachment, setNationalIdAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [proofResidenceAttachment, setProofResidenceAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [otherCollateralAttachment, setOtherCollateralAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [guarantorIdAttachment, setGuarantorIdAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [guarantorPhotoAttachment, setGuarantorPhotoAttachment] = useState<AttachmentFile | undefined>(undefined);

  // Disbursement Details
  const [modeOfPayment, setModeOfPayment] = useState('Mobile Money');
  const [accName, setAccName] = useState(isPublicMode ? '' : currentMember?.name || '');
  const [accountNo, setAccountNo] = useState(isPublicMode ? '' : currentMember?.phone || '');
  const [branchNetwork, setBranchNetwork] = useState('MTN Uganda');

  const initializedBorrowerKeyRef = useRef<string | null>(null);
  const guarantorTouchedRef = useRef<boolean>(false);

  useEffect(() => {
    if (isPublicMode) {
      initializedBorrowerKeyRef.current = 'PUBLIC';
      return;
    }
    if (!currentMember) return;
    setSavingsBal(currentMember.sharesTotal);
    const memberKey = currentMember.id;
    if (initializedBorrowerKeyRef.current === memberKey) {
      return;
    }
    initializedBorrowerKeyRef.current = memberKey;
    setBorrowerType('Member');
    setFullName(currentMember.name);
    setContact(
      currentMember.phone || (currentMember.id === 'SYSADMIN' ? '+256 700 000000' : '')
    );
    setNinNo(currentMember.nin || '');
    setAddress(currentMember.address || '');
    setDateOfBirth(currentMember.dateOfBirth || '');
    setMaritalStatus(currentMember.maritalStatus || 'Single');
    setEmail(currentMember.email);
    setOccupation(currentMember.occupation || '');
    setAccName(currentMember.name);
    setAccountNo(
      currentMember.phone || (currentMember.id === 'SYSADMIN' ? '+256 700 000000' : '')
    );
  }, [currentMember, isPublicMode]);

  useEffect(() => {
    if (guarantorTouchedRef.current) return;
    if (guarantorOptions.length === 0) return;
    if (!guarantorMemberId && !guarantorFullName) {
      applyGuarantorSelection(guarantorOptions[0]);
      return;
    }
    const stillPresent = guarantorOptions.some((g) => g.id === guarantorMemberId);
    if (!stillPresent) {
      applyGuarantorSelection(guarantorOptions[0]);
    }
  }, [guarantorOptions, guarantorMemberId, guarantorFullName]);

  const handleUploadAttachment = async (
    e: React.ChangeEvent<HTMLInputElement>,
    category: string,
    setter: React.Dispatch<React.SetStateAction<AttachmentFile | undefined>>,
    checkSetter?: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (checkSetter) checkSetter(true);
    try {
      const att = await readFileAsAttachment(file, category);
      setter(att);
    } catch {
      setter({ name: file.name, mimeType: file.type || 'application/pdf', category });
    }
  };

  const handleLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoanFormError(null);
    if (isManagementAccount) {
      setLoanFormError(
        'Governance Restriction: Management accounts cannot apply for loans. Management mandate is restricted to reviewing and approving applications and claims.'
      );
      return;
    }
    const cleanAmount = Math.round(Number(amountUgx) || 0);
    if (cleanAmount <= 0) {
      setLoanFormError('Enter a valid loan amount greater than UGX 0.');
      return;
    }
    const matchedGuarantor = guarantorOptions.find((g) => g.id === guarantorMemberId);
    if (!matchedGuarantor && !guarantorFullName) {
      setLoanFormError('Please select or specify a guarantor member.');
      return;
    }

    const collectedAttachments: AttachmentFile[] = [];
    if (passportAttachment) {
      collectedAttachments.push(passportAttachment);
    } else if (collateralPassport) {
      collectedAttachments.push({ name: 'Borrower_Passport_Photo.png', mimeType: 'image/png', category: 'Collateral: Passport Photo' });
    }
    if (nationalIdAttachment) {
      collectedAttachments.push(nationalIdAttachment);
    } else if (collateralNationalId) {
      collectedAttachments.push({ name: 'Borrower_National_ID.pdf', mimeType: 'application/pdf', category: 'Collateral: National ID Copy' });
    }
    if (proofResidenceAttachment) {
      collectedAttachments.push(proofResidenceAttachment);
    } else if (collateralProofOfResidence) {
      collectedAttachments.push({ name: 'Proof_of_Residence.pdf', mimeType: 'application/pdf', category: 'Collateral: Proof of Residence' });
    }
    if (otherCollateralAttachment) {
      collectedAttachments.push(otherCollateralAttachment);
    } else if (collateralOther) {
      collectedAttachments.push({
        name: collateralOtherText ? `${collateralOtherText.replace(/\s+/g, '_')}.pdf` : 'Other_Collateral_Doc.pdf',
        mimeType: 'application/pdf',
        category: 'Collateral: Other Document',
      });
    }


    const composedBorrowerName = composeFullName(firstName, middleName, surname) || fullName.trim();
    const newLoan: Loan = {
      id: `LOAN-${Date.now().toString().slice(-4)}`,
      borrowerId: borrowerType === 'Member' ? currentMember?.id : undefined,
      borrowerName: composedBorrowerName,
      borrowerFirstName: firstName.trim() || undefined,
      borrowerMiddleName: middleName.trim() || undefined,
      borrowerSurname: surname.trim() || undefined,
      borrowerRole: borrowerType === 'Member' ? currentMember?.role : undefined,
      borrowerType,
      amountRequested: amountUgx,
      interestRateMonthly: borrowerType === 'Member' ? 2.5 : 5, // 2.5% for members, 5% for non-members (reducing balance)
      interestCalculationMethod: 'reducing_balance',
      repaymentPeriodMonths: periodMonths,
      purpose: purposeOfLoan,
      guarantorId: guarantorMemberId || undefined,
      guarantorName: guarantorFullName,
      guarantorContact,
      guarantorEmail: guarantorEmail || undefined,
      guarantorRole: guarantorRole || undefined,
      guarantorAdmissionNo: guarantorAdmissionNo || undefined,
      guarantorTier,
      workflowStage: 'Pending_Guarantor',
      guarantorApproved: false,
      treasurerValidated: false,
      chairpersonApproved: false,
      applicationDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + periodMonths * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      totalRepaid: 0,
      defaultPenaltyApplied: false,
      passportPhotoUrl:
        passportAttachment?.dataUrl ||
        (borrowerType === 'Member' ? currentMember?.avatarUrl : undefined),
      attachments: collectedAttachments,
    };

    const res = await onAddLoan(newLoan);
    const resId = typeof res === 'string' || res === null || res === undefined ? res : res.id;
    const resError = typeof res === 'object' && res !== null ? res.error : undefined;
    if (resId === null) {
      setLoanFormError(
        resError || 'Unable to submit loan application. Please check your entries and try again.'
      );
      return;
    }
    const issuedId = resId || newLoan.id;
    setSubmittedLoanId(issuedId);
    setShowIssuedLoanModal(true);
    setCopiedLoanId(false);
    onCloseLoanModal();

    setPassportAttachment(undefined);
    setNationalIdAttachment(undefined);
    setProofResidenceAttachment(undefined);
    setOtherCollateralAttachment(undefined);
    setGuarantorIdAttachment(undefined);
    setGuarantorPhotoAttachment(undefined);

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#8b5cf6', '#f59e0b', '#10b981'],
    });
  };

  const resolveLoanPhoto = (loan: Loan): string | undefined => {
    if (loan.passportPhotoUrl && loan.passportPhotoUrl.startsWith('data:image/')) {
      return loan.passportPhotoUrl;
    }
    const photoAtt = loan.attachments?.find(
      (a) =>
        (a.category || '').toLowerCase().includes('passport') &&
        a.dataUrl?.startsWith('data:image/')
    );
    if (photoAtt?.dataUrl) return photoAtt.dataUrl;
    const memberMatch = members.find(
      (m) =>
        (loan.borrowerId && m.id === loan.borrowerId) ||
        m.name.toLowerCase() === loan.borrowerName.toLowerCase()
    );
    if (memberMatch?.avatarUrl?.startsWith('data:image/')) {
      return memberMatch.avatarUrl;
    }
    return undefined;
  };

  const getLoanAttachments = (loan: Loan): AttachmentFile[] => {
    if (loan.attachments && loan.attachments.length > 0) return loan.attachments;
    return [
      { name: 'Collateral_Documents.pdf', mimeType: 'application/pdf', category: 'Loan Collateral' },
      { name: 'Guarantor_ID_and_Photo.pdf', mimeType: 'application/pdf', category: 'Guarantor Document' },
    ];
  };

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();

  return (
    <div className="space-y-8 pb-12">
      {/* Header & Clean 4-Tab Navigation */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 print:hidden space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <Award className="w-5 h-5 mr-2 text-amber-500" />
              Loans Desk
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              2.5% monthly reducing balance · manage active loans, repayments, schedules, and forecasts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEmiPrincipal(calcAmount > 0 ? calcAmount : 1500000);
                setEmiMonths(calcMonths > 0 ? calcMonths : 6);
                setEmiRateMonthly(calcInterestRate > 0 ? calcInterestRate : isPublicMode ? 5 : 2.5);
                setShowEmiModal(true);
              }}
              className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition whitespace-nowrap"
              title="Preview Monthly Principal & Interest Breakdown in Quick EMI Calculator"
            >
              <Calculator className="w-3.5 h-3.5 text-amber-500" />
              <span>EMI Calculator</span>
            </button>
            {!isManagementAccount && (
              <button
                type="button"
                onClick={onOpenLoanModal}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Apply for Loan</span>
              </button>
            )}
          </div>
        </div>

        {!isPublicMode && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Loans Desk views"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubView === 'loans'}
                onClick={() => setActiveSubView('loans')}
                className={`px-3.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  activeSubView === 'loans'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5 text-amber-500" />
                <span>Loans ({visibleLoans.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeSubView === 'repayments'}
                onClick={() => setActiveSubView('repayments')}
                className={`px-3.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  activeSubView === 'repayments'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Banknote className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  Repay{upcomingDueInstallments.length > 0 ? ` (${upcomingDueInstallments.length})` : ''}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeSubView === 'schedule'}
                onClick={() => setActiveSubView('schedule')}
                className={`px-3.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  activeSubView === 'schedule'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5 text-blue-500" />
                <span>Schedule</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeSubView === 'analytics'}
                onClick={() => setActiveSubView('analytics')}
                className={`px-3.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  activeSubView === 'analytics'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 text-purple-500" />
                <span>Analytics</span>
              </button>
            </div>

            {pendingLoans.length > 0 && onOpenTracker && (
              <button
                type="button"
                onClick={onOpenTracker}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <FileSearch className="w-3.5 h-3.5" />
                <span>{pendingLoans.length} queued in Tracker →</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Management Account Approval-Only Restriction Banner */}
      {isManagementAccount && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start sm:items-center gap-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Management Account Active — Approval-Only Mandate
              </p>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                Management accounts cannot apply for loans. This account is designated strictly for reviewing, verifying, and approving member applications and claims.
                {accountModeContext?.canToggle ? ' To submit a personal loan application, switch to your Member Account.' : ''}
              </p>
            </div>
          </div>
          {accountModeContext?.canToggle && onSwitchAccountMode && (
            <button
              type="button"
              onClick={() => onSwitchAccountMode('member')}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 transition"
            >
              Switch to Member Account
            </button>
          )}
        </div>
      )}

      {/* Issued Loan Application ID Receipt Banner */}
      {submittedLoanId && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-start space-x-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Loan Application Submitted Successfully
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Issued Loan Application ID:{' '}
                <span className="font-mono font-black text-sm px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  {submittedLoanId}
                </span>
                {guarantorFullName ? ` • Routed to Guarantor (${guarantorFullName})` : ''}. Save this ID to track and approve progress.
              </p>
            </div>
          </div>
          {onOpenTracker && (
            <button
              type="button"
              onClick={onOpenTracker}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0"
            >
              <FileSearch className="w-4 h-4" />
              <span>Track in Application Tracker</span>
            </button>
          )}
        </div>
      )}

      {/* Loan Portfolio Overview Card */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 print:hidden">
        <div className="bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
          <p className="text-xs font-black uppercase tracking-wider bg-slate-950/10 px-2 py-0.5 rounded w-max">
            Active Loans Portfolio
          </p>
          <h3 className="text-3xl font-black mt-3">{approvedLoans.length} Loans</h3>
          <p className="text-xs font-bold mt-2">
            Total Capital: {formatUGX(approvedLoans.reduce((sum, l) => sum + l.amountRequested, 0))}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <p className="text-xs font-bold text-slate-400 uppercase">Queued Loan Applications</p>
          <h3 className="text-2xl font-black text-amber-500 mt-2">{pendingLoans.length} Queued</h3>
          <div className="flex items-center justify-between gap-2 mt-1">
            <p className="text-xs text-slate-400">Viewed strictly in Application Tracker</p>
            {onOpenTracker && (
              <button
                type="button"
                onClick={onOpenTracker}
                className="text-xs font-bold text-amber-500 hover:underline whitespace-nowrap"
              >
                Open Tracker →
              </button>
            )}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <p className="text-xs font-bold text-slate-400 uppercase">Total Expected Interest Revenue</p>
          <h3 className="text-2xl font-black text-emerald-600 mt-2 tabular-nums">
            {formatUGX(
              loans
                .filter(
                  (l) =>
                    l.workflowStage !== 'Rejected' &&
                    l.workflowStage !== 'Waived' &&
                    l.workflowStage !== 'Voided'
                )
                .reduce((sum, l) => sum + getLoanTotals(l).totalInterest, 0)
            )}
          </h3>
          <p className="text-xs text-slate-400 mt-1">Reducing balance at 2.5% p.m. / 5% p.m.</p>
        </div>
      </div>

      {/* Automatic Borrower Loan Repayment Portal (Created automatically when a loan is borrowed/issued) */}
      {!isPublicMode && activeSubView === 'repayments' && !activePortalLoan && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center space-y-2 print:hidden">
          <Banknote className="w-8 h-8 text-emerald-500 mx-auto opacity-80" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Active Personal Loan to Repay</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Your borrower repayment portal activates automatically once you have an approved loan. Review upcoming alerts and overdue policies below.
          </p>
        </div>
      )}
      {!isPublicMode && activeSubView === 'repayments' && activePortalLoan && onRecordLoanRepayment && (() => {
        const portalTotals = getLoanTotals(activePortalLoan);
        const portalSchedule = buildLoanRepaymentSchedule(activePortalLoan);
        const nextDueInstallment = portalSchedule.find((r) => r.status !== 'Paid');
        const nextDueRemaining = nextDueInstallment
          ? Math.max(0, Math.round(nextDueInstallment.totalInstallment - nextDueInstallment.amountPaidTowardInstallment))
          : 0;
        const enteredAmount = Math.max(0, Math.round(parseFormattedNumber(repayAmountInput)));
        const projectedOutstandingAfter = Math.max(0, portalTotals.outstandingBalance - enteredAmount);
        const portalRepayments = activePortalLoan.repayments || [];

        const handlePortalProofUpload = async (file?: File) => {
          setRepayProofError(null);
          if (!file) return;
          const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];
          if (!allowedTypes.includes(file.type)) {
            setRepayProofError('Please upload a PDF, PNG, JPG, WEBP, or GIF proof of repayment.');
            return;
          }
          if (file.size > 6 * 1024 * 1024) {
            setRepayProofError('Proof attachment must be 6 MB or smaller.');
            return;
          }
          try {
            const att = await readFileAsAttachment(file, 'Loan Repayment Proof');
            setRepayProofAttachment(att);
          } catch {
            setRepayProofError('Could not read the selected proof file. Please try again.');
          }
        };

        return (
          <section
            ref={repaymentPortalRef}
            aria-label="Automatic Loan Repayment Portal"
            className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-500/35 shadow-sm overflow-hidden print:hidden"
          >
            <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex-shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      My Loan Repayment Portal
                    </h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      {portalTotals.outstandingBalance === 0 ? 'Fully Settled' : 'Auto-Created on Loan Issue'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Submit repayments and attach your payment proof (bank slip or Mobile Money screenshot). Your balance updates automatically on reducing balance.
                  </p>
                </div>
              </div>

              {myBorrowedLoans.length > 1 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="borrower-portal-loan-select" className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Active Loan:
                  </label>
                  <select
                    id="borrower-portal-loan-select"
                    value={activePortalLoan.id}
                    onChange={(e) => {
                      setSelectedPortalLoanId(e.target.value);
                      setRepayProofError(null);
                      setRepayAmountInput('');
                    }}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {myBorrowedLoans.map((ml) => {
                      const mt = getLoanTotals(ml);
                      return (
                        <option key={ml.id} value={ml.id}>
                          {ml.id} — Bal: {formatUGX(mt.outstandingBalance)} ({ml.repaymentPeriodMonths}m)
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {repayConfirmation && (
                <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" />
                    <div className="text-xs space-y-0.5 tabular-nums">
                      <p className="font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>
                          {repayConfirmation.completed
                            ? `Loan ${repayConfirmation.loanId} Fully Settled!`
                            : `Repayment Offset Applied (${repayConfirmation.loanId})`}
                        </span>
                        {repayConfirmation.offline && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                            Saved Offline · Queued to Sync
                          </span>
                        )}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Credited <strong className="text-emerald-600 dark:text-emerald-400">{formatUGX(repayConfirmation.creditedAmount)}</strong>
                        {repayConfirmation.receiptNumber ? ` · Receipt ${repayConfirmation.receiptNumber}` : ''}.
                        {' '}Updated Outstanding Balance:{' '}
                        <strong className="text-slate-900 dark:text-white">{formatUGX(repayConfirmation.outstandingBalance)}</strong>.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const matchedRep =
                          portalRepayments.find(
                            (r) =>
                              repayConfirmation.receiptNumber &&
                              r.receiptNumber === repayConfirmation.receiptNumber
                          ) || portalRepayments[0];
                        setPrintableLoanReceipt({
                          type: 'receipt',
                          voucherCategory: 'Loan Repayment',
                          receiptLabel: 'Loan Repayment Receipt',
                          receipt: {
                            id: matchedRep?.id || `LREP-${repayConfirmation.loanId}`,
                            memberId: activePortalLoan.borrowerId || activePortalLoan.id,
                            memberName: activePortalLoan.borrowerName,
                            date: matchedRep?.date || new Date().toISOString().split('T')[0],
                            paymentTime: matchedRep?.paymentTime,
                            shareAmount: 0,
                            insuranceAmount: 0,
                            penaltyAmount: 0,
                            amountPaid: repayConfirmation.creditedAmount,
                            paymentMode: matchedRep?.paymentMode || repayPaymentMode || 'Cash',
                            depositingAccountName:
                              matchedRep?.depositingAccountName || activePortalLoan.borrowerName,
                            bankName: matchedRep?.bankName,
                            phoneNumber: matchedRep?.phoneNumber,
                            receiverName:
                              matchedRep?.receiverName || matchedRep?.recordedBy || treasurerDisplayName,
                            receiptNumber:
                              repayConfirmation.receiptNumber ||
                              matchedRep?.receiptNumber ||
                              `LREP-${repayConfirmation.loanId}`,
                            proofOfPaymentUrl:
                              matchedRep?.proofAttachment?.name || 'Loan_Repayment_Ledger.pdf',
                            proofAttachment: matchedRep?.proofAttachment,
                            status: 'Verified',
                            voucherCategory: 'Loan Repayment',
                            loanId: activePortalLoan.id,
                            transactionId: matchedRep?.transactionId,
                          },
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition whitespace-nowrap shrink-0"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Print Receipt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepayConfirmation(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white px-2 py-1"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Reducing-Balance Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">Principal Borrowed</span>
                  <p className="text-base font-black text-slate-900 dark:text-white mt-1">{formatUGX(portalTotals.principal)}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {activePortalLoan.id} · {activePortalLoan.interestRateMonthly}%/mo reducing
                  </p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">Reducing Int. &amp; Fees</span>
                  <p className="text-base font-black text-amber-600 dark:text-amber-400 mt-1">
                    {formatUGX(portalTotals.totalInterest + portalTotals.penaltiesAccrued)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Avg {formatUGX(portalTotals.avgMonthlyInterest)}/mo interest
                  </p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">Total Paid So Far</span>
                  <p className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-1">{formatUGX(portalTotals.totalRepaid)}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {portalRepayments.length} recorded payment{portalRepayments.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="bg-slate-900 dark:bg-slate-950 p-3.5 rounded-xl border border-emerald-500/40 text-white">
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase">Outstanding Balance</span>
                  <p className="text-lg font-black text-white mt-1">{formatUGX(portalTotals.outstandingBalance)}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {nextDueInstallment
                      ? `Next due ${nextDueInstallment.expectedDate}: ${formatUGX(nextDueRemaining)}`
                      : 'All installments settled'}
                  </p>
                </div>
              </div>

              {portalTotals.outstandingBalance > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setRepayProofError(null);
                    const amt = Math.round(parseFormattedNumber(repayAmountInput));
                    if (amt <= 0) {
                      setRepayProofError('Enter a repayment amount greater than zero.');
                      return;
                    }
                    if (amt > portalTotals.outstandingBalance) {
                      setRepayProofError(
                        `Amount cannot exceed your outstanding balance of ${formatUGX(portalTotals.outstandingBalance)}.`
                      );
                      return;
                    }
                    if (!repayProofAttachment?.dataUrl) {
                      setRepayProofError('Please attach proof of repayment (PDF receipt or payment screenshot).');
                      return;
                    }
                    setSubmittingRepayment(true);
                    try {
                      const result = await onRecordLoanRepayment(activePortalLoan.id, {
                        amount: amt,
                        paymentMode: repayPaymentMode,
                        repaymentDate: repayDateInput,
                        transactionId: repayTxIdInput.trim() || undefined,
                        notes: repayNotesInput.trim() || undefined,
                        proofAttachment: repayProofAttachment,
                      });
                      const ok = typeof result === 'object' && result !== null ? result.ok : result !== false;
                      if (ok) {
                        const updatedBal =
                          typeof result === 'object' && result !== null && typeof result.outstandingBalance === 'number'
                            ? result.outstandingBalance
                            : Math.max(0, portalTotals.outstandingBalance - amt);
                        setRepayConfirmation({
                          loanId: activePortalLoan.id,
                          creditedAmount: amt,
                          outstandingBalance: updatedBal,
                          receiptNumber:
                            typeof result === 'object' && result !== null ? result.receiptNumber : undefined,
                          completed: updatedBal === 0,
                          offline: typeof result === 'object' && result !== null ? Boolean(result.offline) : false,
                        });
                        setRepayAmountInput('');
                        setRepayTxIdInput('');
                        setRepayNotesInput('');
                        setRepayProofAttachment(undefined);
                      } else if (typeof result === 'object' && result !== null && result.error) {
                        setRepayProofError(result.error);
                      }
                    } finally {
                      setSubmittingRepayment(false);
                    }
                  }}
                  className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 sm:p-5 space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                    <div>
                      <label htmlFor="portal-repay-amount" className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Repayment Amount (UGX)
                      </label>
                      <FormattedNumberInput
                        id="portal-repay-amount"
                        min={1000}
                        max={portalTotals.outstandingBalance}
                        required
                        placeholder="e.g. 250,000"
                        value={repayAmountInput}
                        onValueChange={(_, clean) => setRepayAmountInput(clean)}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-white tabular-nums"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {nextDueRemaining > 0 && (
                          <button
                            type="button"
                            onClick={() => setRepayAmountInput(String(Math.min(nextDueRemaining, portalTotals.outstandingBalance)))}
                            className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-[10px] hover:bg-amber-500 hover:text-slate-950 transition"
                          >
                            Due Installment
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setRepayAmountInput(String(portalTotals.outstandingBalance))}
                          className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px] hover:bg-emerald-500 hover:text-slate-950 transition"
                        >
                          Full Balance
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="portal-repay-mode" className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Payment Channel
                      </label>
                      <select
                        id="portal-repay-mode"
                        value={repayPaymentMode}
                        onChange={(e) => setRepayPaymentMode(e.target.value as Contribution['paymentMode'])}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
                      >
                        <option value="MTN Mobile Money">MTN Mobile Money</option>
                        <option value="Airtel Money">Airtel Money</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cash">Cash</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="portal-repay-date" className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Payment Date
                      </label>
                      <input
                        id="portal-repay-date"
                        type="date"
                        value={repayDateInput}
                        onChange={(e) => setRepayDateInput(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="portal-repay-txid" className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Bank / MoMo Reference ID
                      </label>
                      <input
                        id="portal-repay-txid"
                        type="text"
                        maxLength={64}
                        placeholder="Optional transaction ID"
                        value={repayTxIdInput}
                        onChange={(e) => setRepayTxIdInput(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center text-xs">
                    <div className="lg:col-span-5">
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Attach Proof of Repayment (PDF or Image) *
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-600 hover:border-emerald-500 font-semibold text-slate-700 dark:text-slate-200 transition">
                          <Upload className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{repayProofAttachment ? 'Replace Proof File' : 'Upload Receipt / Slip'}</span>
                          <input
                            type="file"
                            accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => handlePortalProofUpload(e.target.files?.[0])}
                          />
                        </label>
                        {repayProofAttachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: repayProofAttachment.name,
                                type: 'Loan Repayment Proof',
                                applicant: activePortalLoan.borrowerName,
                                date: repayDateInput,
                                attachment: repayProofAttachment,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold hover:underline"
                          >
                            <Paperclip className="w-3 h-3" />
                            <span className="max-w-[140px] truncate">{repayProofAttachment.name}</span>
                            <Eye className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-4">
                      <label htmlFor="portal-repay-notes" className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Payment Note (Optional)
                      </label>
                      <input
                        id="portal-repay-notes"
                        type="text"
                        maxLength={200}
                        placeholder="e.g. Installment #2 bank deposit"
                        value={repayNotesInput}
                        onChange={(e) => setRepayNotesInput(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="lg:col-span-3 flex flex-col justify-end gap-1.5 tabular-nums">
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                        <span>New Balance After Offset:</span>
                        <strong className={projectedOutstandingAfter === 0 ? 'text-emerald-500' : 'text-amber-500'}>
                          {formatUGX(projectedOutstandingAfter)}
                        </strong>
                      </div>
                      <button
                        type="submit"
                        disabled={submittingRepayment}
                        className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 font-extrabold py-2.5 px-4 rounded-xl shadow flex items-center justify-center gap-1.5 transition"
                      >
                        <Banknote className="w-4 h-4" />
                        <span>{submittingRepayment ? 'Offsetting Balance...' : 'Submit Repayment & Offset'}</span>
                      </button>
                    </div>
                  </div>

                  {repayProofError && (
                    <p className="text-xs font-semibold text-rose-500 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                      {repayProofError}
                    </p>
                  )}
                </form>
              )}

              {/* Repayment History & Proof Receipts */}
              {portalRepayments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Submitted Repayments &amp; Attached Proofs ({portalRepayments.length})</span>
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse text-xs tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Receipt / Ref</th>
                          <th className="py-2 px-3">Channel</th>
                          <th className="py-2 px-3 text-right">Amount Offset</th>
                          <th className="py-2 px-3 text-right">Balance After</th>
                          <th className="py-2 px-3 text-right">Proof &amp; Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {portalRepayments.map((rep) => {
                          const matchedBorrowerMember = members.find(
                            (m) =>
                              (activePortalLoan.borrowerId && m.id === activePortalLoan.borrowerId) ||
                              m.name.toLowerCase() === activePortalLoan.borrowerName.toLowerCase()
                          );
                          return (
                          <tr key={rep.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{rep.date}</td>
                            <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                              {rep.receiptNumber}
                              {rep.transactionId ? <span className="block text-[10px] text-slate-400">{rep.transactionId}</span> : null}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{rep.paymentMode}</td>
                            <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                              {formatUGX(rep.amount)}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-white">
                              {typeof rep.outstandingBalanceAfter === 'number' ? formatUGX(rep.outstandingBalanceAfter) : 'Updated'}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {rep.proofAttachment ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewDoc({
                                        title: rep.proofAttachment!.name,
                                        type: 'Loan Repayment Proof',
                                        applicant: activePortalLoan.borrowerName,
                                        date: rep.date,
                                        attachment: rep.proofAttachment,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold whitespace-nowrap shrink-0"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>View Proof</span>
                                  </button>
                                ) : (
                                  <span className="text-slate-400">Officer Entry</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrintableLoanReceipt({
                                      type: 'receipt',
                                      voucherCategory: 'Loan Repayment',
                                      receiptLabel: 'Loan Repayment Receipt',
                                      receipt: {
                                        id: rep.id,
                                        memberId: activePortalLoan.borrowerId || matchedBorrowerMember?.id || activePortalLoan.id,
                                        memberName: activePortalLoan.borrowerName,
                                        date: rep.date,
                                        paymentTime: rep.paymentTime,
                                        shareAmount: 0,
                                        insuranceAmount: 0,
                                        penaltyAmount: 0,
                                        amountPaid: rep.amount,
                                        paymentMode: rep.paymentMode || 'Cash',
                                        depositingAccountName: rep.depositingAccountName || activePortalLoan.borrowerName,
                                        bankName: rep.bankName,
                                        phoneNumber: rep.phoneNumber || matchedBorrowerMember?.phone,
                                        receiverName: rep.receiverName || rep.recordedBy || treasurerDisplayName,
                                        receiptNumber: rep.receiptNumber,
                                        proofOfPaymentUrl: rep.proofAttachment?.name || 'Loan_Repayment_Ledger.pdf',
                                        proofAttachment: rep.proofAttachment,
                                        status: 'Verified',
                                        voucherCategory: 'Loan Repayment',
                                        loanId: activePortalLoan.id,
                                        transactionId: rep.transactionId,
                                      },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950 font-semibold transition whitespace-nowrap shrink-0"
                                  title="Preview & Print Official Loan Repayment Receipt"
                                >
                                  <Receipt className="w-3 h-3" />
                                  <span>Receipt</span>
                                </button>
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
            </div>
          </section>
        );
      })()}

      {/* Automated 7-Day Pre-Due Installment Notifications & Live Schedule Alerts */}
      {!isPublicMode && activeSubView === 'repayments' && (upcomingDueInstallments.length > 0 || loanAlertNotifications.length > 0 || isChairOrViceChair) && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-amber-500/30 shadow-sm space-y-4 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  7-Day Pre-Due Loan Installment Alerts ({upcomingDueInstallments.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Automated borrower notifications triggered 7 days ahead of each scheduled repayment with exact installment amount, accrued interest, and remaining balance.
                </p>
              </div>
            </div>

            {isChairOrViceChair && onScanDueReminders && (
              <button
                type="button"
                disabled={scanningDueReminders}
                onClick={async () => {
                  setScanningDueReminders(true);
                  setDueReminderBanner(null);
                  try {
                    const res = await onScanDueReminders();
                    if (res) {
                      setDueReminderBanner(
                        `Checked ${res.checkedAlertsCount} installment(s) due within 7 days • Triggered ${res.triggeredCount} new notification(s).`
                      );
                    }
                  } finally {
                    setScanningDueReminders(false);
                  }
                }}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-amber-300 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 border border-slate-700 transition self-start sm:self-auto"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanningDueReminders ? 'animate-spin' : ''}`} />
                <span>{scanningDueReminders ? 'Scanning...' : 'Scan 7-Day Due Reminders'}</span>
              </button>
            )}
          </div>

          {dueReminderBanner && (
            <div className="text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-3 py-2 rounded-xl">
              {dueReminderBanner}
            </div>
          )}

          {upcomingDueInstallments.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              No loan repayment installments fall due within the next 7 days.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {upcomingDueInstallments.map((alert) => (
                <div
                  key={`${alert.loanId}-${alert.installmentNumber}`}
                  className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        {alert.daysUntilDue === 0
                          ? 'DUE TODAY'
                          : `DUE IN ${alert.daysUntilDue} DAY${alert.daysUntilDue === 1 ? '' : 'S'}`}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                        {alert.borrowerName}{' '}
                        <span className="text-xs font-mono text-amber-500">({alert.loanId})</span>
                      </h4>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                        Installment #{alert.installmentNumber} of {alert.totalInstallments} • Due {alert.dueDate}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedScheduleLoanId(alert.loanId);
                        setActiveSubView('schedule');
                      }}
                      className="text-[11px] font-bold text-amber-400 hover:text-amber-300 underline"
                    >
                      View Schedule
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="block text-[10px] text-slate-400 font-sans">Exact Amount Due</span>
                      <span className="font-black text-amber-400">{formatUGX(alert.installmentAmountDue)}</span>
                    </div>
                    <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="block text-[10px] text-slate-400 font-sans">Interest Accrued</span>
                      <span className="font-bold text-emerald-400">{formatUGX(alert.interestAccrued)}</span>
                      <span className="block text-[10px] text-slate-500">
                        {formatUGX(alert.monthlyInterest)}/mo
                      </span>
                    </div>
                    <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="block text-[10px] text-slate-400 font-sans">Remaining Balance</span>
                      <span className="font-bold text-purple-400">{formatUGX(alert.remainingBalance)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!isPublicMode && activeSubView === 'schedule' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <CalendarClock className="w-5 h-5 mr-2 text-amber-500" />
                  Approved Loan Repayment Schedule
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Future installments, expected monthly payment dates, principal reduction, and monthly interest accrual for approved loans.
                </p>
              </div>
              {selectedScheduleLoan && (
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <select
                    value={selectedScheduleLoan.id}
                    onChange={(e) => setSelectedScheduleLoanId(e.target.value)}
                    className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {approvedLoans.map((loan) => (
                      <option key={loan.id} value={loan.id}>
                        {loan.id} — {loan.borrowerName} ({formatUGX(loan.amountRequested)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => downloadRepaymentSchedulePdf(selectedScheduleLoan, scheduleRows)}
                    className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Schedule PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Schedule</span>
                  </button>
                </div>
              )}
            </div>

            {!selectedScheduleLoan ? (
              <div className="py-10 text-center space-y-2">
                <CalendarClock className="w-10 h-10 text-slate-400 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">No Approved Loans Yet</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Repayment schedules appear automatically once a loan receives Guarantor sign-off, Treasurer validation, and Chairperson approval.
                </p>
              </div>
            ) : (
              (() => {
                const totals = getLoanTotals(selectedScheduleLoan);

                return (
                  <div className="space-y-6">
                    {/* Summary KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">Approved Principal</p>
                        <p className="text-lg font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                          {formatUGX(totals.principal)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {selectedScheduleLoan.borrowerName} · {selectedScheduleLoan.repaymentPeriodMonths} Months
                        </p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">Reducing Interest &amp; Penalties</p>
                        <p className="text-lg font-black text-amber-500 mt-1 tabular-nums">
                          {formatUGX(totals.totalInterest + totals.penaltiesAccrued)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                          M1: {formatUGX(totals.firstMonthInterest)} · Avg {formatUGX(totals.avgMonthlyInterest)}/mo
                        </p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Debt Obligation</p>
                        <p className="text-lg font-black text-emerald-500 mt-1">
                          {formatUGX(totals.totalRepayableWithPenalties)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Principal + Interest + Late Penalties
                        </p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">Outstanding Debt Balance</p>
                        <p className={`text-lg font-black mt-1 ${totals.penaltiesAccrued > 0 ? 'text-rose-500' : 'text-purple-500'}`}>
                          {formatUGX(totals.outstandingBalance)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Paid to date: {formatUGX(totals.totalRepaid)}
                        </p>
                      </div>
                    </div>

                    {/* Installments Table */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                            <th className="p-3.5">#</th>
                            <th className="p-3.5">Expected Payment Date</th>
                            <th className="p-3.5">Opening Principal</th>
                            <th className="p-3.5">Principal Due</th>
                            <th className="p-3.5">Interest Accrued (Mo.)</th>
                            <th className="p-3.5">Cumulative Interest</th>
                            <th className="p-3.5">Total Installment</th>
                            <th className="p-3.5">Remaining Principal</th>
                            <th className="p-3.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {scheduleRows.map((row) => (
                            <tr key={row.installmentNumber} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                              <td className="p-3.5 font-mono font-bold text-amber-500">#{row.installmentNumber}</td>
                              <td className="p-3.5 font-semibold text-slate-800 dark:text-slate-200">{row.expectedDate}</td>
                              <td className="p-3.5 text-slate-600 dark:text-slate-300">{formatUGX(row.openingPrincipal)}</td>
                              <td className="p-3.5 font-semibold text-slate-900 dark:text-white">{formatUGX(row.principalDue)}</td>
                              <td className="p-3.5 font-semibold text-amber-600 dark:text-amber-400">{formatUGX(row.monthlyInterest)}</td>
                              <td className="p-3.5 text-slate-500 dark:text-slate-400">{formatUGX(row.cumulativeInterest)}</td>
                              <td className="p-3.5 font-extrabold text-slate-900 dark:text-white">{formatUGX(row.totalInstallment)}</td>
                              <td className="p-3.5 text-slate-600 dark:text-slate-300">{formatUGX(row.remainingBalance)}</td>
                              <td className="p-3.5">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                    row.status === 'Paid'
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : row.status === 'Partial'
                                        ? 'bg-blue-500/15 text-blue-400'
                                        : row.status === 'Overdue'
                                          ? 'bg-rose-500/15 text-rose-500'
                                          : 'bg-amber-500/15 text-amber-500'
                                  }`}
                                >
                                  {row.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Dynamic 12-Month Loan Portfolio Growth Line Chart */}
      {!isPublicMode && activeSubView === 'analytics' && (
        <section
          aria-label="12-Month Loan Portfolio Growth"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-sm print:hidden"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                Total Loan Portfolio Growth (Trailing 12 Months)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cumulative disbursed loan capital, pending application pipeline, and active outstanding book updated live from workflow approvals and repayments.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 self-start">
              <button
                type="button"
                onClick={() => setPortfolioChartMode('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  portfolioChartMode === 'all'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Full View
              </button>
              <button
                type="button"
                onClick={() => setPortfolioChartMode('approved')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  portfolioChartMode === 'approved'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Disbursed &amp; Active
              </button>
              <button
                type="button"
                onClick={() => setPortfolioChartMode('pipeline')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  portfolioChartMode === 'pipeline'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Pipeline Included
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400 font-medium">Cumulative Approved</p>
              <p className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatUGX(portfolioGrowthMetrics.currentApprovedTotal)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400 font-medium">12-Month Net Expansion</p>
              <p className="text-base sm:text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                +{formatUGX(portfolioGrowthMetrics.netGrowth)}{' '}
                <span className="text-xs font-semibold">({portfolioGrowthMetrics.netGrowthPct >= 0 ? '+' : ''}{portfolioGrowthMetrics.netGrowthPct}%)</span>
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400 font-medium">Active Outstanding Book</p>
              <p className="text-base sm:text-lg font-extrabold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums mt-0.5">
                {formatUGX(portfolioGrowthMetrics.currentOutstanding)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400 font-medium">Total Including Pipeline</p>
              <p className="text-base sm:text-lg font-extrabold text-amber-600 dark:text-amber-400 font-mono tabular-nums mt-0.5">
                {formatUGX(portfolioGrowthMetrics.currentPipelineTotal)}
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={portfolioGrowthData} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#334155', opacity: 0.4 }}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => {
                    const num = Number(val) || 0;
                    if (num === 0) return '0';
                    return num >= 1000000
                      ? `${(num / 1000000).toFixed(1)}M`
                      : `${Math.round(num / 1000)}k`;
                  }}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const point = payload[0]?.payload as (typeof portfolioGrowthData)[number] | undefined;
                    if (!point) return null;
                    return (
                      <div className="bg-slate-950/95 border border-slate-700 rounded-xl p-3 shadow-xl text-xs space-y-1.5 min-w-[220px]">
                        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-1.5">
                          <span className="font-bold text-white">{label}</span>
                          <span className="text-slate-400 font-mono tabular-nums">
                            {point.cumulativeApprovedCount} approved · {point.cumulativePipelineCount} total
                          </span>
                        </div>
                        <div className="space-y-1 font-mono tabular-nums">
                          <div className="flex justify-between gap-4 text-amber-400">
                            <span>Approved Portfolio:</span>
                            <span className="font-bold">{formatUGX(point.cumulativeApprovedPrincipal)}</span>
                          </div>
                          {portfolioChartMode !== 'approved' && (
                            <div className="flex justify-between gap-4 text-emerald-400">
                              <span>Incl. Pending Pipeline:</span>
                              <span className="font-bold">{formatUGX(point.cumulativeTotalPipelinePrincipal)}</span>
                            </div>
                          )}
                          {portfolioChartMode !== 'pipeline' && (
                            <div className="flex justify-between gap-4 text-indigo-300">
                              <span>Active Outstanding:</span>
                              <span className="font-bold">{formatUGX(point.activeOutstandingBalance)}</span>
                            </div>
                          )}
                          <div className="flex justify-between gap-4 text-slate-300 pt-1 border-t border-slate-800">
                            <span>New That Month:</span>
                            <span>{formatUGX(point.monthlyNewOriginations)}</span>
                          </div>
                          <div className="flex justify-between gap-4 text-slate-400">
                            <span>MoM Portfolio Growth:</span>
                            <span className={point.momGrowthPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              {point.momGrowthPct >= 0 ? '+' : ''}
                              {point.momGrowthPct}%
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Line
                  type="monotone"
                  dataKey="cumulativeApprovedPrincipal"
                  name="Cumulative Approved Portfolio"
                  stroke="#f59e0b"
                  strokeWidth={3}
                  dot={{ r: 3.5, fill: '#f59e0b', strokeWidth: 1.5, stroke: '#0f172a' }}
                  activeDot={{ r: 6, fill: '#fbbf24', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
                {portfolioChartMode !== 'approved' && (
                  <Line
                    type="monotone"
                    dataKey="cumulativeTotalPipelinePrincipal"
                    name="Total Portfolio (Incl. Pending)"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#10b981' }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
                {portfolioChartMode !== 'pipeline' && (
                  <Line
                    type="monotone"
                    dataKey="activeOutstandingBalance"
                    name="Active Outstanding Balance"
                    stroke="#6366f1"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                    dot={{ r: 2.5, fill: '#6366f1' }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Portfolio Aging, PAR & Guarantor Exposure Monitor (Committee / Admin Oversight) */}
      {!isPublicMode && activeSubView === 'analytics' && isCommittee && (
        <LoanPortfolioRiskPanel
          loans={loans}
          members={members}
          contributions={contributions}
          equalProfitDistributions={equalProfitDistributions}
          investmentReturns={investmentReturns}
        />
      )}

      {/* Interactive Loan Scenario Planner (Toggle Interest Rate & Duration + Recharts Comparison) */}
      {(isPublicMode || activeSubView === 'analytics') && (
      <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8 shadow-xl border border-amber-500/30 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold flex-shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold flex flex-wrap items-center gap-2">
                <span>Interactive Loan Scenario Planner</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 tabular-nums">
                  {safeCalcRate}% / month · Reducing Balance
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Interest is computed on your reducing principal balance each month (1–36 months) to preview exact repayments before applying.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <div className="inline-flex bg-slate-800 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setRatePresetMode('member');
                  setCalcInterestRate(2.5);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  ratePresetMode === 'member'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Member (2.5%/mo)
              </button>
              <button
                type="button"
                onClick={() => setRatePresetMode('custom')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  ratePresetMode === 'custom'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Custom Rate
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {/* Custom Interest Rate Controls */}
            {ratePresetMode === 'custom' && (
              <div className="bg-slate-800/60 border border-amber-500/30 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-amber-300">
                    Monthly Interest Rate Scenario (% per month)
                  </label>
                  <div className="flex items-center space-x-2">
                    <FormattedNumberInput
                      allowDecimals
                      min="0.5"
                      max="20"
                      value={calcInterestRate}
                      onValueChange={(num) => setCalcInterestRate(Math.max(0.5, Math.min(20, num || 0.5)))}
                      aria-label="Custom Monthly Interest Rate Percent"
                      className="w-24 bg-slate-900 border border-amber-500/50 rounded-lg px-3 py-1.5 text-sm font-black text-amber-400 focus:outline-none text-right tabular-nums"
                    />
                    <span className="text-xs font-bold text-slate-400">% / mo</span>
                  </div>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="15"
                  step="0.25"
                  value={Math.min(15, safeCalcRate)}
                  onChange={(e) => setCalcInterestRate(Number(e.target.value))}
                  aria-label="Custom Monthly Interest Rate Slider"
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[1.5, 2, 2.5, 3.5, 5, 7.5, 10].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCalcInterestRate(r)}
                      className={`px-2.5 py-1 rounded-lg font-semibold border transition tabular-nums ${
                        safeCalcRate === r
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-amber-500/50'
                      }`}
                    >
                      {r}%/mo
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Principal Input + Synchronized Slider */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-300">
                  Principal Amount (UGX)
                </label>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-400">UGX</span>
                  <FormattedNumberInput
                    min="0"
                    value={calcAmount}
                    onValueChange={(num) => setCalcAmount(Math.max(0, num))}
                    aria-label="Principal Amount UGX"
                    className="w-44 bg-slate-900 border border-amber-500/50 rounded-lg px-3 py-1.5 text-sm font-black text-amber-400 focus:outline-none focus:border-amber-400 text-right tabular-nums"
                  />
                </div>
              </div>
              <input
                type="range"
                min="100000"
                max="15000000"
                step="50000"
                value={Math.min(15000000, safeCalcAmount)}
                onChange={(e) => setCalcAmount(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[250000, 500000, 1000000, 2500000, 5000000, 10000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCalcAmount(preset)}
                    className={`px-2.5 py-1 rounded-lg font-semibold border transition tabular-nums ${
                      safeCalcAmount === preset
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-amber-500/50'
                    }`}
                  >
                    {preset >= 1000000 ? `${preset / 1000000}M` : `${preset / 1000}k`}
                  </button>
                ))}
              </div>
            </div>

            {/* Repayment Period Input + Synchronized Slider + Quick Presets */}
            <div className="bg-slate-800/60 border border-slate-700/80 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-300">
                  Repayment Duration (Months, 1–36)
                </label>
                <div className="flex items-center space-x-2">
                  <FormattedNumberInput
                    min="1"
                    max="36"
                    value={calcMonths}
                    onValueChange={(num) => setCalcMonths(Math.max(1, Math.min(36, Math.round(num) || 1)))}
                    aria-label="Repayment Period Months"
                    className="w-24 bg-slate-900 border border-amber-500/50 rounded-lg px-3 py-1.5 text-sm font-black text-amber-400 focus:outline-none focus:border-amber-400 text-right tabular-nums"
                  />
                  <span className="text-xs font-bold text-slate-400">Months</span>
                </div>
              </div>
              <input
                type="range"
                min="1"
                max="36"
                step="1"
                value={safeCalcMonths}
                onChange={(e) => setCalcMonths(Number(e.target.value))}
                aria-label="Repayment Period Slider"
                className="w-full accent-amber-500 cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[1, 3, 6, 9, 12, 18, 24, 36].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCalcMonths(m)}
                    className={`px-3 py-1 rounded-lg font-semibold border transition tabular-nums ${
                      safeCalcMonths === m
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-amber-500/50'
                    }`}
                  >
                    {m} {m === 1 ? 'Month' : 'Months'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-slate-800/95 border border-amber-500/30 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              <div>
                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                  Avg. Monthly Installment ({safeCalcMonths}m)
                </span>
                <p className="text-2xl sm:text-3xl font-black text-white mt-1 tabular-nums">
                  {formatUGX(avgMonthlyInstallment)}
                </p>
                <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  M1: {formatUGX(firstMonthInstallment)} ({formatUGX(monthlyPrincipalPortion)} prin. + {formatUGX(firstMonthInterest)} int.) → Last int: {formatUGX(lastMonthInterest)}
                </p>
              </div>
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
                <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                  Reducing Balance Interest ({interestToPrincipalPct.toFixed(1)}% of Principal)
                </span>
                <p className="text-xl font-black text-amber-400 mt-0.5 tabular-nums">
                  {formatUGX(totalInterest)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-300 pt-3 border-t border-slate-700 tabular-nums">
              <div className="flex justify-between">
                <span>Principal Requested:</span>
                <span className="font-bold text-white">{formatUGX(safeCalcAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Monthly Interest Rate:</span>
                <span className="font-bold text-emerald-400">{safeCalcRate}% / mo</span>
              </div>
              <div className="flex justify-between">
                <span>Est. Maturity Date:</span>
                <span className="font-mono text-slate-200">{estimatedMaturityDate}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-700 text-sm font-black text-white">
                <span>Total Long-Term Obligation:</span>
                <span className="text-emerald-400">{formatUGX(totalRepayment)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowCalcBreakdown((prev) => !prev)}
                className="w-full bg-slate-900 hover:bg-slate-950 text-amber-300 border border-slate-700 font-semibold py-2 px-4 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>
                  {showCalcBreakdown
                    ? 'Hide Month-by-Month Schedule'
                    : `View Monthly Breakdown (${safeCalcMonths}m)`}
                </span>
              </button>
              {!isManagementAccount ? (
                <button
                  type="button"
                  onClick={() => {
                    setAmountUgx(safeCalcAmount);
                    setPeriodMonths(safeCalcMonths);
                    setBorrowerType('Member');
                    onOpenLoanModal();
                  }}
                  className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold py-2.5 px-4 rounded-xl text-xs shadow flex items-center justify-center space-x-1.5 transition"
                >
                  <span>Apply With This Scenario</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <div className="w-full bg-slate-800/80 border border-slate-700 text-slate-300 font-semibold py-2.5 px-4 rounded-xl text-xs text-center">
                  Approval-only account: loan applications disabled
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Multi-Duration Obligation Chart & Side-by-Side Scenario Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 pt-2 border-t border-slate-800">
          <div className="lg:col-span-2 bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Principal vs. Cumulative Interest by Duration
            </h4>
            <p className="text-[11px] text-slate-400">
              Long-term cost impact at {safeCalcRate}%/mo across standard SACCO terms.
            </p>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scenarioComparisonMatrix} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={10}
                    tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', fontSize: '12px' }}
                    formatter={(val: unknown, name?: string | number) => [
                      `UGX ${Number(val || 0).toLocaleString()}`,
                      name ? String(name) : '',
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="principal" name="Principal" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="totalInterest" name="Total Interest" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Multi-Duration Scenario Matrix (Click a row to select term)
              </h4>
              <span className="text-[11px] text-amber-400 font-semibold tabular-nums">
                Principal: {formatUGX(safeCalcAmount)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Term</th>
                    <th className="py-2 px-3">Avg. Monthly Payment</th>
                    <th className="py-2 px-3">Total Interest</th>
                    <th className="py-2 pl-3 text-right">Total Obligation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {scenarioComparisonMatrix.map((row) => (
                    <tr
                      key={row.months}
                      onClick={() => setCalcMonths(row.months)}
                      className={`cursor-pointer transition ${
                        row.isSelected
                          ? 'bg-amber-500/15 text-white font-bold'
                          : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <td className="py-2 pr-3 font-mono">
                        {row.months} {row.months === 1 ? 'Month' : 'Months'}
                        {row.isSelected && (
                          <span className="ml-2 text-[10px] font-bold text-amber-400 uppercase">Selected</span>
                        )}
                      </td>
                      <td className="py-2 px-3">{formatUGX(row.monthlyInstallment)}</td>
                      <td className="py-2 px-3 text-amber-400">{formatUGX(row.totalInterest)}</td>
                      <td className="py-2 pl-3 text-right text-emerald-400 font-bold">{formatUGX(row.totalRepayment)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {showCalcBreakdown && (
          <div className="pt-5 border-t border-slate-700/80 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Estimated Month-by-Month Reducing Balance Breakdown ({safeCalcRate}% / month)
              </h4>
              <span className="text-[11px] text-slate-400 tabular-nums">
                Cumulative Total Interest: <strong className="text-amber-400">{formatUGX(totalInterest)}</strong>
              </span>
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-700/80">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-700">
                  <tr>
                    <th className="p-2.5">Month</th>
                    <th className="p-2.5">Est. Due Date</th>
                    <th className="p-2.5">Opening Bal.</th>
                    <th className="p-2.5">Principal</th>
                    <th className="p-2.5">Reducing Int. ({safeCalcRate}%)</th>
                    <th className="p-2.5">Monthly Installment</th>
                    <th className="p-2.5">Cumulative Interest</th>
                    <th className="p-2.5">Remaining Principal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-slate-900/40">
                  {calcPreviewSchedule.map((row) => (
                    <tr key={row.installmentNumber} className="hover:bg-slate-800/50">
                      <td className="p-2.5 font-mono font-bold text-amber-400">#{row.installmentNumber}</td>
                      <td className="p-2.5 text-slate-300">{row.expectedDate}</td>
                      <td className="p-2.5 text-slate-400">{formatUGX(row.openingPrincipal)}</td>
                      <td className="p-2.5 text-slate-200">{formatUGX(row.principalDue)}</td>
                      <td className="p-2.5 text-amber-300 font-semibold">{formatUGX(row.monthlyInterest)}</td>
                      <td className="p-2.5 font-bold text-white">{formatUGX(row.totalInstallment)}</td>
                      <td className="p-2.5 text-slate-300">{formatUGX(row.cumulativeInterest)}</td>
                      <td className="p-2.5 text-emerald-400 font-semibold">{formatUGX(row.remainingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Digital Loan Workflow & Active Applications */}
      {isPublicMode ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <h3 className="font-bold text-slate-900 dark:text-white text-base">
            Loans Reserved for Active SACCO Members Only
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            Under the Golden Ray Capital Hub SACCO Constitution, credit facilities (2.5%/month) are granted strictly to active registered members with verified share capital and savings. Non-members must first complete SACCO membership registration before applying for a loan.
          </p>
        </div>
      ) : (
      <>
      {/* Loan Repayment Updates Feed (Treasurer, Committee, Admin & Borrowing Member) */}
      {activeSubView === 'repayments' &&
        (canManageRepayments || currentMember?.role === 'Treasurer' || myBorrowedLoans.length > 0) &&
        (() => {
          const canSeeAllLoanUpdates = Boolean(
            isSystemAdmin || currentMember?.role === 'Treasurer' || isCommittee
          );
          const scopedLoans = canSeeAllLoanUpdates ? approvedLoans : myBorrowedLoans;
          const allUpdates = scopedLoans
            .flatMap((loan) => {
              const matchedMember = members.find(
                (m) =>
                  (loan.borrowerId && m.id === loan.borrowerId) ||
                  m.name.trim().toLowerCase() === loan.borrowerName.trim().toLowerCase()
              );
              return (loan.repayments || []).map((rep) => ({
                loan,
                matchedMember,
                rep,
              }));
            })
            .sort((a, b) => {
              const ka = `${a.rep.date || ''} ${a.rep.paymentTime || ''}`;
              const kb = `${b.rep.date || ''} ${b.rep.paymentTime || ''}`;
              return kb.localeCompare(ka);
            });
          const q = repaymentSearchQuery.trim().toLowerCase();
          const filteredUpdates = q
            ? allUpdates.filter(({ loan, rep }) => {
                const haystack = [
                  loan.borrowerName,
                  loan.borrowerId || '',
                  loan.id,
                  rep.receiptNumber || '',
                  rep.paymentMode || '',
                  rep.transactionId || '',
                  rep.recordedBy || '',
                  rep.date || '',
                  rep.paymentTime || '',
                  rep.notes || '',
                  String(rep.amount || ''),
                ]
                  .join(' ')
                  .toLowerCase();
                return haystack.includes(q);
              })
            : allUpdates;

          return (
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 print:hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-emerald-500" />
                    <span>
                      {canSeeAllLoanUpdates
                        ? 'Loan Repayment Updates (All Active Loans)'
                        : 'My Loan Repayment Updates'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {canSeeAllLoanUpdates
                      ? `Live payment updates across ${scopedLoans.length} approved loan${scopedLoans.length === 1 ? '' : 's'} — visible to Treasurer & Committee.`
                      : `Showing ${allUpdates.length} recorded repayment update${allUpdates.length === 1 ? '' : 's'} on your borrowed loan${scopedLoans.length === 1 ? '' : 's'}.`}
                  </p>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={repaymentSearchQuery}
                      onChange={(e) => setRepaymentSearchQuery(e.target.value)}
                      placeholder="Filter member, loan ID, receipt, mode..."
                      className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    {repaymentSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setRepaymentSearchQuery('')}
                        aria-label="Clear repayment filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {filteredUpdates.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {allUpdates.length === 0
                    ? 'No loan repayments have been recorded yet. Updates appear here immediately after a payment is submitted or credited.'
                    : `No repayment updates match "${repaymentSearchQuery}".`}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    Showing {filteredUpdates.length} of {allUpdates.length} repayment update{allUpdates.length === 1 ? '' : 's'}
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {filteredUpdates.slice(0, 50).map(({ loan, matchedMember, rep }) => {
                      const loanBalAfter =
                        typeof rep.outstandingBalanceAfter === 'number'
                          ? rep.outstandingBalanceAfter
                          : getLoanTotals(loan).outstandingBalance;
                      return (
                        <div
                          key={`${loan.id}-${rep.id}`}
                          className="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                +{formatUGX(rep.amount)}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                {loan.borrowerName}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {loan.id}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {rep.date}
                              {rep.paymentTime ? ` ${rep.paymentTime}` : ''} · {rep.paymentMode}
                              {rep.receiptNumber ? ` · Receipt ${rep.receiptNumber}` : ''}
                              {rep.recordedBy ? ` · Recorded by ${rep.recordedBy}` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
                            <div className="text-left sm:text-right text-[11px] tabular-nums">
                              <span className="block text-slate-400">Balance after</span>
                              <strong
                                className={
                                  loanBalAfter === 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-800 dark:text-slate-200'
                                }
                              >
                                {loanBalAfter === 0 ? 'Fully Repaid' : formatUGX(loanBalAfter)}
                              </strong>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {rep.proofAttachment && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDoc({
                                      title: rep.proofAttachment!.name,
                                      type: 'Loan Repayment Proof',
                                      applicant: loan.borrowerName,
                                      date: rep.date,
                                      attachment: rep.proofAttachment,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold transition whitespace-nowrap"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Proof</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintableLoanReceipt({
                                    type: 'receipt',
                                    voucherCategory: 'Loan Repayment',
                                    receiptLabel: 'Loan Repayment Receipt',
                                    receipt: {
                                      id: rep.id,
                                      memberId: loan.borrowerId || matchedMember?.id || loan.id,
                                      memberName: loan.borrowerName,
                                      date: rep.date,
                                      paymentTime: rep.paymentTime,
                                      shareAmount: 0,
                                      insuranceAmount: 0,
                                      penaltyAmount: 0,
                                      amountPaid: rep.amount,
                                      paymentMode: rep.paymentMode || 'Cash',
                                      depositingAccountName:
                                        rep.depositingAccountName || loan.borrowerName,
                                      bankName: rep.bankName,
                                      phoneNumber: rep.phoneNumber || matchedMember?.phone,
                                      receiverName:
                                        rep.receiverName || rep.recordedBy || treasurerDisplayName,
                                      receiptNumber: rep.receiptNumber,
                                      proofOfPaymentUrl:
                                        rep.proofAttachment?.name || 'Loan_Repayment_Ledger.pdf',
                                      proofAttachment: rep.proofAttachment,
                                      status: 'Verified',
                                      voucherCategory: 'Loan Repayment',
                                      loanId: loan.id,
                                      transactionId: rep.transactionId,
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold transition whitespace-nowrap"
                              >
                                <Receipt className="w-3 h-3" />
                                <span>Receipt</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      {/* Automated Overdue Loan Late Fee Penalty Engine */}
      {activeSubView === 'repayments' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-rose-500/25 p-6 space-y-5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center flex-shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Automated Overdue Installment Late Fee System
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically detects overdue loan installments and adds either a flat fee or percentage penalty directly to the borrower&apos;s outstanding debt balance.
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-medium">
                <span>
                  Status: <strong className={policyEnabled ? 'text-emerald-500' : 'text-slate-400'}>{policyEnabled ? 'Auto-Apply Active' : 'Paused'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Rule: <strong className="text-amber-500">{policyMode === 'Flat' ? `Flat ${formatUGX(policyFlatFee)} / overdue installment` : `${policyRate}% of overdue installment`}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Total Penalties Added: <strong className="text-rose-500">{formatUGX(totalAccruedPenaltiesAllLoans)}</strong>
                </span>
                {penaltyPolicy?.lastScanAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Last Scan: {new Date(penaltyPolicy.lastScanAt).toLocaleString()}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {isCommittee && onScanOverduePenalties && (
            <button
              type="button"
              disabled={scanningPenalties}
              onClick={async () => {
                setScanningPenalties(true);
                try {
                  const applied = await onScanOverduePenalties();
                  if (applied && applied > 0) {
                    setPenaltyBanner(
                      `Applied ${applied} overdue installment penalty ${applied === 1 ? 'fee' : 'fees'} and updated member outstanding debt balances.`
                    );
                  } else {
                    setPenaltyBanner('Overdue scan completed. All current overdue installments already have penalties assessed.');
                  }
                  setTimeout(() => setPenaltyBanner(null), 5000);
                } finally {
                  setScanningPenalties(false);
                }
              }}
              className="inline-flex items-center space-x-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow transition self-start"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningPenalties ? 'animate-spin' : ''}`} />
              <span>{scanningPenalties ? 'Scanning...' : 'Scan & Apply Overdue Penalties'}</span>
            </button>
          )}
        </div>

        {penaltyBanner && (
          <div className="bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs font-semibold px-4 py-2.5 rounded-xl">
            {penaltyBanner}
          </div>
        )}

        {isCommittee && onUpdatePenaltyPolicy && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-5 gap-3 items-end text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Penalty Calculation Mode
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-200 dark:bg-slate-900 rounded-lg border border-slate-300 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setPolicyMode('Percentage')}
                  className={`flex-1 py-1.5 px-2 rounded-md text-xs font-bold transition ${
                    policyMode === 'Percentage'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  % Rate
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyMode('Flat')}
                  className={`flex-1 py-1.5 px-2 rounded-md text-xs font-bold transition ${
                    policyMode === 'Flat'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Flat UGX
                </button>
              </div>
            </div>

            {policyMode === 'Percentage' ? (
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Penalty Rate (% of Overdue)
                </label>
                <FormattedNumberInput
                  allowDecimals
                  min={0.5}
                  max={50}
                  value={policyRate}
                  onValueChange={(num) => setPolicyRate(Math.max(0.5, num || 5))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                />
              </div>
            ) : (
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Flat Penalty Fee (UGX)
                </label>
                <FormattedNumberInput
                  min={1000}
                  value={policyFlatFee}
                  onValueChange={(num) => setPolicyFlatFee(Math.max(1000, num || 25000))}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                />
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Grace Period (Days)
              </label>
              <FormattedNumberInput
                min={0}
                max={30}
                value={policyGraceDays}
                onValueChange={(num) => setPolicyGraceDays(Math.max(0, Math.min(30, Math.round(num) || 0)))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
              />
            </div>

            <div>
              <label className="flex items-center space-x-2 cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={policyEnabled}
                  onChange={(e) => setPolicyEnabled(e.target.checked)}
                  className="rounded text-amber-500"
                />
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Enable Daily Auto-Apply
                </span>
              </label>
            </div>

            <div>
              <button
                type="button"
                disabled={savingPolicy}
                onClick={async () => {
                  setSavingPolicy(true);
                  try {
                    const ok = await onUpdatePenaltyPolicy({
                      enabled: policyEnabled,
                      mode: policyMode,
                      percentageRate: policyRate,
                      flatFeeAmount: policyFlatFee,
                      gracePeriodDays: policyGraceDays,
                    });
                    if (ok !== false) {
                      setPenaltyBanner(
                        `Late fee policy saved: ${policyMode === 'Flat' ? `Flat ${formatUGX(policyFlatFee)}` : `${policyRate}%`} after ${policyGraceDays} grace day(s).`
                      );
                      setTimeout(() => setPenaltyBanner(null), 4000);
                    }
                  } finally {
                    setSavingPolicy(false);
                  }
                }}
                className="w-full bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-600 text-white dark:text-slate-950 font-bold py-2 px-4 rounded-xl transition"
              >
                {savingPolicy ? 'Saving...' : 'Save Penalty Policy'}
              </button>
            </div>
          </div>
        )}

        {penaltyLogs.length > 0 ? (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Applied Overdue Late Fee Ledger ({penaltyLogs.length})
            </h4>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {penaltyLogs.slice(0, 6).map((rec) => (
                <div
                  key={rec.id}
                  className="p-3.5 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 flex-shrink-0" />
                      <span>
                        {rec.borrowerName} ({rec.loanId})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Installment #{rec.installmentNumber} due {rec.installmentDueDate}
                      <span aria-hidden="true"> · </span>
                      {rec.mode === 'Flat'
                        ? `Flat Fee ${formatUGX(rec.rateOrFlatApplied)}`
                        : `${rec.rateOrFlatApplied}% of ${formatUGX(rec.overdueInstallmentAmount)} overdue`}
                      <span aria-hidden="true"> · </span>
                      Applied {new Date(rec.appliedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-left sm:text-right font-mono">
                    <p className="font-extrabold text-rose-500">+{formatUGX(rec.penaltyAmountAdded)} Penalty</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Debt Balance: {formatUGX(rec.previousOutstandingBalance)} → <strong className="text-slate-900 dark:text-white">{formatUGX(rec.newOutstandingBalance)}</strong>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic">
            No overdue installment penalties assessed yet for your visible loans.
          </p>
        )}
      </div>
      )}

      {/* Monthly Loan Repayment Trends vs. Projection Targets */}
      {activeSubView === 'analytics' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>Monthly Loan Repayment Trends vs. Projection Targets</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compares scheduled monthly SACCO installment targets against recorded borrower repayments across the past 12 months.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <div className="bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-slate-400">12m Target: </span>
              <strong className="text-slate-900 dark:text-white">{formatUGX(totalProjected12Mo)}</strong>
            </div>
            <div className="bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/30">
              <span className="text-emerald-600 dark:text-emerald-400">Repaid: </span>
              <strong className="text-emerald-600 dark:text-emerald-300">{formatUGX(totalActualRepaid12Mo)}</strong>
            </div>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={repaymentVsTargetData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(val) =>
                  Number(val) >= 1000000
                    ? `${(Number(val) / 1000000).toFixed(1)}M`
                    : `${Math.round(Number(val) / 1000)}k`
                }
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.75rem',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
                formatter={(val: unknown, name?: string | number) => [
                  formatUGX(Number(val || 0)),
                  String(name ?? ''),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="projectedTarget" name="Projected Target" fill="#6366f1" radius={[4, 4, 0, 0]} />
              <Bar dataKey="actualRepaid" name="Actual Repaid" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Line
                type="monotone"
                dataKey="actualRepaid"
                name="Repayment Trend"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      )}

      {/* Loan Guarantors Directory & Status Table */}
      {activeSubView === 'schedule' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Loan Guarantors Directory &amp; Status</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Current list of guarantors assigned across SACCO loan portfolios, verified for sufficient savings coverage.
            </p>
          </div>
          <span className="text-xs text-slate-400 font-medium">{loans.length} loan records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Loan ID &amp; Borrower</th>
                <th className="p-4">Requested Principal</th>
                <th className="p-4">Assigned Guarantor</th>
                <th className="p-4">Guarantor Savings</th>
                <th className="p-4">Coverage Status</th>
                <th className="p-4">Approval Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loans.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                    No loan applications or guarantor records found.
                  </td>
                </tr>
              ) : (
                loans.map((l) => {
                  const matchedGuarantorMember = members.find((m) => m.id === l.guarantorId || m.name.toLowerCase() === (l.guarantorName || '').toLowerCase());
                  const guarantorSavings = matchedGuarantorMember?.sharesTotal ?? 0;
                  const hasSufficientSavings = guarantorSavings >= l.amountRequested;
                  const approvalStatus = l.workflowStage === 'Waived' || l.chairpersonApproved || l.guarantorApproved ? 'Confirmed' : 'Pending Approval';
                  return (
                    <tr key={`guar-row-${l.id}`} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="p-4">
                        <div className="font-mono font-bold text-xs text-purple-600 dark:text-purple-400">{l.id}</div>
                        <div className="font-semibold text-slate-900 dark:text-white">{l.borrowerName}</div>
                      </td>
                      <td className="p-4 font-bold text-slate-900 dark:text-white">{formatUGX(l.amountRequested)}</td>
                      <td className="p-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{l.guarantorName || 'No Guarantor Assigned'}</div>
                        {l.guarantorId && <div className="text-[10px] font-mono text-slate-400">{l.guarantorId}</div>}
                      </td>
                      <td className="p-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatUGX(guarantorSavings)}
                      </td>
                      <td className="p-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          hasSufficientSavings ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                        }`}>
                          {hasSufficientSavings ? 'Sufficient Savings' : 'Insufficient Savings'}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          approvalStatus === 'Confirmed' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
                        }`}>
                          {approvalStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {activeSubView === 'loans' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {isCommittee ? 'Active & Approved Loans Portfolio' : 'My Active & Approved Loans'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only approved and disbursed loans appear below. Pending and queued loan applications ({pendingLoans.length}) are viewed, reviewed, and approved exclusively in the Application Tracker tab.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium tabular-nums">
              {visibleLoans.length} approved
            </span>
            {visibleLoans.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const allOpen = visibleLoans.every((item) => expandedLoanIds[item.id]);
                  if (allOpen) {
                    setExpandedLoanIds({});
                  } else {
                    const next: Record<string, boolean> = {};
                    visibleLoans.forEach((item) => {
                      next[item.id] = true;
                    });
                    setExpandedLoanIds(next);
                  }
                }}
                className="px-2.5 min-h-[36px] sm:min-h-[30px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0"
              >
                {visibleLoans.every((item) => expandedLoanIds[item.id])
                  ? 'Collapse all'
                  : 'Expand all'}
              </button>
            )}
            {pendingLoans.length > 0 && onOpenTracker && (
              <button
                type="button"
                onClick={onOpenTracker}
                className="bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-400 hover:text-slate-950 font-bold px-3 min-h-[36px] sm:min-h-[30px] rounded-lg text-xs flex items-center space-x-1 transition whitespace-nowrap shrink-0"
              >
                <FileSearch className="w-3.5 h-3.5" />
                <span>{pendingLoans.length} Queued</span>
              </button>
            )}
          </div>
        </div>

        {repayConfirmation && (!activePortalLoan || activePortalLoan.id !== repayConfirmation.loanId) && (
          <div className="mx-6 mt-4 bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs tabular-nums">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
              <p className="text-slate-700 dark:text-slate-200">
                <strong>Repayment Recorded ({repayConfirmation.loanId}):</strong>{' '}
                {formatUGX(repayConfirmation.creditedAmount)} credited
                {repayConfirmation.receiptNumber ? ` (${repayConfirmation.receiptNumber})` : ''}. Updated outstanding balance:{' '}
                <strong>{formatUGX(repayConfirmation.outstandingBalance)}</strong>.
                {repayConfirmation.offline && (
                  <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                    Offline Queued
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRepayConfirmation(null)}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-semibold self-end sm:self-center"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {visibleLoans.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>
                No active or approved loans yet. Click <strong className="text-amber-500">+ Apply for Loan</strong> above to submit a new request.
              </p>
              {pendingLoans.length > 0 && onOpenTracker && (
                <button
                  type="button"
                  onClick={onOpenTracker}
                  className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow"
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  <span>View {pendingLoans.length} Queued Application(s) in Application Tracker</span>
                </button>
              )}
            </div>
          ) : visibleLoans.map((l) => {
            const loanTotals = getLoanTotals(l);
            const borrowerPhoto = resolveLoanPhoto(l);
            const installments = buildLoanRepaymentSchedule(l);
            const paidCount = installments.filter((row) => row.status === 'Paid').length;
            const overdueCount = installments.filter((row) => row.status === 'Overdue').length;
            const totalRepayable = Math.max(1, loanTotals.totalRepayableWithPenalties);
            const repaidPct = Math.min(100, Math.round((loanTotals.totalRepaid / totalRepayable) * 1000) / 10);
            const principalWeightPct = Math.round((loanTotals.principal / totalRepayable) * 1000) / 10;
            const interestWeightPct = Math.max(0, Math.round((loanTotals.totalInterest / totalRepayable) * 1000) / 10);
            const penaltyWeightPct = Math.max(0, Math.round((loanTotals.penaltiesAccrued / totalRepayable) * 1000) / 10);

            // Proportional amortization progress across Interest + Principal buckets
            const coveredPrincipalAmt = installments.reduce((sum, row) => {
              if (row.totalInstallment <= 0) return sum;
              const ratio = Math.min(1, row.amountPaidTowardInstallment / row.totalInstallment);
              return sum + Math.round(row.principalDue * ratio);
            }, 0);
            const coveredInterestAmt = Math.max(
              0,
              Math.min(loanTotals.totalInterest, loanTotals.totalRepaid - coveredPrincipalAmt)
            );
            const principalAmortPct =
              loanTotals.principal > 0
                ? Math.min(100, Math.round((coveredPrincipalAmt / loanTotals.principal) * 1000) / 10)
                : 0;
            const interestCoveredPct =
              loanTotals.totalInterest > 0
                ? Math.min(100, Math.round((coveredInterestAmt / loanTotals.totalInterest) * 1000) / 10)
                : 100;

            const isAmortExpanded = expandedAmortLoanId === l.id;
            const isLoanExpanded = Boolean(expandedLoanIds[l.id]) || repayingLoanId === l.id;
            const canRepayThisLoan = Boolean(
              onRecordLoanRepayment &&
                loanTotals.outstandingBalance > 0 &&
                (canManageRepayments ||
                  (currentMember &&
                    ((l.borrowerId && l.borrowerId === currentMember.id) ||
                      l.borrowerName.trim().toLowerCase() ===
                        currentMember.name.trim().toLowerCase())))
            );
            const triggerRepayAction = () => {
              const isOwnLoan = Boolean(
                currentMember &&
                  ((l.borrowerId && l.borrowerId === currentMember.id) ||
                    l.borrowerName.trim().toLowerCase() ===
                      currentMember.name.trim().toLowerCase())
              );
              if (isOwnLoan && myBorrowedLoans.some((ml) => ml.id === l.id)) {
                setSelectedPortalLoanId(l.id);
                setRepayAmountInput(
                  String(
                    Math.min(
                      loanTotals.outstandingBalance,
                      loanTotals.nextInstallmentAmountDue || loanTotals.outstandingBalance
                    )
                  )
                );
                setActiveSubView('repayments');
                window.setTimeout(() => {
                  repaymentPortalRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }, 60);
                return;
              }
              setExpandedLoanIds((prev) => ({ ...prev, [l.id]: true }));
              setRepayingLoanId(repayingLoanId === l.id ? null : l.id);
              setRepayProofError(null);
              setRepayProofAttachment(undefined);
              setRepayAmountInput(String(Math.min(loanTotals.outstandingBalance, 100000)));
            };
            const defaultMilestoneNum =
              installments.find((r) => r.status !== 'Paid')?.installmentNumber ||
              installments[installments.length - 1]?.installmentNumber ||
              1;
            const activeMilestoneNum = selectedMilestoneByLoan[l.id] ?? defaultMilestoneNum;
            const activeMilestone =
              installments.find((r) => r.installmentNumber === activeMilestoneNum) || installments[0];

            return (
            <div key={l.id} className="transition-colors">
              {/* Compact Expandable Accordion Header */}
              <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                <button
                  type="button"
                  aria-expanded={isLoanExpanded}
                  onClick={() => toggleLoanRow(l.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  {borrowerPhoto ? (
                    <img
                      src={borrowerPhoto}
                      alt={l.borrowerName}
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold flex items-center justify-center text-sm border border-amber-500/25 flex-shrink-0">
                      {l.borrowerName.charAt(0)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                        {l.borrowerName}
                      </h4>
                      <span className="font-mono text-xs font-semibold text-purple-600 dark:text-purple-400">
                        {l.id}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                      <span>{formatUGX(l.amountRequested)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{l.repaymentPeriodMonths}m</span>
                      <span aria-hidden="true"> · </span>
                      <span
                        className={
                          overdueCount > 0
                            ? 'font-semibold text-rose-600 dark:text-rose-400'
                            : l.workflowStage === 'Completed'
                              ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                              : 'font-semibold text-slate-600 dark:text-slate-300'
                        }
                      >
                        {overdueCount > 0
                          ? `${overdueCount} Overdue`
                          : l.workflowStage === 'Completed'
                            ? 'Fully Repaid'
                            : 'Active'}
                      </span>
                      <span className="hidden sm:inline">
                        <span aria-hidden="true"> · </span>
                        <span>{repaidPct}% repaid</span>
                      </span>
                    </p>
                  </div>

                  <div className="hidden sm:block text-right flex-shrink-0 tabular-nums mr-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Balance
                    </p>
                    <p
                      className={`text-sm font-bold font-mono ${
                        loanTotals.outstandingBalance === 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : loanTotals.penaltiesAccrued > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatUGX(loanTotals.outstandingBalance)}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {canRepayThisLoan && (
                    <button
                      type="button"
                      onClick={triggerRepayAction}
                      className="px-3 min-h-[40px] sm:min-h-[34px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
                    >
                      Repay
                    </button>
                  )}
                  <button
                    type="button"
                    aria-expanded={isLoanExpanded}
                    aria-label={isLoanExpanded ? `Collapse loan ${l.id}` : `Expand loan ${l.id}`}
                    onClick={() => toggleLoanRow(l.id)}
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    {isLoanExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expanded Accordion Content */}
              {isLoanExpanded && (
              <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/30 space-y-4">
                {/* Key Loan Breakdown Figures */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Outstanding Balance</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                      {formatUGX(loanTotals.outstandingBalance)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Repaid of Total</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatUGX(loanTotals.totalRepaid)} / {formatUGX(loanTotals.totalRepayableWithPenalties)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Interest &amp; Rate</span>
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      {l.interestRateMonthly}%/mo ({formatUGX(loanTotals.totalInterest)})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Guarantor</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {l.guarantorName || 'Verified'}
                    </span>
                  </div>
                </div>

                {/* Simplified Mobile-Friendly Quick-Action Buttons */}
                <div className="flex flex-col space-y-2.5 w-full">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLoanReviewModal(l)}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Dossier</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedScheduleLoanId(l.id);
                        setActiveSubView('schedule');
                      }}
                      className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>

                    {canRepayThisLoan && (
                      <button
                        type="button"
                        onClick={triggerRepayAction}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Repay &amp; Proof</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => downloadLoanApplicationPdf(l, false, members)}
                      className="bg-white dark:bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 font-semibold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>App PDF</span>
                    </button>

                    {l.chairpersonApproved && l.workflowStage !== 'Waived' && (
                      <button
                        type="button"
                        onClick={() =>
                          setPrintableLoanReceipt({
                            type: 'loan_certificate',
                            loan: l,
                            borrower: members.find(
                              (m) =>
                                (l.borrowerId && m.id === l.borrowerId) ||
                                m.name.toLowerCase() === (l.borrowerName || '').toLowerCase()
                            ),
                          })
                        }
                        className="bg-white dark:bg-slate-800 hover:bg-emerald-600 hover:text-white border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                        title="Open Official Approved Loan Certificate with Committee Digital Signature Verification Badges"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>Certificate</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => downloadLoanApplicationPdf(l, true, members)}
                      className="bg-white dark:bg-slate-800 hover:bg-slate-700 hover:text-amber-300 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 font-semibold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Processing PDF</span>
                    </button>

                    {!isPublicMode && isSystemAdmin && onDeleteLoan && (
                      confirmDeleteLoanId === l.id ? (
                        <span className="col-span-2 sm:col-span-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                          <button
                            type="button"
                            disabled={deletingLoanId === l.id}
                            onClick={async () => {
                              setDeletingLoanId(l.id);
                              try {
                                const ok = await onDeleteLoan(l.id);
                                if (ok !== false && reviewLoanId === l.id) {
                                  setReviewLoanId(null);
                                }
                              } finally {
                                setDeletingLoanId(null);
                                setConfirmDeleteLoanId(null);
                              }
                            }}
                            className="flex-1 sm:flex-none bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs disabled:opacity-50"
                          >
                            {deletingLoanId === l.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLoanId(null)}
                            className="flex-1 sm:flex-none bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-semibold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLoanId(l.id)}
                          className="bg-rose-500/10 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white font-semibold px-3 min-h-[40px] sm:min-h-[34px] rounded-lg text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                          title="System Admin: Delete submitted loan application"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )
                    )}
                  </div>

                  {repayingLoanId === l.id && onRecordLoanRepayment && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setRepayProofError(null);
                        const amt = Math.round(parseFormattedNumber(repayAmountInput));
                        if (amt <= 0 || amt > loanTotals.outstandingBalance) {
                          setRepayProofError(
                            `Enter an amount between UGX 1 and ${formatUGX(loanTotals.outstandingBalance)}.`
                          );
                          return;
                        }
                        setSubmittingRepayment(true);
                        try {
                          const result = await onRecordLoanRepayment(l.id, {
                            amount: amt,
                            paymentMode: repayPaymentMode,
                            repaymentDate: repayDateInput,
                            transactionId: repayTxIdInput.trim() || undefined,
                            notes: repayNotesInput.trim() || undefined,
                            proofAttachment: repayProofAttachment,
                          });
                          const ok =
                            typeof result === 'object' && result !== null ? result.ok : result !== false;
                          if (ok) {
                            const updatedBal =
                              typeof result === 'object' &&
                              result !== null &&
                              typeof result.outstandingBalance === 'number'
                                ? result.outstandingBalance
                                : Math.max(0, loanTotals.outstandingBalance - amt);
                            setRepayConfirmation({
                              loanId: l.id,
                              creditedAmount: amt,
                              outstandingBalance: updatedBal,
                              receiptNumber:
                                typeof result === 'object' && result !== null
                                  ? result.receiptNumber
                                  : undefined,
                              completed: updatedBal === 0,
                              offline:
                                typeof result === 'object' && result !== null
                                  ? Boolean(result.offline)
                                  : false,
                            });
                            setRepayingLoanId(null);
                            setRepayAmountInput('');
                            setRepayTxIdInput('');
                            setRepayNotesInput('');
                            setRepayProofAttachment(undefined);
                          } else if (typeof result === 'object' && result !== null && result.error) {
                            setRepayProofError(result.error);
                          }
                        } finally {
                          setSubmittingRepayment(false);
                        }
                      }}
                      className="flex flex-col gap-2.5 pt-2.5 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">Amount (UGX):</span>
                        <FormattedNumberInput
                          min={1000}
                          max={loanTotals.outstandingBalance}
                          required
                          placeholder="e.g. 250,000"
                          value={repayAmountInput}
                          onValueChange={(_, clean) => setRepayAmountInput(clean)}
                          className="w-32 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg font-bold tabular-nums"
                        />
                        <select
                          value={repayPaymentMode}
                          onChange={(e) =>
                            setRepayPaymentMode(e.target.value as Contribution['paymentMode'])
                          }
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg font-semibold"
                        >
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="MTN Mobile Money">MTN Mobile Money</option>
                          <option value="Airtel Money">Airtel Money</option>
                          <option value="Cash">Cash</option>
                        </select>
                        <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-emerald-500 font-semibold">
                          <Upload className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{repayProofAttachment ? repayProofAttachment.name.slice(0, 18) : 'Attach Proof'}</span>
                          <input
                            type="file"
                            accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={async (e) => {
                              setRepayProofError(null);
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];
                              if (!allowedTypes.includes(file.type)) {
                                setRepayProofError('Only PDF, PNG, JPG, WEBP, or GIF proof files are permitted.');
                                return;
                              }
                              if (file.size > 6 * 1024 * 1024) {
                                setRepayProofError('Proof attachment must be 6 MB or smaller.');
                                return;
                              }
                              try {
                                const att = await readFileAsAttachment(file, 'Loan Repayment Proof');
                                setRepayProofAttachment(att);
                              } catch {
                                setRepayProofError('Could not read the selected proof file.');
                              }
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Balance after offset:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            {formatUGX(
                              Math.max(
                                0,
                                loanTotals.outstandingBalance -
                                  Math.max(0, Math.round(Number(repayAmountInput) || 0))
                              )
                            )}
                          </strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={submittingRepayment}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg"
                          >
                            {submittingRepayment ? 'Saving...' : 'Credit & Offset'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRepayingLoanId(null)}
                            className="text-slate-500 hover:text-slate-300 px-2 py-1"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                      {repayProofError && (
                        <p className="text-[11px] font-semibold text-rose-500">{repayProofError}</p>
                      )}
                    </form>
                  )}
                </div>

              {/* Inline Repayment Updates (visible to Treasurer/committee and borrower) */}
              {l.repayments &&
                l.repayments.length > 0 &&
                (isSystemAdmin ||
                  currentMember?.role === 'Treasurer' ||
                  isCommittee ||
                  (currentMember &&
                    ((l.borrowerId && l.borrowerId === currentMember.id) ||
                      l.borrowerName.trim().toLowerCase() ===
                        currentMember.name.trim().toLowerCase()))) && (
                  <div className="bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                        <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Repayment Updates ({l.repayments.length})</span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Latest payments first
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden max-h-56 overflow-y-auto">
                      {[...l.repayments]
                        .sort((a, b) =>
                          `${b.date || ''} ${b.paymentTime || ''}`.localeCompare(
                            `${a.date || ''} ${a.paymentTime || ''}`
                          )
                        )
                        .map((rep) => (
                          <div
                            key={rep.id}
                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                +{formatUGX(rep.amount)}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {' '}· {rep.date}
                                {rep.paymentTime ? ` ${rep.paymentTime}` : ''} · {rep.paymentMode}
                                {rep.receiptNumber ? ` (${rep.receiptNumber})` : ''}
                                {rep.recordedBy ? ` · by ${rep.recordedBy}` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {typeof rep.outstandingBalanceAfter === 'number' && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Bal:{' '}
                                  <strong className="text-slate-700 dark:text-slate-200">
                                    {rep.outstandingBalanceAfter === 0
                                      ? 'Cleared'
                                      : formatUGX(rep.outstandingBalanceAfter)}
                                  </strong>
                                </span>
                              )}
                              {rep.proofAttachment && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDoc({
                                      title: rep.proofAttachment!.name,
                                      type: 'Loan Repayment Proof',
                                      applicant: l.borrowerName,
                                      date: rep.date,
                                      attachment: rep.proofAttachment,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Proof</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

              {/* Interactive Amortization Progress Bar & Milestone Strip */}
              <div className="bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                      <BarChart3 className="w-3.5 h-3.5 text-amber-500" />
                      <span>Amortization Progress</span>
                    </span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400">
                      {repaidPct}% Repaid
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      · {paidCount} of {installments.length} installment{installments.length === 1 ? '' : 's'} settled
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedAmortLoanId((prev) => (prev === l.id ? null : l.id))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 hover:border-amber-500/50 transition"
                  >
                    <span>{isAmortExpanded ? 'Hide Visual Breakdown' : 'Track Milestones & Breakdown'}</span>
                    {isAmortExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Clickable Segmented Installment Progress Track */}
                <div
                  className="grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${installments.length}, minmax(0, 1fr))` }}
                  role="group"
                  aria-label={`Amortization milestone progress bar for ${l.id}`}
                >
                  {installments.map((row) => {
                    const segPct =
                      row.totalInstallment > 0
                        ? Math.min(100, Math.round((row.amountPaidTowardInstallment / row.totalInstallment) * 100))
                        : 0;
                    const isSelected = isAmortExpanded && activeMilestone?.installmentNumber === row.installmentNumber;
                    return (
                      <button
                        key={`${l.id}-seg-${row.installmentNumber}`}
                        type="button"
                        onClick={() => {
                          setSelectedMilestoneByLoan((prev) => ({
                            ...prev,
                            [l.id]: row.installmentNumber,
                          }));
                          setExpandedAmortLoanId(l.id);
                        }}
                        title={`Installment #${row.installmentNumber} (${row.expectedDate}) — ${row.status}: ${formatUGX(row.amountPaidTowardInstallment)} / ${formatUGX(row.totalInstallment)}`}
                        className={`group/seg relative h-3 rounded-full overflow-hidden transition-all cursor-pointer ${
                          row.status === 'Overdue'
                            ? 'bg-rose-500/25 border border-rose-500/40'
                            : 'bg-slate-200 dark:bg-slate-800'
                        } ${isSelected ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-950 scale-y-110' : 'hover:scale-y-110'}`}
                      >
                        <div
                          className={`h-full transition-all duration-500 ${
                            row.status === 'Paid'
                              ? 'bg-emerald-500 group-hover/seg:bg-emerald-400'
                              : row.status === 'Partial'
                                ? 'bg-amber-500 group-hover/seg:bg-amber-400'
                                : row.status === 'Overdue'
                                  ? 'bg-rose-500'
                                  : 'bg-transparent'
                          }`}
                          style={{ width: `${row.status === 'Paid' ? 100 : segPct}%` }}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Expandable Visual Breakdown & Interactive Installment Milestones */}
                {isAmortExpanded && (
                  <div className="pt-3 mt-1 border-t border-slate-200/80 dark:border-slate-800 space-y-4 animate-fadeIn">
                    {/* Visual Obligation Breakdown Bar */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                      <div className="lg:col-span-5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                            Obligation Composition
                          </span>
                          <span className="text-slate-900 dark:text-white tabular-nums">
                            {formatUGX(loanTotals.totalRepayableWithPenalties)}
                          </span>
                        </div>
                        <div className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                          <div
                            className="bg-indigo-500 transition-all duration-500"
                            style={{ width: `${principalWeightPct}%` }}
                            title={`Principal: ${formatUGX(loanTotals.principal)}`}
                          />
                          <div
                            className="bg-amber-500 transition-all duration-500"
                            style={{ width: `${interestWeightPct}%` }}
                            title={`Total Interest: ${formatUGX(loanTotals.totalInterest)}`}
                          />
                          {penaltyWeightPct > 0 && (
                            <div
                              className="bg-rose-500 transition-all duration-500"
                              style={{ width: `${penaltyWeightPct}%` }}
                              title={`Penalties: ${formatUGX(loanTotals.penaltiesAccrued)}`}
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            <span>Principal ({principalWeightPct}%)</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-amber-500" />
                            <span>Interest ({interestWeightPct}%)</span>
                          </span>
                          {loanTotals.penaltiesAccrued > 0 && (
                            <span className="inline-flex items-center gap-1 text-rose-500">
                              <span className="w-2 h-2 rounded-full bg-rose-500" />
                              <span>Penalties ({formatUGX(loanTotals.penaltiesAccrued)})</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Principal & Interest Amortization Progress Bars */}
                      <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 font-semibold">Principal Amortized</span>
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">{principalAmortPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-indigo-500 rounded-full transition-all duration-500" style={{ width: `${principalAmortPct}%` }} />
                          </div>
                          <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                            {formatUGX(coveredPrincipalAmt)} <span className="font-normal text-slate-400">/ {formatUGX(loanTotals.principal)}</span>
                          </p>
                        </div>

                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 font-semibold">Interest Covered</span>
                            <span className="font-bold text-amber-600 dark:text-amber-400">{interestCoveredPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-amber-500 rounded-full transition-all duration-500" style={{ width: `${interestCoveredPct}%` }} />
                          </div>
                          <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                            {formatUGX(coveredInterestAmt)} <span className="font-normal text-slate-400">/ {formatUGX(loanTotals.totalInterest)}</span>
                          </p>
                        </div>

                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 font-semibold">Overall Settled</span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">{repaidPct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${repaidPct}%` }} />
                          </div>
                          <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                            {formatUGX(loanTotals.outstandingBalance)} <span className="font-normal text-slate-400">left</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Milestone Pills + Selected Installment Inspector */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Interactive Installment Milestones (Click a month to inspect)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedScheduleLoanId(l.id);
                            setActiveSubView('schedule');
                          }}
                          className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                        >
                          Open Full Amortization Table →
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {installments.map((row) => {
                          const isSelected = activeMilestone?.installmentNumber === row.installmentNumber;
                          return (
                            <button
                              key={`${l.id}-pill-${row.installmentNumber}`}
                              type="button"
                              onClick={() =>
                                setSelectedMilestoneByLoan((prev) => ({
                                  ...prev,
                                  [l.id]: row.installmentNumber,
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition tabular-nums flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                                  : row.status === 'Paid'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:border-emerald-400'
                                    : row.status === 'Partial'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:border-amber-400'
                                      : row.status === 'Overdue'
                                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 hover:border-rose-400'
                                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                              }`}
                            >
                              <span>M{row.installmentNumber}</span>
                              <span className="opacity-80 text-[10px]">({row.status})</span>
                            </button>
                          );
                        })}
                      </div>

                      {activeMilestone && (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs tabular-nums">
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                              Milestone #{activeMilestone.installmentNumber} Due
                            </span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {activeMilestone.expectedDate}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                              Principal Portion
                            </span>
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                              {formatUGX(activeMilestone.principalDue)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                              Interest Portion
                            </span>
                            <span className="font-bold text-amber-600 dark:text-amber-400">
                              {formatUGX(activeMilestone.monthlyInterest)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                              Paid / Installment
                            </span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {formatUGX(activeMilestone.amountPaidTowardInstallment)} / {formatUGX(activeMilestone.totalInstallment)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                              Principal After M{activeMilestone.installmentNumber}
                            </span>
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {formatUGX(activeMilestone.remainingBalance)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              </div>
              )}
            </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Approved Loan Dossier Inspection Modal */}
      {activeReviewLoan && (() => {
        const l = activeReviewLoan;
        const borrowerPhoto = resolveLoanPhoto(l);
        const loanTotals = getLoanTotals(l);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-5">
              <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center space-x-3.5">
                  {borrowerPhoto ? (
                    <img
                      src={borrowerPhoto}
                      alt={l.borrowerName}
                      className="w-16 h-20 rounded-xl object-cover border-2 border-amber-500/50"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-xl bg-amber-500/15 text-amber-500 font-black text-xl flex items-center justify-center border border-amber-500/30">
                      {l.borrowerName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <span className="text-[11px] font-mono font-bold text-purple-500 uppercase">
                      {l.id} · Approved Loan Dossier
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{l.borrowerName}</h3>
                    <p className="text-xs text-slate-500">
                      Applied {l.applicationDate} • Stage: <strong className="text-emerald-500">{l.workflowStage.replace(/_/g, ' ')}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewLoanId(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Approved Principal</span>
                  <p className="font-black text-amber-500 text-sm mt-0.5">{formatUGX(l.amountRequested)}</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Term &amp; Rate</span>
                  <p className="font-bold text-slate-900 dark:text-white text-sm mt-0.5">{l.repaymentPeriodMonths}m @ {l.interestRateMonthly}%/mo</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Total Obligation</span>
                  <p className="font-bold text-slate-900 dark:text-white text-sm mt-0.5">{formatUGX(loanTotals.totalRepayableWithPenalties)}</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Guarantor</span>
                  <p className="font-bold text-slate-900 dark:text-white text-sm mt-0.5 truncate">{l.guarantorName || 'Verified'}</p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <p><strong className="text-slate-500">Purpose:</strong> {l.purpose}</p>
                <p>
                  <strong className="text-slate-500">Guarantor Profile:</strong> {l.guarantorName || 'Verified'}
                  {l.guarantorId ? ` (${l.guarantorId}` : ''}
                  {l.guarantorRole ? ` · ${l.guarantorRole})` : l.guarantorId ? ')' : ''}
                  {l.guarantorAdmissionNo ? ` • Adm ${l.guarantorAdmissionNo}` : ''}
                </p>
                <p>
                  <strong className="text-slate-500">Guarantor Contact:</strong> {l.guarantorContact || 'N/A'}
                  {l.guarantorEmail ? ` • ${l.guarantorEmail}` : ''}
                </p>
                <p><strong className="text-slate-500">Due Date:</strong> {l.dueDate || 'Per Repayment Schedule'}</p>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-2 items-center">
                  <span className="font-bold text-slate-500">Uploaded Attachments:</span>
                  {getLoanAttachments(l).map((att, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          title: att.name,
                          type: att.category || 'Loan Document',
                          applicant: l.borrowerName,
                          date: l.applicationDate,
                          attachment: att,
                        })
                      }
                      className="inline-flex items-center space-x-1 text-purple-600 dark:text-purple-400 hover:underline bg-purple-500/10 px-2.5 py-1 rounded-lg font-medium"
                    >
                      <Paperclip className="w-3 h-3" />
                      <span>{att.name}</span>
                      <Eye className="w-3 h-3 opacity-75" />
                    </button>
                  ))}
                </div>
                {l.repayments && l.repayments.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                    <span className="font-bold text-slate-500 block">Recorded Repayments &amp; Proofs ({l.repayments.length}):</span>
                    <div className="space-y-1">
                      {l.repayments.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900/70 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 tabular-nums"
                        >
                          <span>
                            <strong>{formatUGX(rep.amount)}</strong> · {rep.date} · {rep.paymentMode} ({rep.receiptNumber})
                          </span>
                          <span className="flex items-center gap-2">
                            {typeof rep.outstandingBalanceAfter === 'number' && (
                              <span className="text-slate-500">Bal: {formatUGX(rep.outstandingBalanceAfter)}</span>
                            )}
                            {rep.proofAttachment && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    title: rep.proofAttachment!.name,
                                    type: 'Loan Repayment Proof',
                                    applicant: l.borrowerName,
                                    date: rep.date,
                                    attachment: rep.proofAttachment,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Proof</span>
                              </button>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => downloadLoanApplicationPdf(l, false, members)}
                  className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Application PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadLoanApplicationPdf(l, true, members)}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1 transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Processing PDF</span>
                </button>
                {!isPublicMode && isSystemAdmin && onDeleteLoan && (
                  confirmDeleteLoanId === l.id ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <button
                        type="button"
                        disabled={deletingLoanId === l.id}
                        onClick={async () => {
                          setDeletingLoanId(l.id);
                          try {
                            const ok = await onDeleteLoan(l.id);
                            if (ok !== false) {
                              setReviewLoanId(null);
                            }
                          } finally {
                            setDeletingLoanId(null);
                            setConfirmDeleteLoanId(null);
                          }
                        }}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-2 rounded-xl text-xs disabled:opacity-50"
                      >
                        {deletingLoanId === l.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLoanId(null)}
                        className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-3 py-2 rounded-xl text-xs"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteLoanId(l.id)}
                      className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1 transition border border-rose-500/30"
                      title="System Admin: Delete submitted loan application"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        );
      })()}
      </>
      )}

      {/* Loan Application Modal with exact requested fields */}
      {isLoanModalOpen && !isManagementAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="font-application-form bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">LOAN APPLICATION FORM</h3>
                <p className="text-xs text-slate-500">Golden Ray Capital Hub SACCO • Unity, Savings & Success</p>
              </div>
              <button onClick={onCloseLoanModal} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleLoanSubmit} className="space-y-6 text-xs sm:text-sm">
              {/* System Issued Loan Application ID Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                <div>Loan Application ID: <span className="text-amber-600 font-mono">Auto-Issued on Submit (LOAN-XXXX)</span></div>
                <div>Application Date: <span className="text-amber-600 font-mono">{new Date().toISOString().split('T')[0]}</span></div>
              </div>
              {/* APPLICATION DETAILS */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  1. APPLICATION DETAILS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                    <input
                      type="date"
                      defaultValue={new Date().toISOString().split('T')[0]}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Loan Category</label>
                    <div className="flex space-x-4 mt-2">
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 text-xs px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                        Active Registered Member Loan (2.5% per month reducing balance)
                      </span>
                    </div>
                  </div>
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">First Name *</label>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFirstName(val);
                          setFullName(composeFullName(val, middleName, surname));
                        }}
                        placeholder="First name"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Middle Name</label>
                      <input
                        type="text"
                        value={middleName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMiddleName(val);
                          setFullName(composeFullName(firstName, val, surname));
                        }}
                        placeholder="Optional"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Surname *</label>
                      <input
                        type="text"
                        required
                        value={surname}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSurname(val);
                          setFullName(composeFullName(firstName, middleName, val));
                        }}
                        placeholder="Surname"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Contact *</label>
                    <input
                      type="text"
                      required
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">NIN No.</label>
                    <input
                      type="text"
                      value={ninNo}
                      onChange={(e) => setNinNo(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Marital Status</label>
                    <select
                      value={maritalStatus}
                      onChange={(e) => setMaritalStatus(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Occupation</label>
                    <input
                      type="text"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* LOAN REQUEST DETAILS */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  2. LOAN REQUEST DETAILS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Amount (UGX) *</label>
                    <FormattedNumberInput
                      min="1000"
                      required
                      value={amountUgx}
                      onValueChange={(num) => {
                        setAmountUgx(num);
                        setLoanFormError(null);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Period (Months)</label>
                    <FormattedNumberInput
                      min="1"
                      max="36"
                      value={periodMonths}
                      onValueChange={(num) => setPeriodMonths(Math.max(1, Math.min(36, Math.round(num) || 1)))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Purpose of Loan</label>
                    <input
                      type="text"
                      value={purposeOfLoan}
                      onChange={(e) => setPurposeOfLoan(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Existing Loan?</label>
                    <div className="flex space-x-4 mt-1">
                      <label><input type="radio" checked={existingLoan === 'Yes'} onChange={() => setExistingLoan('Yes')} /> Yes</label>
                      <label><input type="radio" checked={existingLoan === 'No'} onChange={() => setExistingLoan('No')} /> No</label>
                    </div>
                  </div>
                  {existingLoan === 'Yes' && (
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">If Yes, state amount:</label>
                      <input
                        type="text"
                        value={existingLoanAmount}
                        onChange={(e) => setExistingLoanAmount(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Collateral Documents Attached (Check & Upload Digital Scans / Photos)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="flex items-center space-x-1.5 font-semibold">
                        <input type="checkbox" checked={collateralPassport} onChange={(e) => setCollateralPassport(e.target.checked)} />
                        <span>Passport Photo</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleUploadAttachment(e, 'Collateral: Passport Photo', setPassportAttachment, setCollateralPassport)}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {passportAttachment && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: passportAttachment.name,
                              type: 'Collateral: Passport Photo',
                              applicant: fullName || 'Borrower',
                              date: new Date().toISOString().split('T')[0],
                              attachment: passportAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview: {passportAttachment.name}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="flex items-center space-x-1.5 font-semibold">
                        <input type="checkbox" checked={collateralNationalId} onChange={(e) => setCollateralNationalId(e.target.checked)} />
                        <span>National ID Copy</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleUploadAttachment(e, 'Collateral: National ID Copy', setNationalIdAttachment, setCollateralNationalId)}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {nationalIdAttachment && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: nationalIdAttachment.name,
                              type: 'Collateral: National ID Copy',
                              applicant: fullName || 'Borrower',
                              date: new Date().toISOString().split('T')[0],
                              attachment: nationalIdAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview: {nationalIdAttachment.name}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="flex items-center space-x-1.5 font-semibold">
                        <input type="checkbox" checked={collateralProofOfResidence} onChange={(e) => setCollateralProofOfResidence(e.target.checked)} />
                        <span>Proof of Residence</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleUploadAttachment(e, 'Collateral: Proof of Residence', setProofResidenceAttachment, setCollateralProofOfResidence)}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {proofResidenceAttachment && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: proofResidenceAttachment.name,
                              type: 'Collateral: Proof of Residence',
                              applicant: fullName || 'Borrower',
                              date: new Date().toISOString().split('T')[0],
                              attachment: proofResidenceAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview: {proofResidenceAttachment.name}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="flex items-center space-x-1.5 font-semibold">
                        <input type="checkbox" checked={collateralOther} onChange={(e) => setCollateralOther(e.target.checked)} />
                        <span>Other Collateral Document</span>
                      </label>
                      {collateralOther && (
                        <input
                          type="text"
                          placeholder="Specify document name..."
                          value={collateralOtherText}
                          onChange={(e) => setCollateralOtherText(e.target.value)}
                          className="w-full px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      )}
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={(e) => handleUploadAttachment(e, 'Collateral: Other Document', setOtherCollateralAttachment, setCollateralOther)}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {otherCollateralAttachment && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: otherCollateralAttachment.name,
                              type: 'Collateral: Other Document',
                              applicant: fullName || 'Borrower',
                              date: new Date().toISOString().split('T')[0],
                              attachment: otherCollateralAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview: {otherCollateralAttachment.name}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* GUARANTOR DETAILS */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  3. GUARANTOR DETAILS (Select Member — Details Auto-Fill)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block font-bold text-slate-700 dark:text-slate-300">
                        Guarantor Member Name *
                      </label>
                      <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        <span>
                          Guarantor attaches supporting ID &amp; photo during approval sign-off
                        </span>
                      </span>
                    </div>
                    {guarantorOptions.length > 0 ? (
                      <select
                        required
                        value={guarantorMemberId}
                        onChange={(e) => {
                          guarantorTouchedRef.current = true;
                          const found = guarantorOptions.find((g) => g.id === e.target.value) || null;
                          applyGuarantorSelection(found);
                          setLoanFormError(null);
                        }}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
                      >
                        <option value="">-- Select SACCO Guarantor Member --</option>
                        {guarantorOptions.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.id} · {g.id === 'SYSADMIN' ? 'System Admin — Test Guarantor' : g.role})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-semibold">
                        No other active SACCO member available in directory. Enter guarantor details below.
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Member ID</label>
                    <input
                      type="text"
                      value={guarantorMemberId}
                      onChange={(e) => {
                        guarantorTouchedRef.current = true;
                        setGuarantorMemberId(e.target.value);
                      }}
                      readOnly={guarantorOptions.length > 0}
                      className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold text-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Contact Phone</label>
                    <input
                      type="text"
                      value={guarantorContact}
                      onChange={(e) => {
                        guarantorTouchedRef.current = true;
                        setGuarantorContact(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Guarantor Email</label>
                    <input
                      type="email"
                      value={guarantorEmail}
                      onChange={(e) => {
                        guarantorTouchedRef.current = true;
                        setGuarantorEmail(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Role &amp; Admission No.</label>
                    <input
                      type="text"
                      readOnly
                      value={
                        guarantorRole
                          ? `${guarantorRole}${guarantorAdmissionNo ? ` · ${guarantorAdmissionNo}` : ''}${guarantorTier ? ` · ${guarantorTier}` : ''}`
                          : ''
                      }
                      placeholder="Auto-filled on member selection"
                      className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Relation / Standing</label>
                    <input
                      type="text"
                      value={guarantorRelation}
                      onChange={(e) => {
                        guarantorTouchedRef.current = true;
                        setGuarantorRelation(e.target.value);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>


              </div>

              {/* DISBURSEMENT DETAILS */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  4. DISBURSEMENT DETAILS
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Mode of Payment</label>
                    <select
                      value={modeOfPayment}
                      onChange={(e) => setModeOfPayment(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Mobile Money">Mobile Money</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Account Name</label>
                    <input
                      type="text"
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Account No.</label>
                    <input
                      type="text"
                      value={accountNo}
                      onChange={(e) => setAccountNo(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Branch / Network</label>
                    <input
                      type="text"
                      value={branchNetwork}
                      onChange={(e) => setBranchNetwork(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {loanFormError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs font-bold text-rose-600 dark:text-rose-300">
                  {loanFormError}
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLoanFormError(null);
                    onCloseLoanModal();
                  }}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  Submit Loan Application (Send to Guarantor)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issued Loan Application Number Popup Notification */}
      {showIssuedLoanModal && submittedLoanId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issued-loan-app-title"
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-emerald-500/40 space-y-5 text-center relative">
            <button
              type="button"
              onClick={() => setShowIssuedLoanModal(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            </div>

            <div className="space-y-1.5">
              <h3
                id="issued-loan-app-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                Loan Application Submitted
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save your issued Loan Application Number below to track guarantor approval, treasurer validation, and disbursement status.
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Issued Loan Application Number
              </span>
              <div className="text-2xl font-mono font-black tracking-wider text-amber-500">
                {submittedLoanId}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(submittedLoanId).catch(() => {});
                  setCopiedLoanId(true);
                  setTimeout(() => setCopiedLoanId(false), 2500);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-amber-500/20 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
              >
                {copiedLoanId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-amber-500" />}
                <span>{copiedLoanId ? 'Copied Loan No.' : 'Copy Loan Application Number'}</span>
              </button>
            </div>

            {guarantorFullName && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Next step: Routed to Guarantor <strong className="text-slate-800 dark:text-slate-200">{guarantorFullName}</strong> for sign-off.
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowIssuedLoanModal(false)}
                className="flex-1 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Dismiss
              </button>
              {onOpenTracker && (
                <button
                  type="button"
                  onClick={() => {
                    setShowIssuedLoanModal(false);
                    onOpenTracker();
                  }}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow flex items-center justify-center space-x-1.5 transition"
                >
                  <FileSearch className="w-4 h-4" />
                  <span>Track Application</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick EMI & Loan Amortization Calculator Modal */}
      {showEmiModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-emi-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn print:hidden"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 dark:border-amber-500/30 max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/80 dark:bg-slate-950/60">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center flex-shrink-0">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="quick-emi-modal-title"
                    className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
                  >
                    Quick EMI &amp; Loan Amortization Calculator
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Preview monthly principal &amp; interest amortization schedule before submitting a loan request.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEmiModal(false)}
                aria-label="Close EMI calculator modal"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
              {/* Method & Rate Presets Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setEmiMethod('reducing_emi')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      emiMethod === 'reducing_emi'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Reducing Balance EMI
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmiMethod('reducing_equal_principal')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      emiMethod === 'reducing_equal_principal'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Reducing Balance (Equal Principal)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setEmiRateMonthly(2.5)}
                    className={`px-3 py-1.5 rounded-lg font-bold border transition tabular-nums ${
                      emiProjection.safeRatePct === 2.5
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                    }`}
                  >
                    Member (2.5%/mo)
                  </button>
                </div>
              </div>

              {/* Inputs + Summary Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Sliders & Number Controls */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Loan Principal */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="emi-principal-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Loan Amount (UGX)
                      </label>
                      <FormattedNumberInput
                        id="emi-principal-input"
                        min={50000}
                        value={emiPrincipal}
                        onValueChange={(num) => setEmiPrincipal(Math.max(0, num))}
                        className="w-40 bg-white dark:bg-slate-900 border border-slate-300 dark:border-amber-500/40 rounded-lg px-3 py-1.5 text-sm font-black text-amber-600 dark:text-amber-400 text-right tabular-nums focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <input
                      type="range"
                      min={100000}
                      max={25000000}
                      step={50000}
                      value={Math.min(25000000, emiProjection.safePrincipal)}
                      onChange={(e) => setEmiPrincipal(Number(e.target.value))}
                      aria-label="EMI Principal Amount Slider"
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {[500000, 1000000, 2500000, 5000000, 10000000, 15000000].map((amt) => (
                        <button
                          key={`emi-amt-${amt}`}
                          type="button"
                          onClick={() => setEmiPrincipal(amt)}
                          className={`px-2.5 py-1 rounded-lg font-semibold border transition tabular-nums ${
                            emiProjection.safePrincipal === amt
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
                          }`}
                        >
                          {amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}k`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tenure & Interest Rate */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="emi-months-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          Tenure (Months)
                        </label>
                        <FormattedNumberInput
                          id="emi-months-input"
                          min={1}
                          max={36}
                          value={emiMonths}
                          onValueChange={(num) => setEmiMonths(Math.max(1, Math.min(36, Math.round(num) || 1)))}
                          className="w-20 bg-white dark:bg-slate-900 border border-slate-300 dark:border-amber-500/40 rounded-lg px-2.5 py-1 text-sm font-black text-amber-600 dark:text-amber-400 text-right tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={36}
                        step={1}
                        value={emiProjection.safeMonths}
                        onChange={(e) => setEmiMonths(Number(e.target.value))}
                        aria-label="EMI Tenure Months Slider"
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        {[3, 6, 12, 18, 24, 36].map((m) => (
                          <button
                            key={`emi-term-${m}`}
                            type="button"
                            onClick={() => setEmiMonths(m)}
                            className={`px-2 py-0.5 rounded-md font-semibold border transition tabular-nums ${
                              emiProjection.safeMonths === m
                                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="emi-rate-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          Rate (% / mo)
                        </label>
                        <FormattedNumberInput
                          id="emi-rate-input"
                          allowDecimals
                          min={0.25}
                          max={20}
                          value={emiRateMonthly}
                          onValueChange={(num) => setEmiRateMonthly(Math.max(0.25, Math.min(20, num || 0.25)))}
                          className="w-20 bg-white dark:bg-slate-900 border border-slate-300 dark:border-amber-500/40 rounded-lg px-2.5 py-1 text-sm font-black text-emerald-600 dark:text-emerald-400 text-right tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={12}
                        step={0.25}
                        value={Math.min(12, emiProjection.safeRatePct)}
                        onChange={(e) => setEmiRateMonthly(Number(e.target.value))}
                        aria-label="EMI Monthly Interest Rate Slider"
                        className="w-full accent-emerald-500 cursor-pointer"
                      />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Annualized nominal rate: <strong className="text-slate-700 dark:text-slate-200">{emiProjection.effectiveAnnualRatePct}% p.a.</strong>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Live EMI Breakdown KPI Card */}
                <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-5 border border-amber-500/35 flex flex-col justify-between space-y-4">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                      {emiMethod === 'reducing_emi' ? 'Fixed Monthly EMI' : 'Equal Monthly Payment'}
                    </span>
                    <p className="text-3xl font-black text-white mt-1 tabular-nums">
                      {formatUGX(emiProjection.monthlyPayment)}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      Over {emiProjection.safeMonths} monthly installments at {emiProjection.safeRatePct}%/mo
                    </p>
                  </div>

                  {/* Principal vs Interest Split Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] font-semibold tabular-nums">
                      <span className="text-emerald-400">Principal {emiProjection.principalPct}%</span>
                      <span className="text-amber-400">Interest {emiProjection.interestPct}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden flex">
                      <div
                        className="bg-emerald-500 transition-all duration-300"
                        style={{ width: `${emiProjection.principalPct}%` }}
                      />
                      <div
                        className="bg-amber-500 transition-all duration-300"
                        style={{ width: `${emiProjection.interestPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs pt-3 border-t border-slate-800 tabular-nums">
                    <div className="flex justify-between text-slate-300">
                      <span>Loan Principal:</span>
                      <span className="font-bold text-white">{formatUGX(emiProjection.safePrincipal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Total Interest Payable:</span>
                      <span className="font-bold text-amber-400">{formatUGX(emiProjection.totalInterest)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-800 text-sm font-black">
                      <span>Total Repayable:</span>
                      <span className="text-emerald-400">{formatUGX(emiProjection.totalRepayment)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Monthly Amortization Schedule Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-amber-500" />
                    <span>Month-by-Month Amortization Breakdown ({emiProjection.rows.length} Installments)</span>
                  </h4>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                    {emiMethod === 'reducing_emi' ? 'Reducing balance fixed EMI' : 'Reducing balance equal principal'}
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs tabular-nums">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2.5 px-3">Month</th>
                        <th className="py-2.5 px-3">Due Date</th>
                        <th className="py-2.5 px-3 text-right">Opening Bal</th>
                        <th className="py-2.5 px-3 text-right">Principal</th>
                        <th className="py-2.5 px-3 text-right">Interest</th>
                        <th className="py-2.5 px-3 text-right">Monthly EMI</th>
                        <th className="py-2.5 px-3 text-right">Closing Bal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-200">
                      {emiProjection.rows.map((row) => (
                        <tr key={`emi-row-${row.month}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">#{row.month}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">{row.dueDate}</td>
                          <td className="py-2 px-3 text-right">{formatUGX(row.openingBalance)}</td>
                          <td className="py-2 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatUGX(row.principalPart)}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-amber-600 dark:text-amber-400">
                            {formatUGX(row.interestPart)}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                            {formatUGX(row.payment)}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">
                            {formatUGX(row.closingBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white">
                      <tr>
                        <td className="py-2.5 px-3" colSpan={3}>Totals ({emiProjection.safeMonths} Months)</td>
                        <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400">
                          {formatUGX(emiProjection.safePrincipal)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-amber-600 dark:text-amber-400">
                          {formatUGX(emiProjection.totalInterest)}
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatUGX(emiProjection.totalRepayment)}</td>
                        <td className="py-2.5 px-3 text-right">UGX 0</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            {/* Footer CTA */}
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Estimates are illustrative. Official SACCO disbursement terms apply upon committee review.
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowEmiModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
                >
                  Close
                </button>
                {!isManagementAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountUgx(emiProjection.safePrincipal);
                      setPeriodMonths(emiProjection.safeMonths);
                      setBorrowerType('Member');
                      setShowEmiModal(false);
                      onOpenLoanModal();
                    }}
                    className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md flex items-center space-x-1.5 transition"
                  >
                    <span>Apply with These Terms</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        documentTitle={previewDoc?.title || ''}
        documentType={previewDoc?.type || ''}
        applicantName={previewDoc?.applicant || ''}
        date={previewDoc?.date || ''}
        attachment={previewDoc?.attachment}
      />

      {/* Official Repayment Receipt Print Preview Modal */}
      <OfficialPrintPreviewModal
        document={printableLoanReceipt}
        members={members}
        treasurerName={treasurerDisplayName}
        onClose={() => setPrintableLoanReceipt(null)}
      />
    </div>
  );
};
