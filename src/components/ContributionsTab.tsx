import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedNumberInput, parseFormattedNumber } from './FormattedNumberInput';
import {
  ANNUAL_RETAINER_FEE,
  AttachmentFile,
  Contribution,
  MANDATORY_INSURANCE_FEE,
  Member,
  MonthlySavingsMandate,
  REGISTRATION_FEE,
  SHARE_TIERS,
  getShareTierAmount,
  SmsDispatchLog,
  VoucherSourceCategory,
  getRoleDisplayLabel,
} from '../types';
import { canSubmitProxyContributionOrVoucher } from '../utils/memberRights';
import {
  DollarSign,
  Plus,
  Send,
  TrendingUp,
  Paperclip,
  Download,
  MessageSquare,
  CalendarCheck,
  BellRing,
  Pause,
  Play,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Edit2,
  X,
  Clock,
  CheckCircle2,
  Receipt,
  Search,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import confetti from 'canvas-confetti';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import { AnnualContributionsReportPanel } from './AnnualContributionsReportPanel';
import { downloadPaymentVoucherPdf, readFileAsAttachment } from '../utils/pdfExport';
import { evaluateMandateProgress } from '../utils/savingsMandates';
import { canUserAccessWholeSaccoReports } from '../utils/annualContributionsReport';

interface ContributionsTabProps {
  contributions: Contribution[];
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  isSystemAdmin?: boolean;
  onAddContribution: (newContrib: Contribution) => Promise<{ ok?: boolean; error?: string } | boolean | void> | void;
  onUpdateContribution?: (contribId: string, updates: Partial<Contribution>) => Promise<boolean> | void;
  onDeleteContribution?: (contribId: string) => Promise<boolean> | void;
  isPayModalOpen: boolean;
  onOpenPayModal: () => void;
  onClosePayModal: () => void;
  smsLogs?: SmsDispatchLog[];
  onResendSmsReceipt?: (contribId: string) => Promise<void> | void;
  savingsMandates?: MonthlySavingsMandate[];
  onSaveSavingsMandate?: (payload: {
    memberId: string;
    monthlyTargetAmount: number;
    startMonth: string;
    dueDayOfMonth: number;
    preferredChannel: Contribution['paymentMode'];
    autoRemind: boolean;
    notes?: string;
  }) => Promise<boolean> | void;
  onToggleSavingsMandateStatus?: (mandateId: string, status: 'Active' | 'Paused') => Promise<boolean> | void;
  onDeleteSavingsMandate?: (mandateId: string) => Promise<boolean> | void;
  onCheckSavingsMandateDefaults?: () => Promise<number | null> | void;
}

const getWeeklyExpectedPayDate = (refDateStr: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDateStr)) return refDateStr;
  const [y, m, d] = refDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun .. 5=Fri .. 6=Sat
  const offsetToFriday = day === 0 ? 5 : day === 6 ? 6 : 5 - day;
  dt.setDate(dt.getDate() + offsetToFriday);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export const ContributionsTab: React.FC<ContributionsTabProps> = ({
  contributions,
  members,
  currentMember,
  isCommittee,
  isSystemAdmin = false,
  onAddContribution,
  onUpdateContribution,
  onDeleteContribution,
  isPayModalOpen,
  onOpenPayModal,
  onClosePayModal,
  smsLogs = [],
  onResendSmsReceipt,
  savingsMandates = [],
  onSaveSavingsMandate,
  onToggleSavingsMandateStatus,
  onDeleteSavingsMandate,
  onCheckSavingsMandateDefaults,
}) => {
  const treasurerMemberName =
    members.find((m) => m.role === 'Treasurer')?.name || 'Golden Ray SACCO Holdings Ltd';

  const selectableMembers = useMemo(() => {
    const base = members.filter(
      (m) => !m.isConfidentialMasked && m.id !== 'SYSADMIN' && m.role !== 'System Admin'
    );
    if (currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin') {
      return [
        { ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, currentMember]);
  const defaultOperationalMember =
    currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin'
      ? selectableMembers[0] || currentMember
      : currentMember;

  const canSubmitOnBehalf =
    isCommittee ||
    isSystemAdmin ||
    canSubmitProxyContributionOrVoucher(currentMember.role, currentMember.effectiveRights);

  const normalizeTxRef = (val?: string | null) =>
    String(val || '').trim().toUpperCase().replace(/\s+/g, '');

  const [selectedMemberId, setSelectedMemberId] = useState(defaultOperationalMember.id);
  const [paymentMode, setPaymentMode] = useState<Contribution['paymentMode']>('MTN Mobile Money');
  const [paymentDate, setPaymentDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [expectedPayDate, setExpectedPayDate] = useState<string>(() =>
    getWeeklyExpectedPayDate(new Date().toISOString().split('T')[0])
  );
  const [expectedPayDateTouched, setExpectedPayDateTouched] = useState(false);
  const [paymentTime, setPaymentTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [paymentPurposeCategory, setPaymentPurposeCategory] = useState<VoucherSourceCategory>('Share & Insurance');
  const [retainerYear, setRetainerYear] = useState<string>(() => String(new Date().getFullYear()));
  const [paymentDescription, setPaymentDescription] = useState<string>('');
  const [isLate, setIsLate] = useState(false);
  const [amountPaidInput, setAmountPaidInput] = useState<string>(
    String(getShareTierAmount(defaultOperationalMember.tier) + MANDATORY_INSURANCE_FEE)
  );
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [depositingAccountName, setDepositingAccountName] = useState<string>(defaultOperationalMember.name);
  const [bankName, setBankName] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>(defaultOperationalMember.phone || '');
  const [receiverName, setReceiverName] = useState<string>(treasurerMemberName);
  const [transactionId, setTransactionId] = useState('');
  const duplicateTxMatch = useMemo(() => {
    const clean = normalizeTxRef(transactionId);
    if (!clean || clean === 'N/A' || clean === 'NA' || clean === 'NONE') return null;
    return (
      contributions.find((c) => normalizeTxRef(c.transactionId) === clean) || null
    );
  }, [contributions, transactionId]);
  const [proofAttachment, setProofAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [proofFileName, setProofFileName] = useState<string>('');
  const [proofPaymentDate, setProofPaymentDate] = useState<string>('');
  const [proofPaymentTime, setProofPaymentTime] = useState<string>('');
  const [proofFileTimestamp, setProofFileTimestamp] = useState<{ date: string; time: string } | null>(null);
  const [payFormError, setPayFormError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);
  const [resendingSmsId, setResendingSmsId] = useState<string | null>(null);
  const [smsToast, setSmsToast] = useState<string | null>(null);
  const [printableReceiptDoc, setPrintableReceiptDoc] = useState<OfficialPrintableDocument | null>(null);

  // Recurring Monthly Savings Mandate Modal & Action State
  const [isMandateModalOpen, setIsMandateModalOpen] = useState(false);
  const [mandateMemberId, setMandateMemberId] = useState(defaultOperationalMember.id);
  const [mandateTargetUgx, setMandateTargetUgx] = useState<number>(
    getShareTierAmount(defaultOperationalMember.tier) * 4
  );
  const [mandateStartMonth, setMandateStartMonth] = useState<string>(
    new Date().toISOString().slice(0, 7)
  );
  const [mandateDueDay, setMandateDueDay] = useState<number>(28);
  const [mandateChannel, setMandateChannel] =
    useState<Contribution['paymentMode']>('MTN Mobile Money');
  const [mandateAutoRemind, setMandateAutoRemind] = useState<boolean>(true);
  const [mandateNotes, setMandateNotes] = useState<string>('');
  const [savingMandate, setSavingMandate] = useState(false);
  const [checkingMandates, setCheckingMandates] = useState(false);
  const [mandateNotice, setMandateNotice] = useState<string | null>(null);

  React.useEffect(() => {
    if (
      (currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin') &&
      selectableMembers.length > 0
    ) {
      const firstReal =
        selectableMembers.find((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin') ||
        selectableMembers[0];
      if (!selectedMemberId) {
        setSelectedMemberId(firstReal.id);
        setDepositingAccountName(firstReal.name);
        if (firstReal.phone) setPhoneNumber(firstReal.phone);
      }
      if (!mandateMemberId) {
        setMandateMemberId(firstReal.id);
        setMandateTargetUgx(getShareTierAmount(firstReal.tier) * 4);
      }
    }
  }, [currentMember.id, currentMember.role, selectableMembers, selectedMemberId, mandateMemberId]);

  // Admin-only Edit & Delete state
  const [editingContrib, setEditingContrib] = useState<Contribution | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editExpectedPayDate, setEditExpectedPayDate] = useState('');
  const [editPaymentTime, setEditPaymentTime] = useState('');
  const [editShareAmount, setEditShareAmount] = useState<number>(0);
  const [editInsuranceAmount, setEditInsuranceAmount] = useState<number>(0);
  const [editPenaltyAmount, setEditPenaltyAmount] = useState<number>(0);
  const [editPaymentMode, setEditPaymentMode] = useState<Contribution['paymentMode']>('MTN Mobile Money');
  const [editDepositingAccountName, setEditDepositingAccountName] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editPhoneNumber, setEditPhoneNumber] = useState('');
  const [editReceiverName, setEditReceiverName] = useState('');
  const [editReceiptNumber, setEditReceiptNumber] = useState('');
  const [editTransactionId, setEditTransactionId] = useState('');
  const [editStatus, setEditStatus] = useState<Contribution['status']>('Verified');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteContribId, setConfirmDeleteContribId] = useState<string | null>(null);
  const [deletingContribId, setDeletingContribId] = useState<string | null>(null);
  const [contribSearchQuery, setContribSearchQuery] = useState('');

  const sortedContributions = useMemo(() => {
    const ordered = [...contributions].sort((a, b) => {
      const kA = `${a.date}T${a.paymentTime || '00:00'}`;
      const kB = `${b.date}T${b.paymentTime || '00:00'}`;
      return kB.localeCompare(kA);
    });
    const kw = contribSearchQuery.trim().toLowerCase();
    if (!kw) return ordered;
    return ordered.filter((c) => {
      const hay = [
        c.receiptNumber,
        c.memberName,
        c.memberId,
        c.date,
        c.paymentTime,
        c.paymentMode,
        c.bankName,
        c.transactionId,
        c.depositingAccountName,
        c.voucherCategory,
        c.paymentDescription,
        c.status,
        c.loanId,
        String(c.shareAmount ?? ''),
        String(c.insuranceAmount ?? ''),
        String(c.penaltyAmount ?? ''),
        String(c.amountPaid ?? (c.shareAmount + c.insuranceAmount + c.penaltyAmount)),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(kw);
    });
  }, [contributions, contribSearchQuery]);

  const paymentSmsLogs = smsLogs.filter((s) => s.eventType === 'Payment_Receipt');
  const evaluatedMandates = useMemo(
    () =>
      savingsMandates.map((m) => ({
        mandate: m,
        evalResult: evaluateMandateProgress(m, contributions),
      })),
    [savingsMandates, contributions]
  );
  const defaultedMandatesCount = evaluatedMandates.filter(
    (item) => item.mandate.status === 'Active' && item.evalResult.consecutiveMissedMonths >= 2
  ).length;

  const targetMember = isCommittee
    ? members.find((m) => m.id === selectedMemberId && !m.isConfidentialMasked) || currentMember
    : currentMember;

  const checkFridayAfterNoon = (dateStr: string, timeStr: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}/.test(timeStr)) return false;
    const [y, m, d] = dateStr.split('-').map(Number);
    const localDt = new Date(y, m - 1, d);
    return localDt.getDay() === 5 && timeStr.slice(0, 5) > '12:00';
  };

  const isProofAfterFridayNoon = checkFridayAfterNoon(proofPaymentDate, proofPaymentTime);
  const isPaymentAfterFridayNoon = checkFridayAfterNoon(paymentDate, paymentTime);
  const effectiveCheckDate = proofPaymentDate || paymentDate;
  const isPastExpectedPayDate =
    Boolean(expectedPayDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(expectedPayDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(effectiveCheckDate) &&
    effectiveCheckDate > expectedPayDate;
  const autoLateByTimestamp = isProofAfterFridayNoon || isPaymentAfterFridayNoon || isPastExpectedPayDate;
  const isShareWeeklyPayment = paymentPurposeCategory === 'Share & Insurance';
  const effectiveIsLate = isShareWeeklyPayment && (isLate || autoLateByTimestamp);

  const defaultShare = getShareTierAmount(targetMember.tier);
  const defaultTotalForCategory = useMemo(() => {
    switch (paymentPurposeCategory) {
      case 'Annual Retainer Fee':
        return ANNUAL_RETAINER_FEE;
      case 'Registration Fee':
        return REGISTRATION_FEE;
      case 'Loan Processing Fee':
        return 20000;
      case 'Meeting & Late Fine':
        return 500;
      case 'Other Payment':
        return 10000;
      default:
        return defaultShare + MANDATORY_INSURANCE_FEE + (effectiveIsLate ? Math.round(defaultShare * 0.1) : 0);
    }
  }, [paymentPurposeCategory, defaultShare, effectiveIsLate]);
  const defaultTotalWithCurrentPenalty = defaultTotalForCategory;

  const parsedAmountPaid = Math.max(0, Math.round(parseFormattedNumber(amountPaidInput)));
  const insuranceAmount = !isShareWeeklyPayment
    ? 0
    : parsedAmountPaid >= MANDATORY_INSURANCE_FEE
    ? MANDATORY_INSURANCE_FEE
    : parsedAmountPaid;
  const remainderAfterInsurance = Math.max(0, parsedAmountPaid - insuranceAmount);
  const shareAmount = !isShareWeeklyPayment
    ? 0
    : effectiveIsLate
    ? Math.round(remainderAfterInsurance / 1.1)
    : remainderAfterInsurance;
  const penaltyAmount =
    paymentPurposeCategory === 'Meeting & Late Fine'
      ? parsedAmountPaid
      : !isShareWeeklyPayment
      ? 0
      : effectiveIsLate
      ? Math.max(0, remainderAfterInsurance - shareAmount)
      : 0;
  const totalAmount = isShareWeeklyPayment
    ? shareAmount + insuranceAmount + penaltyAmount
    : parsedAmountPaid;

  useEffect(() => {
    if (!amountPaidTouched) {
      setAmountPaidInput(String(defaultTotalForCategory));
    }
  }, [defaultTotalForCategory, amountPaidTouched]);

  const lastTargetMemberIdRef = useRef<string | null>(targetMember.id);
  const receiverInitializedRef = useRef<boolean>(Boolean(receiverName));

  useEffect(() => {
    if (lastTargetMemberIdRef.current !== targetMember.id) {
      lastTargetMemberIdRef.current = targetMember.id;
      setDepositingAccountName(targetMember.name);
      setPhoneNumber(targetMember.phone || '');
    }
    if (!receiverInitializedRef.current && treasurerMemberName) {
      receiverInitializedRef.current = true;
      setReceiverName(treasurerMemberName);
    }
  }, [targetMember.id, targetMember.name, targetMember.phone, treasurerMemberName]);

  const isTreasurerOrAdmin = canUserAccessWholeSaccoReports(currentMember);
  const chartMember = isTreasurerOrAdmin ? targetMember : currentMember;

  const monthlyData = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; month: string; amount: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      buckets.push({ key, month: label, amount: 0 });
    }
    const indexByKey = new Map(buckets.map((b, idx) => [b.key, idx]));
    for (const c of contributions) {
      if (c.memberId !== chartMember.id || !c.date) continue;
      const monthKey = c.date.slice(0, 7);
      const idx = indexByKey.get(monthKey);
      if (idx !== undefined) {
        buckets[idx].amount += c.amountPaid ?? ((c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0));
      }
    }
    return buckets.map(({ month, amount }) => ({ month, amount }));
  }, [contributions, chartMember.id]);

  const openEditContribModal = (c: Contribution) => {
    setEditingContrib(c);
    setEditDate(c.date);
    setEditExpectedPayDate(c.expectedPayDate || getWeeklyExpectedPayDate(c.date));
    setEditPaymentTime(c.paymentTime || '10:00');
    setEditShareAmount(c.shareAmount);
    setEditInsuranceAmount(c.insuranceAmount);
    setEditPenaltyAmount(c.penaltyAmount || 0);
    setEditPaymentMode(c.paymentMode);
    setEditDepositingAccountName(c.depositingAccountName || c.memberName);
    setEditBankName(c.bankName || '');
    setEditPhoneNumber(c.phoneNumber || '');
    setEditReceiverName(c.receiverName || treasurerMemberName);
    setEditReceiptNumber(c.receiptNumber);
    setEditTransactionId(c.transactionId || '');
    setEditStatus(c.status);
  };

  const syncLateFlagFromTimestamps = (
    nextPayDate: string,
    nextPayTime: string,
    nextProofDate: string,
    nextProofTime: string,
    nextExpectedDate: string = expectedPayDate
  ) => {
    const checkDate = nextProofDate || nextPayDate;
    const isPastExpected =
      Boolean(nextExpectedDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(nextExpectedDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(checkDate) &&
      checkDate > nextExpectedDate;
    const shouldAutoCheck =
      checkFridayAfterNoon(nextProofDate, nextProofTime) ||
      checkFridayAfterNoon(nextPayDate, nextPayTime) ||
      isPastExpected;
    setIsLate(shouldAutoCheck);
  };

  const handlePaymentDateChange = (nextDate: string) => {
    setPaymentDate(nextDate);
    setPayFormError(null);
    let activeExpected = expectedPayDate;
    if (!expectedPayDateTouched && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      activeExpected = getWeeklyExpectedPayDate(nextDate);
      setExpectedPayDate(activeExpected);
    }
    syncLateFlagFromTimestamps(nextDate, paymentTime, proofPaymentDate, proofPaymentTime, activeExpected);
  };

  const handleExpectedPayDateChange = (nextExpected: string) => {
    setExpectedPayDateTouched(true);
    setExpectedPayDate(nextExpected);
    setPayFormError(null);
    syncLateFlagFromTimestamps(paymentDate, paymentTime, proofPaymentDate, proofPaymentTime, nextExpected);
  };

  const handlePaymentTimeChange = (nextTime: string) => {
    setPaymentTime(nextTime);
    setPayFormError(null);
    syncLateFlagFromTimestamps(paymentDate, nextTime, proofPaymentDate, proofPaymentTime, expectedPayDate);
  };

  const handleProofDateChange = (nextProofDate: string) => {
    setProofPaymentDate(nextProofDate);
    setPayFormError(null);
    syncLateFlagFromTimestamps(paymentDate, paymentTime, nextProofDate, proofPaymentTime, expectedPayDate);
  };

  const handleProofTimeChange = (nextProofTime: string) => {
    setProofPaymentTime(nextProofTime);
    setPayFormError(null);
    syncLateFlagFromTimestamps(paymentDate, paymentTime, proofPaymentDate, nextProofTime, expectedPayDate);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofFileName(file.name);
    setPayFormError(null);
    if (file.lastModified) {
      const modDt = new Date(file.lastModified);
      const dStr = `${modDt.getFullYear()}-${String(modDt.getMonth() + 1).padStart(2, '0')}-${String(modDt.getDate()).padStart(2, '0')}`;
      const tStr = `${String(modDt.getHours()).padStart(2, '0')}:${String(modDt.getMinutes()).padStart(2, '0')}`;
      setProofFileTimestamp({ date: dStr, time: tStr });
    } else {
      setProofFileTimestamp(null);
    }
    try {
      const att = await readFileAsAttachment(file, 'Proof of Payment');
      setProofAttachment(att);
    } catch {
      setProofAttachment({ name: file.name, mimeType: file.type || 'application/pdf', category: 'Proof of Payment' });
    }
  };

  const isProofTallied =
    Boolean(proofAttachment || proofFileName) &&
    Boolean(paymentDate) &&
    Boolean(paymentTime) &&
    proofPaymentDate === paymentDate &&
    proofPaymentTime === paymentTime;

  const [confirmLateModalOpen, setConfirmLateModalOpen] = useState(false);
  const [pendingContributionPayload, setPendingContributionPayload] = useState<Contribution | null>(null);

  const evaluateContributionPenalty = (payDate: string, payTime: string, proofDt?: string, proofTm?: string, expectedDt?: string) => {
    const checkDt = proofDt || payDate;
    const checkTm = proofTm || payTime;
    const isFridayAfterNoon = checkFridayAfterNoon(checkDt, checkTm);
    const isPastExpected = Boolean(expectedDt && checkDt > expectedDt);
    return {
      isLate: isFridayAfterNoon || isPastExpected,
      reason: isFridayAfterNoon ? 'Timestamp is After Friday 12:00 Noon' : isPastExpected ? `Payment date (${checkDt}) is past Expected Pay Date (${expectedDt})` : '',
    };
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPayFormError(null);

    if (!paymentDate || !paymentTime) {
      setPayFormError('Please specify both the payment date and time.');
      return;
    }
    if (isShareWeeklyPayment && (!expectedPayDate || !/^\d{4}-\d{2}-\d{2}$/.test(expectedPayDate))) {
      setPayFormError('Please select the Expected Weekly Pay Date for this contribution.');
      return;
    }
    if (isShareWeeklyPayment && parsedAmountPaid < MANDATORY_INSURANCE_FEE) {
      setPayFormError(
        `Please enter a valid Amount Paid of at least UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()} (Mandatory Insurance Fund).`
      );
      return;
    }
    if (!isShareWeeklyPayment && parsedAmountPaid < 500) {
      setPayFormError('Please enter a valid payment amount of at least UGX 500.');
      return;
    }
    if ((paymentPurposeCategory === 'Meeting & Late Fine' || paymentPurposeCategory === 'Other Payment') && !paymentDescription.trim()) {
      setPayFormError('Please enter a brief payment description / reason for this payment.');
      return;
    }
    if (!depositingAccountName.trim()) {
      setPayFormError('Please enter the Depositing Account Name.');
      return;
    }
    if (paymentMode === 'Bank Transfer' && !bankName.trim()) {
      setPayFormError('Please enter the Bank Name for this Bank Transfer.');
      return;
    }
    if ((paymentMode === 'MTN Mobile Money' || paymentMode === 'Airtel Money') && !phoneNumber.trim()) {
      setPayFormError('Please enter the Mobile Money Phone Number.');
      return;
    }
    if (!receiverName.trim()) {
      setPayFormError('Please enter the Receiver Name.');
      return;
    }
    if (!proofAttachment && !proofFileName) {
      setPayFormError('Please attach your Proof of Payment receipt (PDF or Image).');
      return;
    }
    if (!proofPaymentDate || !proofPaymentTime) {
      setPayFormError(
        'Please enter the payment date and time shown on your attached Proof of Payment slip to verify they tally.'
      );
      return;
    }
    if (proofPaymentDate !== paymentDate || proofPaymentTime !== paymentTime) {
      setPayFormError(
        `Date & time mismatch: Entered payment time (${paymentDate} at ${paymentTime}) does not tally with proof of payment (${proofPaymentDate} at ${proofPaymentTime}). Please ensure both match.`
      );
      return;
    }

    const trimmedTxId = transactionId.trim();
    if (!trimmedTxId) {
      setPayFormError('Please enter a valid Transaction ID / Reference Number.');
      return;
    }
    const existingDup = contributions.find(
      (c) => normalizeTxRef(c.transactionId) === normalizeTxRef(trimmedTxId)
    );
    if (existingDup) {
      setPayFormError(
        `Duplicate Transaction ID / Reference Number rejected: "${trimmedTxId}" was already submitted by ${existingDup.memberName} on ${existingDup.date}. Each contribution must have a unique reference.`
      );
      return;
    }

    const penaltyEval = evaluateContributionPenalty(paymentDate, paymentTime, proofPaymentDate, proofPaymentTime, expectedPayDate);
    const lateApplied = isShareWeeklyPayment && (penaltyEval.isLate || effectiveIsLate);
    const resolvedDescription =
      paymentPurposeCategory === 'Annual Retainer Fee'
        ? paymentDescription.trim() || `Annual Retainer Fee (FY ${retainerYear})`
        : paymentPurposeCategory === 'Registration Fee'
        ? paymentDescription.trim() || 'Membership Registration Fee'
        : paymentPurposeCategory === 'Loan Processing Fee'
        ? paymentDescription.trim() || 'Loan Application Processing Fee'
        : paymentDescription.trim() || undefined;

    const newContrib: Contribution = {
      id: `CONT-${Date.now().toString().slice(-4)}`,
      memberId: targetMember.id,
      memberName: targetMember.name,
      date: paymentDate,
      expectedPayDate: isShareWeeklyPayment ? expectedPayDate : undefined,
      paymentTime,
      shareAmount,
      insuranceAmount,
      penaltyAmount,
      amountPaid: totalAmount,
      voucherCategory: paymentPurposeCategory,
      retainerYear: paymentPurposeCategory === 'Annual Retainer Fee' ? retainerYear.trim() || String(new Date().getFullYear()) : undefined,
      paymentDescription: resolvedDescription,
      paymentMode,
      depositingAccountName: depositingAccountName.trim(),
      bankName: bankName.trim() || undefined,
      phoneNumber: phoneNumber.trim() || undefined,
      receiverName: receiverName.trim(),
      receiptNumber: `${paymentMode.slice(0, 3).toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`,
      status: lateApplied ? 'Late' : 'Verified',
      transactionId: trimmedTxId,
      proofOfPaymentUrl: proofFileName || 'Payment_Receipt_Proof.pdf',
      proofAttachment,
      proofPaymentDate,
      proofPaymentTime,
      proofTallied: true,
      submittedById: currentMember.id,
      submittedByName: currentMember.name,
      submittedByRole: getRoleDisplayLabel(currentMember.role),
    };

    if (lateApplied && !confirmLateModalOpen) {
      setPendingContributionPayload(newContrib);
      setConfirmLateModalOpen(true);
      return;
    }

    Promise.resolve(onAddContribution(newContrib)).then((res) => {
      if (res && typeof res === 'object' && res.ok === false) {
        setPayFormError(res.error || 'Could not submit contribution.');
        return;
      }
      if (res === false) {
        setPayFormError('Could not submit contribution. Please check for duplicate Transaction ID.');
        return;
      }
      setTransactionId('');
      setBankName('');
      setPaymentDescription('');
      setPaymentPurposeCategory('Share & Insurance');
      setAmountPaidTouched(false);
      setExpectedPayDateTouched(false);
      setExpectedPayDate(getWeeklyExpectedPayDate(paymentDate));
      setIsLate(false);
      setProofAttachment(undefined);
      setProofFileName('');
      setProofPaymentDate('');
      setProofPaymentTime('');
      setProofFileTimestamp(null);
      setPayFormError(null);
      onClosePayModal();

      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
      });
    });
    return;
  };

  const formatUGX = (amount: number) => 'UGX ' + amount.toLocaleString();

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <DollarSign className="w-5 h-5 mr-2 text-amber-500" />
            Contributions, Retainers &amp; Member Payments
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Record weekly share capital + UGX 5,000 insurance, annual retainer fees (UGX 50,000), registration fees (UGX 100,000), loan processing fees, or fines.
          </p>
        </div>
        <button
          onClick={onOpenPayModal}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-lg text-xs sm:text-sm shadow-sm flex items-center space-x-1.5 transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Record Payment / Contribution</span>
        </button>
      </div>

      {/* Annual Individual & Whole-SACCO (Treasurer Only) Contributions Report */}
      <AnnualContributionsReportPanel
        contributions={contributions}
        members={members}
        currentMember={currentMember}
      />

      {/* 12-Month Line Chart */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center">
          <TrendingUp className="w-5 h-5 mr-2 text-amber-500" />
          Member Monthly Contribution History (Last 12 Months) - {chartMember.name}
        </h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyData} margin={{ top: 10, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} tickFormatter={(val) => `UGX ${val / 1000}k`} />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#fff' }}
                formatter={(val: any) => [`UGX ${Number(val).toLocaleString()}`, 'Total Contributed']}
              />
              <Line type="monotone" dataKey="amount" stroke="#f59e0b" strokeWidth={3} dot={{ r: 4, fill: '#f59e0b' }} activeDot={{ r: 8 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Contributions Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden print:hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white">
              {isCommittee ? 'Recent Contributions Log (All Members)' : 'My Contributions Log'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {contribSearchQuery.trim()
                ? `Showing ${sortedContributions.length} of ${contributions.length} transactions`
                : `${contributions.length} records`}
            </p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={contribSearchQuery}
              onChange={(e) => setContribSearchQuery(e.target.value)}
              placeholder="Filter member, receipt #, ref, mode, amount..."
              aria-label="Filter financial transactions by keyword"
              className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
            {contribSearchQuery && (
              <button
                type="button"
                onClick={() => setContribSearchQuery('')}
                aria-label="Clear transaction filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Receipt #</th>
                <th className="p-4">Member</th>
                <th className="p-4">Date &amp; Time Paid</th>
                <th className="p-4">Share Capital</th>
                <th className="p-4">Insurance Fund</th>
                <th className="p-4">Penalty</th>
                <th className="p-4">Amount Paid</th>
                <th className="p-4">Mode & Deposit Info</th>
                <th className="p-4">Proof of Payment</th>
                <th className="p-4">Status</th>
                <th className="p-4">Receipt PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {sortedContributions.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-xs text-slate-400">
                    No contributions or member payments recorded yet. Use &quot;Record Payment / Contribution&quot; to log your first entry.
                  </td>
                </tr>
              ) : (
                sortedContributions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-4 font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                      <div>{c.receiptNumber}</div>
                      {c.voucherCategory && c.voucherCategory !== 'Share & Insurance' && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                          {c.voucherCategory}
                          {c.retainerYear ? ` (${c.retainerYear})` : ''}
                        </span>
                      )}
                      {c.paymentDescription && (
                        <div className="text-[10px] font-sans font-normal text-slate-400 mt-0.5 max-w-[170px] truncate" title={c.paymentDescription}>
                          {c.paymentDescription}
                        </div>
                      )}
                    </td>
                    <td className="p-4 font-semibold text-slate-900 dark:text-white">{c.memberName}</td>
                    <td className="p-4 text-xs text-slate-500">
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">{c.date}</div>
                      {c.paymentTime && (
                        <div className="text-[11px] text-slate-400 flex items-center space-x-1 mt-0.5">
                          <Clock className="w-3 h-3 text-amber-500" />
                          <span>{c.paymentTime}</span>
                        </div>
                      )}
                      {c.expectedPayDate && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                          Expected PAY: {c.expectedPayDate}
                        </div>
                      )}
                    </td>
                    <td className="p-4 font-medium text-slate-900 dark:text-white">{formatUGX(c.shareAmount)}</td>
                    <td className="p-4 text-slate-600 dark:text-slate-300">{formatUGX(c.insuranceAmount)}</td>
                    <td className="p-4 text-rose-600 font-medium">
                      {c.penaltyAmount > 0 ? formatUGX(c.penaltyAmount) : '-'}
                    </td>
                    <td className="p-4 font-bold text-emerald-600 dark:text-emerald-400">
                      {formatUGX(c.amountPaid ?? (c.shareAmount + c.insuranceAmount + c.penaltyAmount))}
                    </td>
                    <td className="p-4 text-xs text-slate-500">
                      <div>{c.paymentMode}{c.bankName ? ` • ${c.bankName}` : ''}</div>
                      <div className="font-mono text-[10px] text-amber-600">{c.transactionId || 'N/A'}</div>
                      {c.depositingAccountName && (
                        <div className="text-[10px] text-slate-400">Acct: {c.depositingAccountName}</div>
                      )}
                    </td>
                    <td className="p-4 space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            title: c.proofAttachment?.name || c.proofOfPaymentUrl || 'Payment_Receipt_Proof.pdf',
                            type: 'Proof of Payment',
                            applicant: c.memberName,
                            date: c.paymentTime ? `${c.date} at ${c.paymentTime}` : c.date,
                            attachment: c.proofAttachment || {
                              name: c.proofOfPaymentUrl || 'Payment_Receipt_Proof.pdf',
                              mimeType: 'application/pdf',
                              category: 'Proof of Payment',
                            },
                          })
                        }
                        className="inline-flex items-center space-x-1 text-xs font-semibold text-amber-600 hover:underline bg-amber-500/10 px-2.5 py-1 rounded-lg"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>{c.proofAttachment?.name || c.proofOfPaymentUrl || 'Payment_Proof.pdf'}</span>
                      </button>
                      {c.proofTallied && (
                        <div className="text-[10px] font-bold text-emerald-500 flex items-center space-x-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Tallied ({c.proofPaymentDate || c.date}{c.proofPaymentTime ? ` ${c.proofPaymentTime}` : ''})</span>
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        c.status === 'Verified' ? 'bg-emerald-500/10 text-emerald-600' :
                        c.status === 'Late' ? 'bg-amber-500/10 text-amber-600' : 'bg-slate-500/10 text-slate-500'
                      }`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPrintableReceiptDoc({ type: 'receipt', receipt: c })}
                          className="inline-flex items-center space-x-1 bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-400 hover:text-slate-950 font-semibold px-2.5 py-1 rounded-lg text-xs transition whitespace-nowrap shrink-0"
                          title="Preview & Print Official SACCO Receipt or Voucher"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Receipt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadPaymentVoucherPdf(c, { members, treasurerName: treasurerMemberName })}
                          className="inline-flex items-center space-x-1 bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-2.5 py-1 rounded-lg text-xs shadow whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        {onResendSmsReceipt && (
                          <button
                            type="button"
                            disabled={resendingSmsId === c.id}
                            onClick={async () => {
                              setResendingSmsId(c.id);
                              try {
                                await onResendSmsReceipt(c.id);
                                setSmsToast(`Instant SMS receipt sent for ${c.receiptNumber} (${c.memberName}).`);
                                setTimeout(() => setSmsToast(null), 4000);
                              } finally {
                                setResendingSmsId(null);
                              }
                            }}
                            className="inline-flex items-center space-x-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 font-semibold px-2.5 py-1 rounded-lg text-xs transition disabled:opacity-50"
                            title="Send instant SMS payment receipt to member's phone"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{resendingSmsId === c.id ? 'Sending...' : 'SMS Receipt'}</span>
                          </button>
                        )}
                        {isSystemAdmin && onUpdateContribution && (
                          <button
                            type="button"
                            onClick={() => openEditContribModal(c)}
                            className="inline-flex items-center space-x-1 bg-amber-500/15 hover:bg-amber-500 text-amber-500 hover:text-slate-950 font-semibold px-2.5 py-1 rounded-lg text-xs transition"
                            title="Admin: Edit contribution/share entry"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isSystemAdmin && onDeleteContribution && (
                          confirmDeleteContribId === c.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingContribId === c.id}
                                onClick={async () => {
                                  setDeletingContribId(c.id);
                                  try {
                                    await onDeleteContribution(c.id);
                                  } finally {
                                    setDeletingContribId(null);
                                    setConfirmDeleteContribId(null);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold disabled:opacity-50"
                              >
                                {deletingContribId === c.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteContribId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-semibold"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteContribId(c.id)}
                              className="inline-flex items-center space-x-1 bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-semibold px-2.5 py-1 rounded-lg text-xs transition"
                              title="Admin: Delete contribution/share entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Instant SMS Payment Receipts Service Log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center space-x-2">
              <MessageSquare className="w-4 h-4 text-emerald-500" />
              <span>Automated SMS Instant Payment Receipts</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every verified contribution automatically triggers an instant SMS confirmation receipt to the member&apos;s phone alongside their in-app alert.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-400">
            {paymentSmsLogs.length} Receipt SMS Sent
          </span>
        </div>

        {smsToast && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold px-4 py-2.5 rounded-xl">
            {smsToast}
          </div>
        )}

        {paymentSmsLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic py-3">
            No SMS payment receipts logged yet. Submit a weekly contribution or click &quot;SMS Receipt&quot; on any contribution above to dispatch an instant receipt.
          </p>
        ) : (
          <div className="space-y-2.5">
            {paymentSmsLogs.slice(0, 8).map((sms) => (
              <div
                key={sms.id}
                className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {sms.recipientName} <span className="font-mono text-slate-400 font-normal">· {sms.recipientPhone}</span>
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400 font-semibold">
                    {sms.status} · Ref {sms.referenceId}
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{sms.message}</p>
                <p className="text-[10px] text-slate-400 font-mono">
                  {new Date(sms.sentAt).toLocaleString()} · {sms.deliveryChannel}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recurring Monthly Savings Mandates & 2-Month Default Monitor */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-amber-500/25 p-6 space-y-5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center flex-shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Recurring Monthly Savings Mandates &amp; Commitment Monitor
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure monthly recurring savings targets per member. Automatically sends an in-app &amp; SMS alert whenever a member misses their commitment for 2 consecutive months.
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-medium">
                <span>
                  Active Mandates: <strong className="text-slate-900 dark:text-white">{savingsMandates.filter((m) => m.status === 'Active').length}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  2-Month Default Alerts:{' '}
                  <strong className={defaultedMandatesCount > 0 ? 'text-rose-500' : 'text-emerald-500'}>
                    {defaultedMandatesCount} Member{defaultedMandatesCount === 1 ? '' : 's'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCommittee && onCheckSavingsMandateDefaults && (
              <button
                type="button"
                disabled={checkingMandates}
                onClick={async () => {
                  setCheckingMandates(true);
                  try {
                    const count = await onCheckSavingsMandateDefaults();
                    if (count && count > 0) {
                      setMandateNotice(
                        `Compliance check completed: sent ${count} new 2-consecutive-month default notification(s).`
                      );
                    } else {
                      setMandateNotice(
                        'Compliance check completed. All 2-consecutive-month defaults already have alerts dispatched.'
                      );
                    }
                    setTimeout(() => setMandateNotice(null), 5000);
                  } finally {
                    setCheckingMandates(false);
                  }
                }}
                className="inline-flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-amber-300 font-bold px-3.5 py-2.5 rounded-xl text-xs shadow transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingMandates ? 'animate-spin' : ''}`} />
                <span>{checkingMandates ? 'Checking...' : 'Run 2-Month Default Check'}</span>
              </button>
            )}
            {onSaveSavingsMandate && (
              <button
                type="button"
                onClick={() => {
                  const ownMandate = savingsMandates.find((m) => m.memberId === currentMember.id);
                  setMandateMemberId(ownMandate?.memberId || currentMember.id);
                  setMandateTargetUgx(
                    ownMandate?.monthlyTargetAmount || getShareTierAmount(currentMember.tier) * 4
                  );
                  setMandateStartMonth(
                    ownMandate?.startMonth || new Date().toISOString().slice(0, 7)
                  );
                  setMandateDueDay(ownMandate?.dueDayOfMonth || 28);
                  setMandateChannel(ownMandate?.preferredChannel || 'MTN Mobile Money');
                  setMandateAutoRemind(ownMandate?.autoRemind ?? true);
                  setMandateNotes(ownMandate?.notes || '');
                  setIsMandateModalOpen(true);
                }}
                className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs shadow transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Set Up Monthly Mandate</span>
              </button>
            )}
          </div>
        </div>

        {mandateNotice && (
          <div className="bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs font-semibold px-4 py-2.5 rounded-xl">
            {mandateNotice}
          </div>
        )}

        {evaluatedMandates.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 italic py-2">
            No recurring monthly savings mandates configured yet. Click &quot;Set Up Monthly Mandate&quot; to commit a monthly savings goal.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {evaluatedMandates.map(({ mandate, evalResult }) => {
              const isTwoMonthDefault =
                mandate.status === 'Active' && evalResult.consecutiveMissedMonths >= 2;
              return (
                <div
                  key={mandate.id}
                  className={`rounded-xl p-4 border space-y-3 transition ${
                    isTwoMonthDefault
                      ? 'bg-rose-500/5 border-rose-500/35'
                      : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                        {mandate.memberName}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Target: <strong className="text-amber-500">{formatUGX(mandate.monthlyTargetAmount)}/mo</strong>
                        <span aria-hidden="true"> · </span>
                        Due Day {mandate.dueDayOfMonth}
                        <span aria-hidden="true"> · </span>
                        {mandate.preferredChannel}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        mandate.status === 'Paused'
                          ? 'text-slate-400'
                          : isTwoMonthDefault
                            ? 'text-rose-500'
                            : 'text-emerald-500'
                      }`}
                    >
                      {mandate.status === 'Paused'
                        ? 'Paused'
                        : isTwoMonthDefault
                          ? `${evalResult.consecutiveMissedMonths} Months Missed`
                          : 'On Track'}
                    </span>
                  </div>

                  {/* Current Month Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>This Month Savings Progress</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {formatUGX(evalResult.currentMonthContributed)} / {formatUGX(mandate.monthlyTargetAmount)} ({evalResult.currentMonthProgressPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          evalResult.currentMonthProgressPct >= 100
                            ? 'bg-emerald-500'
                            : isTwoMonthDefault
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${evalResult.currentMonthProgressPct}%` }}
                      />
                    </div>
                  </div>

                  {isTwoMonthDefault && (
                    <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5 text-[11px] text-rose-500 flex items-start space-x-2">
                      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <div>
                        <strong>2+ Consecutive Months Missed ({evalResult.missedMonthKeys.slice(-2).join(' · ')}):</strong>{' '}
                        Automated default notification dispatched{' '}
                        {mandate.twoMonthAlertSentAt
                          ? `on ${new Date(mandate.twoMonthAlertSentAt).toLocaleDateString()}`
                          : 'automatically'}
                        .
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400 border-t border-slate-200/70 dark:border-slate-700/70">
                    <span>
                      Start: {mandate.startMonth}
                      {mandate.autoRemind && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <BellRing className="w-3 h-3 inline text-amber-500 mr-0.5" />
                          Auto-Alert Active
                        </>
                      )}
                    </span>
                    <div className="flex items-center space-x-2">
                      {onSaveSavingsMandate && (
                        <button
                          type="button"
                          onClick={() => {
                            setMandateMemberId(mandate.memberId);
                            setMandateTargetUgx(mandate.monthlyTargetAmount);
                            setMandateStartMonth(mandate.startMonth);
                            setMandateDueDay(mandate.dueDayOfMonth);
                            setMandateChannel(mandate.preferredChannel);
                            setMandateAutoRemind(mandate.autoRemind);
                            setMandateNotes(mandate.notes || '');
                            setIsMandateModalOpen(true);
                          }}
                          className="text-amber-500 hover:underline font-semibold"
                        >
                          Edit
                        </button>
                      )}
                      {onToggleSavingsMandateStatus && (
                        <button
                          type="button"
                          onClick={() =>
                            onToggleSavingsMandateStatus(
                              mandate.id,
                              mandate.status === 'Active' ? 'Paused' : 'Active'
                            )
                          }
                          className="inline-flex items-center space-x-0.5 text-slate-500 hover:text-white font-semibold"
                        >
                          {mandate.status === 'Active' ? (
                            <>
                              <Pause className="w-3 h-3" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              <span>Resume</span>
                            </>
                          )}
                        </button>
                      )}
                      {isSystemAdmin && onDeleteSavingsMandate && (
                        <button
                          type="button"
                          onClick={() => onDeleteSavingsMandate(mandate.id)}
                          className="inline-flex items-center space-x-0.5 text-rose-500 hover:text-rose-400 font-semibold"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recurring Monthly Savings Mandate Modal */}
      {isMandateModalOpen && onSaveSavingsMandate && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Configure Monthly Savings Mandate
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Missing two consecutive monthly targets triggers an automated notification to the member and SACCO Leadership Committee.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingMandate(true);
                try {
                  const ok = await onSaveSavingsMandate({
                    memberId: isCommittee ? mandateMemberId : currentMember.id,
                    monthlyTargetAmount: mandateTargetUgx,
                    startMonth: mandateStartMonth,
                    dueDayOfMonth: mandateDueDay,
                    preferredChannel: mandateChannel,
                    autoRemind: mandateAutoRemind,
                    notes: mandateNotes.trim() || undefined,
                  });
                  if (ok !== false) {
                    setIsMandateModalOpen(false);
                    setMandateNotice('Recurring monthly savings mandate saved and evaluated.');
                    setTimeout(() => setMandateNotice(null), 4000);
                  }
                } finally {
                  setSavingMandate(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Member Account
                </label>
                {isCommittee ? (
                  <select
                    value={mandateMemberId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setMandateMemberId(nextId);
                      const matched = members.find((m) => m.id === nextId);
                      if (matched) {
                        setMandateTargetUgx(getShareTierAmount(matched.tier) * 4);
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  >
                    {selectableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.tier} Tier)
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    readOnly
                    value={`${currentMember.name} (${currentMember.tier} Tier)`}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
                  />
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Monthly Savings Target (UGX) *
                </label>
                <FormattedNumberInput
                  required
                  min={10000}
                  value={mandateTargetUgx}
                  onValueChange={(num) => setMandateTargetUgx(Math.max(10000, num || 40000))}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[40000, 80000, 120000, 160000, 200000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMandateTargetUgx(preset)}
                      className={`px-2 py-1 rounded-lg font-semibold border transition ${
                        mandateTargetUgx === preset
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {preset / 1000}k/mo
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Effective Start Month
                  </label>
                  <input
                    type="month"
                    required
                    value={mandateStartMonth}
                    onChange={(e) => setMandateStartMonth(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Due Day (1–28)
                  </label>
                  <FormattedNumberInput
                    min={1}
                    max={28}
                    required
                    value={mandateDueDay}
                    onValueChange={(num) => setMandateDueDay(Math.max(1, Math.min(28, Math.round(num) || 28)))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Payment Channel
                </label>
                <select
                  value={mandateChannel}
                  onChange={(e) => setMandateChannel(e.target.value as Contribution['paymentMode'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>

              <label className="flex items-center space-x-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={mandateAutoRemind}
                  onChange={(e) => setMandateAutoRemind(e.target.checked)}
                  className="rounded text-amber-500"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Enable automated alert after 2 consecutive missed months
                </span>
              </label>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Goal Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={mandateNotes}
                  onChange={(e) => setMandateNotes(e.target.value)}
                  placeholder="e.g. Monthly business reserve allocation"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsMandateModalOpen(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMandate}
                  className="px-5 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
                >
                  {savingMandate ? 'Saving...' : 'Save Monthly Mandate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contribution Modal */}
      {isPayModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">Record Payment / Contribution</h3>
            <p className="text-xs text-slate-500 mb-4">
              Record weekly share &amp; insurance deposits, annual retainer fees, registration fees, loan processing fees, or fines.
            </p>

            <form onSubmit={handlePaySubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Purpose / Fee Type *
                </label>
                <select
                  value={paymentPurposeCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as VoucherSourceCategory;
                    setPaymentPurposeCategory(nextCat);
                    setAmountPaidTouched(false);
                    setPayFormError(null);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white"
                >
                  <option value="Share & Insurance">Weekly Share Capital &amp; Insurance Fund (UGX 5,000 Ins.)</option>
                  <option value="Annual Retainer Fee">Annual Retainer Fee (UGX {ANNUAL_RETAINER_FEE.toLocaleString()} / FY)</option>
                  <option value="Registration Fee">Membership Registration Fee (UGX {REGISTRATION_FEE.toLocaleString()})</option>
                  <option value="Loan Processing Fee">Loan Application Processing Fee (UGX 20,000)</option>
                  <option value="Meeting & Late Fine">Meeting Absence / Late Compliance Fine</option>
                  <option value="Other Payment">Other SACCO Payment / Fee</option>
                </select>
                <p className="mt-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                  {isShareWeeklyPayment
                    ? 'Pool Routing: Weekly share capital credits your Individual Wallet; UGX 5,000 weekly insurance credits the Specific Insurance Pool; any late penalty credits the SACCO Pool.'
                    : 'Pool Routing: Registration fees, fines, annual retainers, and processing fees are credited strictly to the SACCO Pool (excluded from member individual savings).'}
                </p>
              </div>

              {paymentPurposeCategory === 'Annual Retainer Fee' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    SACCO Financial Year *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={9}
                    value={retainerYear}
                    onChange={(e) => setRetainerYear(e.target.value)}
                    placeholder="e.g. 2026"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {!isShareWeeklyPayment && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Payment Description / Reference Note{' '}
                    {paymentPurposeCategory === 'Meeting & Late Fine' || paymentPurposeCategory === 'Other Payment'
                      ? '*'
                      : '(Optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    required={paymentPurposeCategory === 'Meeting & Late Fine' || paymentPurposeCategory === 'Other Payment'}
                    value={paymentDescription}
                    onChange={(e) => setPaymentDescription(e.target.value)}
                    placeholder={
                      paymentPurposeCategory === 'Annual Retainer Fee'
                        ? `Annual Retainer Fee for FY ${retainerYear}`
                        : paymentPurposeCategory === 'Registration Fee'
                        ? 'New member registration fee settlement'
                        : paymentPurposeCategory === 'Loan Processing Fee'
                        ? 'Non-refundable loan appraisal & processing fee'
                        : 'Specify fine or custom payment reason...'
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Member</label>
                  {canSubmitOnBehalf && selectedMemberId !== currentMember.id && (
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      Proxy Filing ({getRoleDisplayLabel(currentMember.role)})
                    </span>
                  )}
                </div>
                {canSubmitOnBehalf ? (
                  <>
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                    >
                      {selectableMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.tier} Tier)
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Authorized officers ({getRoleDisplayLabel(currentMember.role)}) can submit contributions &amp; export/print vouchers on behalf of members without app access.
                    </p>
                  </>
                ) : (
                  <input
                    type="text"
                    readOnly
                    value={`${currentMember.name} (${currentMember.tier} Tier)`}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Date of Payment *</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => handlePaymentDateChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Time of Payment *</label>
                  <input
                    type="time"
                    required
                    value={paymentTime}
                    onChange={(e) => handlePaymentTimeChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {isShareWeeklyPayment && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Expected Weekly Pay Date *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setExpectedPayDateTouched(false);
                        const friday = getWeeklyExpectedPayDate(paymentDate);
                        setExpectedPayDate(friday);
                        setPayFormError(null);
                        syncLateFlagFromTimestamps(paymentDate, paymentTime, proofPaymentDate, proofPaymentTime, friday);
                      }}
                      className="text-[10px] font-bold text-amber-500 hover:underline"
                    >
                      Use Week&apos;s Friday ({getWeeklyExpectedPayDate(paymentDate)})
                    </button>
                  </div>
                  <input
                    type="date"
                    required
                    value={expectedPayDate}
                    onChange={(e) => handleExpectedPayDateChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Weekly due date (Friday 12:00 Noon). Payments made after this Expected Pay Date incur the 10% late penalty.
                  </p>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Amount Paid (UGX) *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAmountPaidTouched(false);
                      setAmountPaidInput(String(defaultTotalWithCurrentPenalty));
                      setPayFormError(null);
                    }}
                    className="text-[10px] font-bold text-amber-500 hover:underline"
                  >
                    Use Default ({formatUGX(defaultTotalWithCurrentPenalty)})
                  </button>
                </div>
                <FormattedNumberInput
                  min={isShareWeeklyPayment ? MANDATORY_INSURANCE_FEE : 500}
                  required
                  value={amountPaidInput}
                  onValueChange={(_, clean) => {
                    setAmountPaidTouched(true);
                    setAmountPaidInput(clean);
                    setPayFormError(null);
                  }}
                  placeholder={`e.g. ${defaultTotalWithCurrentPenalty.toLocaleString()}`}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  {isShareWeeklyPayment
                    ? `Enter the total UGX paid (includes UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()} Mandatory Insurance + Share Capital${effectiveIsLate ? ' + 10% Late Penalty' : ''}).`
                    : `Recording ${paymentPurposeCategory}${paymentPurposeCategory === 'Annual Retainer Fee' ? ` (FY ${retainerYear})` : ''} — does not alter share capital or insurance balances.`}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Payment Channel</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as Contribution['paymentMode'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money (+256...)</option>
                  <option value="Airtel Money">Airtel Money (+256...)</option>
                  <option value="Bank Transfer">Bank Transfer (Golden Ray SACCO Account)</option>
                  <option value="Cash">Cash (Paid to Treasurer)</option>
                </select>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2.5">
                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Payment Voucher Deposit &amp; Receiver Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Depositing Account Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={depositingAccountName}
                      onChange={(e) => setDepositingAccountName(e.target.value)}
                      placeholder="Account holder name"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Receiver Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={receiverName}
                      onChange={(e) => setReceiverName(e.target.value)}
                      placeholder="SACCO Receiver / Treasurer"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Bank Name {paymentMode === 'Bank Transfer' ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="text"
                      required={paymentMode === 'Bank Transfer'}
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder={
                        paymentMode === 'Bank Transfer'
                          ? 'e.g. Stanbic Bank Uganda'
                          : paymentMode === 'Cash'
                          ? 'e.g. Cash Desk / Bank'
                          : 'e.g. MTN MoMo / Airtel / Bank'
                      }
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Phone Number {paymentMode === 'MTN Mobile Money' || paymentMode === 'Airtel Money' ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="tel"
                      required={paymentMode === 'MTN Mobile Money' || paymentMode === 'Airtel Money'}
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+256 7XX XXXXXX"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Transaction ID / Reference Number *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. MM260612.8421.A0921"
                  value={transactionId}
                  onChange={(e) => {
                    setTransactionId(e.target.value);
                    if (payFormError) setPayFormError(null);
                  }}
                  className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border rounded-xl text-sm font-mono text-slate-900 dark:text-white ${
                    duplicateTxMatch
                      ? 'border-rose-500 ring-1 ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
                {duplicateTxMatch && (
                  <p className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Duplicate rejected: &ldquo;{duplicateTxMatch.transactionId}&rdquo; was already submitted ({duplicateTxMatch.memberName}, {duplicateTxMatch.date}).
                    </span>
                  </p>
                )}
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Attach Proof of Payment (PDF / Image) *</label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    required
                    onChange={handleFileChange}
                    className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-500/10 file:text-amber-600 hover:file:bg-amber-500/20"
                  />
                  {proofFileName && (
                    <div className="text-[11px] text-slate-400 mt-1 space-y-0.5">
                      <p>
                        Attached file: <span className="font-semibold text-amber-600">{proofFileName}</span>
                      </p>
                      {proofFileTimestamp && (
                        <p className="text-[10px] text-slate-400">
                          File timestamp detected: {proofFileTimestamp.date} at {proofFileTimestamp.time}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Confirm Date &amp; Time on Proof Slip *
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setProofPaymentDate(paymentDate);
                        setProofPaymentTime(paymentTime);
                        setPayFormError(null);
                        syncLateFlagFromTimestamps(paymentDate, paymentTime, paymentDate, paymentTime);
                      }}
                      className="text-[10px] font-bold text-amber-500 hover:underline"
                    >
                      Match Entered Date/Time
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      aria-label="Proof receipt date"
                      value={proofPaymentDate}
                      onChange={(e) => handleProofDateChange(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                    <input
                      type="time"
                      required
                      aria-label="Proof receipt time"
                      value={proofPaymentTime}
                      onChange={(e) => handleProofTimeChange(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  {isShareWeeklyPayment && (isProofAfterFridayNoon || isPastExpectedPayDate) && (
                    <div className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg flex items-center space-x-1.5 bg-rose-500/10 text-rose-500 border border-rose-500/30">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>
                        {isProofAfterFridayNoon
                          ? 'Proof slip timestamp is After Friday 12:00 Noon — 10% late penalty automatically checked.'
                          : `Payment date (${effectiveCheckDate}) is past Expected Weekly Pay Date (${expectedPayDate}) — 10% late penalty automatically checked.`}
                      </span>
                    </div>
                  )}
                  <div
                    className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg flex items-center space-x-1.5 ${
                      isProofTallied
                        ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                        : 'bg-amber-500/10 text-amber-500 border border-amber-500/30'
                    }`}
                  >
                    {isProofTallied ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>Tallied with Proof ({paymentDate} at {paymentTime})</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>Date &amp; time must tally with attached proof of payment</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {payFormError && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold px-3 py-2.5 rounded-xl flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{payFormError}</span>
                </div>
              )}

              <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl space-y-2 text-xs">
                {isShareWeeklyPayment ? (
                  <>
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Share Capital Allocation ({targetMember.tier}):</span>
                      <span className="font-bold">{formatUGX(shareAmount)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Mandatory Insurance Fund:</span>
                      <span className="font-bold">{formatUGX(insuranceAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={effectiveIsLate}
                          disabled={autoLateByTimestamp}
                          onChange={(e) => setIsLate(e.target.checked)}
                          className="rounded text-amber-500 focus:ring-amber-500"
                        />
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          After Friday 12:00 Noon (10% Late Penalty)
                          {autoLateByTimestamp ? ' (Auto)' : ''}
                        </span>
                      </label>
                      <span className="font-bold text-rose-600">{formatUGX(penaltyAmount)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>
                      {paymentPurposeCategory}
                      {paymentPurposeCategory === 'Annual Retainer Fee' ? ` (FY ${retainerYear})` : ''}:
                    </span>
                    <span className="font-bold">{formatUGX(totalAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-extrabold text-slate-900 dark:text-white">
                  <span>Amount Paid Total:</span>
                  <span className="text-amber-600">{formatUGX(totalAmount)}</span>
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={onClosePayModal}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md flex items-center space-x-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span>Submit Payment &amp; Receipt</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Edit Contribution Modal */}
      {isSystemAdmin && editingContrib && onUpdateContribution && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Contribution / Share Entry
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  System Admin correction for {editingContrib.memberName} ({editingContrib.receiptNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingContrib(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingEdit(true);
                try {
                  const nextShare = Math.max(0, editShareAmount);
                  const nextIns = Math.max(0, editInsuranceAmount);
                  const nextPen = Math.max(0, editPenaltyAmount);
                  const ok = await onUpdateContribution(editingContrib.id, {
                    date: editDate,
                    expectedPayDate: editExpectedPayDate || undefined,
                    paymentTime: editPaymentTime || undefined,
                    shareAmount: nextShare,
                    insuranceAmount: nextIns,
                    penaltyAmount: nextPen,
                    amountPaid: nextShare + nextIns + nextPen,
                    paymentMode: editPaymentMode,
                    depositingAccountName: editDepositingAccountName.trim() || undefined,
                    bankName: editBankName.trim() || undefined,
                    phoneNumber: editPhoneNumber.trim() || undefined,
                    receiverName: editReceiverName.trim() || undefined,
                    receiptNumber: editReceiptNumber.trim() || editingContrib.receiptNumber,
                    transactionId: editTransactionId.trim() || undefined,
                    status: editStatus,
                  });
                  if (ok !== false) {
                    setEditingContrib(null);
                  }
                } finally {
                  setSavingEdit(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date Paid *</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Expected Weekly Pay Date</label>
                  <input
                    type="date"
                    value={editExpectedPayDate}
                    onChange={(e) => setEditExpectedPayDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Time</label>
                  <input
                    type="time"
                    value={editPaymentTime}
                    onChange={(e) => setEditPaymentTime(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Status *</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as Contribution['status'])}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Late">Late</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Share Capital (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editShareAmount}
                    onValueChange={(num) => setEditShareAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Insurance (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editInsuranceAmount}
                    onValueChange={(num) => setEditInsuranceAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Penalty (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editPenaltyAmount}
                    onValueChange={(num) => setEditPenaltyAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Mode *</label>
                <select
                  value={editPaymentMode}
                  onChange={(e) => setEditPaymentMode(e.target.value as Contribution['paymentMode'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Depositing Acct Name</label>
                  <input
                    type="text"
                    value={editDepositingAccountName}
                    onChange={(e) => setEditDepositingAccountName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Receiver Name</label>
                  <input
                    type="text"
                    value={editReceiverName}
                    onChange={(e) => setEditReceiverName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={editBankName}
                    onChange={(e) => setEditBankName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={editPhoneNumber}
                    onChange={(e) => setEditPhoneNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Receipt #</label>
                  <input
                    type="text"
                    required
                    value={editReceiptNumber}
                    onChange={(e) => setEditReceiptNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Transaction ID</label>
                  <input
                    type="text"
                    value={editTransactionId}
                    onChange={(e) => setEditTransactionId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingContrib(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Late Submission Penalty Confirmation Modal */}
      {confirmLateModalOpen && pendingContributionPayload && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-500/30 space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Late Contribution Penalty Flagged</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  This contribution is submitted after Friday 12:00 Noon (or past Expected Pay Date). A 10% late penalty of <strong className="text-rose-600">UGX {pendingContributionPayload.penaltyAmount.toLocaleString()}</strong> has been calculated. Do you confirm this adjustment and submit?
                </p>
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setConfirmLateModalOpen(false);
                  setPendingContributionPayload(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel &amp; Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = pendingContributionPayload;
                  setConfirmLateModalOpen(false);
                  setPendingContributionPayload(null);
                  if (payload) {
                    Promise.resolve(onAddContribution(payload)).then((res) => {
                      if (res && typeof res === 'object' && res.ok === false) {
                        setPayFormError(res.error || 'Could not submit contribution.');
                        return;
                      }
                      if (res === false) {
                        setPayFormError('Could not submit contribution. Please check for duplicate Transaction ID.');
                        return;
                      }
                      setTransactionId('');
                      setBankName('');
                      setAmountPaidTouched(false);
                      setExpectedPayDateTouched(false);
                      setExpectedPayDate(getWeeklyExpectedPayDate(paymentDate));
                      setIsLate(false);
                      setProofAttachment(undefined);
                      setProofFileName('');
                      setProofPaymentDate('');
                      setProofPaymentTime('');
                      setProofFileTimestamp(null);
                      setPayFormError(null);
                      onClosePayModal();
                      confetti({
                        particleCount: 80,
                        spread: 70,
                        origin: { y: 0.6 },
                        colors: ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
                      });
                    });
                  }
                }}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow"
              >
                Confirm &amp; Submit Late Contribution
              </button>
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

      {/* Official Receipt & Voucher Print Preview Modal */}
      <OfficialPrintPreviewModal
        document={printableReceiptDoc}
        members={members}
        treasurerName={treasurerMemberName}
        onClose={() => setPrintableReceiptDoc(null)}
      />
    </div>
  );
};
