import React, { useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  AccountModeContext,
  AttachmentFile,
  WelfareClaim,
  WelfareExpenditure,
  WelfareExpenditureCategory,
  Member,
  PortalAccountMode,
  WelfareWorkflowStage,
} from '../types';
import {
  HeartHandshake,
  Plus,
  CheckCircle2,
  Paperclip,
  ArrowRight,
  Download,
  Edit2,
  Trash2,
  X,
  CornerUpLeft,
  XCircle,
  ShieldCheck,
  Ban,
  UserCheck,
  Eye,
  Receipt,
  Coffee,
  Coins,
  FileText,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { WelfareClaimPreviewModal } from './WelfareClaimPreviewModal';
import { downloadWelfareClaimPdf, readFileAsAttachment } from '../utils/pdfExport';
import {
  buildWelfarePipelineSteps,
  getCommitteeRoutingFlags,
  getInitialWelfareWorkflowState,
  getNextWelfareStageAfterCoordinator,
  getNextWelfareStageAfterTreasurer,
  resolveWelfareApplicantRole,
} from '../utils/approvalRouting';
import {
  filterNonClaimWelfareExpenditures,
  findDuplicateWelfareClaimForExpenditure,
} from '../utils/welfareGuards';

interface WelfareTabProps {
  welfareClaims: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  onAddWelfareClaim: (newClaim: WelfareClaim) => void;
  onUpdateWelfareClaim?: (updatedClaim: WelfareClaim) => Promise<boolean> | void;
  onDecisionWelfareClaim?: (claimId: string, action: 'Send_Back' | 'Void' | 'Waive' | 'Decline', comment: string) => Promise<boolean> | void;
  onDeleteWelfareClaim?: (claimId: string) => void;
  onUpdateWelfareStage: (
    claimId: string,
    stage: WelfareWorkflowStage,
    approvals: {
      coordinator?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
    }
  ) => Promise<boolean> | void;
  onAddWelfareExpenditure?: (exp: {
    title: string;
    category: WelfareExpenditureCategory;
    amount: number;
    date: string;
    receiptAttachment?: AttachmentFile;
    notes?: string;
    offsetFromYearEndPool?: boolean;
  }) => Promise<boolean> | void;
  onDeleteWelfareExpenditure?: (id: string) => Promise<boolean> | void;
  isWelfareModalOpen: boolean;
  onOpenWelfareModal: () => void;
  onCloseWelfareModal: () => void;
  accountMode?: PortalAccountMode;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void | Promise<void>;
}

export const WelfareTab: React.FC<WelfareTabProps> = ({
  welfareClaims,
  welfareExpenditures = [],
  members,
  currentMember,
  isCommittee,
  onAddWelfareClaim,
  onUpdateWelfareClaim,
  onDecisionWelfareClaim,
  onDeleteWelfareClaim,
  onUpdateWelfareStage,
  onAddWelfareExpenditure,
  onDeleteWelfareExpenditure,
  isWelfareModalOpen,
  onOpenWelfareModal,
  onCloseWelfareModal,
  accountMode = 'management',
  accountModeContext = null,
  onSwitchAccountMode,
}) => {
  const isMemberMode = accountMode === 'member';
  const isSystemAdminUser =
    currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN';
  const isManagementAccount = Boolean(
    !isSystemAdminUser && isCommittee && !isMemberMode
  );
  const eligibleBeneficiaries = members.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'
  );
  const otherMembers = eligibleBeneficiaries.filter((m) => m.id !== currentMember.id);
  const defaultMemberId =
    currentMember.id === 'SYSADMIN'
      ? eligibleBeneficiaries[0]?.id || currentMember.id
      : currentMember.id;
  const [selectedMemberId, setSelectedMemberId] = useState(defaultMemberId);
  const [proxyMode, setProxyMode] = useState<boolean>(currentMember.id === 'SYSADMIN');
  const [eventType, setEventType] = useState<WelfareClaim['eventType']>('Sickness');
  const [occurrenceDate, setOccurrenceDate] = useState(new Date().toISOString().split('T')[0]);
  const [preferredMode, setPreferredMode] = useState('MTN Mobile Money');
  const [proofDetails, setProofDetails] = useState('');
  const [amountRequested, setAmountRequested] = useState<number>(200000);
  const [proofFile, setProofFile] = useState<string>('Medical_Letter_Or_Permit.pdf');
  const [proofAttachment, setProofAttachment] = useState<AttachmentFile | undefined>(undefined);

  // Mandatory Beneficiary Receipt Proof State (Required before claim submission)
  const [beneficiaryReceiptProof, setBeneficiaryReceiptProof] = useState<AttachmentFile | undefined>(undefined);
  const [beneficiaryReceiptFile, setBeneficiaryReceiptFile] = useState<string>('');
  const [beneficiaryReceiptConfirmed, setBeneficiaryReceiptConfirmed] = useState<boolean>(false);
  const [beneficiaryProofNote, setBeneficiaryProofNote] = useState<string>('');
  const [receiptError, setReceiptError] = useState<string>('');

  // Edit claim state
  const [editingClaim, setEditingClaim] = useState<WelfareClaim | null>(null);
  const [editMemberId, setEditMemberId] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editEventType, setEditEventType] = useState<WelfareClaim['eventType']>('Sickness');
  const [editOccurrenceDate, setEditOccurrenceDate] = useState('');
  const [editPreferredMode, setEditPreferredMode] = useState('MTN Mobile Money');
  const [editProofDetails, setEditProofDetails] = useState('');
  const [editAmountRequested, setEditAmountRequested] = useState<number>(200000);
  const [editProofFile, setEditProofFile] = useState<string>('');
  const [editProofAttachment, setEditProofAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [editBeneficiaryReceiptProof, setEditBeneficiaryReceiptProof] = useState<AttachmentFile | undefined>(undefined);
  const [editBeneficiaryReceiptFile, setEditBeneficiaryReceiptFile] = useState<string>('');
  const [editBeneficiaryReceiptConfirmed, setEditBeneficiaryReceiptConfirmed] = useState<boolean>(true);
  const [editBeneficiaryProofNote, setEditBeneficiaryProofNote] = useState<string>('');
  const [editReceiptError, setEditReceiptError] = useState<string>('');

  // Welfare View Mode & Unified Claim/Expenditure Modal State
  const [welfareViewMode, setWelfareViewMode] = useState<'claims' | 'expenditures'>('claims');
  const [unifiedModalMode, setUnifiedModalMode] = useState<'claim' | 'expenditure'>('claim');
  const [expTitle, setExpTitle] = useState<string>('');
  const [expCategory, setExpCategory] = useState<WelfareExpenditureCategory>('Conviviality Moments');
  const [expAmount, setExpAmount] = useState<number>(350000);
  const [expDate, setExpDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [expNotes, setExpNotes] = useState<string>('');
  const [expReceiptFile, setExpReceiptFile] = useState<string>('');
  const [expReceiptAttachment, setExpReceiptAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [expOffsetPool, setExpOffsetPool] = useState<boolean>(true);
  const [expFilterCategory, setExpFilterCategory] = useState<string>('All');
  const [isSubmittingExp, setIsSubmittingExp] = useState<boolean>(false);
  const [expModalError, setExpModalError] = useState<string>('');
  const [expFeedback, setExpFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);

  // Full Welfare Claim Dossier Preview Modal
  const [previewClaim, setPreviewClaim] = useState<WelfareClaim | null>(null);

  // Expenditure Document Processing & Verification State
  const [processingExpenditureDoc, setProcessingExpenditureDoc] = useState<WelfareExpenditure | null>(null);
  const [docProcessingStatus, setDocProcessingStatus] = useState<'Verified & Processed' | 'Pending Verification' | 'Flagged'>('Verified & Processed');
  const [docProcessingNote, setDocProcessingNote] = useState('');

  // Decision modal state (Send Back / Void / Waive / Decline)
  const [decisionModal, setDecisionModal] = useState<{
    claim: WelfareClaim;
    action: 'Send_Back' | 'Void' | 'Waive' | 'Decline';
  } | null>(null);
  const [decisionComment, setDecisionComment] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);

  const canRecordExpenditure = Boolean(
    onAddWelfareExpenditure &&
      (isCommittee || isSystemAdminUser || isManagementAccount)
  );

  const canSubmitOnBehalf =
    !isManagementAccount &&
    (isCommittee ||
      currentMember.role === 'Coordinator' ||
      Boolean(currentMember.effectiveRights?.manageWelfareClaims));

  const isStrictChairOrVC =
    currentMember.role === 'Chairperson' || currentMember.role === 'Vice Chairperson';

  const isClaimOriginator = (claim: WelfareClaim) =>
    claim.submittedById
      ? claim.submittedById === currentMember.id
      : claim.memberId === currentMember.id ||
        claim.memberName.trim().toLowerCase() === currentMember.name.trim().toLowerCase();

  const targetMember = canSubmitOnBehalf
    ? eligibleBeneficiaries.find((m) => m.id === selectedMemberId) ||
      (proxyMode ? otherMembers[0] : undefined) ||
      eligibleBeneficiaries[0] ||
      currentMember
    : currentMember;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofFile(file.name);
    try {
      const att = await readFileAsAttachment(file, 'Welfare Supporting Proof');
      setProofAttachment(att);
    } catch {
      setProofAttachment({ name: file.name, mimeType: file.type || 'application/pdf', category: 'Welfare Supporting Proof' });
    }
  };

  const isAllowedImageOrPdf = (file: File) => {
    const mime = (file.type || '').toLowerCase();
    const name = (file.name || '').toLowerCase();
    return (
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      /\.(png|jpe?g|webp|gif|bmp|pdf)$/i.test(name)
    );
  };

  const handleBeneficiaryReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedImageOrPdf(file)) {
      e.target.value = '';
      setBeneficiaryReceiptProof(undefined);
      setBeneficiaryReceiptFile('');
      setReceiptError('Unsupported file format. Please attach an image (PNG, JPG, WEBP) or PDF receipt proof.');
      return;
    }
    setBeneficiaryReceiptFile(file.name);
    setReceiptError('');
    try {
      const att = await readFileAsAttachment(file, 'Beneficiary Receipt Proof');
      setBeneficiaryReceiptProof(att);
    } catch {
      setBeneficiaryReceiptProof({
        name: file.name,
        mimeType: file.type || 'application/pdf',
        category: 'Beneficiary Receipt Proof',
      });
    }
  };

  const handleEditBeneficiaryReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedImageOrPdf(file)) {
      e.target.value = '';
      setEditReceiptError('Unsupported file format. Please attach an image (PNG, JPG, WEBP) or PDF receipt proof.');
      return;
    }
    setEditBeneficiaryReceiptFile(file.name);
    setEditReceiptError('');
    try {
      const att = await readFileAsAttachment(file, 'Beneficiary Receipt Proof');
      setEditBeneficiaryReceiptProof(att);
    } catch {
      setEditBeneficiaryReceiptProof({
        name: file.name,
        mimeType: file.type || 'application/pdf',
        category: 'Beneficiary Receipt Proof',
      });
    }
  };

  const handleExpenditureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExpReceiptFile(file.name);
    try {
      const att = await readFileAsAttachment(file, 'Welfare Expenditure Receipt');
      setExpReceiptAttachment(att);
    } catch {
      setExpReceiptAttachment({
        name: file.name,
        mimeType: file.type || 'application/pdf',
        category: 'Welfare Expenditure Receipt',
      });
    }
  };

  const handleRecordExpenditureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpModalError('');
    if (!expTitle.trim() || expAmount <= 0) {
      setExpModalError('Please provide a valid expenditure title and amount.');
      return;
    }
    const duplicateMatch = findDuplicateWelfareClaimForExpenditure(
      {
        title: expTitle.trim(),
        category: expCategory,
        amount: expAmount,
        notes: expNotes.trim() || undefined,
      },
      welfareClaims
    );
    if (duplicateMatch) {
      setExpModalError(duplicateMatch.reason);
      return;
    }
    if (!canRecordExpenditure || !onAddWelfareExpenditure) {
      setExpModalError('Restricted Authority: Only Management Committee members can submit SACCO expenditures.');
      return;
    }
    setIsSubmittingExp(true);
    setExpFeedback(null);
    try {
      const result = await onAddWelfareExpenditure({
        title: expTitle.trim(),
        category: expCategory,
        amount: expAmount,
        date: expDate,
        receiptAttachment: expReceiptAttachment,
        notes: expNotes.trim() || undefined,
        offsetFromYearEndPool: expOffsetPool,
      });
      if (result === false) {
        setExpModalError('Could not save expenditure. Please ensure it does not duplicate an existing welfare claim.');
        return;
      }
      setExpFeedback({
        type: 'success',
        text: `Recorded UGX ${expAmount.toLocaleString()} for "${expTitle}" (${expCategory}). Offset from year-end shared pool: ${expOffsetPool ? 'YES' : 'NO'}.`,
      });
      onCloseWelfareModal();
      setWelfareViewMode('expenditures');
      setExpTitle('');
      setExpNotes('');
      setExpReceiptFile('');
      setExpReceiptAttachment(undefined);
      setExpModalError('');
    } catch (err) {
      setExpModalError(err instanceof Error ? err.message : 'Failed to record welfare expenditure.');
    } finally {
      setIsSubmittingExp(false);
    }
  };

  const handleSubmitClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (isManagementAccount) {
      setReceiptError(
        'Governance Restriction: Management accounts cannot apply for welfare claims. Management mandate is restricted to reviewing and approving applications and claims.'
      );
      return;
    }

    if (!beneficiaryReceiptProof) {
      setReceiptError('Mandatory Requirement: You must present and attach verified proof of receipt (image or PDF) from the beneficiary before submitting.');
      return;
    }
    if (!beneficiaryReceiptConfirmed) {
      setReceiptError('Please check the confirmation box verifying that the attached receipt is genuine.');
      return;
    }

    const initState = getInitialWelfareWorkflowState(targetMember.role);
    const newClaim: WelfareClaim = {
      id: `WEL-${Date.now().toString().slice(-4)}`,
      memberId: targetMember.id,
      memberName: targetMember.name,
      applicantRole: targetMember.role,
      submittedById: currentMember.id,
      submittedByName: currentMember.name,
      eventType,
      occurrenceDate,
      preferredMode,
      proofDetails,
      workflowStage: initState.workflowStage,
      coordinatorReviewed: initState.coordinatorReviewed,
      treasurerValidated: initState.treasurerValidated,
      viceChairpersonApproved: initState.viceChairpersonApproved,
      chairpersonApproved: initState.chairpersonApproved,
      status: 'Submitted',
      amountRequested,
      amountApproved: amountRequested,
      submissionDate: new Date().toISOString().split('T')[0],
      proofAttachmentUrl: proofFile,
      proofAttachment,
      beneficiaryReceiptProof,
      beneficiaryReceiptConfirmed: true,
      beneficiaryProofNote: beneficiaryProofNote.trim() || undefined,
    };

    onAddWelfareClaim(newClaim);
    onCloseWelfareModal();
    setWelfareViewMode('claims');

    confetti({
      particleCount: 60,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#3b82f6', '#10b981', '#f59e0b'],
    });

    setProofDetails('');
    setProofAttachment(undefined);
    setBeneficiaryReceiptProof(undefined);
    setBeneficiaryReceiptFile('');
    setBeneficiaryReceiptConfirmed(false);
    setBeneficiaryProofNote('');
    setReceiptError('');
  };

  const handleStartEdit = (w: WelfareClaim) => {
    if (w.workflowStage !== 'Returned_For_Correction') return;
    setEditingClaim(w);
    setEditMemberId(w.memberId);
    setEditEventType(w.eventType);
    setEditOccurrenceDate(w.occurrenceDate);
    setEditPreferredMode(w.preferredMode || 'MTN Mobile Money');
    setEditProofDetails(w.proofDetails);
    setEditAmountRequested(w.amountRequested ?? w.amountApproved ?? 200000);
    setEditProofFile(w.proofAttachment?.name || w.proofAttachmentUrl || '');
    setEditProofAttachment(w.proofAttachment);
    setEditBeneficiaryReceiptProof(w.beneficiaryReceiptProof);
    setEditBeneficiaryReceiptFile(w.beneficiaryReceiptProof?.name || '');
    setEditBeneficiaryReceiptConfirmed(Boolean(w.beneficiaryReceiptConfirmed ?? true));
    setEditBeneficiaryProofNote(w.beneficiaryProofNote || '');
    setEditReceiptError('');
  };

  const handleEditFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditProofFile(file.name);
    try {
      const att = await readFileAsAttachment(file, 'Welfare Supporting Proof');
      setEditProofAttachment(att);
    } catch {
      setEditProofAttachment({
        name: file.name,
        mimeType: file.type || 'application/pdf',
        category: 'Welfare Supporting Proof',
      });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClaim || editingClaim.workflowStage !== 'Returned_For_Correction') return;
    if (!editBeneficiaryReceiptProof && !editingClaim.beneficiaryReceiptProof) {
      setEditReceiptError('Mandatory Requirement: Verified proof of receipt from beneficiary (image or PDF) is required.');
      return;
    }
    if (!editBeneficiaryReceiptConfirmed) {
      setEditReceiptError('Please check the confirmation box verifying that the beneficiary receipt proof is authentic.');
      return;
    }
    const nextTargetMember =
      canSubmitOnBehalf && editMemberId
        ? eligibleBeneficiaries.find((m) => m.id === editMemberId)
        : undefined;
    const nextApplicantRole = nextTargetMember
      ? nextTargetMember.role
      : resolveWelfareApplicantRole(editingClaim, members);
    const resetState = getInitialWelfareWorkflowState(nextApplicantRole);
    const updated: WelfareClaim = {
      ...editingClaim,
      memberId: nextTargetMember ? nextTargetMember.id : editingClaim.memberId,
      memberName: nextTargetMember ? nextTargetMember.name : editingClaim.memberName,
      applicantRole: nextApplicantRole,
      eventType: editEventType,
      occurrenceDate: editOccurrenceDate,
      preferredMode: editPreferredMode,
      proofDetails: editProofDetails,
      amountRequested: editAmountRequested,
      amountApproved: editAmountRequested,
      proofAttachmentUrl: editProofFile || editingClaim.proofAttachmentUrl,
      proofAttachment: editProofAttachment ?? editingClaim.proofAttachment,
      beneficiaryReceiptProof: editBeneficiaryReceiptProof ?? editingClaim.beneficiaryReceiptProof,
      beneficiaryReceiptConfirmed: editBeneficiaryReceiptConfirmed,
      beneficiaryProofNote: editBeneficiaryProofNote.trim() || editingClaim.beneficiaryProofNote,
      workflowStage: resetState.workflowStage,
      coordinatorReviewed: resetState.coordinatorReviewed,
      treasurerValidated: resetState.treasurerValidated,
      viceChairpersonApproved: resetState.viceChairpersonApproved,
      chairpersonApproved: resetState.chairpersonApproved,
      status: 'Submitted',
      correctionComment: undefined,
      correctionRequestedBy: undefined,
      correctionRequestedDate: undefined,
      resubmittedAt: new Date().toISOString().split('T')[0],
    };
    if (onUpdateWelfareClaim) {
      await onUpdateWelfareClaim(updated);
    }
    setEditingClaim(null);
  };

  const handleOpenDecisionModal = (
    claim: WelfareClaim,
    action: 'Send_Back' | 'Void' | 'Waive' | 'Decline'
  ) => {
    setDecisionModal({ claim, action });
    setDecisionComment('');
    setDecisionError('');
  };

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionModal) return;
    const trimmed = decisionComment.trim();
    if (trimmed.length < 3) {
      setDecisionError('Please provide a clear reason (at least 3 characters).');
      return;
    }
    if (!onDecisionWelfareClaim) return;
    setIsSubmittingDecision(true);
    setDecisionError('');
    try {
      const ok = await onDecisionWelfareClaim(decisionModal.claim.id, decisionModal.action, trimmed);
      if (ok !== false) {
        setDecisionModal(null);
        setDecisionComment('');
      }
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const formatUGX = (amount: number) => 'UGX ' + amount.toLocaleString();

  const totalPaidWelfare = welfareClaims
    .filter((w) => w.status === 'Paid' || w.workflowStage === 'Approved_Paid')
    .reduce((sum, w) => sum + (w.amountApproved || 0), 0);

  const nonClaimExpenditures = filterNonClaimWelfareExpenditures(welfareExpenditures, welfareClaims);

  const totalWelfareExpenditures = nonClaimExpenditures
    .filter((e) => e.offsetFromYearEndPool !== false)
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const convivialityExpendituresTotal = nonClaimExpenditures
    .filter((e) => e.category === 'Conviviality Moments')
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const filteredExpenditures = nonClaimExpenditures.filter((e) => {
    if (expFilterCategory === 'All') return true;
    return e.category === expFilterCategory;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <HeartHandshake className="w-5 h-5 mr-2 text-amber-500" />
              Welfare Support &amp; Conviviality Desk
            </h2>
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              · Article 18
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Claims require mandatory beneficiary receipt attachment. Welfare &amp; conviviality expenditures are offset from year-end shared funds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSubmitOnBehalf && otherMembers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setUnifiedModalMode('claim');
                setProxyMode(true);
                setSelectedMemberId(otherMembers[0].id);
                onOpenWelfareModal();
              }}
              className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm flex items-center gap-1.5 transition"
            >
              <UserCheck className="w-4 h-4 text-indigo-500" />
              <span>Submit on Behalf</span>
            </button>
          )}
          {!isManagementAccount ? (
            <button
              type="button"
              onClick={() => {
                setUnifiedModalMode(
                  welfareViewMode === 'expenditures' && canRecordExpenditure ? 'expenditure' : 'claim'
                );
                if (currentMember.id !== 'SYSADMIN') {
                  setProxyMode(false);
                  setSelectedMemberId(currentMember.id);
                } else if (eligibleBeneficiaries[0]) {
                  setProxyMode(true);
                  setSelectedMemberId(eligibleBeneficiaries[0].id);
                }
                onOpenWelfareModal();
              }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-4 py-2 rounded-lg text-xs sm:text-sm flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>
                {canRecordExpenditure ? 'Submit Claim / Expenditure' : 'Submit Welfare Claim'}
              </span>
            </button>
          ) : (
            canRecordExpenditure && (
              <button
                type="button"
                onClick={() => {
                  setUnifiedModalMode('expenditure');
                  onOpenWelfareModal();
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg text-xs sm:text-sm flex items-center gap-1.5 transition"
              >
                <Coffee className="w-4 h-4" />
                <span>Record Expenditure</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Management Account Approval-Only Notice */}
      {isManagementAccount && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start sm:items-center space-x-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Management Account Active — Approval-Only Mandate
              </p>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                Management accounts cannot apply for welfare claims. This account is designated strictly for reviewing, verifying, and approving member claims.
                {accountModeContext?.canToggle ? ' To submit a personal welfare claim, switch to your Member Account.' : ''}
              </p>
            </div>
          </div>
          {accountModeContext?.canToggle && onSwitchAccountMode && (
            <button
              type="button"
              onClick={() => onSwitchAccountMode('member')}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 shadow-sm transition"
            >
              Switch to Member Account
            </button>
          )}
        </div>
      )}

      {/* Member-Mode Notice for Committee Officers */}
      {isMemberMode && accountModeContext?.canToggle && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start sm:items-center space-x-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Member Account Active — {accountModeContext.committeeRole} Management Approvals Locked
              </p>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                You cannot approve, validate, send back, waive, or decline welfare claims as a committee officer while in your Member Account. Switch to your Management Account when ready to act at your stage.
              </p>
            </div>
          </div>
          {onSwitchAccountMode && (
            <button
              type="button"
              onClick={() => onSwitchAccountMode('management')}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 shadow-sm transition"
            >
              Switch to {accountModeContext.committeeRole} Account
            </button>
          )}
        </div>
      )}

      {/* Welfare Sub-Tabs & Financial Metrics */}
      <div className="space-y-4 print:hidden">
        {/* Navigation Sub-Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => setWelfareViewMode('claims')}
              className={`flex items-center space-x-2 px-4 py-1.5 rounded-md text-xs font-semibold transition ${
                welfareViewMode === 'claims'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <HeartHandshake className="w-4 h-4" />
              <span>Welfare Support Claims</span>
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({welfareClaims.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setWelfareViewMode('expenditures')}
              className={`flex items-center space-x-2 px-4 py-1.5 rounded-md text-xs font-semibold transition ${
                welfareViewMode === 'expenditures'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Coffee className="w-4 h-4" />
              <span>Expenditures &amp; Conviviality Tracker</span>
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({nonClaimExpenditures.length}
              </span>
            </button>
          </div>

          {welfareViewMode === 'expenditures' && (
            <div className="px-3 py-1.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center space-x-1.5">
              <Coins className="w-4 h-4 text-rose-500 shrink-0" />
              <span>Year-End Pool Offset: -{formatUGX(totalWelfareExpenditures)}</span>
            </div>
          )}
        </div>

        {/* Live Overview Metric Cards (Scoped strictly to active sub-tab) */}
        {welfareViewMode === 'claims' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Claims Disbursed</span>
              <span className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatUGX(totalPaidWelfare)}
              </span>
              <p className="text-[10px] text-slate-500">Paid from Insurance Fund (Article 14.2)</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Pending / In-Review Claims</span>
              <span className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                {
                  welfareClaims.filter(
                    (w) =>
                      w.workflowStage !== 'Approved_Paid' &&
                      w.workflowStage !== 'Voided' &&
                      w.workflowStage !== 'Declined' &&
                      w.workflowStage !== 'Waived'
                  ).length
                }
              </span>
              <p className="text-[10px] text-slate-500">Awaiting Coordinator, Treasurer, or Chair review</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Welfare Claims</span>
              <span className="text-lg font-black font-mono text-slate-900 dark:text-white">
                {welfareClaims.length}
              </span>
              <p className="text-[10px] text-slate-500">Claims with verified beneficiary receipt proofs</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Conviviality Moments</span>
              <span className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                {formatUGX(convivialityExpendituresTotal)}
              </span>
              <p className="text-[10px] text-slate-500">Assemblies, refreshments &amp; social gatherings</p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Welfare Expenditures</span>
              <span className="text-lg font-black font-mono text-rose-600 dark:text-rose-400">
                {formatUGX(totalWelfareExpenditures)}
              </span>
              <p className="text-[10px] text-slate-500">{nonClaimExpenditures.length} operational &amp; conviviality items</p>
            </div>

            <div className="bg-gradient-to-br from-rose-500/10 to-amber-500/10 p-4 rounded-2xl border border-rose-500/30 shadow-sm space-y-1">
              <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider block flex items-center space-x-1">
                <span>Year-End Pool Offset</span>
                <Sparkles className="w-3 h-3 text-rose-500" />
              </span>
              <span className="text-lg font-black font-mono text-rose-700 dark:text-rose-300">
                -{formatUGX(totalWelfareExpenditures)}
              </span>
              <p className="text-[10px] text-rose-600 dark:text-rose-400">Deducted from shared year-end funds pool</p>
            </div>
          </div>
        )}

        {expFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between animate-fadeIn ${
              expFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
            }`}
          >
            <span>{expFeedback.text}</span>
            <button
              type="button"
              onClick={() => setExpFeedback(null)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Claims Table with Workflow Status */}
      {welfareViewMode === 'claims' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden print:hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <h3 className="font-bold text-slate-900 dark:text-white">Active Welfare Support Claims &amp; Workflow Status</h3>
          <span className="text-xs text-slate-400 font-medium">{welfareClaims.length} total claims</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="p-4">Claim ID &amp; Member</th>
                <th className="p-4">Event Type</th>
                <th className="p-4">Proof &amp; Attachment</th>
                <th className="p-4 text-right">Amount</th>
                <th className="p-4">Workflow Approval Stage</th>
                <th className="p-4">Actions / Approvals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {welfareClaims.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center">
                    <div className="flex flex-col items-center justify-center space-y-2 text-slate-500 dark:text-slate-400">
                      <HeartHandshake className="w-8 h-8 text-amber-500/70" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No welfare support claims recorded</p>
                      <p className="text-xs max-w-md">
                        Submit a welfare support claim above to initiate review by the Coordinator, Treasurer, and Chairperson.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                welfareClaims.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="p-4">
                    <span className="font-mono font-bold text-xs text-blue-600 dark:text-blue-400">{w.id}</span>
                    <p className="font-bold text-slate-900 dark:text-white">{w.memberName}</p>
                    {w.submittedById && w.submittedById !== w.memberId && (
                      <span className="inline-flex items-center space-x-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 mt-0.5 mb-0.5">
                        <UserCheck className="w-2.5 h-2.5" />
                        <span>Submitted on behalf by {w.submittedByName || w.submittedById}</span>
                      </span>
                    )}
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums block">{w.submissionDate}</span>
                  </td>
                  <td className="p-4">
                    <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                      {w.eventType}
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">Occurred: {w.occurrenceDate}</p>
                  </td>
                  <td className="p-4 space-y-1">
                    <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">{w.proofDetails}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            title: w.proofAttachment?.name || w.proofAttachmentUrl || 'Supporting_Doc.pdf',
                            type: `Welfare Proof (${w.eventType})`,
                            applicant: w.memberName,
                            date: w.submissionDate,
                            attachment: w.proofAttachment || {
                              name: w.proofAttachmentUrl || 'Supporting_Doc.pdf',
                              mimeType: 'application/pdf',
                              category: 'Welfare Proof',
                            },
                          })
                        }
                        className="inline-flex items-center space-x-1 text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-semibold bg-amber-500/10 px-2 py-0.5 rounded"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{w.proofAttachment?.name || w.proofAttachmentUrl || 'Proof_Doc.pdf'}</span>
                      </button>

                      {w.beneficiaryReceiptProof || w.beneficiaryReceiptConfirmed ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (w.beneficiaryReceiptProof) {
                              setPreviewDoc({
                                title: w.beneficiaryReceiptProof.name || 'Beneficiary_Receipt.pdf',
                                type: 'Beneficiary Receipt Proof',
                                applicant: w.memberName,
                                date: w.submissionDate,
                                attachment: w.beneficiaryReceiptProof,
                              });
                            } else {
                              setPreviewClaim(w);
                            }
                          }}
                          className="inline-flex items-center space-x-1 text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded hover:bg-emerald-500/25 transition"
                          title="View Verified Beneficiary Receipt Proof"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          <span>Beneficiary Receipt Verified</span>
                        </button>
                      ) : (
                        <span className="inline-block text-[10px] font-semibold text-rose-600 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded">
                          Receipt Missing
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="p-4 font-bold text-slate-900 dark:text-white text-right tabular-nums whitespace-nowrap">
                    {formatUGX(w.amountApproved || w.amountRequested || 0)}
                  </td>
                  <td className="p-4">
                    {(() => {
                      const steps = buildWelfarePipelineSteps(w, members);
                      const applicantRole = resolveWelfareApplicantRole(w, members);
                      const flags = getCommitteeRoutingFlags(applicantRole);
                      return (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1 text-xs font-semibold">
                            {steps.map((step, idx) => (
                              <React.Fragment key={step.step}>
                                {idx > 0 && <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />}
                                <span
                                  className={`px-2 py-0.5 rounded whitespace-nowrap ${
                                    step.optional
                                      ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-semibold'
                                      : step.done
                                        ? 'bg-emerald-500/10 text-emerald-600 font-bold'
                                        : step.current
                                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                  }`}
                                  title={step.label}
                                >
                                  {step.step}. {step.optional ? `${step.label.split(' ')[0]} (Skipped)` : step.label.replace(' Review', '').replace(' Validation', '').replace(' Approval & Payout', '').replace(' Final', '').replace(' (Chair Recused)', '').replace(' (VC Recused)', '')}
                                </span>
                              </React.Fragment>
                            ))}
                          </div>
                          {flags.isCommitteeApplicant && (
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30">
                              {flags.isChairpersonApplicant
                                ? `${flags.applicantRole} Claim • Vice Chair Final Approver`
                                : flags.isViceChairpersonApplicant
                                  ? `${flags.applicantRole} Claim • Chair Final Approver`
                                  : `${flags.applicantRole} Claim • Auto-Skipped + Vice Chair`}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className="text-[10px] text-slate-500 font-mono">Status: {w.status}</span>
                      {w.workflowStage === 'Returned_For_Correction' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                          Returned for Correction
                        </span>
                      )}
                      {w.workflowStage === 'Voided' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-500/15 text-slate-500 dark:text-slate-300 border border-slate-500/30">
                          Voided by Originator
                        </span>
                      )}
                      {w.workflowStage === 'Waived' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                          Waived
                        </span>
                      )}
                      {w.workflowStage === 'Declined' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                          Declined
                        </span>
                      )}
                    </div>
                    {w.workflowStage === 'Returned_For_Correction' && w.correctionComment && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-1 max-w-xs">
                        Correction ({w.correctionRequestedBy || 'Reviewer'}): {w.correctionComment}
                      </p>
                    )}
                    {(w.workflowStage === 'Voided' || w.workflowStage === 'Waived' || w.workflowStage === 'Declined') && w.decisionComment && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                        Note ({w.decisionBy || 'Officer'}): {w.decisionComment}
                      </p>
                    )}
                  </td>
                  <td className="p-4">
                    {(() => {
                      const isSysAdmin = currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN';
                      const isOriginator = isClaimOriginator(w);
                      const isBeneficiary =
                        w.memberId === currentMember.id ||
                        w.memberName.trim().toLowerCase() === currentMember.name.trim().toLowerCase();
                      const applicantRole = resolveWelfareApplicantRole(w, members);
                      const flags = getCommitteeRoutingFlags(applicantRole);
                      const isConflict =
                        isOriginator ||
                        isBeneficiary ||
                        (flags.isCommitteeApplicant && currentMember.role === flags.applicantRole);
                      const isReturned = w.workflowStage === 'Returned_For_Correction';
                      const isClosedOrDone =
                        w.chairpersonApproved ||
                        w.workflowStage === 'Approved_Paid' ||
                        w.workflowStage === 'Waived' ||
                        w.workflowStage === 'Voided' ||
                        w.workflowStage === 'Declined';

                      const canCoord =
                        !isMemberMode &&
                        !isClosedOrDone &&
                        !isReturned &&
                        !isConflict &&
                        !flags.skipCoordinator &&
                        w.workflowStage === 'Pending_Coordinator' &&
                        !w.coordinatorReviewed &&
                        currentMember.role === 'Coordinator';
                      const canTreasurer =
                        !isMemberMode &&
                        !isClosedOrDone &&
                        !isReturned &&
                        !isConflict &&
                        !flags.skipTreasurer &&
                        w.workflowStage === 'Pending_Treasurer' &&
                        (w.coordinatorReviewed || flags.skipCoordinator) &&
                        !w.treasurerValidated &&
                        currentMember.role === 'Treasurer';
                      const showViceChairBtn =
                        flags.isChairpersonApplicant || flags.requiresViceChairBeforeChair;
                      const canViceChair =
                        !isMemberMode &&
                        !isClosedOrDone &&
                        !isReturned &&
                        !isConflict &&
                        showViceChairBtn &&
                        w.workflowStage === 'Pending_ViceChairperson' &&
                        (w.coordinatorReviewed || flags.skipCoordinator) &&
                        (w.treasurerValidated || flags.skipTreasurer) &&
                        !w.viceChairpersonApproved &&
                        currentMember.role === 'Vice Chairperson';
                      const showChairBtn = !flags.isChairpersonApplicant;
                      const canChair =
                        !isMemberMode &&
                        !isClosedOrDone &&
                        !isReturned &&
                        !isConflict &&
                        showChairBtn &&
                        w.workflowStage === 'Pending_Chairperson' &&
                        (w.coordinatorReviewed || flags.skipCoordinator) &&
                        (w.treasurerValidated || flags.skipTreasurer) &&
                        (!flags.requiresViceChairBeforeChair || Boolean(w.viceChairpersonApproved)) &&
                        !w.chairpersonApproved &&
                        currentMember.role === 'Chairperson';

                      const isActiveStageOfficer = canCoord || canTreasurer || canViceChair || canChair;

                      const canEdit = Boolean(onUpdateWelfareClaim) && !isClosedOrDone && isReturned && (isOriginator || isBeneficiary || isSysAdmin);
                      const canSendBack = Boolean(onDecisionWelfareClaim) && !isClosedOrDone && !isReturned && isActiveStageOfficer;
                      const canVoid = Boolean(onDecisionWelfareClaim) && !isClosedOrDone && (isOriginator || isBeneficiary || isSysAdmin);
                      const canWaive =
                        Boolean(onDecisionWelfareClaim) &&
                        !isMemberMode &&
                        !isClosedOrDone &&
                        !isConflict &&
                        (flags.isChairpersonApplicant
                          ? currentMember.role === 'Vice Chairperson'
                          : flags.isViceChairpersonApplicant
                            ? currentMember.role === 'Chairperson'
                            : isStrictChairOrVC);
                      const canDecline =
                        Boolean(onDecisionWelfareClaim) &&
                        !isClosedOrDone &&
                        !isReturned &&
                        isActiveStageOfficer;

                      return (
                        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto">
                          <button
                            type="button"
                            disabled={!canCoord}
                            onClick={() => {
                              const next = getNextWelfareStageAfterCoordinator(applicantRole);
                              onUpdateWelfareStage(w.id, next.nextStage, { coordinator: true });
                            }}
                            className={`font-semibold px-2.5 py-1 rounded text-xs whitespace-nowrap shrink-0 transition ${
                              canCoord
                                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                            }`}
                          >
                            {flags.skipCoordinator
                              ? '↷ 1. Coordinator (Auto-Skipped)'
                              : w.coordinatorReviewed
                                ? '✓ 1. Coordinator'
                                : '1. Coordinator Review'}
                          </button>
                          <button
                            type="button"
                            disabled={!canTreasurer}
                            onClick={() => {
                              const nextStage = getNextWelfareStageAfterTreasurer(applicantRole);
                              onUpdateWelfareStage(w.id, nextStage, { treasurer: true });
                            }}
                            className={`font-semibold px-2.5 py-1 rounded text-xs whitespace-nowrap shrink-0 transition ${
                              canTreasurer
                                ? 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                            }`}
                          >
                            {flags.skipTreasurer
                              ? '↷ 2. Treasurer (Auto-Skipped)'
                              : w.treasurerValidated
                                ? '✓ 2. Treasurer'
                                : '2. Treasurer Validate'}
                          </button>
                          {showViceChairBtn && (
                            <button
                              type="button"
                              disabled={!canViceChair}
                              onClick={() => {
                                if (flags.isChairpersonApplicant) {
                                  onUpdateWelfareStage(w.id, 'Approved_Paid', { viceChairperson: true });
                                } else {
                                  onUpdateWelfareStage(w.id, 'Pending_Chairperson', { viceChairperson: true });
                                }
                              }}
                              className={`font-semibold px-2.5 py-1 rounded text-xs whitespace-nowrap shrink-0 transition ${
                                canViceChair
                                  ? flags.isChairpersonApplicant
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                                    : 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                              }`}
                            >
                              {w.viceChairpersonApproved || (flags.isChairpersonApplicant && w.chairpersonApproved)
                                ? '✓ 3. Vice Chair'
                                : flags.isChairpersonApplicant
                                  ? '3. Vice Chair Approve & Pay'
                                  : '3. Vice Chair Approve'}
                            </button>
                          )}
                          {showChairBtn && (
                            <button
                              type="button"
                              disabled={!canChair}
                              onClick={() => onUpdateWelfareStage(w.id, 'Approved_Paid', { chairperson: true })}
                              className={`font-semibold px-2.5 py-1 rounded text-xs whitespace-nowrap shrink-0 transition ${
                                canChair
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                              }`}
                            >
                              {w.chairpersonApproved
                                ? `✓ ${flags.requiresViceChairBeforeChair ? '4' : '3'}. Disbursed`
                                : `${flags.requiresViceChairBeforeChair ? '4' : '3'}. Chair Approve & Pay`}
                            </button>
                          )}
                          {!isClosedOrDone && (
                            <>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => handleStartEdit(w)}
                                className={`font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                                  canEdit
                                    ? 'bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-60'
                                }`}
                                title={
                                  !isReturned
                                    ? 'Locked after submission: Editing is only unlocked when a reviewer returns this claim for review/correction.'
                                    : canEdit
                                      ? 'Edit and resubmit this returned welfare claim'
                                      : 'Only the originator can edit this claim'
                                }
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>{isReturned && (isOriginator || isSysAdmin) ? 'Edit & Resubmit' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canSendBack}
                                onClick={() => handleOpenDecisionModal(w, 'Send_Back')}
                                className={`font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                                  canSendBack
                                    ? 'bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-300 hover:text-slate-950 border-amber-500/30'
                                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-60'
                                }`}
                                title={
                                  canSendBack
                                    ? 'Send back to originator for correction'
                                    : 'Originator cannot send back their own claim'
                                }
                              >
                                <CornerUpLeft className="w-3 h-3" />
                                <span>Send Back</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canVoid}
                                onClick={() => handleOpenDecisionModal(w, 'Void')}
                                className={`font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                                  canVoid
                                    ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-600 dark:text-slate-200 hover:text-white border-slate-500/30'
                                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-60'
                                }`}
                                title={
                                  canVoid
                                    ? 'Void this welfare claim'
                                    : 'Only the originator can void this claim'
                                }
                              >
                                <Ban className="w-3 h-3" />
                                <span>Void</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canWaive}
                                onClick={() => handleOpenDecisionModal(w, 'Waive')}
                                className={`font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                                  canWaive
                                    ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-60'
                                }`}
                                title={
                                  canWaive
                                    ? 'Waive approval workflow (Chairperson / Vice Chairperson / System Admin)'
                                    : 'Only Chairperson or Vice Chairperson can waive'
                                }
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>Waive</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canDecline}
                                onClick={() => handleOpenDecisionModal(w, 'Decline')}
                                className={`font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                                  canDecline
                                    ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-500 dark:text-rose-300 hover:text-white border-rose-500/30'
                                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-60'
                                }`}
                                title={
                                  canDecline
                                    ? 'Decline this welfare claim'
                                    : isOriginator
                                    ? 'Originator cannot decline their own claim'
                                    : 'Authorized committee reviewer required to decline'
                                }
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Decline</span>
                              </button>
                            </>
                          )}
                          {isSysAdmin && onDeleteWelfareClaim && (
                            confirmDeleteId === w.id ? (
                              <div className="flex items-center space-x-1 bg-rose-500/15 border border-rose-500/40 rounded px-1.5 py-0.5 whitespace-nowrap shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteWelfareClaim(w.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="text-[11px] font-bold text-rose-500 hover:text-white hover:bg-rose-600 px-1.5 py-0.5 rounded transition"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 px-1 py-0.5"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(w.id)}
                                className="bg-rose-500/15 text-rose-400 hover:bg-rose-600 hover:text-white font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                                title="Delete Welfare Claim (Admin Only)"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewClaim(w)}
                            className="bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                            title="Preview Welfare Claim Dossier"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadWelfareClaimPdf(w, members)}
                            className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-300 font-semibold px-2.5 py-1 rounded text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border border-slate-200 dark:border-slate-700"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Expenditures & Conviviality Moments Tracker */}
      {welfareViewMode === 'expenditures' && (
        <div className="space-y-4 print:hidden">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <Coffee className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Year-End Pool Offset Governance
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Recorded conviviality moments, assemblies, and general SACCO welfare costs flagged for offset are automatically deducted from the distributable funds shared at year-end. Individual sickness and bereavement claims are tracked solely under Welfare Support Claims (Insurance Fund) and are never duplicated here.
                </p>
              </div>
            </div>
            {canRecordExpenditure && (
              <button
                type="button"
                onClick={() => {
                  setExpModalError('');
                  setUnifiedModalMode('expenditure');
                  onOpenWelfareModal();
                }}
                className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow-sm transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Expenditure</span>
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                  <Receipt className="w-4 h-4 text-amber-500" />
                  <span>Welfare &amp; Conviviality Expenditures Ledger</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {filteredExpenditures.length} item(s) • Total Offset:{' '}
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    -{formatUGX(totalWelfareExpenditures)}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  'All',
                  'Conviviality Moments',
                  'Member Hospitality',
                  'Social Gathering',
                  'Annual Dinner / Assembly',
                  'General Welfare',
                ].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setExpFilterCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                      expFilterCategory === cat
                        ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="p-4">ID &amp; Date</th>
                    <th className="p-4">Expenditure Title &amp; Notes</th>
                    <th className="p-4">Category</th>
                    <th className="p-4">Receipt &amp; Recorded By</th>
                    <th className="p-4">Pool Offset</th>
                    <th className="p-4 text-right">Amount</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredExpenditures.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-slate-500 dark:text-slate-400">
                        <div className="flex flex-col items-center space-y-2">
                          <Coffee className="w-8 h-8 text-amber-500/60" />
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                            No welfare expenditures recorded in this category
                          </p>
                          <p className="text-xs max-w-md">
                            Use &ldquo;Submit Claim / Expenditure&rdquo; above and select Record Expenditure to log conviviality moments or group welfare costs to offset from the year-end pool.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredExpenditures.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="p-4">
                          <span className="font-mono font-bold text-xs text-amber-600 dark:text-amber-400">{exp.id}</span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {exp.date}
                          </span>
                        </td>
                        <td className="p-4">
                          <p className="font-bold text-slate-900 dark:text-white">{exp.title}</p>
                          {exp.notes && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-sm">
                              {exp.notes}
                            </p>
                          )}
                        </td>
                        <td className="p-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                            {exp.category}
                          </span>
                        </td>
                        <td className="p-4 space-y-1">
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            By <span className="font-semibold">{exp.recordedByName}</span>
                          </p>
                          {exp.receiptAttachment ? (
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    title: exp.receiptAttachment?.name || 'Expenditure_Receipt.pdf',
                                    type: `Welfare Expenditure (${exp.category})`,
                                    applicant: exp.recordedByName,
                                    date: exp.date,
                                    attachment: exp.receiptAttachment,
                                  })
                                }
                                className="inline-flex items-center space-x-1 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded font-semibold hover:underline"
                              >
                                <FileText className="w-3 h-3" />
                                <span>{exp.receiptAttachment.name}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setProcessingExpenditureDoc(exp);
                                  setDocProcessingStatus('Verified & Processed');
                                  setDocProcessingNote(exp.notes || '');
                                }}
                                className="inline-flex items-center space-x-1 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded font-semibold hover:bg-amber-500/20 transition w-fit"
                                title="Run Document Processing & Receipt Integrity Verification"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>Process Doc</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <span className="text-[11px] text-slate-400 italic">No receipt attached</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setProcessingExpenditureDoc(exp);
                                  setDocProcessingStatus('Pending Verification');
                                  setDocProcessingNote(exp.notes || '');
                                }}
                                className="inline-flex items-center space-x-1 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded font-semibold hover:bg-amber-500/20 transition w-fit"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>Process Doc</span>
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="p-4">
                          {exp.offsetFromYearEndPool !== false ? (
                            <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/25 px-2 py-0.5 rounded">
                              <Coins className="w-3 h-3" />
                              <span>Deducted from Year-End Pool</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 rounded">
                              Non-Offset
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-right font-bold font-mono text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          -{formatUGX(exp.amount)}
                        </td>
                        <td className="p-4 text-right">
                          {onDeleteWelfareExpenditure &&
                            (isCommittee ||
                              currentMember.role === 'System Admin' ||
                              currentMember.id === 'SYSADMIN') && (
                              <button
                                type="button"
                                onClick={() => onDeleteWelfareExpenditure(exp.id)}
                                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white transition"
                                title="Remove expenditure"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Unified Welfare Claim & Expenditure Modal */}
      {isWelfareModalOpen && (!isManagementAccount || canRecordExpenditure) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="font-application-form bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                {(isManagementAccount || unifiedModalMode === 'expenditure') && canRecordExpenditure ? (
                  <>
                    <Coffee className="w-5 h-5 text-emerald-500" />
                    <span>Record Welfare Expenditure</span>
                  </>
                ) : (
                  <>
                    <HeartHandshake className="w-5 h-5 text-amber-500" />
                    <span>Submit Welfare Claim</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={onCloseWelfareModal}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {canRecordExpenditure && !isManagementAccount && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 mb-3">
                <button
                  type="button"
                  onClick={() => setUnifiedModalMode('claim')}
                  className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg text-xs font-bold transition ${
                    unifiedModalMode === 'claim'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                  <span>Welfare Claim</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUnifiedModalMode('expenditure')}
                  className={`flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg text-xs font-bold transition ${
                    unifiedModalMode === 'expenditure'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Coffee className="w-3.5 h-3.5 shrink-0" />
                  <span>Record Expenditure</span>
                </button>
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {(isManagementAccount || unifiedModalMode === 'expenditure') && canRecordExpenditure
                ? 'Log group conviviality moments, assemblies, or general SACCO welfare costs (offset from year-end shared pool). Do not duplicate individual member sickness or bereavement claims here.'
                : 'Submitted to Coordinator/Publicity Officer for review, validated by Treasurer, and approved by Chairperson. Paid within 48 hours.'}
            </p>

            {(isManagementAccount || unifiedModalMode === 'expenditure') && canRecordExpenditure ? (
              <form onSubmit={handleRecordExpenditureSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Expenditure Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Q2 Conviviality Moment & Member Refreshments"
                    value={expTitle}
                    onChange={(e) => {
                      setExpTitle(e.target.value);
                      if (expModalError) setExpModalError('');
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Category
                    </label>
                    <select
                      value={expCategory}
                      onChange={(e) => {
                        setExpCategory(e.target.value as WelfareExpenditureCategory);
                        if (expModalError) setExpModalError('');
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                    >
                      <option value="Conviviality Moments">Conviviality Moments</option>
                      <option value="Member Hospitality">Member Hospitality</option>
                      <option value="Social Gathering">Social Gathering</option>
                      <option value="Annual Dinner / Assembly">Annual Dinner / Assembly</option>
                      <option value="General Welfare">General Welfare</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Amount Spent (UGX) *
                  </label>
                  <FormattedNumberInput
                    min={1000}
                    required
                    value={expAmount}
                    onValueChange={(num) => setExpAmount(num)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Attach Receipt / Voucher (Optional PDF or Image)
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleExpenditureFileChange}
                    className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/10 file:text-emerald-600 hover:file:bg-emerald-500/20"
                  />
                  {expReceiptFile && (
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1">
                      Attached: {expReceiptFile}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Notes / Breakdown
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Describe attendees, items purchased, or approval reference..."
                    value={expNotes}
                    onChange={(e) => setExpNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <label className="flex items-start space-x-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expOffsetPool}
                    onChange={(e) => setExpOffsetPool(e.target.checked)}
                    className="mt-0.5 rounded border-rose-500 text-rose-600 focus:ring-rose-500"
                  />
                  <span className="text-xs text-rose-800 dark:text-rose-200">
                    <strong>Offset from Year-End Shared Pool:</strong> Deduct this expenditure from the distributable funds shared at the end of the financial year.
                  </span>
                </label>

                {expModalError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-start space-x-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{expModalError}</span>
                  </div>
                )}

                <div className="flex justify-end space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={onCloseWelfareModal}
                    className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingExp}
                    className="px-5 py-2 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md disabled:opacity-60"
                  >
                    {isSubmittingExp ? 'Saving...' : 'Save Expenditure'}
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleSubmitClaim} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {canSubmitOnBehalf ? 'Beneficiary Member' : 'Member Name'}
                </label>
                {canSubmitOnBehalf ? (
                  <div className="space-y-2.5">
                    {currentMember.id !== 'SYSADMIN' && otherMembers.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => {
                            setProxyMode(false);
                            setSelectedMemberId(currentMember.id);
                          }}
                          className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition ${
                            !proxyMode
                              ? 'bg-amber-500 text-slate-950 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          For Myself
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProxyMode(true);
                            if (selectedMemberId === currentMember.id && otherMembers[0]) {
                              setSelectedMemberId(otherMembers[0].id);
                            }
                          }}
                          className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1 ${
                            proxyMode
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>On Behalf of Member</span>
                        </button>
                      </div>
                    )}

                    {proxyMode || currentMember.id === 'SYSADMIN' ? (
                      <>
                        <select
                          value={targetMember.id}
                          onChange={(e) => setSelectedMemberId(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-indigo-500/40 rounded-xl text-sm font-semibold text-slate-900 dark:text-white"
                        >
                          {(currentMember.id === 'SYSADMIN' ? eligibleBeneficiaries : otherMembers).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} — {m.id} ({m.role})
                            </option>
                          ))}
                        </select>
                        <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-2.5 text-[11px] text-indigo-700 dark:text-indigo-300 flex items-start space-x-2">
                          <UserCheck className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            Submitting as <strong>{currentMember.name} ({currentMember.role})</strong> on behalf of{' '}
                            <strong>{targetMember.name} ({targetMember.id})</strong>.
                          </span>
                        </div>
                      </>
                    ) : (
                      <input
                        type="text"
                        readOnly
                        value={`${currentMember.name} (${currentMember.id})`}
                        className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    readOnly
                    value={`${currentMember.name} (${currentMember.id})`}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Event Type</label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as WelfareClaim['eventType'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  >
                    <option value="Sickness">Sickness (Admission/Surgery)</option>
                    <option value="Death of Spouse">Death of Spouse</option>
                    <option value="Death of Child">Death of Child</option>
                    <option value="Death of Parent">Death of Parent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Occurrence Date</label>
                  <input
                    type="date"
                    required
                    value={occurrenceDate}
                    onChange={(e) => setOccurrenceDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Claim Amount Requested (UGX)</label>
                <FormattedNumberInput
                  required
                  value={amountRequested}
                  onValueChange={(num) => setAmountRequested(num)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Preferred Payout Mode</label>
                <select
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Supporting Proof Details (Hospital/Burial Permit)</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Enter doctor's letter or hospital admission details..."
                  value={proofDetails}
                  onChange={(e) => setProofDetails(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Attach Supporting Document (PDF / Image) *</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  required
                  onChange={handleFileChange}
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-500/10 file:text-amber-600 hover:file:bg-amber-500/20"
                />
                <p className="text-[11px] text-slate-400 mt-1">Attached file: <span className="font-semibold text-amber-600">{proofFile}</span></p>
              </div>

              {/* Mandatory Beneficiary Receipt Proof Section */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5">
                <div className="flex items-start space-x-2">
                  <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Mandatory Beneficiary Receipt Proof (Image or PDF) *
                    </label>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                      Claimant must present and attach verified proof of receipt from the beneficiary before submission.
                    </p>
                  </div>
                </div>

                <input
                  type="file"
                  accept="image/*,.pdf"
                  required
                  onChange={handleBeneficiaryReceiptChange}
                  className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-4 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 cursor-pointer"
                />
                {beneficiaryReceiptFile && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Receipt attached: {beneficiaryReceiptFile}</span>
                  </p>
                )}

                <input
                  type="text"
                  placeholder="Optional receipt reference note (e.g., Signed hospital/beneficiary voucher #)..."
                  value={beneficiaryProofNote}
                  onChange={(e) => setBeneficiaryProofNote(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-emerald-500/30 rounded-xl text-xs text-slate-900 dark:text-white"
                />

                <label className="flex items-start space-x-2 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={beneficiaryReceiptConfirmed}
                    onChange={(e) => {
                      setBeneficiaryReceiptConfirmed(e.target.checked);
                      if (e.target.checked && receiptError) setReceiptError('');
                    }}
                    className="mt-0.5 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    I confirm the attached beneficiary receipt proof is authentic and verified.
                  </span>
                </label>

                {receiptError && (
                  <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-start space-x-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{receiptError}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    const beneficiaryMember = members.find((m) => m.id === selectedMemberId);
                    const previewObj: WelfareClaim = {
                      id: `WEL-PREV-${Date.now().toString().slice(-4)}`,
                      memberId: selectedMemberId,
                      memberName: beneficiaryMember?.name || currentMember.name,
                      eventType,
                      occurrenceDate,
                      preferredMode,
                      proofDetails,
                      workflowStage: 'Pending_Coordinator',
                      coordinatorReviewed: false,
                      treasurerValidated: false,
                      chairpersonApproved: false,
                      status: 'Submitted',
                      amountRequested,
                      amountApproved: amountRequested,
                      submissionDate: new Date().toISOString().split('T')[0],
                      submittedById: currentMember.id,
                      submittedByName: currentMember.name,
                      proofAttachmentUrl: proofFile,
                      proofAttachment,
                      beneficiaryReceiptProof,
                      beneficiaryReceiptConfirmed,
                      beneficiaryProofNote: beneficiaryProofNote.trim() || undefined,
                    };
                    setPreviewClaim(previewObj);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 flex items-center space-x-1.5 transition"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Claim</span>
                </button>
                <button
                  type="button"
                  onClick={onCloseWelfareModal}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  Submit Claim to Coordinator
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Welfare Claim Modal */}
      {editingClaim && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="font-application-form bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Edit Welfare Claim ({editingClaim.id})</h3>
              <button type="button" onClick={() => setEditingClaim(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Update welfare claim details for {editingClaim.memberName}.
            </p>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {canSubmitOnBehalf && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Beneficiary Member</label>
                  <select
                    value={editMemberId}
                    onChange={(e) => setEditMemberId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  >
                    {eligibleBeneficiaries.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {m.id} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Event Type</label>
                  <select
                    value={editEventType}
                    onChange={(e) => setEditEventType(e.target.value as WelfareClaim['eventType'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  >
                    <option value="Sickness">Sickness (Admission/Surgery)</option>
                    <option value="Death of Spouse">Death of Spouse</option>
                    <option value="Death of Child">Death of Child</option>
                    <option value="Death of Parent">Death of Parent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Occurrence Date</label>
                  <input
                    type="date"
                    required
                    value={editOccurrenceDate}
                    onChange={(e) => setEditOccurrenceDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Claim Amount Requested (UGX)</label>
                <FormattedNumberInput
                  required
                  value={editAmountRequested}
                  onValueChange={(num) => setEditAmountRequested(num)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Preferred Payout Mode</label>
                <select
                  value={editPreferredMode}
                  onChange={(e) => setEditPreferredMode(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Supporting Proof Details</label>
                <textarea
                  rows={2}
                  required
                  value={editProofDetails}
                  onChange={(e) => setEditProofDetails(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Replace Supporting Document (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleEditFileChange}
                  className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-amber-500/10 file:text-amber-600 hover:file:bg-amber-500/20"
                />
                {editProofFile && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Current file: <span className="font-semibold text-amber-600">{editProofFile}</span>
                  </p>
                )}
              </div>

              {/* Mandatory Beneficiary Receipt Proof (Edit Claim) */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center space-x-1.5">
                  <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Beneficiary Receipt Proof (Mandatory) *</span>
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleEditBeneficiaryReceiptChange}
                  className="w-full text-xs text-slate-600 dark:text-slate-300 file:mr-4 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700"
                />
                {editBeneficiaryReceiptFile && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Verified receipt: {editBeneficiaryReceiptFile}
                  </p>
                )}
                <input
                  type="text"
                  placeholder="Receipt verification note..."
                  value={editBeneficiaryProofNote}
                  onChange={(e) => setEditBeneficiaryProofNote(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-emerald-500/30 rounded-xl text-xs text-slate-900 dark:text-white"
                />
                <label className="flex items-start space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editBeneficiaryReceiptConfirmed}
                    onChange={(e) => setEditBeneficiaryReceiptConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-500 text-emerald-600"
                  />
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Beneficiary receipt proof verified.
                  </span>
                </label>
                {editReceiptError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{editReceiptError}</p>
                )}
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingClaim(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  Save &amp; Resubmit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Welfare Decision Modal (Send Back / Void / Waive / Decline) */}
      {decisionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {decisionModal.action === 'Send_Back' && 'Send Welfare Claim Back for Correction'}
                {decisionModal.action === 'Void' && 'Void Welfare Claim'}
                {decisionModal.action === 'Waive' && 'Waive Welfare Approval Workflow'}
                {decisionModal.action === 'Decline' && 'Decline Welfare Claim'}
              </h3>
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Claim <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{decisionModal.claim.id}</span> — {decisionModal.claim.memberName} ({formatUGX(decisionModal.claim.amountApproved || decisionModal.claim.amountRequested || 0)})
            </p>
            <form onSubmit={handleSubmitDecision} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {decisionModal.action === 'Send_Back'
                    ? 'Correction Instructions for Originator *'
                    : 'Official Reason / Comment *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={decisionComment}
                  onChange={(e) => {
                    setDecisionComment(e.target.value);
                    if (decisionError) setDecisionError('');
                  }}
                  placeholder={
                    decisionModal.action === 'Send_Back'
                      ? 'Specify what needs to be corrected before resubmission...'
                      : 'Provide a clear reason for this action...'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                />
                {decisionError && (
                  <p className="text-xs text-rose-500 mt-1">{decisionError}</p>
                )}
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setDecisionModal(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDecision}
                  className={`px-5 py-2 rounded-xl text-sm font-bold text-white shadow-md disabled:opacity-60 ${
                    decisionModal.action === 'Send_Back'
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : decisionModal.action === 'Waive'
                      ? 'bg-indigo-600 hover:bg-indigo-700'
                      : decisionModal.action === 'Void'
                      ? 'bg-slate-700 hover:bg-slate-800'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {isSubmittingDecision
                    ? 'Submitting...'
                    : decisionModal.action === 'Send_Back'
                    ? 'Send Back for Correction'
                    : decisionModal.action === 'Void'
                    ? 'Confirm Void'
                    : decisionModal.action === 'Waive'
                    ? 'Confirm Waive'
                    : 'Confirm Decline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expenditure Document Processing & Verification Modal */}
      {processingExpenditureDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-amber-500" />
                <span>Expenditure Document Processing &amp; Verification</span>
              </h3>
              <button
                type="button"
                onClick={() => setProcessingExpenditureDoc(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Expenditure ID:</span> <span className="font-mono">{processingExpenditureDoc.id}</span>
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Title:</span> {processingExpenditureDoc.title}
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Category:</span> {processingExpenditureDoc.category}
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Amount:</span> <span className="font-mono font-bold text-rose-600">-{formatUGX(processingExpenditureDoc.amount)}</span>
              </div>
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Recorded By:</span> {processingExpenditureDoc.recordedByName} on {processingExpenditureDoc.date}
              </div>
              {processingExpenditureDoc.receiptAttachment && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <FileText className="w-4 h-4" />
                    <span>{processingExpenditureDoc.receiptAttachment.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        title: processingExpenditureDoc.receiptAttachment?.name || 'Receipt.pdf',
                        type: `Expenditure Receipt (${processingExpenditureDoc.category})`,
                        applicant: processingExpenditureDoc.recordedByName,
                        date: processingExpenditureDoc.date,
                        attachment: processingExpenditureDoc.receiptAttachment,
                      })
                    }
                    className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[11px] hover:bg-amber-600 transition"
                  >
                    Preview Receipt
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Document Processing Status *
                </label>
                <select
                  value={docProcessingStatus}
                  onChange={(e) => setDocProcessingStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="Verified & Processed">Verified &amp; Processed (SHA-256 Valid)</option>
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Flagged">Flagged / Needs Re-submission</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Processing &amp; Audit Notes
                </label>
                <textarea
                  rows={2}
                  value={docProcessingNote}
                  onChange={(e) => setDocProcessingNote(e.target.value)}
                  placeholder="Enter officer validation notes, OCR extraction results, or audit remarks..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProcessingExpenditureDoc(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setProcessingExpenditureDoc(null);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition shadow-sm"
              >
                Save Processing Status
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

      {/* Official Welfare Claim Dossier Preview Modal */}
      <WelfareClaimPreviewModal
        claim={previewClaim}
        isOpen={Boolean(previewClaim)}
        onClose={() => setPreviewClaim(null)}
        members={members}
      />
    </div>
  );
};
