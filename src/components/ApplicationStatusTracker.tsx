import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import { composeFullName, resolveNameParts } from '../utils/nameParts';
import {
  AccountModeContext,
  ApplicationStatusSummary,
  AttachmentFile,
  Loan,
  LoanWorkflowStage,
  MembershipApplication,
  MembershipWorkflowStage,
  Member,
  PortalAccountMode,
  ShareTier,
  WelfareClaim,
  WelfareWorkflowStage,
} from '../types';
import {
  Search,
  CheckCircle2,
  Clock,
  Ban,
  AlertTriangle,
  FileSearch,
  Award,
  UserCheck,
  Loader2,
  RefreshCw,
  FileCheck2,
  Download,
  CreditCard,
  Printer,
  Paperclip,
  Eye,
  Receipt,
  RotateCcw,
  ShieldCheck,
  QrCode,
  X,
  Trash2,
  Edit2,
  CornerUpLeft,
  XCircle,
  HeartHandshake,
  Lock,
  WifiOff,
} from 'lucide-react';
import { getQueuedMutations } from '../services/offlineSyncService';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { WelfareClaimPreviewModal } from './WelfareClaimPreviewModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import {
  downloadApplicationStatusPdf,
  downloadCr80IdCardPdf,
  downloadLoanApplicationPdf,
  downloadMembershipApplicationPdf,
  downloadWelfareClaimPdf,
  readFileAsAttachment,
} from '../utils/pdfExport';
import { generateMemberQrDataUrl } from '../utils/qrCode';
import { getLoanTotals } from '../utils/loanSchedule';
import {
  buildLoanPipelineSteps,
  buildMembershipPipelineSteps,
  buildWelfarePipelineSteps,
  getCommitteeRoutingFlags,
  getMembershipReceiptPendingReason,
  getNextLoanStageAfterGuarantor,
  getNextLoanStageAfterTreasurer,
  getNextMembershipStageAfterRecommender,
  getNextMembershipStageAfterTreasurer,
  getNextWelfareStageAfterCoordinator,
  getNextWelfareStageAfterTreasurer,
  hasMembershipOnboardingFeePop,
  hasMembershipFirstWeeklyContributionPop,
  isMembershipReceiptEligible,
  resolveLoanApplicantRole,
  resolveMembershipApplicantRole,
  resolveWelfareApplicantRole,
} from '../utils/approvalRouting';

interface ApplicationStatusTrackerProps {
  isPublicMode?: boolean;
  authToken?: string | null;
  accountMode?: PortalAccountMode;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void | Promise<void>;
  currentMember?: Member | null;
  isCommittee?: boolean;
  membershipApps?: MembershipApplication[];
  loans?: Loan[];
  welfareClaims?: WelfareClaim[];
  members?: Member[];
  initialQuery?: string;
  onEditMembershipApp?: (appId: string, updates: Partial<MembershipApplication>) => Promise<boolean> | void;
  onUpdateMembershipStage?: (
    appId: string,
    stage: MembershipWorkflowStage,
    approvals: {
      recommender?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
      finalize?: boolean;
    }
  ) => Promise<boolean> | void;
  onDecisionMembershipApp?: (
    appId: string,
    action: 'Probation' | 'Reject' | 'Decline' | 'Restore_Review' | 'Send_Back' | 'Void' | 'Waive',
    comment: string,
    probationUntil?: string
  ) => Promise<boolean> | void;
  onEditLoan?: (loanId: string, updates: Partial<Loan>) => Promise<boolean> | void;
  onUpdateLoanStage?: (
    loanId: string,
    stage: LoanWorkflowStage,
    approvals: {
      guarantor?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
    },
    guarantorAttachments?: AttachmentFile[]
  ) => Promise<boolean> | void;
  onDecisionLoan?: (
    loanId: string,
    action: 'Waive' | 'Reject' | 'Decline' | 'Send_Back' | 'Void',
    comment: string
  ) => Promise<boolean> | void;
  onUpdateWelfareStage?: (
    claimId: string,
    stage: WelfareWorkflowStage,
    approvals: {
      coordinator?: boolean;
      treasurer?: boolean;
      viceChairperson?: boolean;
      chairperson?: boolean;
    }
  ) => Promise<boolean> | void;
  onUpdateWelfareClaim?: (updatedClaim: WelfareClaim) => Promise<boolean> | void;
  onDecisionWelfareClaim?: (
    claimId: string,
    action: 'Send_Back' | 'Void' | 'Waive' | 'Decline',
    comment: string
  ) => Promise<boolean> | void;
  onDeleteMembershipApp?: (appId: string) => Promise<boolean> | void;
  onDeleteLoan?: (loanId: string) => Promise<boolean> | void;
  onDeleteWelfareClaim?: (claimId: string) => Promise<boolean> | void;
  queuedResourceIds?: Set<string>;
  isOffline?: boolean;
}

export const ApplicationStatusTracker: React.FC<ApplicationStatusTrackerProps> = ({
  isPublicMode = false,
  authToken = null,
  accountMode = 'management',
  accountModeContext = null,
  onSwitchAccountMode,
  currentMember = null,
  isCommittee = false,
  membershipApps = [],
  loans = [],
  welfareClaims = [],
  members = [],
  initialQuery = '',
  queuedResourceIds,
  isOffline = false,
  onEditMembershipApp,
  onUpdateMembershipStage,
  onDecisionMembershipApp,
  onEditLoan,
  onUpdateLoanStage,
  onDecisionLoan,
  onUpdateWelfareStage,
  onUpdateWelfareClaim,
  onDecisionWelfareClaim,
  onDeleteMembershipApp,
  onDeleteLoan,
  onDeleteWelfareClaim,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Membership' | 'Loan' | 'Welfare'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'QUEUED' | 'APPROVED' | 'CLOSED'>('ALL');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicSearched, setPublicSearched] = useState(false);
  const [serverResults, setServerResults] = useState<ApplicationStatusSummary[] | null>(null);

  // Dossier Review & Decision Modals
  const [reviewAppId, setReviewAppId] = useState<string | null>(null);
  const [reviewedAppIds, setReviewedAppIds] = useState<Set<string>>(() => new Set());
  const [appDecisionTarget, setAppDecisionTarget] = useState<{
    app: MembershipApplication;
    action: 'Probation' | 'Reject' | 'Decline' | 'Restore_Review' | 'Send_Back' | 'Void' | 'Waive';
  } | null>(null);
  const [appDecisionComment, setAppDecisionComment] = useState('');
  const [probationUntil, setProbationUntil] = useState('');
  const [appDecisionError, setAppDecisionError] = useState<string | null>(null);
  const [submittingAppDecision, setSubmittingAppDecision] = useState(false);

  const [reviewLoanId, setReviewLoanId] = useState<string | null>(null);
  const [reviewedLoanIds, setReviewedLoanIds] = useState<Set<string>>(() => new Set());
  const [loanDecisionModalState, setLoanDecisionModalState] = useState<{
    loanId: string;
    action: 'Waive' | 'Reject' | 'Decline' | 'Send_Back' | 'Void';
  } | null>(null);
  const [loanDecisionComment, setLoanDecisionComment] = useState('');
  const [loanDecisionError, setLoanDecisionError] = useState<string | null>(null);
  const [submittingLoanDecision, setSubmittingLoanDecision] = useState(false);

  const [reviewWelfareId, setReviewWelfareId] = useState<string | null>(null);
  const [previewWelfareDossier, setPreviewWelfareDossier] = useState<WelfareClaim | null>(null);
  const [welfareDecisionModal, setWelfareDecisionModal] = useState<{
    claim: WelfareClaim;
    action: 'Send_Back' | 'Void' | 'Waive' | 'Decline';
  } | null>(null);
  const [welfareDecisionComment, setWelfareDecisionComment] = useState('');
  const [welfareDecisionError, setWelfareDecisionError] = useState<string | null>(null);
  const [submittingWelfareDecision, setSubmittingWelfareDecision] = useState(false);

  // Originator Edit Modals
  const [editingMembershipApp, setEditingMembershipApp] = useState<MembershipApplication | null>(null);
  const [editMemFullName, setEditMemFullName] = useState('');
  const [editMemFirstName, setEditMemFirstName] = useState('');
  const [editMemMiddleName, setEditMemMiddleName] = useState('');
  const [editMemSurname, setEditMemSurname] = useState('');
  const [editMemPhone, setEditMemPhone] = useState('');
  const [editMemEmail, setEditMemEmail] = useState('');
  const [editMemNin, setEditMemNin] = useState('');
  const [editMemAddress, setEditMemAddress] = useState('');
  const [editMemOccupation, setEditMemOccupation] = useState('');
  const [editMemNokName, setEditMemNokName] = useState('');
  const [editMemNokRelation, setEditMemNokRelation] = useState('');
  const [editMemNokPhone, setEditMemNokPhone] = useState('');
  const [editMemShareTier, setEditMemShareTier] = useState<ShareTier>('GOLD');
  const [editMemFeePaid, setEditMemFeePaid] = useState(true);
  const [editMemPaymentMethod, setEditMemPaymentMethod] = useState('MTN Mobile Money');
  const [editMemPaymentReference, setEditMemPaymentReference] = useState('');
  const [editMemPaymentDate, setEditMemPaymentDate] = useState('');
  const [editMemDepositingAccountName, setEditMemDepositingAccountName] = useState('');
  const [editMemPopAttachment, setEditMemPopAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [editMemPurpose, setEditMemPurpose] = useState('');
  const [editMemRecommenderId, setEditMemRecommenderId] = useState('');
  const [savingMemEdit, setSavingMemEdit] = useState(false);

  const [editingLoanApp, setEditingLoanApp] = useState<Loan | null>(null);
  const [editLoanAmount, setEditLoanAmount] = useState(0);
  const [editLoanMonths, setEditLoanMonths] = useState(3);
  const [editLoanPurpose, setEditLoanPurpose] = useState('');
  const [editLoanGuarantorId, setEditLoanGuarantorId] = useState('');
  const [editLoanError, setEditLoanError] = useState<string | null>(null);
  const [savingLoanEdit, setSavingLoanEdit] = useState(false);

  const [editingWelfareClaim, setEditingWelfareClaim] = useState<WelfareClaim | null>(null);
  const [editWelEventType, setEditWelEventType] = useState<WelfareClaim['eventType']>('Sickness');
  const [editWelDate, setEditWelDate] = useState('');
  const [editWelAmount, setEditWelAmount] = useState(200000);
  const [editWelMode, setEditWelMode] = useState('MTN Mobile Money');
  const [editWelDetails, setEditWelDetails] = useState('');
  const [editWelAttachment, setEditWelAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [savingWelEdit, setSavingWelEdit] = useState(false);

  const [selectedCardApp, setSelectedCardApp] = useState<MembershipApplication | null>(null);
  const [printableStatusDoc, setPrintableStatusDoc] = useState<OfficialPrintableDocument | null>(null);
  const [cardQrUrl, setCardQrUrl] = useState<string>('');
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [updatingAppStageId, setUpdatingAppStageId] = useState<string | null>(null);
  const [updatingLoanStageId, setUpdatingLoanStageId] = useState<string | null>(null);
  const [updatingWelfareStageId, setUpdatingWelfareStageId] = useState<string | null>(null);
  const [guarantorSignOffIdAttachment, setGuarantorSignOffIdAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [guarantorSignOffPhotoAttachment, setGuarantorSignOffPhotoAttachment] = useState<AttachmentFile | undefined>(undefined);

  const isMemberMode = accountMode === 'member';
  const isSystemAdmin = currentMember?.role === 'System Admin' || currentMember?.id === 'SYSADMIN';
  // Strictly Chairperson or Vice Chairperson ONLY for Waive / Probation authority (in Management Mode)
  const isStrictChairOrViceChair =
    !isMemberMode &&
    (currentMember?.role === 'Chairperson' || currentMember?.role === 'Vice Chairperson');

  const isMembershipOriginator = useCallback(
    (app: MembershipApplication): boolean => {
      if (!currentMember) return false;
      if (app.submittedById) return app.submittedById === currentMember.id;
      return Boolean(
        app.assignedMemberId === currentMember.id ||
          (app.email && currentMember.email && app.email.toLowerCase() === currentMember.email.toLowerCase()) ||
          app.fullName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()
      );
    },
    [currentMember]
  );

  const isLoanOriginator = useCallback(
    (loan: Loan): boolean => {
      if (!currentMember) return false;
      if (loan.submittedById) return loan.submittedById === currentMember.id;
      return Boolean(
        (loan.borrowerId && loan.borrowerId === currentMember.id) ||
          loan.borrowerName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()
      );
    },
    [currentMember]
  );

  const isWelfareOriginator = useCallback(
    (claim: WelfareClaim): boolean => {
      if (!currentMember) return false;
      if (claim.submittedById) return claim.submittedById === currentMember.id;
      return Boolean(
        claim.memberId === currentMember.id ||
          claim.memberName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()
      );
    },
    [currentMember]
  );

  const openEditMembershipModal = (app: MembershipApplication) => {
    if (app.workflowStage !== 'Returned_For_Fixes') return;
    setEditingMembershipApp(app);
    const ap = resolveNameParts(app);
    setEditMemFirstName(ap.firstName);
    setEditMemMiddleName(ap.middleName);
    setEditMemSurname(ap.surname);
    setEditMemFullName(app.fullName);
    setEditMemPhone(app.phone || '');
    setEditMemEmail(app.email || '');
    setEditMemNin(app.nin || '');
    setEditMemAddress(app.address || '');
    setEditMemOccupation(app.occupation || '');
    setEditMemNokName(app.nokName || '');
    setEditMemNokRelation(app.nokRelation || '');
    setEditMemNokPhone(app.nokPhone || '');
    setEditMemShareTier(app.shareTier);
    setEditMemFeePaid(Boolean(app.registrationFeePaid));
    setEditMemPaymentMethod(app.paymentMethod || 'MTN Mobile Money');
    setEditMemPaymentReference(app.paymentReference || '');
    setEditMemPaymentDate(app.paymentDate || app.applicationDate || '');
    setEditMemDepositingAccountName(app.depositingAccountName || app.fullName || '');
    const existingPop =
      app.proofOfPaymentAttachment ||
      app.attachments?.find((a) =>
        /pop|proof\s*of\s*payment|onboarding\s*fee|registration\s*fee/i.test(
          `${a.category || ''} ${a.name || ''}`
        )
      );
    setEditMemPopAttachment(existingPop);
    setEditMemPurpose(app.purposeForJoining || '');
    setEditMemRecommenderId(app.recommenderId || '');
  };

  const openEditLoanModal = (loan: Loan) => {
    if (loan.workflowStage !== 'Returned_For_Correction') return;
    setEditingLoanApp(loan);
    setEditLoanAmount(loan.amountRequested);
    setEditLoanMonths(loan.repaymentPeriodMonths);
    setEditLoanPurpose(loan.purpose || '');
    setEditLoanGuarantorId(loan.guarantorId || '');
    setEditLoanError(null);
  };

  const openEditWelfareModal = (claim: WelfareClaim) => {
    if (claim.workflowStage !== 'Returned_For_Correction') return;
    setEditingWelfareClaim(claim);
    setEditWelEventType(claim.eventType);
    setEditWelDate(claim.occurrenceDate);
    setEditWelAmount(claim.amountRequested ?? claim.amountApproved ?? 200000);
    setEditWelMode(claim.preferredMode || 'MTN Mobile Money');
    setEditWelDetails(claim.proofDetails || '');
    setEditWelAttachment(claim.proofAttachment);
  };

  useEffect(() => {
    if (!selectedCardApp) {
      setCardQrUrl('');
      return;
    }
    let active = true;
    generateMemberQrDataUrl(selectedCardApp.assignedMemberId || selectedCardApp.id, 180)
      .then((url) => {
        if (active) setCardQrUrl(url);
      })
      .catch(() => {
        if (active) setCardQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [selectedCardApp]);

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();

  const getAppAttachments = (app: MembershipApplication): AttachmentFile[] => {
    if (app.attachments && app.attachments.length > 0) return app.attachments;
    return [
      { name: 'Passport_Photo.png', mimeType: 'image/png', category: 'Passport Photo' },
      { name: 'National_ID_Copy.pdf', mimeType: 'application/pdf', category: 'National ID Copy' },
      { name: 'LC_Letter.pdf', mimeType: 'application/pdf', category: "LC's Letter" },
    ];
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
    ];
  };

  const handlePrintCR80 = (app: MembershipApplication) => {
    setSelectedCardApp(app);
    setTimeout(() => {
      window.print();
    }, 250);
  };

  const localMemberFallback = useMemo<ApplicationStatusSummary[]>(() => {
    if (isPublicMode || !currentMember) return [];

    const canApproveMembership = Boolean(currentMember.effectiveRights?.approveMembershipApps);
    const canApproveLoans = Boolean(currentMember.effectiveRights?.approveLoans);
    const canManageWelfare = Boolean(currentMember.effectiveRights?.manageWelfareClaims);

    const appItems: ApplicationStatusSummary[] = membershipApps
      .filter((app) => {
        if (isCommittee) return true;
        const isOwn = isMembershipOriginator(app);
        const needsRecommenderAction =
          app.workflowStage === 'Pending_Recommender' &&
          !app.recommenderApproved &&
          (app.recommenderId === currentMember.id || app.recommenderName === currentMember.name);
        const needsDelegatedAction =
          canApproveMembership &&
          !isOwn &&
          ((app.workflowStage === 'Pending_Treasurer' && !app.treasurerValidated) ||
            (app.workflowStage === 'Pending_ViceChair_Approval' && !app.viceChairApproved) ||
            (app.workflowStage === 'Pending_Chairperson' && !app.chairpersonApproved));
        return isOwn || needsRecommenderAction || needsDelegatedAction;
      })
      .map((app) => {
        const applicantRole = resolveMembershipApplicantRole(app, members);
        const steps = buildMembershipPipelineSteps(app, members);
        const isApproved = Boolean(app.chairpersonApproved || app.workflowStage === 'Completed_Approved');
        const isRejected = app.workflowStage === 'Rejected' || app.workflowStage === 'Declined';
        const isVoided = app.workflowStage === 'Voided';
        const isReturned = app.workflowStage === 'Returned_For_Fixes';
        const hasPop = hasMembershipOnboardingFeePop(app);
        const receiptEligible = isMembershipReceiptEligible(app);
        return {
          id: app.id,
          applicationType: 'Membership',
          applicantName: app.fullName,
          applicantRole,
          submittedDate: app.applicationDate,
          workflowStage: app.workflowStage,
          stageLabel: app.workflowStage.replace(/_/g, ' '),
          step1Label: steps[0]?.label || `Recommender (${app.recommenderName || 'Active Member'})`,
          step1Done: Boolean(steps[0]?.done),
          step2Label: steps[1]?.label || 'Treasurer Validation',
          step2Done: Boolean(steps[1]?.done),
          step3Label: steps[steps.length - 1]?.label || 'Chairperson & Admission',
          step3Done: Boolean(steps[steps.length - 1]?.done),
          steps,
          isApproved,
          isRejected,
          isVoided,
          isProbationOrWaived: app.workflowStage === 'On_Probation' || app.workflowStage === 'Waived',
          isReturnedForCorrection: isReturned,
          submittedById: app.submittedById,
          submittedByName: app.submittedByName,
          correctionComment: app.correctionComment || app.returnedReason,
          correctionRequestedBy: app.correctionRequestedBy,
          correctionRequestedDate: app.correctionRequestedDate || app.returnedDate,
          assignedMemberId: app.assignedMemberId,
          admissionNo: app.admissionNo,
          shareTier: app.shareTier,
          registrationFeePaid: app.registrationFeePaid,
          registrationFeeAmount: app.registrationFeeAmount ?? 100000,
          paymentMethod: app.paymentMethod,
          paymentReference: app.paymentReference,
          paymentDate: app.paymentDate,
          depositingAccountName: app.depositingAccountName,
          hasOnboardingFeePop: hasPop,
          recommenderName: app.recommenderName,
          receiptIssued: receiptEligible,
          receiptNumber: receiptEligible ? app.receiptNumber || `RCPT-REG-${app.id}` : undefined,
          receiptIssuedAt: receiptEligible ? app.receiptIssuedAt || app.treasurerValidationDate : undefined,
          receiptIssuedBy: receiptEligible ? app.receiptIssuedBy || app.treasurerValidatedBy : undefined,
          receiptDispatchedToApplicant: Boolean(receiptEligible && app.receiptDispatchedToApplicant),
          receiptDispatchedToRecommender: Boolean(receiptEligible && app.receiptDispatchedToRecommender),
          receiptDispatchSummary: receiptEligible ? app.receiptDispatchSummary : undefined,
          decisionComment: app.decisionComment,
          decisionBy: app.decisionBy,
          decisionDate: app.decisionDate,
          probationUntil: app.probationUntil,
        };
      });

    const loanItems: ApplicationStatusSummary[] = loans
      .filter((loan) => {
        if (isCommittee) return true;
        const isOwn = isLoanOriginator(loan);
        const needsGuarantorAction =
          loan.workflowStage === 'Pending_Guarantor' &&
          !loan.guarantorApproved &&
          (loan.guarantorId === currentMember.id || loan.guarantorName === currentMember.name);
        const needsDelegatedAction =
          canApproveLoans &&
          !isOwn &&
          ((loan.workflowStage === 'Pending_Treasurer' && !loan.treasurerValidated) ||
            (loan.workflowStage === 'Pending_ViceChairperson' && !loan.viceChairpersonApproved) ||
            (loan.workflowStage === 'Pending_Chairperson' && !loan.chairpersonApproved));
        return isOwn || needsGuarantorAction || needsDelegatedAction;
      })
      .map((loan) => {
        const applicantRole = resolveLoanApplicantRole(loan, members);
        const steps = buildLoanPipelineSteps(loan, members);
        const isApproved = Boolean(
          loan.chairpersonApproved ||
            loan.workflowStage === 'Processing_Form_Issued' ||
            loan.workflowStage === 'Completed'
        );
        const isRejected = loan.workflowStage === 'Rejected' || loan.workflowStage === 'Declined';
        const isVoided = loan.workflowStage === 'Voided';
        const isReturned = loan.workflowStage === 'Returned_For_Correction';
        return {
          id: loan.id,
          applicationType: 'Loan',
          applicantName: loan.borrowerName,
          applicantRole,
          submittedDate: loan.applicationDate,
          workflowStage: loan.workflowStage,
          stageLabel: loan.workflowStage.replace(/_/g, ' '),
          step1Label: steps[0]?.label || `Guarantor (${loan.guarantorName || 'Active Member'})`,
          step1Done: Boolean(steps[0]?.done),
          step2Label: steps[1]?.label || 'Treasurer Validation',
          step2Done: Boolean(steps[1]?.done),
          step3Label: steps[steps.length - 1]?.label || 'Chairperson Approval',
          step3Done: Boolean(steps[steps.length - 1]?.done),
          steps,
          isApproved,
          isRejected,
          isVoided,
          isProbationOrWaived: loan.workflowStage === 'Waived',
          isReturnedForCorrection: isReturned,
          submittedById: loan.submittedById,
          submittedByName: loan.submittedByName,
          correctionComment: loan.correctionComment,
          correctionRequestedBy: loan.correctionRequestedBy,
          correctionRequestedDate: loan.correctionRequestedDate,
          amountRequested: loan.amountRequested,
          repaymentPeriodMonths: loan.repaymentPeriodMonths,
          purpose: loan.purpose,
          interestRateMonthly: loan.interestRateMonthly,
          totalRepaid: loan.totalRepaid,
          receiptNumber: `RCPT-${loan.id}`,
          decisionComment: loan.decisionComment,
          decisionBy: loan.decisionBy,
          decisionDate: loan.decisionDate,
        };
      });

    const welfareItems: ApplicationStatusSummary[] = welfareClaims
      .filter((claim) => isCommittee || canManageWelfare || isWelfareOriginator(claim))
      .map((claim) => {
        const applicantRole = resolveWelfareApplicantRole(claim, members);
        const steps = buildWelfarePipelineSteps(claim, members);
        const isApproved = Boolean(claim.chairpersonApproved || claim.workflowStage === 'Approved_Paid');
        const isRejected = claim.workflowStage === 'Declined';
        const isVoided = claim.workflowStage === 'Voided';
        const isReturned = claim.workflowStage === 'Returned_For_Correction';
        return {
          id: claim.id,
          applicationType: 'Welfare',
          applicantName: `${claim.memberName} (${claim.eventType})`,
          applicantRole,
          submittedDate: claim.submissionDate,
          workflowStage: claim.workflowStage,
          stageLabel: claim.workflowStage.replace(/_/g, ' '),
          step1Label: steps[0]?.label || 'Coordinator Review',
          step1Done: Boolean(steps[0]?.done),
          step2Label: steps[1]?.label || 'Treasurer Validation',
          step2Done: Boolean(steps[1]?.done),
          step3Label: steps[steps.length - 1]?.label || 'Chairperson Approval & Payout',
          step3Done: Boolean(steps[steps.length - 1]?.done),
          steps,
          isApproved,
          isRejected,
          isVoided,
          isProbationOrWaived: claim.workflowStage === 'Waived',
          isReturnedForCorrection: isReturned,
          submittedById: claim.submittedById || claim.memberId,
          submittedByName: claim.submittedByName || claim.memberName,
          correctionComment: claim.correctionComment,
          correctionRequestedBy: claim.correctionRequestedBy,
          correctionRequestedDate: claim.correctionRequestedDate,
          amountRequested: claim.amountRequested ?? claim.amountApproved,
          amountApproved: claim.amountApproved,
          eventType: claim.eventType,
          occurrenceDate: claim.occurrenceDate,
          preferredMode: claim.preferredMode,
          receiptNumber: `RCPT-${claim.id}`,
          decisionComment: claim.decisionComment,
          decisionBy: claim.decisionBy,
          decisionDate: claim.decisionDate,
        };
      });

    return [...appItems, ...loanItems, ...welfareItems];
  }, [
    isPublicMode,
    currentMember,
    membershipApps,
    loans,
    welfareClaims,
    members,
    isCommittee,
    isMembershipOriginator,
    isLoanOriginator,
    isWelfareOriginator,
  ]);

  const fetchAuthenticatedStatuses = useCallback(async () => {
    if (isPublicMode || !authToken || !navigator.onLine || isOffline) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/applications/status', {
        headers: {
          Authorization: `Bearer ${authToken}`,
          'X-Portal-Account-Mode': accountMode,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setServerResults(Array.isArray(data.results) ? data.results : []);
      }
    } catch {
      // Offline / network fallback uses localMemberFallback seamlessly
    } finally {
      setLoading(false);
    }
  }, [isPublicMode, authToken, accountMode, isOffline]);

  useEffect(() => {
    if (!isPublicMode && authToken) {
      fetchAuthenticatedStatuses();
    }
  }, [isPublicMode, authToken, fetchAuthenticatedStatuses, membershipApps.length, loans.length, welfareClaims.length]);

  const handlePublicLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (clean.length < 3) {
      setError('Enter your Membership Application ID (e.g. APP-2043), Email, or Phone number.');
      return;
    }
    if (/^(loan[-_\s]?|ln[-_])/i.test(clean)) {
      setError(
        'Only Membership Applications (e.g. APP-2043) can be tracked from this page. Please sign in with your Member ID (GRCH-) to access member account services.'
      );
      setServerResults([]);
      setPublicSearched(true);
      return;
    }
    setLoading(true);
    setError(null);
    setPublicSearched(true);

    const performOfflineLookup = async () => {
      const cleanLower = clean.toLowerCase();
      const cleanDigits = clean.replace(/\D/g, '');
      const foundApps = membershipApps.filter((a) => {
        if (a.id.toLowerCase() === cleanLower) return true;
        if (a.email && a.email.toLowerCase() === cleanLower) return true;
        if (a.nin && a.nin.toLowerCase() === cleanLower) return true;
        if (a.phone && cleanDigits && a.phone.replace(/\D/g, '').includes(cleanDigits)) return true;
        if (a.fullName && a.fullName.toLowerCase().includes(cleanLower)) return true;
        return false;
      });

      // Also scan queued offline mutations
      try {
        const queue = await getQueuedMutations();
        for (const item of queue) {
          if (item.url.includes('membership-apps') && item.body && typeof item.body === 'object') {
            const b = item.body as Partial<MembershipApplication>;
            const bId = String(b.id || '').toLowerCase();
            const bEmail = String(b.email || '').toLowerCase();
            const bPhone = String(b.phone || '').replace(/\D/g, '');
            const bName = String(b.fullName || '').toLowerCase();
            if (
              bId === cleanLower ||
              bEmail === cleanLower ||
              (cleanDigits && bPhone.includes(cleanDigits)) ||
              bName.includes(cleanLower)
            ) {
              if (!foundApps.some((existing) => existing.id === b.id)) {
                foundApps.push(b as MembershipApplication);
              }
            }
          }
        }
      } catch {
        // ignore
      }

      if (foundApps.length > 0) {
        const summaries: ApplicationStatusSummary[] = foundApps.map((app) => {
          const applicantRole = resolveMembershipApplicantRole(app, members);
          const steps = buildMembershipPipelineSteps(app, members);
          const isApproved = Boolean(app.chairpersonApproved || app.workflowStage === 'Completed_Approved');
          const isRejected = app.workflowStage === 'Rejected' || app.workflowStage === 'Declined';
          const isVoided = app.workflowStage === 'Voided';
          const isReturned = app.workflowStage === 'Returned_For_Fixes';
          const hasPop = hasMembershipOnboardingFeePop(app);
          const receiptEligible = isMembershipReceiptEligible(app);
          return {
            id: app.id,
            applicationType: 'Membership',
            applicantName: app.fullName,
            applicantRole,
            submittedDate: app.applicationDate || new Date().toISOString().split('T')[0],
            workflowStage: app.workflowStage,
            stageLabel: app.workflowStage.replace(/_/g, ' '),
            step1Label: steps[0]?.label || `Recommender (${app.recommenderName || 'Active Member'})`,
            step1Done: Boolean(steps[0]?.done),
            step2Label: steps[1]?.label || 'Treasurer Validation',
            step2Done: Boolean(steps[1]?.done),
            step3Label: steps[steps.length - 1]?.label || 'Chairperson & Admission',
            step3Done: Boolean(steps[steps.length - 1]?.done),
            steps,
            isApproved,
            isRejected,
            isVoided,
            isProbationOrWaived: app.workflowStage === 'On_Probation' || app.workflowStage === 'Waived',
            isReturnedForCorrection: isReturned,
            submittedById: app.submittedById,
            submittedByName: app.submittedByName,
            correctionComment: app.correctionComment || app.returnedReason,
            correctionRequestedBy: app.correctionRequestedBy,
            correctionRequestedDate: app.correctionRequestedDate || app.returnedDate,
            assignedMemberId: app.assignedMemberId,
            admissionNo: app.admissionNo,
            shareTier: app.shareTier,
            registrationFeePaid: app.registrationFeePaid,
            registrationFeeAmount: app.registrationFeeAmount ?? 100000,
            paymentMethod: app.paymentMethod,
            paymentReference: app.paymentReference,
            paymentDate: app.paymentDate,
            depositingAccountName: app.depositingAccountName,
            hasOnboardingFeePop: hasPop,
            recommenderName: app.recommenderName,
            receiptIssued: receiptEligible,
            receiptNumber: receiptEligible ? app.receiptNumber || `RCPT-REG-${app.id}` : undefined,
            receiptIssuedAt: receiptEligible ? app.receiptIssuedAt || app.treasurerValidationDate : undefined,
            receiptIssuedBy: receiptEligible ? app.receiptIssuedBy || app.treasurerValidatedBy : undefined,
            receiptDispatchedToApplicant: Boolean(receiptEligible && app.receiptDispatchedToApplicant),
            receiptDispatchedToRecommender: Boolean(receiptEligible && app.receiptDispatchedToRecommender),
            receiptDispatchSummary: receiptEligible ? app.receiptDispatchSummary : undefined,
            decisionComment: app.decisionComment,
            decisionBy: app.decisionBy,
            decisionDate: app.decisionDate,
            probationUntil: app.probationUntil,
          };
        });
        setServerResults(summaries);
        return true;
      }
      return false;
    };

    if (!navigator.onLine) {
      const found = await performOfflineLookup();
      if (!found) {
        setError(`No local/offline membership applications found matching "${clean}".`);
        setServerResults([]);
      }
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/public/application-status?query=${encodeURIComponent(clean)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const found = await performOfflineLookup();
        if (!found) {
          setError(data.error || 'Unable to query membership application status.');
          setServerResults([]);
        }
        return;
      }
      if (data.restrictedType && data.message) {
        setError(data.message);
        setServerResults([]);
        return;
      }
      setServerResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      const found = await performOfflineLookup();
      if (!found) {
        setError('Network offline and no matching local application found on this device.');
        setServerResults([]);
      }
    } finally {
      setLoading(false);
    }
  };

  // Merge live React state with any server-archived historical items
  const combinedItems = useMemo(() => {
    if (isPublicMode) {
      return (serverResults || []).filter((item) => item.applicationType === 'Membership');
    }
    const mergedMap = new Map<string, ApplicationStatusSummary>();
    for (const item of localMemberFallback) {
      mergedMap.set(`${item.applicationType}-${item.id}`, item);
    }
    if (Array.isArray(serverResults)) {
      for (const item of serverResults) {
        const key = `${item.applicationType}-${item.id}`;
        if (!mergedMap.has(key)) {
          mergedMap.set(key, item);
        }
      }
    }
    return Array.from(mergedMap.values()).sort((a, b) => {
      const bucket = (s: ApplicationStatusSummary) =>
        s.isRejected || s.isVoided || s.workflowStage === 'Waived'
          ? 3
          : s.isApproved
            ? 2
            : s.isProbationOrWaived || s.isReturnedForCorrection
              ? 1
              : 0;
      const diff = bucket(a) - bucket(b);
      if (diff !== 0) return diff;
      return b.submittedDate.localeCompare(a.submittedDate);
    });
  }, [isPublicMode, serverResults, localMemberFallback]);

  const isSummaryClosed = (item: ApplicationStatusSummary) =>
    Boolean(item.isRejected || item.isVoided || item.workflowStage === 'Waived');

  const statusCounts = useMemo(() => {
    let queued = 0;
    let approved = 0;
    let closed = 0;
    for (const item of combinedItems) {
      if (isSummaryClosed(item)) {
        closed += 1;
      } else if (item.isApproved) {
        approved += 1;
      } else {
        queued += 1;
      }
    }
    return { all: combinedItems.length, queued, approved, closed };
  }, [combinedItems]);

  const displayedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedItems.filter((item) => {
      if (isPublicMode && item.applicationType !== 'Membership') return false;
      const matchesType = isPublicMode || typeFilter === 'ALL' || item.applicationType === typeFilter;
      if (!matchesType) return false;

      if (!isPublicMode) {
        const isClosedItem = isSummaryClosed(item);
        const isQueuedItem = !item.isApproved && !isClosedItem;
        if (statusFilter === 'QUEUED' && !isQueuedItem) return false;
        if (statusFilter === 'APPROVED' && !item.isApproved) return false;
        if (statusFilter === 'CLOSED' && !isClosedItem) return false;
      }

      if (isPublicMode || !q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.applicantName.toLowerCase().includes(q) ||
        item.stageLabel.toLowerCase().includes(q)
      );
    });
  }, [combinedItems, typeFilter, statusFilter, isPublicMode, query]);

  const activeReviewApp = reviewAppId
    ? membershipApps.find((a) => a.id === reviewAppId) || null
    : null;

  const activeReviewLoan = reviewLoanId
    ? loans.find((l) => l.id === reviewLoanId) || null
    : null;

  const activeReviewWelfare = reviewWelfareId
    ? welfareClaims.find((w) => w.id === reviewWelfareId) || null
    : null;

  return (
    <div className="space-y-5 pb-12">
      {/* Header & Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
              <FileSearch className="w-5 h-5 text-amber-500" />
              <span>
                {isPublicMode
                  ? 'Membership Application Status Tracker'
                  : 'Application Status Tracker & Queued Approval Desk'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPublicMode
                ? 'Track your SACCO Membership application stage using your issued Application ID (APP-XXXX), Email, or Phone number.'
                : isCommittee
                  ? 'All queued Membership & Loan applications are viewed, reviewed, and sequentially approved here, alongside approved and archived records.'
                  : 'Shows only your own applications and applications currently awaiting your required action (Recommender or Guarantor sign-off).'}
            </p>
          </div>
          {!isPublicMode && (
            <button
              type="button"
              onClick={fetchAuthenticatedStatuses}
              disabled={loading || isOffline}
              title={isOffline ? 'Offline mode active — reading local cached records' : 'Refresh status from SACCO server'}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition self-start sm:self-center"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isOffline ? 'Local Cache Active' : 'Refresh Status'}</span>
            </button>
          )}
        </div>

        {(isOffline || (queuedResourceIds && queuedResourceIds.size > 0)) && (
          <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3 flex items-center space-x-2.5 text-xs text-amber-800 dark:text-amber-200">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Offline Requests &amp; Approvals Active:</strong>{' '}
              {isOffline
                ? 'You are currently offline. You can submit requests, perform Recommender/Guarantor sign-offs, approve stages, and record decisions — everything is saved locally and syncs automatically once back online.'
                : `${queuedResourceIds?.size || 0} request/approval action(s) saved offline and waiting to sync with the server.`}
            </span>
          </div>
        )}

        {!isPublicMode && isMemberMode && accountModeContext?.canToggle && (
          <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center space-x-2.5 text-xs">
              <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <p className="font-bold text-amber-900 dark:text-amber-200">
                  Member Account Active — {accountModeContext.committeeRole} Committee Approvals Locked
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  In your Member Account, only personal Recommender/Guarantor sign-offs (where named) are active. Switch to your Management Account to approve at your committee level.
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

        <form
          onSubmit={isPublicMode ? handlePublicLookup : (e) => e.preventDefault()}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isPublicMode
                  ? 'Enter Membership Application ID (e.g. APP-2043), Email, or Phone...'
                  : 'Filter by Application ID, Applicant Name, or Stage...'
              }
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!isPublicMode &&
              (['ALL', 'Membership', 'Loan', 'Welfare'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap shrink-0 ${
                  typeFilter === t
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm font-bold'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'ALL' ? 'All Types' : t}
              </button>
            ))}

            {isPublicMode && (
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold text-xs sm:text-sm flex items-center space-x-1.5 shadow-sm transition whitespace-nowrap shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Track Membership</span>
              </button>
            )}
          </div>
        </form>

        {!isPublicMode && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Queue Status:</span>
            {[
              { id: 'ALL' as const, label: `All (${statusCounts.all})` },
              { id: 'QUEUED' as const, label: `Queued (${statusCounts.queued})` },
              { id: 'APPROVED' as const, label: `Approved (${statusCounts.approved})` },
              { id: 'CLOSED' as const, label: `Closed / Voided (${statusCounts.closed})` },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition border tabular-nums ${
                  statusFilter === s.id
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35 font-bold'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-medium px-3.5 py-2.5 rounded-lg">
            {error}
          </div>
        )}
      </div>

      {/* Results List */}
      {loading && displayedItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-10 text-center border border-slate-200 dark:border-slate-800">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500 mx-auto mb-2" />
          <p className="text-xs text-slate-400">Checking application workflow records...</p>
        </div>
      ) : isPublicMode && !publicSearched ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-2">
          <FileSearch className="w-8 h-8 text-amber-500 mx-auto opacity-80" />
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Enter Your Membership Application Reference Above
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            For applicant privacy, only exact matches on your issued Membership Application ID (e.g. APP-2043), registered email, or phone number are returned.
          </p>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isPublicMode
              ? 'No membership application matched that Application ID, email, or phone number.'
              : 'No matching applications found for the selected filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4 print:hidden">
          {displayedItems.map((item) => {
            const matchedApp = !isPublicMode && item.applicationType === 'Membership'
              ? membershipApps.find((a) => a.id === item.id) || null
              : null;
            const matchedLoan = !isPublicMode && item.applicationType === 'Loan'
              ? loans.find((l) => l.id === item.id) || null
              : null;
            const matchedWelfare = !isPublicMode && item.applicationType === 'Welfare'
              ? welfareClaims.find((w) => w.id === item.id) || null
              : null;

            const statusTone =
              item.isRejected || item.isVoided
                ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                : item.isReturnedForCorrection
                  ? 'bg-orange-500/15 text-orange-500 border-orange-500/30'
                  : item.isProbationOrWaived
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                    : item.isApproved
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                      : 'bg-sky-500/15 text-sky-400 border-sky-500/30';

            const StatusIcon =
              item.isRejected || item.isVoided
                ? Ban
                : item.isReturnedForCorrection
                  ? CornerUpLeft
                  : item.isProbationOrWaived
                    ? AlertTriangle
                    : item.isApproved
                      ? CheckCircle2
                      : Clock;

            const isClosedOrDone = Boolean(
              item.isRejected ||
                item.isVoided ||
                item.isApproved ||
                item.workflowStage === 'Waived'
            );
            const hasOpenedReview =
              item.applicationType === 'Membership'
                ? reviewedAppIds.has(item.id)
                : item.applicationType === 'Loan'
                  ? reviewedLoanIds.has(item.id)
                  : true;

            const isNamedAppRecommender = Boolean(
              matchedApp && currentMember &&
                ((matchedApp.recommenderId && matchedApp.recommenderId === currentMember.id) ||
                  (matchedApp.recommenderName &&
                    matchedApp.recommenderName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
            );
            const isNamedLoanGuarantor = Boolean(
              matchedLoan && currentMember &&
                ((matchedLoan.guarantorId && matchedLoan.guarantorId === currentMember.id) ||
                  (matchedLoan.guarantorName &&
                    matchedLoan.guarantorName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
            );
            const isAppActiveReviewer = matchedApp ? Boolean(
              !isClosedOrDone &&
              !isMemberMode &&
              matchedApp.workflowStage !== 'Returned_For_Fixes' &&
              (!isMembershipOriginator(matchedApp) || (isSystemAdmin && matchedApp.workflowStage === 'Pending_Recommender' && isNamedAppRecommender)) &&
              ((matchedApp.workflowStage === 'Pending_Recommender' && !matchedApp.recommenderApproved &&
                ((matchedApp.recommenderId || matchedApp.recommenderName) ? isNamedAppRecommender : true)) ||
               (matchedApp.workflowStage === 'Pending_Treasurer' && currentMember?.role === 'Treasurer') ||
               (matchedApp.workflowStage === 'Pending_ViceChair_Approval' && currentMember?.role === 'Vice Chairperson') ||
               (matchedApp.workflowStage === 'Pending_Chairperson' && currentMember?.role === 'Chairperson') ||
               (matchedApp.workflowStage === 'On_Probation' && isStrictChairOrViceChair))
            ) : false;

            const effectiveLoanStageForItem = matchedLoan ? ((matchedLoan.workflowStage as string) === 'Submitted' ? 'Pending_Guarantor' : matchedLoan.workflowStage) : '';
            const isLoanActiveReviewer = matchedLoan ? Boolean(
              !isClosedOrDone &&
              !isMemberMode &&
              matchedLoan.workflowStage !== 'Returned_For_Correction' &&
              (!isLoanOriginator(matchedLoan) || (isSystemAdmin && effectiveLoanStageForItem === 'Pending_Guarantor' && isNamedLoanGuarantor)) &&
              ((effectiveLoanStageForItem === 'Pending_Guarantor' && !matchedLoan.guarantorApproved &&
                ((matchedLoan.guarantorId || matchedLoan.guarantorName) ? isNamedLoanGuarantor : true)) ||
               (effectiveLoanStageForItem === 'Pending_Treasurer' && currentMember?.role === 'Treasurer') ||
               (effectiveLoanStageForItem === 'Pending_ViceChairperson' && currentMember?.role === 'Vice Chairperson') ||
               (effectiveLoanStageForItem === 'Pending_Chairperson' && currentMember?.role === 'Chairperson'))
            ) : false;

            const isWelfareActiveReviewer = matchedWelfare ? Boolean(
              !isClosedOrDone &&
              !isMemberMode &&
              matchedWelfare.workflowStage !== 'Returned_For_Correction' &&
              !isWelfareOriginator(matchedWelfare) &&
              ((matchedWelfare.workflowStage === 'Pending_Coordinator' && currentMember?.role === 'Coordinator') ||
               (matchedWelfare.workflowStage === 'Pending_Treasurer' && currentMember?.role === 'Treasurer') ||
               (matchedWelfare.workflowStage === 'Pending_ViceChairperson' && currentMember?.role === 'Vice Chairperson') ||
               (matchedWelfare.workflowStage === 'Pending_Chairperson' && currentMember?.role === 'Chairperson'))
            ) : false;

            const renderInApprovalActionButtons = () => {
              if (isPublicMode || isClosedOrDone) return null;

              if (matchedApp) {
                const isOrig = isMembershipOriginator(matchedApp);
                const appRole = resolveMembershipApplicantRole(matchedApp, members);
                const appFlags = getCommitteeRoutingFlags(appRole);
                const isConflict =
                  isOrig ||
                  (appFlags.isCommitteeApplicant && currentMember?.role === appFlags.applicantRole);
                const isReturned = matchedApp.workflowStage === 'Returned_For_Fixes';
                const canEdit = Boolean(onEditMembershipApp) && isReturned && (isOrig || isSystemAdmin);
                const isNamedRecommender = Boolean(
                  currentMember &&
                    ((matchedApp.recommenderId && matchedApp.recommenderId === currentMember.id) ||
                      (matchedApp.recommenderName &&
                        matchedApp.recommenderName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
                );
                const isActiveStageReviewer =
                  !isConflict &&
                  !isReturned &&
                  ((matchedApp.workflowStage === 'Pending_Recommender' &&
                    !matchedApp.recommenderApproved &&
                    ((matchedApp.recommenderId || matchedApp.recommenderName) ? isNamedRecommender : true)) ||
                    (!isMemberMode &&
                      ((matchedApp.workflowStage === 'Pending_Treasurer' &&
                        !appFlags.skipTreasurer &&
                        currentMember?.role === 'Treasurer') ||
                        (matchedApp.workflowStage === 'Pending_ViceChair_Approval' &&
                          (appFlags.isChairpersonApplicant || appFlags.requiresViceChairBeforeChair) &&
                          currentMember?.role === 'Vice Chairperson') ||
                        (matchedApp.workflowStage === 'Pending_Chairperson' &&
                          !appFlags.isChairpersonApplicant &&
                          currentMember?.role === 'Chairperson') ||
                        (matchedApp.workflowStage === 'On_Probation' && isStrictChairOrViceChair))));
                const canSendBack = Boolean(onDecisionMembershipApp) && isActiveStageReviewer;
                const canVoid = Boolean(onDecisionMembershipApp) && (isOrig || isSystemAdmin);
                const isChairOrVcAtAppStage =
                  !isMemberMode &&
                  !isConflict &&
                  ((currentMember?.role === 'Vice Chairperson' && matchedApp.workflowStage === 'Pending_ViceChair_Approval') ||
                    (currentMember?.role === 'Chairperson' && matchedApp.workflowStage === 'Pending_Chairperson') ||
                    (matchedApp.workflowStage === 'On_Probation' && isStrictChairOrViceChair));
                const canWaive =
                  Boolean(onDecisionMembershipApp) &&
                  isChairOrVcAtAppStage;
                const canDecline = Boolean(onDecisionMembershipApp) && isActiveStageReviewer;

                return (
                  <>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => openEditMembershipModal(matchedApp)}
                      title={
                        !isReturned
                          ? 'Locked after submission: Editing is only unlocked when a reviewer returns this application for review/correction.'
                          : canEdit
                            ? 'Edit & resubmit returned application (Originator only)'
                            : 'Originator only: Only the applicant who submitted this application can edit it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canEdit
                          ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isReturned ? 'Edit & Resubmit' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSendBack}
                      onClick={() => {
                        setAppDecisionTarget({ app: matchedApp, action: 'Send_Back' });
                        setAppDecisionComment('');
                        setAppDecisionError(null);
                      }}
                      title={
                        canSendBack
                          ? 'Send back to originator for correction (All reviewers except originator)'
                          : 'Restricted: Available to all reviewers except the originator.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canSendBack
                          ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      <span>Send Back for Correction</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canVoid}
                      onClick={() => {
                        setAppDecisionTarget({ app: matchedApp, action: 'Void' });
                        setAppDecisionComment('');
                        setAppDecisionError(null);
                      }}
                      title={
                        canVoid
                          ? 'Void / withdraw your application (Originator only)'
                          : 'Originator only: Only the member who submitted this application can void it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canVoid
                          ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWaive}
                      onClick={() => {
                        setAppDecisionTarget({ app: matchedApp, action: 'Waive' });
                        setAppDecisionComment('');
                        setAppDecisionError(null);
                      }}
                      title={
                        canWaive
                          ? 'Waive application (Chairperson / Vice Chairperson only)'
                          : 'Restricted Authority: Only Chairperson or Vice Chairperson can waive an application.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canWaive
                          ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Waive</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canDecline}
                      onClick={() => {
                        setAppDecisionTarget({ app: matchedApp, action: 'Decline' });
                        setAppDecisionComment('');
                        setAppDecisionError(null);
                      }}
                      title={
                        canDecline
                          ? 'Decline application (Committee / Authorized Reviewer, non-originator)'
                          : 'Requires authorized reviewer/committee authority (excluding originator).'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canDecline
                          ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </>
                );
              }

              if (matchedLoan) {
                const isOrig = isLoanOriginator(matchedLoan);
                const loanRole = resolveLoanApplicantRole(matchedLoan, members);
                const loanFlags = getCommitteeRoutingFlags(loanRole);
                const isConflict =
                  isOrig ||
                  (loanFlags.isCommitteeApplicant && currentMember?.role === loanFlags.applicantRole);
                const effectiveLoanStage =
                  (matchedLoan.workflowStage as string) === 'Submitted'
                    ? 'Pending_Guarantor'
                    : matchedLoan.workflowStage;
                const isReturned = matchedLoan.workflowStage === 'Returned_For_Correction';
                const canEdit = Boolean(onEditLoan) && isReturned && (isOrig || isSystemAdmin);
                const isNamedGuarantor = Boolean(
                  currentMember &&
                    ((matchedLoan.guarantorId && matchedLoan.guarantorId === currentMember.id) ||
                      (matchedLoan.guarantorName &&
                        matchedLoan.guarantorName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
                );
                const isActiveStageReviewer =
                  !isConflict &&
                  !isReturned &&
                  ((effectiveLoanStage === 'Pending_Guarantor' &&
                    !matchedLoan.guarantorApproved &&
                    ((matchedLoan.guarantorId || matchedLoan.guarantorName) ? isNamedGuarantor : true)) ||
                    (!isMemberMode &&
                      ((effectiveLoanStage === 'Pending_Treasurer' &&
                        !loanFlags.skipTreasurer &&
                        currentMember?.role === 'Treasurer') ||
                        (effectiveLoanStage === 'Pending_ViceChairperson' &&
                          (loanFlags.isChairpersonApplicant || loanFlags.requiresViceChairBeforeChair) &&
                          currentMember?.role === 'Vice Chairperson') ||
                        (effectiveLoanStage === 'Pending_Chairperson' &&
                          !loanFlags.isChairpersonApplicant &&
                          currentMember?.role === 'Chairperson'))));
                const canSendBack = Boolean(onDecisionLoan) && isActiveStageReviewer;
                const canVoid = Boolean(onDecisionLoan) && (isOrig || isSystemAdmin);
                const isChairOrVcAtLoanStage =
                  !isMemberMode &&
                  !isConflict &&
                  ((currentMember?.role === 'Vice Chairperson' && effectiveLoanStage === 'Pending_ViceChairperson') ||
                    (currentMember?.role === 'Chairperson' && effectiveLoanStage === 'Pending_Chairperson'));
                const canWaive =
                  Boolean(onDecisionLoan) &&
                  isChairOrVcAtLoanStage;
                const canDecline = Boolean(onDecisionLoan) && isActiveStageReviewer;

                return (
                  <>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => openEditLoanModal(matchedLoan)}
                      title={
                        !isReturned
                          ? 'Locked after submission: Editing is only unlocked when a reviewer returns this loan application for review/correction.'
                          : canEdit
                            ? 'Edit & resubmit returned loan application (Originator only)'
                            : 'Originator only: Only the borrower who submitted this loan can edit it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canEdit
                          ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isReturned ? 'Edit & Resubmit' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSendBack}
                      onClick={() => {
                        setLoanDecisionModalState({ loanId: matchedLoan.id, action: 'Send_Back' });
                        setLoanDecisionComment('');
                        setLoanDecisionError(null);
                      }}
                      title={
                        canSendBack
                          ? 'Send loan back to originator for correction (All except originator)'
                          : 'Restricted: Available to all reviewers except the originator.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canSendBack
                          ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      <span>Send Back for Correction</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canVoid}
                      onClick={() => {
                        setLoanDecisionModalState({ loanId: matchedLoan.id, action: 'Void' });
                        setLoanDecisionComment('');
                        setLoanDecisionError(null);
                      }}
                      title={
                        canVoid
                          ? 'Void / withdraw your loan application (Originator only)'
                          : 'Originator only: Only the borrower who submitted this loan can void it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canVoid
                          ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWaive}
                      onClick={() => {
                        setLoanDecisionModalState({ loanId: matchedLoan.id, action: 'Waive' });
                        setLoanDecisionComment('');
                        setLoanDecisionError(null);
                      }}
                      title={
                        canWaive
                          ? 'Waive loan application (Chairperson / Vice Chairperson only)'
                          : 'Restricted Authority: Only Chairperson or Vice Chairperson can waive an application.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canWaive
                          ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Waive</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canDecline}
                      onClick={() => {
                        setLoanDecisionModalState({ loanId: matchedLoan.id, action: 'Decline' });
                        setLoanDecisionComment('');
                        setLoanDecisionError(null);
                      }}
                      title={
                        canDecline
                          ? 'Decline loan application (Committee / Authorized Reviewer, non-originator)'
                          : 'Requires authorized reviewer/committee authority (excluding originator).'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canDecline
                          ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </>
                );
              }

              if (matchedWelfare) {
                const isOrig = isWelfareOriginator(matchedWelfare);
                const welfareRole = resolveWelfareApplicantRole(matchedWelfare, members);
                const welfareFlags = getCommitteeRoutingFlags(welfareRole);
                const isConflict =
                  isOrig ||
                  (welfareFlags.isCommitteeApplicant &&
                    currentMember?.role === welfareFlags.applicantRole);
                const isReturned = matchedWelfare.workflowStage === 'Returned_For_Correction';
                const isActiveStageReviewer =
                  !isMemberMode &&
                  !isConflict &&
                  !isReturned &&
                  ((matchedWelfare.workflowStage === 'Pending_Coordinator' &&
                    !welfareFlags.skipCoordinator &&
                    currentMember?.role === 'Coordinator') ||
                    (matchedWelfare.workflowStage === 'Pending_Treasurer' &&
                      !welfareFlags.skipTreasurer &&
                      currentMember?.role === 'Treasurer') ||
                    (matchedWelfare.workflowStage === 'Pending_ViceChairperson' &&
                      (welfareFlags.isChairpersonApplicant || welfareFlags.requiresViceChairBeforeChair) &&
                      currentMember?.role === 'Vice Chairperson') ||
                    (matchedWelfare.workflowStage === 'Pending_Chairperson' &&
                      !welfareFlags.isChairpersonApplicant &&
                      currentMember?.role === 'Chairperson'));
                const canEdit = Boolean(onUpdateWelfareClaim) && isReturned && (isOrig || isSystemAdmin);
                const canSendBack = Boolean(onDecisionWelfareClaim) && isActiveStageReviewer;
                const canVoid = Boolean(onDecisionWelfareClaim) && (isOrig || isSystemAdmin);
                const isChairOrVcAtWelfareStage =
                  !isMemberMode &&
                  !isConflict &&
                  ((currentMember?.role === 'Vice Chairperson' && matchedWelfare.workflowStage === 'Pending_ViceChairperson') ||
                    (currentMember?.role === 'Chairperson' && matchedWelfare.workflowStage === 'Pending_Chairperson'));
                const canWaive =
                  Boolean(onDecisionWelfareClaim) &&
                  isChairOrVcAtWelfareStage;
                const canDecline = Boolean(onDecisionWelfareClaim) && isActiveStageReviewer;

                return (
                  <>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => openEditWelfareModal(matchedWelfare)}
                      title={
                        !isReturned
                          ? 'Locked after submission: Editing is only unlocked when a reviewer returns this claim for review/correction.'
                          : canEdit
                            ? 'Edit & resubmit returned welfare claim (Originator only)'
                            : 'Originator only: Only the member who submitted this claim can edit it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canEdit
                          ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isReturned ? 'Edit & Resubmit' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSendBack}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: matchedWelfare, action: 'Send_Back' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      title={
                        canSendBack
                          ? 'Send claim back to originator for correction (All except originator)'
                          : 'Restricted: Available to all reviewers except the originator.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canSendBack
                          ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      <span>Send Back for Correction</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canVoid}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: matchedWelfare, action: 'Void' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      title={
                        canVoid
                          ? 'Void / withdraw your welfare claim (Originator only)'
                          : 'Originator only: Only the member who submitted this claim can void it.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canVoid
                          ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWaive}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: matchedWelfare, action: 'Waive' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      title={
                        canWaive
                          ? 'Waive welfare claim (Chairperson / Vice Chairperson only)'
                          : 'Restricted Authority: Only Chairperson or Vice Chairperson can waive an application.'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canWaive
                          ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Waive</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canDecline}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: matchedWelfare, action: 'Decline' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      title={
                        canDecline
                          ? 'Decline welfare claim (Committee / Authorized Reviewer, non-originator)'
                          : 'Requires authorized reviewer/committee authority (excluding originator).'
                      }
                      className={`font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canDecline
                          ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                          : 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-55'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </>
                );
              }

              return null;
            };

            return (
              <div
                key={`${item.applicationType}-${item.id}`}
                className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                  <div className="flex items-start space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center flex-shrink-0">
                      {item.applicationType === 'Membership' ? (
                        <UserCheck className="w-5 h-5" />
                      ) : item.applicationType === 'Welfare' ? (
                        <HeartHandshake className="w-5 h-5" />
                      ) : (
                        <Award className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-amber-500">{item.id}</span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {item.applicationType === 'Welfare' ? 'Welfare Claim' : `${item.applicationType} Application`}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.applicantName}
                        </span>
                        {matchedWelfare && matchedWelfare.submittedById && matchedWelfare.submittedById !== matchedWelfare.memberId && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                            On Behalf by {matchedWelfare.submittedByName || matchedWelfare.submittedById}
                          </span>
                        )}
                        {(() => {
                          const routingFlags = getCommitteeRoutingFlags(item.applicantRole);
                          if (!routingFlags.isCommitteeApplicant) return null;
                          return (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30">
                              {routingFlags.isChairpersonApplicant
                                ? `${routingFlags.applicantRole} Applying • Vice Chair Final Approver`
                                : routingFlags.isViceChairpersonApplicant
                                  ? `${routingFlags.applicantRole} Applying • Chair Final Approver`
                                  : `${routingFlags.applicantRole} Applying • Self-Approval Skipped + Vice Chair`}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        Submitted: {item.submittedDate}
                        {item.submittedByName ? ` • Originator: ${item.submittedByName}` : ''}
                        {item.amountRequested !== undefined && (
                          <>
                            {' '}• Requested: {formatUGX(item.amountRequested)}
                            {item.repaymentPeriodMonths ? ` (${item.repaymentPeriodMonths}m)` : ''}
                          </>
                        )}
                        {item.shareTier && <> • Share Tier: {item.shareTier}</>}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    {(queuedResourceIds?.has(item.id) || (isOffline && !item.isApproved && !item.isRejected && !item.isVoided)) && (
                      <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300">
                        <WifiOff className="w-3 h-3" />
                        <span>{queuedResourceIds?.has(item.id) ? 'Queued Offline' : 'Offline Mode'}</span>
                      </span>
                    )}
                    <span className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusTone}`}>
                      <StatusIcon className="w-3.5 h-3.5" />
                      <span>{item.stageLabel}</span>
                    </span>
                  </div>
                </div>

                {/* 3- or 4-Step Visual Progress Pipeline */}
                {(() => {
                  const pipelineSteps =
                    item.steps && item.steps.length > 0
                      ? item.steps
                      : [
                          { step: 1, label: item.step1Label, done: item.step1Done },
                          { step: 2, label: item.step2Label, done: item.step2Done },
                          { step: 3, label: item.step3Label, done: item.step3Done },
                        ];
                  return (
                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        pipelineSteps.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                      }`}
                    >
                      {pipelineSteps.map((step) => (
                        <div
                          key={step.step}
                          className={`p-3 rounded-xl border text-xs flex items-center space-x-2.5 ${
                            item.isRejected || item.isVoided
                              ? 'bg-rose-500/5 border-rose-500/20 text-slate-400'
                              : item.isReturnedForCorrection
                                ? 'bg-orange-500/5 border-orange-500/20 text-orange-600 dark:text-orange-300'
                                : step.optional
                                  ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-300'
                                  : step.done
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                                    : step.current
                                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'
                                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px] flex-shrink-0 ${
                              step.optional
                                ? 'bg-indigo-500/25 text-indigo-600 dark:text-indigo-300'
                                : step.done
                                  ? 'bg-emerald-500 text-slate-950'
                                  : item.isRejected || item.isVoided
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : step.current
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {step.optional ? '↷' : step.done ? '✓' : step.step}
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase font-bold opacity-75">
                              Step {step.step}{step.optional ? ' • Auto-Skipped' : ''}
                            </span>
                            <span className="font-semibold truncate block" title={step.label}>
                              {step.label}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Issuance / Correction / Decision Notes */}
                {(item.assignedMemberId ||
                  item.admissionNo ||
                  item.correctionComment ||
                  item.decisionComment ||
                  item.probationUntil) && (
                  <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs space-y-1">
                    {item.assignedMemberId && (
                      <p className="text-emerald-600 dark:text-emerald-400 font-bold">
                        Assigned Member ID: <span className="font-mono">{item.assignedMemberId}</span>
                        {item.admissionNo ? ` • Admission No: ${item.admissionNo}` : ''}
                      </p>
                    )}
                    {item.isReturnedForCorrection && item.correctionComment && (
                      <p className="text-orange-600 dark:text-orange-300 font-semibold">
                        Returned for Correction{item.correctionRequestedBy ? ` by ${item.correctionRequestedBy}` : ''}:{' '}
                        {item.correctionComment}
                      </p>
                    )}
                    {item.probationUntil && (
                      <p className="text-amber-600 dark:text-amber-400 font-semibold">
                        Probation Review Date: {item.probationUntil}
                      </p>
                    )}
                    {item.decisionComment && !item.isReturnedForCorrection && (
                      <p className="text-slate-600 dark:text-slate-300">
                        <strong>Decision Note{item.decisionBy ? ` (${item.decisionBy})` : ''}:</strong> {item.decisionComment}
                      </p>
                    )}
                  </div>
                )}

                {/* Membership Onboarding Fee POP & Receipt Eligibility Banner */}
                {item.applicationType === 'Membership' && (
                  <div
                    className={`rounded-xl p-3 text-xs border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      item.receiptIssued && item.receiptNumber
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold flex items-center space-x-1.5">
                        {item.receiptIssued && item.receiptNumber ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        <span>
                          {item.receiptIssued && item.receiptNumber
                            ? `Official Receipt ${item.receiptNumber} Issued & Dispatched`
                            : 'Official Onboarding Receipt Pending Treasurer Validation'}
                        </span>
                      </p>
                      <p className="text-[11px] opacity-90">
                        Fee POP: <strong>{item.hasOnboardingFeePop ? 'Attached' : 'Missing'}</strong>
                        {' • '}Mode: <strong>{item.paymentMethod || 'Not Specified'}</strong>
                        {item.paymentReference ? (
                          <>
                            {' • '}Ref: <strong className="font-mono">{item.paymentReference}</strong>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="text-[11px] font-semibold shrink-0">
                      {item.receiptIssued && item.receiptNumber ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Sent to Recipient &amp; Recommender Copy</span>
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          Requires: Fee POP + Recommender + Treasurer
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Print-Friendly Status & Receipt Bar + Authenticated Actions */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPrintableStatusDoc({
                        type: 'application_status',
                        summary: item,
                        membershipApp: matchedApp,
                        loan: matchedLoan,
                        welfareClaim: matchedWelfare,
                      })
                    }
                    className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0 transition"
                    title="Open dedicated A4 print-friendly layout for status details"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Status</span>
                  </button>
                  {item.applicationType !== 'Membership' || (item.receiptIssued && item.receiptNumber) ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPrintableStatusDoc({
                          type: 'application_receipt',
                          summary: item,
                          membershipApp: matchedApp,
                          loan: matchedLoan,
                          welfareClaim: matchedWelfare,
                          receiptRef: item.receiptNumber,
                        })
                      }
                      className="bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 border border-amber-500/30 whitespace-nowrap shrink-0 transition"
                      title="Open dedicated A4 print-friendly official receipt"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Print Receipt</span>
                    </button>
                  ) : (
                    <span
                      className="bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0"
                      title="Receipt is generated only after Onboarding Fee POP & payment mode are attached, Recommender reviews, and Treasurer validates."
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      <span>Receipt Pending POP &amp; Treasurer</span>
                    </span>
                  )}

                  {isPublicMode && (
                    <button
                      type="button"
                      onClick={() => downloadApplicationStatusPdf(item, { members })}
                      className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Status PDF</span>
                    </button>
                  )}

                  {!isPublicMode && matchedApp && (
                    <>
                      {item.isApproved && (() => {
                        const matchedMember = members.find(
                          (m) =>
                            (item.assignedMemberId && m.id === item.assignedMemberId) ||
                            m.name.trim().toLowerCase() === item.applicantName.trim().toLowerCase()
                        );
                        if (!matchedMember) return null;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setPrintableStatusDoc({
                                type: 'membership_certificate',
                                member: matchedMember,
                                variant: 'membership',
                              })
                            }
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition"
                            title="Open Approved Membership Certificate with Committee Digital Signature Verification Badges"
                          >
                            <Award className="w-3.5 h-3.5" />
                            <span>Membership Certificate</span>
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => {
                          setReviewedAppIds((prev) => new Set(prev).add(matchedApp.id));
                          setReviewAppId(matchedApp.id);
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-lg text-xs shadow flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>
                          {isClosedOrDone
                            ? 'View Full Application'
                            : isAppActiveReviewer
                              ? hasOpenedReview
                                ? 'Review / Sign Off'
                                : 'Open & Review to Sign Off'
                              : 'View Application'}
                        </span>
                      </button>
                      {renderInApprovalActionButtons()}
                      <button
                        type="button"
                        onClick={() => downloadMembershipApplicationPdf(matchedApp, members)}
                        className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      {matchedApp.chairpersonApproved && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedCardApp(matchedApp)}
                            className="bg-purple-600 hover:bg-purple-700 text-white font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 shadow"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>CR80 QR ID</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintCR80(matchedApp)}
                            className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 shadow"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print CR80</span>
                          </button>
                        </>
                      )}
                      {!isPublicMode && isSystemAdmin && onDeleteMembershipApp && (
                        confirmDeleteKey === `MEM:${matchedApp.id}` ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <button
                              type="button"
                              disabled={deletingKey === `MEM:${matchedApp.id}`}
                              onClick={async () => {
                                const key = `MEM:${matchedApp.id}`;
                                setDeletingKey(key);
                                try {
                                  const ok = await onDeleteMembershipApp(matchedApp.id);
                                  if (ok !== false && reviewAppId === matchedApp.id) {
                                    setReviewAppId(null);
                                  }
                                } finally {
                                  setDeletingKey(null);
                                  setConfirmDeleteKey(null);
                                }
                              }}
                              className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
                            >
                              {deletingKey === `MEM:${matchedApp.id}` ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(`MEM:${matchedApp.id}`)}
                            className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                            title="System Admin: Delete submitted membership application"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}
                    </>
                  )}

                  {!isPublicMode && matchedLoan && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewedLoanIds((prev) => new Set(prev).add(matchedLoan.id));
                          setReviewLoanId(matchedLoan.id);
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-lg text-xs shadow flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>
                          {isClosedOrDone
                            ? 'View Full Application'
                            : isLoanActiveReviewer
                              ? hasOpenedReview
                                ? 'Review / Sign Off'
                                : 'Open & Review to Sign Off'
                              : 'View Loan Application'}
                        </span>
                      </button>
                      {renderInApprovalActionButtons()}
                      <button
                        type="button"
                        onClick={() => downloadLoanApplicationPdf(matchedLoan, false, members)}
                        className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      {matchedLoan.chairpersonApproved && matchedLoan.workflowStage !== 'Waived' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPrintableStatusDoc({
                                type: 'loan_certificate',
                                loan: matchedLoan,
                              })
                            }
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 shadow transition"
                            title="Open Approved Loan Certificate with Committee Digital Signature Verification Badges"
                          >
                            <Award className="w-3.5 h-3.5" />
                            <span>Loan Certificate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadLoanApplicationPdf(matchedLoan, true, members)}
                            className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 shadow"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Processing PDF</span>
                          </button>
                        </>
                      )}
                      {!isPublicMode && isSystemAdmin && onDeleteLoan && (
                        confirmDeleteKey === `LOAN:${matchedLoan.id}` ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <button
                              type="button"
                              disabled={deletingKey === `LOAN:${matchedLoan.id}`}
                              onClick={async () => {
                                const key = `LOAN:${matchedLoan.id}`;
                                setDeletingKey(key);
                                try {
                                  const ok = await onDeleteLoan(matchedLoan.id);
                                  if (ok !== false && reviewLoanId === matchedLoan.id) {
                                    setReviewLoanId(null);
                                  }
                                } finally {
                                  setDeletingKey(null);
                                  setConfirmDeleteKey(null);
                                }
                              }}
                              className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
                            >
                              {deletingKey === `LOAN:${matchedLoan.id}` ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(`LOAN:${matchedLoan.id}`)}
                            className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                            title="System Admin: Delete submitted loan application"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}
                    </>
                  )}

                  {!isPublicMode && matchedWelfare && (
                    <>
                      <button
                        type="button"
                        onClick={() => setReviewWelfareId(matchedWelfare.id)}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-lg text-xs shadow flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>
                          {isClosedOrDone
                            ? 'View Claim'
                            : isWelfareActiveReviewer
                              ? 'Review / Sign Off'
                              : 'View Claim'}
                        </span>
                      </button>
                      {renderInApprovalActionButtons()}
                      <button
                        type="button"
                        onClick={() => setPreviewWelfareDossier(matchedWelfare)}
                        className="bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                        title="Preview Full Welfare Claim Dossier"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview Dossier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadWelfareClaimPdf(matchedWelfare, members)}
                        className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      {!isPublicMode && isSystemAdmin && onDeleteWelfareClaim && (
                        confirmDeleteKey === `WEL:${matchedWelfare.id}` ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            <button
                              type="button"
                              disabled={deletingKey === `WEL:${matchedWelfare.id}`}
                              onClick={async () => {
                                const key = `WEL:${matchedWelfare.id}`;
                                setDeletingKey(key);
                                try {
                                  const ok = await onDeleteWelfareClaim(matchedWelfare.id);
                                  if (ok !== false && reviewWelfareId === matchedWelfare.id) {
                                    setReviewWelfareId(null);
                                  }
                                } finally {
                                  setDeletingKey(null);
                                  setConfirmDeleteKey(null);
                                }
                              }}
                              className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
                            >
                              {deletingKey === `WEL:${matchedWelfare.id}` ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(`WEL:${matchedWelfare.id}`)}
                            className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                            title="System Admin: Delete welfare claim"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mandatory Full Membership Application Review & Sequential Sign-Off Modal */}
      {activeReviewApp && (() => {
        const app = activeReviewApp;
        const appAttachments = getAppAttachments(app);
        const photoAtt = appAttachments.find(
          (a) => a.category === 'Passport Photo' && a.dataUrl?.startsWith('data:image/')
        );
        const isNamedRecommender = Boolean(
          currentMember &&
            ((app.recommenderId && app.recommenderId === currentMember.id) ||
              (app.recommenderName &&
                app.recommenderName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
        );
        const isTreasurerUser = currentMember?.role === 'Treasurer';
        const isClosedApp = Boolean(
          app.chairpersonApproved ||
            app.workflowStage === 'Completed_Approved' ||
            app.workflowStage === 'Rejected' ||
            app.workflowStage === 'Declined' ||
            app.workflowStage === 'Voided' ||
            app.workflowStage === 'Waived'
        );
        const isOrig = isMembershipOriginator(app);
        const applicantRole = resolveMembershipApplicantRole(app, members);
        const appFlags = getCommitteeRoutingFlags(applicantRole);
        const isConflict =
          isOrig ||
          (appFlags.isCommitteeApplicant && currentMember?.role === appFlags.applicantRole);
        const isReturnedApp = app.workflowStage === 'Returned_For_Fixes';
        const canActAsRecommender =
          Boolean(onUpdateMembershipStage) &&
          !isClosedApp &&
          !isReturnedApp &&
          (!isConflict || (isSystemAdmin && isNamedRecommender)) &&
          app.workflowStage === 'Pending_Recommender' &&
          !app.recommenderApproved &&
          ((app.recommenderId || app.recommenderName) ? isNamedRecommender : true);
        const hasFeePop = hasMembershipOnboardingFeePop(app);
        const hasPaymentMode = Boolean(app.registrationFeePaid && app.paymentMethod?.trim());
        const hasPopAndPayment = hasFeePop && hasPaymentMode;
        const receiptEligible = isMembershipReceiptEligible(app);
        const receiptPendingReason = getMembershipReceiptPendingReason(app);
        const popAtt =
          app.proofOfPaymentAttachment ||
          appAttachments.find((a) =>
            /pop|proof\s*of\s*payment|onboarding\s*fee|registration\s*fee/i.test(
              `${a.category || ''} ${a.name || ''}`
            )
          );
        const canActAsTreasurer =
          Boolean(onUpdateMembershipStage) &&
          !isMemberMode &&
          !isClosedApp &&
          !isReturnedApp &&
          !isConflict &&
          !appFlags.skipTreasurer &&
          app.workflowStage === 'Pending_Treasurer' &&
          app.recommenderApproved &&
          !app.treasurerValidated &&
          hasPopAndPayment &&
          isTreasurerUser;
        const showViceChairBtn =
          appFlags.isChairpersonApplicant || appFlags.requiresViceChairBeforeChair;
        const canActAsViceChair =
          Boolean(onUpdateMembershipStage) &&
          !isMemberMode &&
          !isClosedApp &&
          !isReturnedApp &&
          !isConflict &&
          showViceChairBtn &&
          app.workflowStage === 'Pending_ViceChair_Approval' &&
          app.recommenderApproved &&
          (app.treasurerValidated || appFlags.skipTreasurer) &&
          !app.viceChairApproved &&
          currentMember?.role === 'Vice Chairperson';
        const showChairBtn = !appFlags.isChairpersonApplicant;
        const canActAsChair =
          Boolean(onUpdateMembershipStage) &&
          !isMemberMode &&
          !isClosedApp &&
          !isReturnedApp &&
          !isConflict &&
          showChairBtn &&
          app.workflowStage === 'Pending_Chairperson' &&
          app.recommenderApproved &&
          (app.treasurerValidated || appFlags.skipTreasurer) &&
          (!appFlags.requiresViceChairBeforeChair || Boolean(app.viceChairApproved)) &&
          !app.chairpersonApproved &&
          currentMember?.role === 'Chairperson';
        const isActiveStageReviewerApp =
          !isClosedApp &&
          !isReturnedApp &&
          !isConflict &&
          (canActAsRecommender ||
            (!isMemberMode &&
              ((app.workflowStage === 'Pending_Treasurer' && !appFlags.skipTreasurer && isTreasurerUser) ||
                (app.workflowStage === 'Pending_ViceChair_Approval' &&
                  showViceChairBtn &&
                  currentMember?.role === 'Vice Chairperson') ||
                (app.workflowStage === 'Pending_Chairperson' &&
                  showChairBtn &&
                  currentMember?.role === 'Chairperson') ||
                (app.workflowStage === 'On_Probation' && isStrictChairOrViceChair))));
        const canEditApp = Boolean(onEditMembershipApp) && !isClosedApp && isReturnedApp && (isOrig || isSystemAdmin);
        const canSendBackApp = Boolean(onDecisionMembershipApp) && isActiveStageReviewerApp;
        const canVoidApp = Boolean(onDecisionMembershipApp) && !isClosedApp && (isOrig || isSystemAdmin);
        const canWaiveApp =
          Boolean(onDecisionMembershipApp) &&
          !isMemberMode &&
          !isClosedApp &&
          !isConflict &&
          (appFlags.isChairpersonApplicant
            ? currentMember?.role === 'Vice Chairperson'
            : appFlags.isViceChairpersonApplicant
              ? currentMember?.role === 'Chairperson'
              : isStrictChairOrViceChair);
        const canDeclineApp = Boolean(onDecisionMembershipApp) && isActiveStageReviewerApp;
        const canProbationOrRestore =
          Boolean(onDecisionMembershipApp) &&
          !isMemberMode &&
          !isClosedApp &&
          !isConflict &&
          isStrictChairOrViceChair;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-5">
              <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center space-x-3.5">
                  {photoAtt?.dataUrl ? (
                    <img
                      src={photoAtt.dataUrl}
                      alt={app.fullName}
                      className="w-16 h-20 rounded-xl object-cover border-2 border-amber-500/50"
                    />
                  ) : (
                    <div className="w-16 h-20 rounded-xl bg-amber-500/15 text-amber-500 font-black text-xl flex items-center justify-center border border-amber-500/30">
                      {app.fullName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <span className="text-[11px] font-mono font-bold text-amber-500 uppercase">
                      {app.id} · Membership Dossier Review
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{app.fullName}</h3>
                    <p className="text-xs text-slate-500">
                      Applied {app.applicationDate} • Stage: <strong className="text-amber-500">{app.workflowStage.replace(/_/g, ' ')}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewAppId(null)}
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <div className="space-y-1.5">
                  <p className="font-bold text-amber-500 uppercase text-[10px]">1. Applicant KYC Details</p>
                  <p><strong className="text-slate-500">Gender / DOB:</strong> {app.gender || 'N/A'} {app.dateOfBirth ? `(${app.dateOfBirth})` : ''}</p>
                  <p><strong className="text-slate-500">NIN:</strong> {app.nin || 'N/A'}</p>
                  <p><strong className="text-slate-500">Phone / Email:</strong> {app.phone} • {app.email}</p>
                  <p><strong className="text-slate-500">Address / Occupation:</strong> {app.address || 'N/A'} • {app.occupation || 'N/A'}</p>
                </div>
                <div className="space-y-1.5">
                  <p className="font-bold text-amber-500 uppercase text-[10px]">2. Next of Kin &amp; Tier Commitment</p>
                  <p><strong className="text-slate-500">Next of Kin:</strong> {app.nokName} ({app.nokRelation})</p>
                  <p><strong className="text-slate-500">NOK Phone:</strong> {app.nokPhone}</p>
                  <p><strong className="text-slate-500">Share Tier:</strong> {app.shareTier} Tier</p>
                  <p>
                    <strong className="text-slate-500">Recommender:</strong> {app.recommenderName || 'Unassigned'}
                    {app.recommenderId ? ` (${app.recommenderId}` : ''}
                    {app.recommenderRole ? ` · ${app.recommenderRole})` : app.recommenderId ? ')' : ''}
                  </p>
                  {(app.recommenderPhone || app.recommenderEmail) && (
                    <p className="text-[11px] text-slate-500">
                      Recommender Contact: {app.recommenderPhone || 'N/A'} {app.recommenderEmail ? `• ${app.recommenderEmail}` : ''}
                    </p>
                  )}
                </div>
              </div>

              {/* Onboarding Fee Payment Particulars, POP & Official Receipt Gate */}
              <div
                className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                  receiptEligible
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : hasPopAndPayment
                      ? 'bg-amber-500/5 border-amber-500/30'
                      : 'bg-rose-500/10 border-rose-500/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold uppercase text-[10px] text-amber-600 dark:text-amber-400">
                    3. SACCO Membership Onboarding Fee POP &amp; Receipt Gate
                  </p>
                  {receiptEligible ? (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-black text-[10px]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Receipt Issued: {app.receiptNumber || `RCPT-REG-${app.id}`}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                      <Lock className="w-3 h-3" />
                      <span>Receipt Locked Until Treasurer Validates</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                  <div className="bg-white/60 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/70">
                    <span className="block text-slate-500">Fee Amount</span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatUGX(app.registrationFeeAmount ?? 100000)} ({app.registrationFeePaid ? 'Paid' : 'Pending'})
                    </strong>
                  </div>
                  <div className="bg-white/60 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/70">
                    <span className="block text-slate-500">Mode of Payment</span>
                    <strong className="text-slate-900 dark:text-white">{app.paymentMethod || 'Missing'}</strong>
                  </div>
                  <div className="bg-white/60 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/70">
                    <span className="block text-slate-500">Reference &amp; Date</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {app.paymentReference || 'N/A'} {app.paymentDate ? `(${app.paymentDate})` : ''}
                    </strong>
                  </div>
                  <div className="bg-white/60 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/70">
                    <span className="block text-slate-500">Depositor / Account</span>
                    <strong className="text-slate-900 dark:text-white">{app.depositingAccountName || app.fullName}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-500">Onboarding Fee POP:</span>
                    {popAtt ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            title: popAtt.name,
                            type: popAtt.category || 'Onboarding Fee Proof of Payment (POP)',
                            applicant: app.fullName,
                            date: app.paymentDate || app.applicationDate,
                            attachment: popAtt,
                          })
                        }
                        className="inline-flex items-center space-x-1 text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:underline px-2.5 py-1 rounded-lg font-bold"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{popAtt.name}</span>
                        <Eye className="w-3 h-3 opacity-80" />
                      </button>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-bold">
                        Missing POP Attachment — Treasurer validation blocked (send back to applicant if needed)
                      </span>
                    )}
                  </div>

                  {receiptEligible ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPrintableStatusDoc({
                          type: 'application_receipt',
                          summary: {
                            id: app.id,
                            applicationType: 'Membership',
                            applicantName: app.fullName,
                            applicantRole,
                            submittedDate: app.applicationDate,
                            workflowStage: app.workflowStage,
                            stageLabel: app.workflowStage.replace(/_/g, ' '),
                            step1Label: `Recommender (${app.recommenderName || 'Active Member'})`,
                            step1Done: Boolean(app.recommenderApproved),
                            step2Label: 'Treasurer Validation',
                            step2Done: Boolean(app.treasurerValidated),
                            step3Label: 'Chairperson & Admission',
                            step3Done: Boolean(app.chairpersonApproved),
                            isApproved: Boolean(app.chairpersonApproved),
                            isRejected: false,
                            isProbationOrWaived: false,
                            shareTier: app.shareTier,
                            registrationFeePaid: app.registrationFeePaid,
                            registrationFeeAmount: app.registrationFeeAmount ?? 100000,
                            paymentMethod: app.paymentMethod,
                            paymentReference: app.paymentReference,
                            paymentDate: app.paymentDate,
                            depositingAccountName: app.depositingAccountName,
                            hasOnboardingFeePop: hasFeePop,
                            recommenderName: app.recommenderName,
                            receiptIssued: true,
                            receiptNumber: app.receiptNumber || `RCPT-REG-${app.id}`,
                            receiptIssuedAt: app.receiptIssuedAt || app.treasurerValidationDate,
                            receiptIssuedBy: app.receiptIssuedBy || app.treasurerValidatedBy,
                            receiptDispatchedToApplicant: Boolean(app.receiptDispatchedToApplicant),
                            receiptDispatchedToRecommender: Boolean(app.receiptDispatchedToRecommender),
                            receiptDispatchSummary: app.receiptDispatchSummary,
                          },
                          membershipApp: app,
                          receiptRef: app.receiptNumber || `RCPT-REG-${app.id}`,
                        })
                      }
                      className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs shadow"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>View / Print Receipt</span>
                    </button>
                  ) : null}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {receiptEligible
                    ? app.receiptDispatchSummary ||
                      `Receipt sent to ${app.fullName} and copy delivered to Recommender (${app.recommenderName || 'Assigned Member'}).`
                    : receiptPendingReason}
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <p><strong className="text-slate-500">Objective / Purpose:</strong> {app.purposeForJoining}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="font-bold text-slate-500">Attached KYC Documents:</span>
                  {appAttachments.map((att, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          title: att.name,
                          type: att.category || 'Membership Supporting Document',
                          applicant: app.fullName,
                          date: app.applicationDate,
                          attachment: att,
                        })
                      }
                      className="inline-flex items-center space-x-1 text-amber-600 dark:text-amber-400 hover:underline bg-amber-500/10 px-2.5 py-1 rounded-lg font-medium"
                    >
                      <Paperclip className="w-3 h-3" />
                      <span>{att.name}</span>
                      <Eye className="w-3 h-3 opacity-75" />
                    </button>
                  ))}
                </div>
              </div>

              {appFlags.isCommitteeApplicant && (
                <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-3 text-xs text-purple-800 dark:text-purple-200 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-purple-500 shrink-0" />
                  <span>
                    <strong>Committee Governance Rule:</strong> Applicant holds role{' '}
                    <span className="font-bold">{appFlags.applicantRole}</span> and is excluded from approving or deciding their own application.{' '}
                    {appFlags.isChairpersonApplicant
                      ? 'Final approval is handled by the Vice Chairperson.'
                      : appFlags.isViceChairpersonApplicant
                        ? 'Final approval is handled by the Chairperson.'
                        : 'Own role is auto-skipped and Vice Chairperson review is required before Chairperson.'}
                  </span>
                </div>
              )}

              {isMemberMode && accountModeContext?.canToggle && !isClosedApp && (
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200 font-semibold">
                    Member Account Active: Switch to your {accountModeContext.committeeRole} Management Account to approve or decide committee stages.
                  </span>
                  {onSwitchAccountMode && (
                    <button
                      type="button"
                      onClick={() => onSwitchAccountMode('management')}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold whitespace-nowrap shrink-0"
                    >
                      Switch to {accountModeContext.committeeRole} Account
                    </button>
                  )}
                </div>
              )}

              {/* Sequential Sign-off & Decision Bar */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canActAsRecommender || updatingAppStageId === app.id}
                  onClick={async () => {
                    if (!onUpdateMembershipStage || updatingAppStageId === app.id) return;
                    setUpdatingAppStageId(app.id);
                    try {
                      const next = getNextMembershipStageAfterRecommender(applicantRole);
                      await onUpdateMembershipStage(app.id, next.nextStage, { recommender: true });
                    } finally {
                      setUpdatingAppStageId(null);
                    }
                  }}
                  title={
                    app.recommenderApproved
                      ? 'Completed by Recommender'
                      : isConflict
                        ? 'Applicant / conflict of interest cannot approve own application'
                        : !canActAsRecommender
                          ? `Requires Recommender (${app.recommenderName || 'Assigned Member'}) during Pending Recommender stage`
                          : 'Sign off as Recommender and forward'
                  }
                  className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                    canActAsRecommender && updatingAppStageId !== app.id
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                  }`}
                >
                  {updatingAppStageId === app.id ? 'Updating...' : app.recommenderApproved ? '✓ 1. Recommender' : '1. Recommender Sign-Off'}
                </button>

                <button
                  type="button"
                  disabled={!canActAsTreasurer || updatingAppStageId === app.id}
                  onClick={async () => {
                    if (!onUpdateMembershipStage || updatingAppStageId === app.id) return;
                    setUpdatingAppStageId(app.id);
                    try {
                      const nextStage = getNextMembershipStageAfterTreasurer(applicantRole);
                      await onUpdateMembershipStage(app.id, nextStage, { treasurer: true });
                    } finally {
                      setUpdatingAppStageId(null);
                    }
                  }}
                  title={
                    appFlags.skipTreasurer
                      ? 'Auto-skipped because Treasurer is the applicant'
                      : app.treasurerValidated
                        ? 'Validated by Treasurer & Official Receipt Issued'
                        : !hasPopAndPayment
                          ? 'Blocked: Applicant must attach Onboarding Fee POP, payment confirmation, and payment mode first'
                          : !canActAsTreasurer
                            ? 'Requires Treasurer during Pending Treasurer stage (after Recommender review)'
                            : 'Validate Onboarding Fee POP, issue official receipt to applicant, and send copy to recommender'
                  }
                  className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                    canActAsTreasurer && updatingAppStageId !== app.id
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                  }`}
                >
                  {appFlags.skipTreasurer
                    ? '↷ 2. Treasurer (Auto-Skipped)'
                    : updatingAppStageId === app.id
                      ? 'Validating & Issuing Receipt...'
                      : app.treasurerValidated
                        ? '✓ 2. Treasurer & Receipt'
                        : !hasPopAndPayment
                          ? '2. Treasurer (POP Required)'
                          : '2. Treasurer Validate & Issue Receipt'}
                </button>

                {showViceChairBtn && (
                  <button
                    type="button"
                    disabled={!canActAsViceChair || updatingAppStageId === app.id}
                    onClick={async () => {
                      if (!onUpdateMembershipStage || updatingAppStageId === app.id) return;
                      setUpdatingAppStageId(app.id);
                      try {
                        if (appFlags.isChairpersonApplicant) {
                          await onUpdateMembershipStage(app.id, 'Completed_Approved', {
                            viceChairperson: true,
                            finalize: true,
                          });
                          setReviewAppId(null);
                        } else {
                          await onUpdateMembershipStage(app.id, 'Pending_Chairperson', {
                            viceChairperson: true,
                          });
                        }
                      } finally {
                        setUpdatingAppStageId(null);
                      }
                    }}
                    title={
                      app.viceChairApproved || (appFlags.isChairpersonApplicant && app.chairpersonApproved)
                        ? 'Approved by Vice Chairperson'
                        : !canActAsViceChair
                          ? 'Requires Vice Chairperson during Pending Vice Chair Approval stage'
                          : appFlags.isChairpersonApplicant
                            ? 'Final approval by Vice Chairperson (Chairperson recused)'
                            : 'Approve as Vice Chairperson before Chairperson final sign-off'
                    }
                    className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canActAsViceChair && updatingAppStageId !== app.id
                        ? appFlags.isChairpersonApplicant
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                          : 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {app.viceChairApproved || (appFlags.isChairpersonApplicant && app.chairpersonApproved)
                      ? '✓ 3. Vice Chairperson'
                      : appFlags.isChairpersonApplicant
                        ? '3. Vice Chair Approve (Chair Recused)'
                        : '3. Vice Chair Approve'}
                  </button>
                )}

                {showChairBtn && (
                  <button
                    type="button"
                    disabled={!canActAsChair || updatingAppStageId === app.id}
                    onClick={async () => {
                      if (!onUpdateMembershipStage || updatingAppStageId === app.id) return;
                      setUpdatingAppStageId(app.id);
                      try {
                        await onUpdateMembershipStage(app.id, 'Completed_Approved', { chairperson: true, finalize: true });
                        setReviewAppId(null);
                      } finally {
                        setUpdatingAppStageId(null);
                      }
                    }}
                    title={
                      app.chairpersonApproved
                        ? 'Approved by Chairperson'
                        : !canActAsChair
                          ? appFlags.isViceChairpersonApplicant || appFlags.requiresViceChairBeforeChair
                            ? 'Requires Chairperson during Pending Chairperson stage (Vice Chair recused / already signed)'
                            : 'Requires Chairperson / Vice Chairperson during Pending Chairperson stage'
                          : 'Approve application and issue Member ID'
                    }
                    className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canActAsChair
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {app.chairpersonApproved
                      ? `✓ ${appFlags.requiresViceChairBeforeChair ? '4' : '3'}. Chairperson`
                      : `${appFlags.requiresViceChairBeforeChair ? '4' : '3'}. Chairperson Approve`}
                  </button>
                )}

                {!isClosedApp && (
                  <>
                    <button
                      type="button"
                      disabled={!canEditApp}
                      onClick={() => openEditMembershipModal(app)}
                      title={
                        !isReturnedApp
                          ? 'Locked after submission: Editing is only unlocked when returned for review/correction.'
                          : canEditApp
                            ? 'Edit & resubmit returned application (Originator only)'
                            : 'Originator only'
                      }
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canEditApp
                          ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isReturnedApp ? 'Edit & Resubmit' : 'Edit'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canSendBackApp}
                      onClick={() => {
                        setAppDecisionTarget({ app, action: 'Send_Back' });
                        setAppDecisionComment('');
                        setProbationUntil('');
                        setAppDecisionError(null);
                      }}
                      title={canSendBackApp ? 'Send back for correction (All except originator)' : 'Available to all reviewers except originator'}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canSendBackApp
                          ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      <span>Send Back for Correction</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canVoidApp}
                      onClick={() => {
                        setAppDecisionTarget({ app, action: 'Void' });
                        setAppDecisionComment('');
                        setProbationUntil('');
                        setAppDecisionError(null);
                      }}
                      title={canVoidApp ? 'Void application (Originator only)' : 'Originator only'}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canVoidApp
                          ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canWaiveApp}
                      onClick={() => {
                        setAppDecisionTarget({ app, action: 'Waive' });
                        setAppDecisionComment('');
                        setProbationUntil('');
                        setAppDecisionError(null);
                      }}
                      title={canWaiveApp ? 'Waive application (Chairperson / Vice Chairperson only)' : 'Only Chairperson / Vice Chairperson'}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canWaiveApp
                          ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Waive</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canDeclineApp}
                      onClick={() => {
                        setAppDecisionTarget({ app, action: 'Decline' });
                        setAppDecisionComment('');
                        setProbationUntil('');
                        setAppDecisionError(null);
                      }}
                      title={canDeclineApp ? 'Decline application' : 'Authorized reviewers only (excluding originator)'}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                        canDeclineApp
                          ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white border-rose-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </>
                )}

                {app.workflowStage === 'On_Probation' ? (
                  <button
                    type="button"
                    disabled={!canProbationOrRestore}
                    onClick={() => {
                      setAppDecisionTarget({ app, action: 'Restore_Review' });
                      setAppDecisionComment('Returned to active membership review.');
                      setProbationUntil('');
                      setAppDecisionError(null);
                    }}
                    className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                      canProbationOrRestore
                        ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-500 hover:text-white border-indigo-500/30'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Review</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canProbationOrRestore}
                    onClick={() => {
                      setAppDecisionTarget({ app, action: 'Probation' });
                      setAppDecisionComment('');
                      setProbationUntil(app.probationUntil || '');
                      setAppDecisionError(null);
                    }}
                    className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                      canProbationOrRestore
                        ? 'bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-500 hover:text-slate-950 border-amber-500/30'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Probation</span>
                  </button>
                )}

                {!isPublicMode && isSystemAdmin && onDeleteMembershipApp && (
                  confirmDeleteKey === `MEM:${app.id}` ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <button
                        type="button"
                        disabled={deletingKey === `MEM:${app.id}`}
                        onClick={async () => {
                          const key = `MEM:${app.id}`;
                          setDeletingKey(key);
                          try {
                            const ok = await onDeleteMembershipApp(app.id);
                            if (ok !== false) {
                              setReviewAppId(null);
                            }
                          } finally {
                            setDeletingKey(null);
                            setConfirmDeleteKey(null);
                          }
                        }}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-2 rounded-xl text-xs disabled:opacity-50"
                      >
                        {deletingKey === `MEM:${app.id}` ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(null)}
                        className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-2 rounded-xl text-xs"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(`MEM:${app.id}`)}
                      className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border border-rose-500/30 transition"
                      title="System Admin: Delete submitted membership application"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => downloadMembershipApplicationPdf(app, members)}
                  className="ml-auto bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-700 dark:text-slate-200 font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Membership Send Back / Void / Waive / Decline / Probation / Restore Decision Modal */}
      {appDecisionTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {appDecisionTarget.action === 'Send_Back'
                    ? 'Send Back Application for Correction'
                    : appDecisionTarget.action === 'Void'
                      ? 'Void Membership Application (Originator)'
                      : appDecisionTarget.action === 'Waive'
                        ? 'Waive Membership Application (Chair / Vice Chair)'
                        : appDecisionTarget.action === 'Decline' || appDecisionTarget.action === 'Reject'
                          ? 'Decline Membership Application'
                          : appDecisionTarget.action === 'Probation'
                            ? 'Place Applicant on Probation'
                            : 'Restore Application to Review'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {appDecisionTarget.app.fullName} ({appDecisionTarget.app.id})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAppDecisionTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {appDecisionError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold px-3 py-2 rounded-lg">
                {appDecisionError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              {appDecisionTarget.action === 'Probation' && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Probation Review Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={probationUntil}
                    onChange={(e) => setProbationUntil(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {appDecisionTarget.action === 'Send_Back'
                    ? 'Correction Instructions *'
                    : 'Decision Reason / Comment *'}
                </label>
                <textarea
                  rows={3}
                  value={appDecisionComment}
                  onChange={(e) => setAppDecisionComment(e.target.value)}
                  placeholder={
                    appDecisionTarget.action === 'Send_Back'
                      ? 'Explain what the originator must fix before resubmitting...'
                      : appDecisionTarget.action === 'Void'
                        ? 'State reason for voiding/withdrawing your application...'
                        : appDecisionTarget.action === 'Waive'
                          ? 'Chairperson / Vice Chairperson resolution reason for waiving...'
                          : appDecisionTarget.action === 'Probation'
                            ? 'Specify probation conditions or missing verification steps...'
                            : appDecisionTarget.action === 'Decline' || appDecisionTarget.action === 'Reject'
                              ? 'State clear reason for declining this membership application...'
                              : 'Optional note for restoring to active review...'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setAppDecisionTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingAppDecision}
                onClick={async () => {
                  const trimmed = appDecisionComment.trim();
                  if (trimmed.length < 3) {
                    setAppDecisionError('Please enter an explanation comment (at least 3 characters).');
                    return;
                  }
                  setSubmittingAppDecision(true);
                  let ok: boolean | void = true;
                  try {
                    if (onDecisionMembershipApp) {
                      ok = await onDecisionMembershipApp(
                        appDecisionTarget.app.id,
                        appDecisionTarget.action,
                        trimmed,
                        probationUntil || undefined
                      );
                    }
                    if (ok !== false) {
                      const shouldCloseReview =
                        appDecisionTarget.action !== 'Probation' &&
                        appDecisionTarget.action !== 'Restore_Review';
                      setAppDecisionTarget(null);
                      if (shouldCloseReview) {
                        setReviewAppId(null);
                      }
                    }
                  } finally {
                    setSubmittingAppDecision(false);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold shadow disabled:opacity-60 ${
                  appDecisionTarget.action === 'Decline' || appDecisionTarget.action === 'Reject'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : appDecisionTarget.action === 'Send_Back'
                      ? 'bg-orange-500 hover:bg-orange-600 text-slate-950'
                      : appDecisionTarget.action === 'Waive'
                        ? 'bg-sky-600 hover:bg-sky-700 text-white'
                        : appDecisionTarget.action === 'Void'
                          ? 'bg-slate-700 hover:bg-slate-800 text-white'
                          : appDecisionTarget.action === 'Probation'
                            ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                            : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
              >
                {submittingAppDecision
                  ? 'Submitting...'
                  : appDecisionTarget.action === 'Send_Back'
                    ? 'Send Back for Correction'
                    : appDecisionTarget.action === 'Void'
                      ? 'Confirm Void'
                      : appDecisionTarget.action === 'Waive'
                        ? 'Confirm Waive'
                        : appDecisionTarget.action === 'Decline' || appDecisionTarget.action === 'Reject'
                          ? 'Confirm Decline'
                          : appDecisionTarget.action === 'Probation'
                            ? 'Confirm Probation'
                            : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Full Loan Application Review & Sequential Sign-Off Modal */}
      {activeReviewLoan && (() => {
        const l = activeReviewLoan;
        const borrowerPhoto = resolveLoanPhoto(l);
        const loanTotals = getLoanTotals(l);
        const isClosedDecision = Boolean(
          l.chairpersonApproved ||
            l.workflowStage === 'Processing_Form_Issued' ||
            l.workflowStage === 'Completed' ||
            l.workflowStage === 'Waived' ||
            l.workflowStage === 'Voided' ||
            l.workflowStage === 'Declined' ||
            l.workflowStage === 'Rejected'
        );
        const isOrig = isLoanOriginator(l);
        const borrowerRole = resolveLoanApplicantRole(l, members);
        const loanFlags = getCommitteeRoutingFlags(borrowerRole);
        const isConflict =
          isOrig ||
          (loanFlags.isCommitteeApplicant && currentMember?.role === loanFlags.applicantRole);
        const effectiveLoanStage =
          (l.workflowStage as string) === 'Submitted' ? 'Pending_Guarantor' : l.workflowStage;
        const isReturnedLoan = l.workflowStage === 'Returned_For_Correction';
        const isNamedGuarantor = Boolean(
          currentMember &&
            ((l.guarantorId && l.guarantorId === currentMember.id) ||
              (l.guarantorName &&
                l.guarantorName.trim().toLowerCase() === currentMember.name.trim().toLowerCase()))
        );
        const isTreasurerUser = currentMember?.role === 'Treasurer';
        const canActAsGuarantor =
          Boolean(onUpdateLoanStage) &&
          !isClosedDecision &&
          !isReturnedLoan &&
          (!isConflict || (isSystemAdmin && isNamedGuarantor)) &&
          !l.guarantorApproved &&
          effectiveLoanStage === 'Pending_Guarantor' &&
          ((l.guarantorId || l.guarantorName) ? isNamedGuarantor : true);
        const canActAsTreasurer =
          Boolean(onUpdateLoanStage) &&
          !isMemberMode &&
          !isClosedDecision &&
          !isReturnedLoan &&
          !isConflict &&
          !loanFlags.skipTreasurer &&
          effectiveLoanStage === 'Pending_Treasurer' &&
          l.guarantorApproved &&
          !l.treasurerValidated &&
          isTreasurerUser;
        const showViceChairBtn =
          loanFlags.isChairpersonApplicant || loanFlags.requiresViceChairBeforeChair;
        const canActAsViceChair =
          Boolean(onUpdateLoanStage) &&
          !isMemberMode &&
          !isClosedDecision &&
          !isReturnedLoan &&
          !isConflict &&
          showViceChairBtn &&
          effectiveLoanStage === 'Pending_ViceChairperson' &&
          l.guarantorApproved &&
          (l.treasurerValidated || loanFlags.skipTreasurer) &&
          !l.viceChairpersonApproved &&
          currentMember?.role === 'Vice Chairperson';
        const showChairBtn = !loanFlags.isChairpersonApplicant;
        const canActAsChair =
          Boolean(onUpdateLoanStage) &&
          !isMemberMode &&
          !isClosedDecision &&
          !isReturnedLoan &&
          !isConflict &&
          showChairBtn &&
          effectiveLoanStage === 'Pending_Chairperson' &&
          l.guarantorApproved &&
          (l.treasurerValidated || loanFlags.skipTreasurer) &&
          (!loanFlags.requiresViceChairBeforeChair || Boolean(l.viceChairpersonApproved)) &&
          !l.chairpersonApproved &&
          currentMember?.role === 'Chairperson';
        const isActiveStageReviewerLoan =
          canActAsGuarantor || canActAsTreasurer || canActAsViceChair || canActAsChair;
        const canEditLoan = Boolean(onEditLoan) && !isClosedDecision && isReturnedLoan && (isOrig || isSystemAdmin);
        const canSendBackLoan = Boolean(onDecisionLoan) && isActiveStageReviewerLoan;
        const canVoidLoan = Boolean(onDecisionLoan) && !isClosedDecision && (isOrig || isSystemAdmin);
        const canWaive =
          Boolean(onDecisionLoan) &&
          !isMemberMode &&
          !isClosedDecision &&
          !isConflict &&
          (loanFlags.isChairpersonApplicant
            ? currentMember?.role === 'Vice Chairperson'
            : loanFlags.isViceChairpersonApplicant
              ? currentMember?.role === 'Chairperson'
              : isStrictChairOrViceChair);
        const canDecline = Boolean(onDecisionLoan) && isActiveStageReviewerLoan;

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
                      {l.id} · {l.borrowerType} Loan Application Review
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{l.borrowerName}</h3>
                    <p className="text-xs text-slate-500">
                      Applied {l.applicationDate} • Stage: <strong className="text-amber-500">{l.workflowStage.replace(/_/g, ' ')}</strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewLoanId(null);
                    setLoanDecisionModalState(null);
                    setGuarantorSignOffIdAttachment(undefined);
                    setGuarantorSignOffPhotoAttachment(undefined);
                  }}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Requested Principal</span>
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
                  <p className="font-bold text-slate-900 dark:text-white text-sm mt-0.5 truncate">{l.guarantorName || 'Pending'}</p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <p><strong className="text-slate-500">Purpose:</strong> {l.purpose}</p>
                <p>
                  <strong className="text-slate-500">Guarantor Profile:</strong> {l.guarantorName || 'Pending'}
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
              </div>

              {canActAsGuarantor && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center space-x-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-500" />
                      <span>Guarantor Supporting Documents (Attach at Approval)</span>
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Attach guarantor ID and/or passport photo before signing off
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="block font-semibold text-slate-700 dark:text-slate-300">
                        Guarantor Member ID / National ID
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const att = await readFileAsAttachment(file, 'Guarantor: Member ID / National ID');
                            setGuarantorSignOffIdAttachment(att);
                          } catch {
                            setGuarantorSignOffIdAttachment({
                              name: file.name,
                              mimeType: file.type || 'application/pdf',
                              category: 'Guarantor: Member ID / National ID',
                            });
                          }
                        }}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {guarantorSignOffIdAttachment && (
                        <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{guarantorSignOffIdAttachment.name}</span>
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <label className="block font-semibold text-slate-700 dark:text-slate-300">
                        Guarantor Passport Photo
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const att = await readFileAsAttachment(file, 'Guarantor: Passport Photo');
                            setGuarantorSignOffPhotoAttachment(att);
                          } catch {
                            setGuarantorSignOffPhotoAttachment({
                              name: file.name,
                              mimeType: file.type || 'image/png',
                              category: 'Guarantor: Passport Photo',
                            });
                          }
                        }}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                      />
                      {guarantorSignOffPhotoAttachment && (
                        <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{guarantorSignOffPhotoAttachment.name}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {loanFlags.isCommitteeApplicant && (
                <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-3 text-xs text-purple-800 dark:text-purple-200 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-purple-500 shrink-0" />
                  <span>
                    <strong>Committee Governance Rule:</strong> Applicant holds role{' '}
                    <span className="font-bold">{loanFlags.applicantRole}</span> and is excluded from approving or deciding their own loan.{' '}
                    {loanFlags.isChairpersonApplicant
                      ? 'Final approval is handled by the Vice Chairperson.'
                      : loanFlags.isViceChairpersonApplicant
                        ? 'Final approval is handled by the Chairperson.'
                        : 'Own role is auto-skipped and Vice Chairperson approval runs before Chairperson.'}
                  </span>
                </div>
              )}

              {isMemberMode && accountModeContext?.canToggle && !isClosedDecision && (
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200 font-semibold">
                    Member Account Active: Switch to your {accountModeContext.committeeRole} Management Account to approve or decide committee stages.
                  </span>
                  {onSwitchAccountMode && (
                    <button
                      type="button"
                      onClick={() => onSwitchAccountMode('management')}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold whitespace-nowrap shrink-0"
                    >
                      Switch to {accountModeContext.committeeRole} Account
                    </button>
                  )}
                </div>
              )}

              {/* Sequential Sign-off & Strict RBAC Decision Bar */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canActAsGuarantor || updatingLoanStageId === l.id}
                    onClick={async () => {
                      if (!onUpdateLoanStage || updatingLoanStageId === l.id) return;
                      setUpdatingLoanStageId(l.id);
                      try {
                        const guarantorAttachments = [
                          guarantorSignOffIdAttachment,
                          guarantorSignOffPhotoAttachment,
                        ].filter((a): a is AttachmentFile => Boolean(a));
                        const next = getNextLoanStageAfterGuarantor(borrowerRole);
                        const ok = await onUpdateLoanStage(
                          l.id,
                          next.nextStage,
                          { guarantor: true },
                          guarantorAttachments.length > 0 ? guarantorAttachments : undefined
                        );
                        if (ok !== false) {
                          setGuarantorSignOffIdAttachment(undefined);
                          setGuarantorSignOffPhotoAttachment(undefined);
                        }
                      } finally {
                        setUpdatingLoanStageId(null);
                      }
                    }}
                    title={
                      l.guarantorApproved
                        ? 'Signed off by Guarantor'
                        : isConflict
                          ? 'Applicant / conflict of interest cannot approve own loan'
                          : !canActAsGuarantor
                            ? `Requires Guarantor (${l.guarantorName || 'Assigned Member'}) during Pending Guarantor stage`
                            : 'Sign off as Guarantor and forward'
                    }
                    className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canActAsGuarantor && updatingLoanStageId !== l.id
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {updatingLoanStageId === l.id ? 'Updating...' : l.guarantorApproved ? '✓ 1. Guarantor' : '1. Guarantor Sign-Off'}
                  </button>

                  <button
                    type="button"
                    disabled={!canActAsTreasurer || updatingLoanStageId === l.id}
                    onClick={async () => {
                      if (!onUpdateLoanStage || updatingLoanStageId === l.id) return;
                      setUpdatingLoanStageId(l.id);
                      try {
                        const nextStage = getNextLoanStageAfterTreasurer(borrowerRole);
                        await onUpdateLoanStage(l.id, nextStage, { treasurer: true });
                      } finally {
                        setUpdatingLoanStageId(null);
                      }
                    }}
                    title={
                      loanFlags.skipTreasurer
                        ? 'Auto-skipped because Treasurer is the loan applicant'
                        : l.treasurerValidated
                          ? 'Validated by Treasurer'
                          : !canActAsTreasurer
                            ? 'Requires Treasurer during Pending Treasurer stage'
                            : 'Validate creditworthiness and forward'
                    }
                    className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canActAsTreasurer && updatingLoanStageId !== l.id
                        ? 'bg-blue-600 hover:bg-blue-700 text-white shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {loanFlags.skipTreasurer
                      ? '↷ 2. Treasurer (Auto-Skipped)'
                      : updatingLoanStageId === l.id
                        ? 'Updating...'
                        : l.treasurerValidated
                          ? '✓ 2. Treasurer'
                          : '2. Treasurer Validate'}
                  </button>

                  {showViceChairBtn && (
                    <button
                      type="button"
                      disabled={!canActAsViceChair || updatingLoanStageId === l.id}
                      onClick={async () => {
                        if (!onUpdateLoanStage || updatingLoanStageId === l.id) return;
                        setUpdatingLoanStageId(l.id);
                        try {
                          if (loanFlags.isChairpersonApplicant) {
                            await onUpdateLoanStage(l.id, 'Processing_Form_Issued', {
                              viceChairperson: true,
                            });
                          } else {
                            await onUpdateLoanStage(l.id, 'Pending_Chairperson', {
                              viceChairperson: true,
                            });
                          }
                        } finally {
                          setUpdatingLoanStageId(null);
                        }
                      }}
                      title={
                        l.viceChairpersonApproved || (loanFlags.isChairpersonApplicant && l.chairpersonApproved)
                          ? 'Approved by Vice Chairperson'
                          : !canActAsViceChair
                            ? 'Requires Vice Chairperson during Pending Vice Chairperson stage'
                            : loanFlags.isChairpersonApplicant
                              ? 'Approve and issue loan processing form (Chairperson recused)'
                              : 'Approve as Vice Chairperson before Chairperson final sign-off'
                      }
                      className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                        canActAsViceChair && updatingLoanStageId !== l.id
                          ? loanFlags.isChairpersonApplicant
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                            : 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      {l.viceChairpersonApproved || (loanFlags.isChairpersonApplicant && l.chairpersonApproved)
                        ? '✓ 3. Vice Chairperson'
                        : loanFlags.isChairpersonApplicant
                          ? '3. Vice Chair Approve (Chair Recused)'
                          : '3. Vice Chair Approve'}
                    </button>
                  )}

                  {showChairBtn && (
                    <button
                      type="button"
                      disabled={!canActAsChair || updatingLoanStageId === l.id}
                      onClick={async () => {
                        if (!onUpdateLoanStage || updatingLoanStageId === l.id) return;
                        setUpdatingLoanStageId(l.id);
                        try {
                          await onUpdateLoanStage(l.id, 'Processing_Form_Issued', { chairperson: true });
                        } finally {
                          setUpdatingLoanStageId(null);
                        }
                      }}
                      title={
                        l.chairpersonApproved
                          ? 'Approved by Chairperson'
                          : !canActAsChair
                            ? loanFlags.isViceChairpersonApplicant || loanFlags.requiresViceChairBeforeChair
                              ? 'Requires Chairperson during Pending Chairperson stage (Vice Chair recused / already signed)'
                              : 'Requires Chairperson / Vice Chairperson during Pending Chairperson stage'
                            : 'Approve and issue loan processing form'
                      }
                      className={`font-bold px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                        canActAsChair && updatingLoanStageId !== l.id
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      {updatingLoanStageId === l.id
                        ? 'Approving...'
                        : l.chairpersonApproved
                          ? `✓ ${loanFlags.requiresViceChairBeforeChair ? '4' : '3'}. Chairperson`
                          : `${loanFlags.requiresViceChairBeforeChair ? '4' : '3'}. Chairperson Approve`}
                    </button>
                  )}

                  {!isClosedDecision && (
                    <>
                      <button
                        type="button"
                        disabled={!canEditLoan}
                        onClick={() => openEditLoanModal(l)}
                        title={
                          !isReturnedLoan
                            ? 'Locked after submission: Editing is only unlocked when returned for review/correction.'
                            : canEditLoan
                              ? 'Edit & resubmit returned loan (Originator only)'
                              : 'Originator only'
                        }
                        className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                          canEditLoan
                            ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>{isReturnedLoan ? 'Edit & Resubmit' : 'Edit'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canSendBackLoan}
                        onClick={() => {
                          setLoanDecisionModalState({ loanId: l.id, action: 'Send_Back' });
                          setLoanDecisionComment('');
                          setLoanDecisionError(null);
                        }}
                        title={canSendBackLoan ? 'Send back for correction (All except originator)' : 'Available to all reviewers except originator'}
                        className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                          canSendBackLoan
                            ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                        <span>Send Back for Correction</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canVoidLoan}
                        onClick={() => {
                          setLoanDecisionModalState({ loanId: l.id, action: 'Void' });
                          setLoanDecisionComment('');
                          setLoanDecisionError(null);
                        }}
                        title={canVoidLoan ? 'Void loan application (Originator only)' : 'Originator only'}
                        className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                          canVoidLoan
                            ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Void</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canWaive}
                        onClick={() => {
                          setLoanDecisionModalState({ loanId: l.id, action: 'Waive' });
                          setLoanDecisionComment('');
                          setLoanDecisionError(null);
                        }}
                        title={canWaive ? 'Waive loan (Chairperson / Vice Chairperson only)' : 'Only Chairperson / Vice Chairperson'}
                        className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                          canWaive
                            ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Waive</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canDecline}
                        onClick={() => {
                          setLoanDecisionModalState({ loanId: l.id, action: 'Decline' });
                          setLoanDecisionComment('');
                          setLoanDecisionError(null);
                        }}
                        title={canDecline ? 'Decline loan application' : 'Authorized reviewers only (excluding originator)'}
                        className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border transition ${
                          canDecline
                            ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </button>
                    </>
                  )}

                  {!isPublicMode && isSystemAdmin && onDeleteLoan && (
                    confirmDeleteKey === `LOAN:${l.id}` ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        <button
                          type="button"
                          disabled={deletingKey === `LOAN:${l.id}`}
                          onClick={async () => {
                            const key = `LOAN:${l.id}`;
                            setDeletingKey(key);
                            try {
                              const ok = await onDeleteLoan(l.id);
                              if (ok !== false) {
                                setReviewLoanId(null);
                              }
                            } finally {
                              setDeletingKey(null);
                              setConfirmDeleteKey(null);
                            }
                          }}
                          className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-2 rounded-xl text-xs disabled:opacity-50"
                        >
                          {deletingKey === `LOAN:${l.id}` ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-2 rounded-xl text-xs"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(`LOAN:${l.id}`)}
                        className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border border-rose-500/30 transition"
                        title="System Admin: Delete submitted loan application"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => downloadLoanApplicationPdf(l, false, members)}
                    className="ml-auto bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-700 dark:text-slate-200 font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Standalone Loan Decision Modal (Send Back / Void / Waive / Decline) */}
      {loanDecisionModalState && onDecisionLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = loanDecisionComment.trim();
              if (clean.length < 3) {
                setLoanDecisionError('Please enter an explanation comment (min 3 characters).');
                return;
              }
              setSubmittingLoanDecision(true);
              setLoanDecisionError(null);
              try {
                const ok = await onDecisionLoan(loanDecisionModalState.loanId, loanDecisionModalState.action, clean);
                if (ok !== false) {
                  setLoanDecisionModalState(null);
                  setLoanDecisionComment('');
                  setReviewLoanId(null);
                }
              } finally {
                setSubmittingLoanDecision(false);
              }
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-4"
          >
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {loanDecisionModalState.action === 'Send_Back'
                    ? `Send Back Loan for Correction (${loanDecisionModalState.loanId})`
                    : loanDecisionModalState.action === 'Void'
                      ? `Void Loan Application (${loanDecisionModalState.loanId})`
                      : loanDecisionModalState.action === 'Waive'
                        ? `Waive Loan Application (${loanDecisionModalState.loanId})`
                        : `Decline Loan Application (${loanDecisionModalState.loanId})`}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {loanDecisionModalState.action === 'Waive'
                    ? 'Chairperson / Vice Chairperson Authority'
                    : loanDecisionModalState.action === 'Void'
                      ? 'Originator Withdrawal'
                      : loanDecisionModalState.action === 'Send_Back'
                        ? 'Returns to originator for editing and resubmission'
                        : 'Declines loan and archives record to Document Vault'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoanDecisionModalState(null);
                  setLoanDecisionError(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <textarea
              required
              rows={3}
              placeholder={
                loanDecisionModalState.action === 'Send_Back'
                  ? 'Describe corrections needed before resubmission...'
                  : loanDecisionModalState.action === 'Void'
                    ? 'Reason for voiding your loan application...'
                    : loanDecisionModalState.action === 'Waive'
                      ? 'Enter committee resolution reason for waiving...'
                      : 'State reason for declining this loan application...'
              }
              value={loanDecisionComment}
              onChange={(e) => setLoanDecisionComment(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            {loanDecisionError && <p className="text-rose-500 font-semibold">{loanDecisionError}</p>}
            <div className="flex justify-end items-center space-x-2">
              <button
                type="button"
                onClick={() => {
                  setLoanDecisionModalState(null);
                  setLoanDecisionError(null);
                }}
                className="px-4 py-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingLoanDecision}
                className={`font-bold px-4 py-2 rounded-xl text-xs text-white disabled:opacity-60 ${
                  loanDecisionModalState.action === 'Waive'
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : loanDecisionModalState.action === 'Send_Back'
                      ? 'bg-orange-500 hover:bg-orange-600 text-slate-950'
                      : loanDecisionModalState.action === 'Void'
                        ? 'bg-slate-700 hover:bg-slate-800'
                        : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {submittingLoanDecision
                  ? 'Submitting...'
                  : loanDecisionModalState.action === 'Send_Back'
                    ? 'Send Back for Correction'
                    : loanDecisionModalState.action === 'Void'
                      ? 'Confirm Void'
                      : loanDecisionModalState.action === 'Waive'
                        ? 'Confirm Waive'
                        : 'Confirm Decline'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Welfare Claim Review Modal */}
      {activeReviewWelfare && (() => {
        const w = activeReviewWelfare;
        const isClosedWelfare = Boolean(
          w.chairpersonApproved ||
            w.workflowStage === 'Approved_Paid' ||
            w.workflowStage === 'Waived' ||
            w.workflowStage === 'Voided' ||
            w.workflowStage === 'Declined'
        );
        const isOrig = isWelfareOriginator(w);
        const applicantRole = resolveWelfareApplicantRole(w, members);
        const welfareFlags = getCommitteeRoutingFlags(applicantRole);
        const isConflict =
          isOrig ||
          (welfareFlags.isCommitteeApplicant && currentMember?.role === welfareFlags.applicantRole);
        const isReturnedW = w.workflowStage === 'Returned_For_Correction';
        const canCoord =
          Boolean(onUpdateWelfareStage) &&
          !isMemberMode &&
          !isClosedWelfare &&
          !isReturnedW &&
          !isConflict &&
          !welfareFlags.skipCoordinator &&
          w.workflowStage === 'Pending_Coordinator' &&
          !w.coordinatorReviewed &&
          currentMember?.role === 'Coordinator';
        const canTreas =
          Boolean(onUpdateWelfareStage) &&
          !isMemberMode &&
          !isClosedWelfare &&
          !isReturnedW &&
          !isConflict &&
          !welfareFlags.skipTreasurer &&
          w.workflowStage === 'Pending_Treasurer' &&
          (w.coordinatorReviewed || welfareFlags.skipCoordinator) &&
          !w.treasurerValidated &&
          currentMember?.role === 'Treasurer';
        const showViceChairBtn =
          welfareFlags.isChairpersonApplicant || welfareFlags.requiresViceChairBeforeChair;
        const canViceChair =
          Boolean(onUpdateWelfareStage) &&
          !isMemberMode &&
          !isClosedWelfare &&
          !isReturnedW &&
          !isConflict &&
          showViceChairBtn &&
          w.workflowStage === 'Pending_ViceChairperson' &&
          (w.coordinatorReviewed || welfareFlags.skipCoordinator) &&
          (w.treasurerValidated || welfareFlags.skipTreasurer) &&
          !w.viceChairpersonApproved &&
          currentMember?.role === 'Vice Chairperson';
        const showChairBtn = !welfareFlags.isChairpersonApplicant;
        const canChair =
          Boolean(onUpdateWelfareStage) &&
          !isMemberMode &&
          !isClosedWelfare &&
          !isReturnedW &&
          !isConflict &&
          showChairBtn &&
          w.workflowStage === 'Pending_Chairperson' &&
          (w.coordinatorReviewed || welfareFlags.skipCoordinator) &&
          (w.treasurerValidated || welfareFlags.skipTreasurer) &&
          (!welfareFlags.requiresViceChairBeforeChair || Boolean(w.viceChairpersonApproved)) &&
          !w.chairpersonApproved &&
          currentMember?.role === 'Chairperson';
        const isActiveStageWelfareReviewer = canCoord || canTreas || canViceChair || canChair;
        const canEditW = Boolean(onUpdateWelfareClaim) && !isClosedWelfare && isReturnedW && (isOrig || isSystemAdmin);
        const canSendBackW = Boolean(onDecisionWelfareClaim) && isActiveStageWelfareReviewer;
        const canVoidW = Boolean(onDecisionWelfareClaim) && !isClosedWelfare && (isOrig || isSystemAdmin);
        const canWaiveW =
          Boolean(onDecisionWelfareClaim) &&
          !isMemberMode &&
          !isClosedWelfare &&
          !isConflict &&
          (welfareFlags.isChairpersonApplicant
            ? currentMember?.role === 'Vice Chairperson'
            : welfareFlags.isViceChairpersonApplicant
              ? currentMember?.role === 'Chairperson'
              : isStrictChairOrViceChair);
        const canDeclineW = Boolean(onDecisionWelfareClaim) && isActiveStageWelfareReviewer;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <span className="text-[11px] font-mono font-bold text-amber-500 uppercase">
                    {w.id} · Welfare Support Claim Review
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{w.memberName}</h3>
                  <p className="text-xs text-slate-500">
                    Event: <strong>{w.eventType}</strong> • Occurred {w.occurrenceDate} • Stage:{' '}
                    <strong className="text-amber-500">{w.workflowStage.replace(/_/g, ' ')}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewWelfareId(null)}
                  className="text-slate-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                {w.submittedById && w.submittedById !== w.memberId && (
                  <p className="text-indigo-600 dark:text-indigo-300 font-semibold">
                    <strong>Submitted On Behalf By:</strong> {w.submittedByName || w.submittedById} (for {w.memberName})
                  </p>
                )}
                <p><strong>Amount Requested:</strong> {formatUGX(w.amountRequested ?? w.amountApproved ?? 0)}</p>
                <p><strong>Preferred Payout Mode:</strong> {w.preferredMode}</p>
                <p><strong>Supporting Details:</strong> {w.proofDetails}</p>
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
                  className="inline-flex items-center space-x-1 text-amber-600 dark:text-amber-400 hover:underline font-semibold bg-amber-500/10 px-2.5 py-1 rounded-lg"
                >
                  <Paperclip className="w-3 h-3" />
                  <span>{w.proofAttachment?.name || w.proofAttachmentUrl || 'Supporting_Doc.pdf'}</span>
                  <Eye className="w-3 h-3" />
                </button>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewWelfareDossier(w)}
                    className="inline-flex items-center space-x-1.5 bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Full Official Dossier</span>
                  </button>
                </div>
              </div>

              {welfareFlags.isCommitteeApplicant && (
                <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-3 text-xs text-purple-800 dark:text-purple-200 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-purple-500 shrink-0" />
                  <span>
                    <strong>Committee Governance Rule:</strong> Beneficiary holds role{' '}
                    <span className="font-bold">{welfareFlags.applicantRole}</span> and is excluded from approving or deciding this claim.{' '}
                    {welfareFlags.isChairpersonApplicant
                      ? 'Final approval is handled by the Vice Chairperson.'
                      : welfareFlags.isViceChairpersonApplicant
                        ? 'Final approval is handled by the Chairperson.'
                        : 'Own role is auto-skipped and Vice Chairperson review is required before Chairperson.'}
                  </span>
                </div>
              )}

              {isMemberMode && accountModeContext?.canToggle && !isClosedWelfare && (
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-amber-900 dark:text-amber-200 font-semibold">
                    Member Account Active: Switch to your {accountModeContext.committeeRole} Management Account to review or approve welfare claims.
                  </span>
                  {onSwitchAccountMode && (
                    <button
                      type="button"
                      onClick={() => onSwitchAccountMode('management')}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold whitespace-nowrap shrink-0"
                    >
                      Switch to {accountModeContext.committeeRole} Account
                    </button>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canCoord || updatingWelfareStageId === w.id}
                  onClick={async () => {
                    if (!onUpdateWelfareStage) return;
                    setUpdatingWelfareStageId(w.id);
                    try {
                      const next = getNextWelfareStageAfterCoordinator(applicantRole);
                      await onUpdateWelfareStage(w.id, next.nextStage, { coordinator: true });
                    } finally {
                      setUpdatingWelfareStageId(null);
                    }
                  }}
                  className={`font-bold px-3 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                    canCoord
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                  }`}
                >
                  {welfareFlags.skipCoordinator
                    ? '↷ 1. Coordinator (Auto-Skipped)'
                    : w.coordinatorReviewed
                      ? '✓ 1. Coordinator'
                      : '1. Coordinator Review'}
                </button>
                <button
                  type="button"
                  disabled={!canTreas || updatingWelfareStageId === w.id}
                  onClick={async () => {
                    if (!onUpdateWelfareStage) return;
                    setUpdatingWelfareStageId(w.id);
                    try {
                      const nextStage = getNextWelfareStageAfterTreasurer(applicantRole);
                      await onUpdateWelfareStage(w.id, nextStage, { treasurer: true });
                    } finally {
                      setUpdatingWelfareStageId(null);
                    }
                  }}
                  className={`font-bold px-3 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                    canTreas
                      ? 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                  }`}
                >
                  {welfareFlags.skipTreasurer
                    ? '↷ 2. Treasurer (Auto-Skipped)'
                    : w.treasurerValidated
                      ? '✓ 2. Treasurer'
                      : '2. Treasurer Validate'}
                </button>
                {showViceChairBtn && (
                  <button
                    type="button"
                    disabled={!canViceChair || updatingWelfareStageId === w.id}
                    onClick={async () => {
                      if (!onUpdateWelfareStage) return;
                      setUpdatingWelfareStageId(w.id);
                      try {
                        if (welfareFlags.isChairpersonApplicant) {
                          await onUpdateWelfareStage(w.id, 'Approved_Paid', { viceChairperson: true });
                          setReviewWelfareId(null);
                        } else {
                          await onUpdateWelfareStage(w.id, 'Pending_Chairperson', { viceChairperson: true });
                        }
                      } finally {
                        setUpdatingWelfareStageId(null);
                      }
                    }}
                    className={`font-bold px-3 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canViceChair
                        ? welfareFlags.isChairpersonApplicant
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                          : 'bg-purple-600 hover:bg-purple-700 text-white shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {w.viceChairpersonApproved || (welfareFlags.isChairpersonApplicant && w.chairpersonApproved)
                      ? '✓ 3. Vice Chairperson'
                      : welfareFlags.isChairpersonApplicant
                        ? '3. Vice Chair Approve & Pay (Chair Recused)'
                        : '3. Vice Chair Approve'}
                  </button>
                )}
                {showChairBtn && (
                  <button
                    type="button"
                    disabled={!canChair || updatingWelfareStageId === w.id}
                    onClick={async () => {
                      if (!onUpdateWelfareStage) return;
                      setUpdatingWelfareStageId(w.id);
                      try {
                        await onUpdateWelfareStage(w.id, 'Approved_Paid', { chairperson: true });
                        setReviewWelfareId(null);
                      } finally {
                        setUpdatingWelfareStageId(null);
                      }
                    }}
                    className={`font-bold px-3 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 transition ${
                      canChair
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {w.chairpersonApproved
                      ? `✓ ${welfareFlags.requiresViceChairBeforeChair ? '4' : '3'}. Disbursed`
                      : `${welfareFlags.requiresViceChairBeforeChair ? '4' : '3'}. Chair Approve & Pay`}
                  </button>
                )}
                {!isClosedWelfare && (
                  <>
                    <button
                      type="button"
                      disabled={!canEditW}
                      onClick={() => openEditWelfareModal(w)}
                      title={
                        !isReturnedW
                          ? 'Locked after submission: Editing is only unlocked when returned for review/correction.'
                          : canEditW
                            ? 'Edit & resubmit returned welfare claim (Originator only)'
                            : 'Originator only'
                      }
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 border ${
                        canEditW
                          ? 'bg-indigo-500/15 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white border-indigo-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isReturnedW ? 'Edit & Resubmit' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSendBackW}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: w, action: 'Send_Back' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 border ${
                        canSendBackW
                          ? 'bg-orange-500/15 hover:bg-orange-500 text-orange-600 dark:text-orange-400 hover:text-slate-950 border-orange-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      <span>Send Back for Correction</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canVoidW}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: w, action: 'Void' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 border ${
                        canVoidW
                          ? 'bg-slate-500/15 hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-white border-slate-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWaiveW}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: w, action: 'Waive' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 border ${
                        canWaiveW
                          ? 'bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-slate-950 border-sky-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Waive</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canDeclineW}
                      onClick={() => {
                        setWelfareDecisionModal({ claim: w, action: 'Decline' });
                        setWelfareDecisionComment('');
                        setWelfareDecisionError(null);
                      }}
                      className={`font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 border ${
                        canDeclineW
                          ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </>
                )}
                {!isPublicMode && isSystemAdmin && onDeleteWelfareClaim && (
                  confirmDeleteKey === `WEL:${w.id}` ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <button
                        type="button"
                        disabled={deletingKey === `WEL:${w.id}`}
                        onClick={async () => {
                          const key = `WEL:${w.id}`;
                          setDeletingKey(key);
                          try {
                            const ok = await onDeleteWelfareClaim(w.id);
                            if (ok !== false) {
                              setReviewWelfareId(null);
                            }
                          } finally {
                            setDeletingKey(null);
                            setConfirmDeleteKey(null);
                          }
                        }}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-2 rounded-xl text-xs disabled:opacity-50"
                      >
                        {deletingKey === `WEL:${w.id}` ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(null)}
                        className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-2 rounded-xl text-xs"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(`WEL:${w.id}`)}
                      className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 border border-rose-500/30 transition"
                      title="System Admin: Delete submitted welfare claim"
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

      {/* Welfare Decision Modal (Send Back / Void / Waive / Decline) */}
      {welfareDecisionModal && onDecisionWelfareClaim && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = welfareDecisionComment.trim();
              if (clean.length < 3) {
                setWelfareDecisionError('Please enter a reason/comment (min 3 characters).');
                return;
              }
              setSubmittingWelfareDecision(true);
              setWelfareDecisionError(null);
              try {
                const ok = await onDecisionWelfareClaim(welfareDecisionModal.claim.id, welfareDecisionModal.action, clean);
                if (ok !== false) {
                  setWelfareDecisionModal(null);
                  setWelfareDecisionComment('');
                  setReviewWelfareId(null);
                }
              } finally {
                setSubmittingWelfareDecision(false);
              }
            }}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-4"
          >
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {welfareDecisionModal.action === 'Send_Back'
                    ? 'Send Back Welfare Claim for Correction'
                    : welfareDecisionModal.action === 'Void'
                      ? 'Void Welfare Claim (Originator)'
                      : welfareDecisionModal.action === 'Waive'
                        ? 'Waive Welfare Claim (Chair / Vice Chair)'
                        : 'Decline Welfare Claim'}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {welfareDecisionModal.claim.memberName} ({welfareDecisionModal.claim.id})
                </p>
              </div>
              <button type="button" onClick={() => setWelfareDecisionModal(null)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>
            <textarea
              required
              rows={3}
              value={welfareDecisionComment}
              onChange={(e) => setWelfareDecisionComment(e.target.value)}
              placeholder={
                welfareDecisionModal.action === 'Send_Back'
                  ? 'Describe missing documents or details for the originator to fix...'
                  : 'Enter decision reason (min 3 characters)...'
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
            />
            {welfareDecisionError && <p className="text-rose-500 font-semibold">{welfareDecisionError}</p>}
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setWelfareDecisionModal(null)}
                className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingWelfareDecision}
                className="px-4 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-60"
              >
                {submittingWelfareDecision ? 'Submitting...' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Originator Edit & Resubmit: Membership Application Modal */}
      {editingMembershipApp && onEditMembershipApp && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Edit &amp; Resubmit Membership Application ({editingMembershipApp.id})
                </h3>
                <p className="text-xs text-slate-500">Originator editing restarts approval from Recommender sign-off.</p>
              </div>
              <button type="button" onClick={() => setEditingMembershipApp(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingMemEdit(true);
                try {
                  const baseAttachments = (editingMembershipApp.attachments || []).filter(
                    (a) => a.category !== 'Onboarding Fee POP'
                  );
                  const nextAttachments = editMemPopAttachment
                    ? [
                        ...baseAttachments,
                        { ...editMemPopAttachment, category: 'Onboarding Fee POP' },
                      ]
                    : baseAttachments;
                  const ok = await onEditMembershipApp(editingMembershipApp.id, {
                    fullName: composeFullName(editMemFirstName, editMemMiddleName, editMemSurname) || editMemFullName,
                    firstName: editMemFirstName.trim() || undefined,
                    middleName: editMemMiddleName.trim() || undefined,
                    surname: editMemSurname.trim() || undefined,
                    phone: editMemPhone,
                    email: editMemEmail,
                    nin: editMemNin,
                    address: editMemAddress,
                    occupation: editMemOccupation,
                    nokName: editMemNokName,
                    nokRelation: editMemNokRelation,
                    nokPhone: editMemNokPhone,
                    shareTier: editMemShareTier,
                    registrationFeePaid: editMemFeePaid,
                    paymentMethod: editMemPaymentMethod,
                    paymentReference: editMemPaymentReference,
                    paymentDate: editMemPaymentDate,
                    depositingAccountName: editMemDepositingAccountName,
                    proofOfPaymentAttachment: editMemPopAttachment
                      ? { ...editMemPopAttachment, category: 'Onboarding Fee POP' }
                      : undefined,
                    proofOfPaymentsConfirmed: Boolean(editMemPopAttachment),
                    attachments: nextAttachments,
                    purposeForJoining: editMemPurpose,
                    recommenderId: editMemRecommenderId || undefined,
                  });
                  if (ok !== false) {
                    setEditingMembershipApp(null);
                    setReviewAppId(null);
                  }
                } finally {
                  setSavingMemEdit(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">First Name *</label>
                  <input
                    required
                    value={editMemFirstName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditMemFirstName(val);
                      setEditMemFullName(composeFullName(val, editMemMiddleName, editMemSurname));
                    }}
                    placeholder="First name"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Middle Name</label>
                  <input
                    value={editMemMiddleName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditMemMiddleName(val);
                      setEditMemFullName(composeFullName(editMemFirstName, val, editMemSurname));
                    }}
                    placeholder="Optional"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Surname *</label>
                  <input
                    required
                    value={editMemSurname}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditMemSurname(val);
                      setEditMemFullName(composeFullName(editMemFirstName, editMemMiddleName, val));
                    }}
                    placeholder="Surname"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Phone *</label>
                <input required value={editMemPhone} onChange={(e) => setEditMemPhone(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Email</label>
                <input type="email" value={editMemEmail} onChange={(e) => setEditMemEmail(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">National ID (NIN)</label>
                <input value={editMemNin} onChange={(e) => setEditMemNin(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Address</label>
                <input value={editMemAddress} onChange={(e) => setEditMemAddress(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Occupation</label>
                <input value={editMemOccupation} onChange={(e) => setEditMemOccupation(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Next of Kin</label>
                <input value={editMemNokName} onChange={(e) => setEditMemNokName(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">NOK Phone</label>
                <input value={editMemNokPhone} onChange={(e) => setEditMemNokPhone(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Share Tier</label>
                <select value={editMemShareTier} onChange={(e) => setEditMemShareTier(e.target.value as ShareTier)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                  {(['DIAMOND', 'PLATINUM', 'GOLD', 'SILVER', 'BRONZE'] as ShareTier[]).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Recommender</label>
                <select value={editMemRecommenderId} onChange={(e) => setEditMemRecommenderId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                  <option value="">Keep Existing Recommender</option>
                  {members.filter((m) => m.status === 'Active' && !m.isConfidentialMasked).map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.id})</option>
                  ))}
                  {!members.some((m) => m.id === 'SYSADMIN') && (
                    <option value="SYSADMIN">System Administrator (SYSADMIN · Test Recommender)</option>
                  )}
                </select>
              </div>

              <div className="sm:col-span-2 bg-amber-500/5 border border-amber-500/25 rounded-xl p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    SACCO Membership Application &amp; Onboarding Fee POP
                  </span>
                  <label className="inline-flex items-center space-x-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editMemFeePaid}
                      onChange={(e) => setEditMemFeePaid(e.target.checked)}
                      className="rounded border-slate-300 text-amber-500"
                    />
                    <span>Onboarding Fee Paid (UGX 100,000)</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Mode of Payment *</label>
                    <select
                      required
                      value={editMemPaymentMethod}
                      onChange={(e) => setEditMemPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="MTN Mobile Money">MTN Mobile Money</option>
                      <option value="Airtel Money">Airtel Money</option>
                      <option value="Bank Deposit / Transfer">Bank Deposit / Transfer</option>
                      <option value="Cash at Treasury Desk">Cash at Treasury Desk</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Transaction / Slip Reference *</label>
                    <input
                      required
                      value={editMemPaymentReference}
                      onChange={(e) => setEditMemPaymentReference(e.target.value)}
                      placeholder="e.g. MOMO-9928412 or Bank Slip #"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Payment Date *</label>
                    <input
                      required
                      type="date"
                      value={editMemPaymentDate}
                      onChange={(e) => setEditMemPaymentDate(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Depositor / Paying Account Name *</label>
                    <input
                      required
                      value={editMemDepositingAccountName}
                      onChange={(e) => setEditMemDepositingAccountName(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold mb-1">
                      Attach Proof of Payment (POP) * {editMemPopAttachment ? `— ${editMemPopAttachment.name}` : ''}
                    </label>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const att = await readFileAsAttachment(file, 'Onboarding Fee POP');
                        setEditMemPopAttachment(att);
                      }}
                      className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold mb-1">Purpose for Joining</label>
                <textarea rows={2} value={editMemPurpose} onChange={(e) => setEditMemPurpose(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div className="sm:col-span-2 flex justify-end space-x-2 pt-2">
                <button type="button" onClick={() => setEditingMembershipApp(null)} className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" disabled={savingMemEdit} className="px-4 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-60">
                  {savingMemEdit ? 'Saving...' : 'Save & Resubmit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Originator Edit & Resubmit: Loan Application Modal */}
      {editingLoanApp && onEditLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Edit &amp; Resubmit Loan Application ({editingLoanApp.id})
                </h3>
                <p className="text-xs text-slate-500">Originator editing restarts approval from Guarantor sign-off.</p>
              </div>
              <button type="button" onClick={() => setEditingLoanApp(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {editLoanError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold px-3 py-2 rounded-xl">{editLoanError}</div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditLoanError(null);
                setSavingLoanEdit(true);
                try {
                  const ok = await onEditLoan(editingLoanApp.id, {
                    amountRequested: editLoanAmount,
                    repaymentPeriodMonths: editLoanMonths,
                    purpose: editLoanPurpose,
                    guarantorId: editLoanGuarantorId || editingLoanApp.guarantorId,
                  });
                  if (ok !== false) {
                    setEditingLoanApp(null);
                    setReviewLoanId(null);
                  }
                } finally {
                  setSavingLoanEdit(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Amount Requested (UGX) *</label>
                  <FormattedNumberInput min={1000} required value={editLoanAmount} onValueChange={(num) => setEditLoanAmount(num)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Period (Months) *</label>
                  <FormattedNumberInput min={1} max={36} required value={editLoanMonths} onValueChange={(num) => setEditLoanMonths(Math.max(1, Math.min(36, num || 1)))} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Guarantor Member</label>
                <select value={editLoanGuarantorId} onChange={(e) => setEditLoanGuarantorId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                  <option value="">Keep Existing Guarantor ({editingLoanApp.guarantorName || 'Assigned'})</option>
                  {members
                    .filter((m) => m.status === 'Active' && (m.id !== editingLoanApp.borrowerId || m.id === 'SYSADMIN'))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id} · {m.id === 'SYSADMIN' ? 'System Admin — Test Guarantor' : 'Member'})
                      </option>
                    ))}
                  {!members.some((m) => m.id === 'SYSADMIN') && (
                    <option value="SYSADMIN">System Administrator (SYSADMIN · Test Guarantor)</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Loan Purpose *</label>
                <textarea required rows={3} value={editLoanPurpose} onChange={(e) => setEditLoanPurpose(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button type="button" onClick={() => setEditingLoanApp(null)} className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" disabled={savingLoanEdit} className="px-4 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-60">
                  {savingLoanEdit ? 'Saving...' : 'Save & Resubmit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Originator Edit & Resubmit: Welfare Claim Modal */}
      {editingWelfareClaim && onUpdateWelfareClaim && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Edit &amp; Resubmit Welfare Claim ({editingWelfareClaim.id})
                </h3>
                <p className="text-xs text-slate-500">Originator editing restarts approval from Coordinator review.</p>
              </div>
              <button type="button" onClick={() => setEditingWelfareClaim(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingWelEdit(true);
                try {
                  const ok = await onUpdateWelfareClaim({
                    ...editingWelfareClaim,
                    eventType: editWelEventType,
                    occurrenceDate: editWelDate,
                    amountRequested: editWelAmount,
                    amountApproved: editWelAmount,
                    preferredMode: editWelMode,
                    proofDetails: editWelDetails,
                    proofAttachment: editWelAttachment,
                    proofAttachmentUrl: editWelAttachment?.name || editingWelfareClaim.proofAttachmentUrl,
                  });
                  if (ok !== false) {
                    setEditingWelfareClaim(null);
                    setReviewWelfareId(null);
                  }
                } finally {
                  setSavingWelEdit(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Event Type</label>
                  <select value={editWelEventType} onChange={(e) => setEditWelEventType(e.target.value as WelfareClaim['eventType'])} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                    <option value="Sickness">Sickness</option>
                    <option value="Death of Spouse">Death of Spouse</option>
                    <option value="Death of Child">Death of Child</option>
                    <option value="Death of Parent">Death of Parent</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Occurrence Date</label>
                  <input type="date" required value={editWelDate} onChange={(e) => setEditWelDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Claim Amount Requested (UGX)</label>
                <FormattedNumberInput required value={editWelAmount} onValueChange={(num) => setEditWelAmount(num)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Preferred Payout Mode</label>
                <select value={editWelMode} onChange={(e) => setEditWelMode(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Supporting Proof Details *</label>
                <textarea required rows={2} value={editWelDetails} onChange={(e) => setEditWelDetails(e.target.value)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Replace Document (Optional)</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const att = await readFileAsAttachment(f, 'Welfare Supporting Proof').catch(() => ({
                      name: f.name,
                      mimeType: f.type || 'application/pdf',
                      category: 'Welfare Supporting Proof',
                    }));
                    setEditWelAttachment(att);
                  }}
                  className="w-full text-[11px]"
                />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button type="button" onClick={() => setEditingWelfareClaim(null)} className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" disabled={savingWelEdit} className="px-4 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-60">
                  {savingWelEdit ? 'Saving...' : 'Save & Resubmit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CR80 ID Card Printable Modal / View with High-Contrast QR Code */}
      {selectedCardApp && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-300 space-y-6">
            <div className="flex justify-between items-center print:hidden">
              <h3 className="font-bold text-sm text-slate-900 flex items-center space-x-1.5">
                <QrCode className="w-4 h-4 text-amber-600" />
                <span>CR80 Digital ID Card &amp; Scannable QR</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedCardApp(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                ✕ Close
              </button>
            </div>

            <div className="w-full aspect-[1.586/1] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white rounded-xl p-5 shadow-2xl border-2 border-amber-500/50 flex flex-col justify-between relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="flex justify-between items-start z-10">
                <div className="flex items-center space-x-2">
                  <img
                    src="/icon.svg"
                    alt="Golden Ray Capital Hub SACCO Logo"
                    className="w-8 h-8 rounded-lg border border-amber-400/50 bg-slate-900 object-contain"
                  />
                  <div>
                    <h5 className="text-xs font-black tracking-wider text-amber-200">GOLDEN RAY CAPITAL HUB SACCO</h5>
                    <p className="text-[9px] text-amber-400/90 font-serif italic">Unity, Savings &amp; Success</p>
                  </div>
                </div>
                <span className="text-[9px] font-bold bg-amber-500 text-slate-950 px-2 py-0.5 rounded">
                  {selectedCardApp.shareTier} MEMBER
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 z-10 my-auto">
                <div className="flex items-center space-x-3 min-w-0">
                  {(() => {
                    const photo = selectedCardApp.attachments?.find(
                      (a) => a.category === 'Passport Photo' && a.dataUrl?.startsWith('data:image/')
                    );
                    return photo?.dataUrl ? (
                      <img
                        src={photo.dataUrl}
                        alt={selectedCardApp.fullName}
                        className="w-14 h-16 rounded border border-amber-500/40 object-cover flex-shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-16 bg-slate-700 rounded border border-amber-500/40 flex items-center justify-center text-slate-400 text-[9px] font-bold flex-shrink-0">
                        PHOTO
                      </div>
                    );
                  })()}
                  <div className="space-y-0.5 min-w-0">
                    <h4 className="text-sm font-extrabold text-white leading-tight truncate">{selectedCardApp.fullName}</h4>
                    <p className="text-[10px] text-slate-300 font-mono">ID: {selectedCardApp.assignedMemberId}</p>
                    <p className="text-[10px] text-slate-400 font-mono">Adm No: {selectedCardApp.admissionNo}</p>
                  </div>
                </div>

                {cardQrUrl && (
                  <div className="bg-white p-1.5 rounded-lg border border-amber-500/50 shadow flex-shrink-0 flex flex-col items-center">
                    <img
                      src={cardQrUrl}
                      alt={`QR Code for ${selectedCardApp.assignedMemberId || selectedCardApp.id}`}
                      className="w-14 h-14 object-contain"
                    />
                    <span className="text-[7px] font-mono font-bold text-slate-900 mt-0.5 leading-none">
                      SCAN ID
                    </span>
                  </div>
                )}
              </div>

              {(() => {
                const issuedMember = members.find((m) => m.id === selectedCardApp.assignedMemberId);
                const sigText = issuedMember?.digitalSignature || selectedCardApp.fullName;
                const sigHash =
                  issuedMember?.digitalSignatureHash ||
                  `SIG-${(selectedCardApp.assignedMemberId || 'GRCHNEW').replace(/[^A-Z0-9]/gi, '')}`;
                return (
                  <div className="flex justify-between items-center z-10 py-1">
                    <div>
                      <p className="text-[11px] font-serif italic text-amber-200 leading-none">{sigText}</p>
                      <p className="text-[8px] font-mono text-emerald-400 mt-0.5">SIG: {sigHash}</p>
                    </div>
                    <span className="text-[8px] font-bold uppercase tracking-wider text-emerald-400 border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                      Verified Sig
                    </span>
                  </div>
                );
              })()}

              <div className="flex justify-between items-end text-[8.5px] text-slate-400 z-10 pt-1.5 border-t border-slate-700/60 font-mono">
                <span>Najjera, Kampala · +256 700 123456</span>
                <span>goldenray.capitalhub@gmail.com</span>
              </div>
            </div>

            <div className="flex justify-end space-x-2 print:hidden">
              <button
                type="button"
                onClick={() => {
                  const photo = selectedCardApp.attachments?.find((a) => a.category === 'Passport Photo');
                  const issuedMember = members.find((m) => m.id === selectedCardApp.assignedMemberId);
                  void downloadCr80IdCardPdf({
                    name: selectedCardApp.fullName,
                    memberId: selectedCardApp.assignedMemberId || 'GRCH-NEW',
                    admissionNo: selectedCardApp.admissionNo || 'M0000',
                    tier: selectedCardApp.shareTier,
                    role: 'Member',
                    joinedDate: selectedCardApp.applicationDate,
                    photoDataUrl: photo?.dataUrl,
                    digitalSignature: issuedMember?.digitalSignature || selectedCardApp.fullName,
                    digitalSignatureHash: issuedMember?.digitalSignatureHash,
                  });
                }}
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow"
              >
                <Download className="w-4 h-4" />
                <span>Download CR80 PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow"
              >
                <Printer className="w-4 h-4" />
                <span>Print CR80 Card</span>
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

      {/* Welfare Claim Dossier Preview Modal */}
      <WelfareClaimPreviewModal
        claim={previewWelfareDossier}
        isOpen={Boolean(previewWelfareDossier)}
        onClose={() => setPreviewWelfareDossier(null)}
        members={members}
      />

      {/* Dedicated Print-Friendly Application Status & Receipt Preview Modal */}
      <OfficialPrintPreviewModal
        document={printableStatusDoc}
        members={members}
        onClose={() => setPrintableStatusDoc(null)}
      />
    </div>
  );
};
