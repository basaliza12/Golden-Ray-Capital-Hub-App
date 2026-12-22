import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Printer,
  Receipt,
  ShieldCheck,
  Stamp,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ApplicationStatusSummary,
  Contribution,
  Loan,
  Member,
  MembershipApplication,
  SHARE_TIERS,
  getShareTierAmount,
  VoucherSourceCategory,
  WelfareClaim,
} from '../types';
import { SACCO_CONTACT_INFO } from '../data/mockData';
import {
  downloadApplicationReceiptPdf,
  downloadApplicationStatusPdf,
  downloadLoanCertificatePdf,
  downloadMembershipCertificatePdf,
  downloadPaymentVoucherPdf,
  resolveVoucherSourceCategory,
  ugxAmountToWords,
} from '../utils/pdfExport';
import { getLoanTotals } from '../utils/loanSchedule';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';
import {
  CertificateWatermarkOverlay,
  CommitteeSignatureBadge,
  DEFAULT_DIGITAL_SEAL_CONFIG,
  DigitalSealConfig,
  DigitalSealStampGenerator,
  OfficialDigitalSeal,
  resolveCommitteeSignatory,
} from './CommitteeSignatureBadge';

export type OfficialPrintableDocument =
  | {
      type: 'payment_voucher';
      voucher: Contribution;
      voucherCategory?: VoucherSourceCategory;
    }
  | {
      type: 'receipt';
      receipt: Contribution;
      voucherCategory?: VoucherSourceCategory;
      receiptLabel?: string;
    }
  | {
      type: 'membership_certificate';
      member: Member;
      variant?: 'membership' | 'share_capital';
    }
  | {
      type: 'loan_certificate';
      loan: Loan;
      borrower?: Member;
    }
  | {
      type: 'application_status';
      summary: ApplicationStatusSummary;
      membershipApp?: MembershipApplication | null;
      loan?: Loan | null;
      welfareClaim?: WelfareClaim | null;
    }
  | {
      type: 'application_receipt';
      summary?: ApplicationStatusSummary;
      membershipApp?: MembershipApplication | null;
      loan?: Loan | null;
      welfareClaim?: WelfareClaim | null;
      receiptRef?: string;
    };

interface OfficialPrintPreviewModalProps {
  document: OfficialPrintableDocument | null;
  members: Member[];
  treasurerName?: string;
  onClose: () => void;
}

export const OfficialPrintPreviewModal: React.FC<OfficialPrintPreviewModalProps> = ({
  document: docSpec,
  members,
  treasurerName,
  onClose,
}) => {
  const [activeDocMode, setActiveDocMode] = useState<
    | 'payment_voucher'
    | 'receipt'
    | 'membership_certificate'
    | 'loan_certificate'
    | 'application_status'
    | 'application_receipt'
  >(docSpec?.type || 'payment_voucher');
  const [certVariant, setCertVariant] = useState<'membership' | 'share_capital'>(
    docSpec?.type === 'membership_certificate' ? docSpec.variant || 'membership' : 'membership'
  );
  const [copyEdition, setCopyEdition] = useState<'Original Copy' | 'Duplicate File Copy'>('Original Copy');
  const [zoomPct, setZoomPct] = useState<85 | 100 | 115>(100);
  const [showPrintConfirm, setShowPrintConfirm] = useState(false);
  const [showSealGenerator, setShowSealGenerator] = useState(false);
  const [sealConfig, setSealConfig] = useState<DigitalSealConfig>(DEFAULT_DIGITAL_SEAL_CONFIG);

  useEffect(() => {
    if (!docSpec) return;
    setActiveDocMode(docSpec.type);
    if (docSpec.type === 'membership_certificate') {
      const nextVar = docSpec.variant || 'membership';
      setCertVariant(nextVar);
      setSealConfig({
        ...DEFAULT_DIGITAL_SEAL_CONFIG,
        stampOverlayText:
          nextVar === 'share_capital' ? 'SHARE CAPITAL VERIFIED' : 'ADMITTED & REGISTERED',
        issuedDate: new Date().toISOString().split('T')[0],
      });
    } else if (docSpec.type === 'loan_certificate') {
      setSealConfig({
        ...DEFAULT_DIGITAL_SEAL_CONFIG,
        sealStyle: 'emerald_notary',
        stampOverlayText:
          docSpec.loan.workflowStage === 'Completed'
            ? 'LOAN SETTLED & CLEARED'
            : 'BOARD APPROVED LOAN',
        issuedDate:
          docSpec.loan.disbursementDate ||
          docSpec.loan.decisionDate ||
          docSpec.loan.applicationDate,
      });
    }
    setShowSealGenerator(false);
    setShowPrintConfirm(false);
  }, [docSpec]);

  useEffect(() => {
    if (!docSpec) return;
    window.document.body.classList.add('official-print-modal-open');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showPrintConfirm) {
          setShowPrintConfirm(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.document.body.classList.remove('official-print-modal-open');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [docSpec, onClose, showPrintConfirm]);

  if (!docSpec) return null;

  const resolvedTreasurer =
    treasurerName ||
    members.find((m) => m.role === 'Treasurer')?.name ||
    'SACCO Treasurer';
  const chairName =
    members.find((m) => m.role === 'Chairperson')?.name || 'Executive Chairperson';
  const secretaryName =
    members.find((m) => m.role === 'Secretary')?.name || 'General Secretary';

  const formatUGX = (amount: number) => `UGX ${Math.round(amount).toLocaleString()}`;

  const isFinancialDoc = docSpec.type === 'payment_voucher' || docSpec.type === 'receipt';
  const isApplicationDoc =
    docSpec.type === 'application_status' || docSpec.type === 'application_receipt';
  const txRecord: Contribution | null =
    docSpec.type === 'payment_voucher'
      ? docSpec.voucher
      : docSpec.type === 'receipt'
        ? docSpec.receipt
        : null;
  const txCategory: VoucherSourceCategory | undefined = txRecord
    ? (docSpec.type === 'payment_voucher' || docSpec.type === 'receipt' ? docSpec.voucherCategory : undefined) ||
      resolveVoucherSourceCategory(txRecord)
    : undefined;
  const txTotal = txRecord
    ? txRecord.amountPaid ?? (txRecord.shareAmount + txRecord.insuranceAmount + txRecord.penaltyAmount)
    : 0;
  const matchedTxMember = txRecord ? members.find((m) => m.id === txRecord.memberId) : undefined;

  const certMember: Member | null =
    docSpec.type === 'membership_certificate' ? docSpec.member : null;
  const certLoan: Loan | null =
    docSpec.type === 'loan_certificate' ? docSpec.loan : null;
  const certLoanBorrower: Member | undefined =
    docSpec.type === 'loan_certificate'
      ? docSpec.borrower ||
        members.find(
          (m) =>
            (docSpec.loan.borrowerId && m.id === docSpec.loan.borrowerId) ||
            m.name.trim().toLowerCase() === docSpec.loan.borrowerName.trim().toLowerCase()
        )
      : undefined;

  const appMembershipRecord =
    docSpec.type === 'application_status' || docSpec.type === 'application_receipt'
      ? docSpec.membershipApp || null
      : null;
  const appLoanRecord =
    docSpec.type === 'application_status' || docSpec.type === 'application_receipt'
      ? docSpec.loan || null
      : null;
  const appWelfareRecord =
    docSpec.type === 'application_status' || docSpec.type === 'application_receipt'
      ? docSpec.welfareClaim || null
      : null;

  const appSummary: ApplicationStatusSummary | null = (() => {
    if (docSpec.type === 'application_status') return docSpec.summary;
    if (docSpec.type === 'application_receipt') {
      if (docSpec.summary) return docSpec.summary;
      if (docSpec.membershipApp) {
        const a = docSpec.membershipApp;
        const isAppr = Boolean(a.chairpersonApproved || a.workflowStage === 'Completed_Approved');
        return {
          id: a.id,
          applicationType: 'Membership',
          applicantName: a.fullName,
          submittedDate: a.applicationDate,
          workflowStage: a.workflowStage,
          stageLabel: a.workflowStage.replace(/_/g, ' '),
          step1Label: `Recommender (${a.recommenderName || 'Active Member'})`,
          step1Done: Boolean(a.recommenderApproved),
          step2Label: 'Treasurer Validation',
          step2Done: Boolean(a.treasurerValidated),
          step3Label: 'Chairperson & Admission',
          step3Done: isAppr,
          isApproved: isAppr,
          isRejected: a.workflowStage === 'Rejected' || a.workflowStage === 'Declined',
          isProbationOrWaived: a.workflowStage === 'On_Probation' || a.workflowStage === 'Waived',
          assignedMemberId: a.assignedMemberId,
          admissionNo: a.admissionNo,
          shareTier: a.shareTier,
          registrationFeePaid: a.registrationFeePaid,
          registrationFeeAmount: a.registrationFeeAmount ?? 100000,
          paymentMethod: a.paymentMethod,
          paymentReference: a.paymentReference,
          paymentDate: a.paymentDate,
          depositingAccountName: a.depositingAccountName,
          hasOnboardingFeePop: Boolean(
            a.proofOfPaymentAttachment ||
              a.proofOfPaymentsConfirmed ||
              a.attachments?.some((att) => {
                const haystack = `${att.category || ''} ${att.name || ''}`;
                const isWeeklyOnly =
                  /first\s*weekly|weekly\s*contribution/i.test(haystack) &&
                  !/onboarding|registration/i.test(haystack);
                if (isWeeklyOnly) return false;
                return /pop|proof\s*of\s*payment|onboarding\s*fee|registration\s*fee|payment\s*receipt|deposit\s*slip/i.test(
                  haystack
                );
              })
          ),
          hasFirstWeeklyContributionPop: Boolean(
            a.firstWeeklyContributionPopAttachment ||
              a.attachments?.some((att) =>
                /first\s*weekly|weekly\s*contribution|contribution\s*pop/i.test(
                  `${att.category || ''} ${att.name || ''}`
                )
              )
          ),
          recommenderName: a.recommenderName,
          receiptIssued: Boolean(a.receiptIssued || (a.recommenderApproved && a.treasurerValidated)),
          receiptNumber: docSpec.receiptRef || a.receiptNumber || (a.treasurerValidated ? `RCPT-REG-${a.id}` : undefined),
          receiptIssuedAt: a.receiptIssuedAt,
          receiptIssuedBy: a.receiptIssuedBy || a.treasurerValidatedBy,
          receiptDispatchedToApplicant: a.receiptDispatchedToApplicant,
          receiptDispatchedToRecommender: a.receiptDispatchedToRecommender,
          receiptDispatchSummary: a.receiptDispatchSummary,
        };
      }
      if (docSpec.loan) {
        const l = docSpec.loan;
        const isAppr = Boolean(
          l.chairpersonApproved || l.workflowStage === 'Processing_Form_Issued' || l.workflowStage === 'Completed'
        );
        return {
          id: l.id,
          applicationType: 'Loan',
          applicantName: l.borrowerName,
          submittedDate: l.applicationDate,
          workflowStage: l.workflowStage,
          stageLabel: l.workflowStage.replace(/_/g, ' '),
          step1Label: `Guarantor (${l.guarantorName || 'Active Member'})`,
          step1Done: Boolean(l.guarantorApproved),
          step2Label: 'Treasurer Validation',
          step2Done: Boolean(l.treasurerValidated),
          step3Label: 'Chairperson Approval',
          step3Done: isAppr,
          isApproved: isAppr,
          isRejected: l.workflowStage === 'Rejected' || l.workflowStage === 'Declined',
          isProbationOrWaived: l.workflowStage === 'Waived',
          amountRequested: l.amountRequested,
          repaymentPeriodMonths: l.repaymentPeriodMonths,
          purpose: l.purpose,
          interestRateMonthly: l.interestRateMonthly,
          totalRepaid: l.totalRepaid,
          receiptNumber: docSpec.receiptRef || `RCPT-${l.id}`,
        };
      }
      if (docSpec.welfareClaim) {
        const w = docSpec.welfareClaim;
        const isAppr = Boolean(w.chairpersonApproved || w.workflowStage === 'Approved_Paid');
        return {
          id: w.id,
          applicationType: 'Welfare',
          applicantName: `${w.memberName} (${w.eventType})`,
          submittedDate: w.submissionDate,
          workflowStage: w.workflowStage,
          stageLabel: w.workflowStage.replace(/_/g, ' '),
          step1Label: 'Coordinator Review',
          step1Done: Boolean(w.coordinatorReviewed),
          step2Label: 'Treasurer Validation',
          step2Done: Boolean(w.treasurerValidated),
          step3Label: 'Chairperson Approval & Payout',
          step3Done: isAppr,
          isApproved: isAppr,
          isRejected: w.workflowStage === 'Declined',
          isProbationOrWaived: w.workflowStage === 'Waived',
          amountRequested: w.amountRequested ?? w.amountApproved,
          amountApproved: w.amountApproved,
          eventType: w.eventType,
          occurrenceDate: w.occurrenceDate,
          preferredMode: w.preferredMode,
          receiptNumber: docSpec.receiptRef || `RCPT-${w.id}`,
        };
      }
    }
    return null;
  })();

  const isMembershipReceiptIssued =
    !appSummary ||
    appSummary.applicationType !== 'Membership' ||
    Boolean(
      (appSummary.receiptIssued || (appMembershipRecord?.receiptIssued ?? false)) &&
        appSummary.step1Done &&
        appSummary.step2Done &&
        (appSummary.hasOnboardingFeePop ?? true) &&
        (appSummary.hasFirstWeeklyContributionPop ?? true) &&
        (appSummary.registrationFeePaid ?? true) &&
        !appSummary.isRejected &&
        !appSummary.isVoided
    );

  const appReceiptNo =
    (docSpec.type === 'application_receipt' ? docSpec.receiptRef : undefined) ||
    appSummary?.receiptNumber ||
    (appSummary?.applicationType === 'Membership'
      ? isMembershipReceiptIssued
        ? `RCPT-REG-${appSummary.id}`
        : `PENDING-${appSummary.id}`
      : appSummary
        ? `RCPT-${appSummary.id}`
        : 'RCPT-APP');

  const docRefLabel = txRecord
    ? txRecord.receiptNumber
    : certMember
      ? `GRCH-CERT-${certMember.id}`
      : certLoan
        ? `GRCH-LNCERT-${certLoan.id}`
        : appSummary
          ? activeDocMode === 'application_receipt'
            ? appReceiptNo
            : appSummary.id
          : 'GRCH-DOC';

  const headerTitle =
    activeDocMode === 'membership_certificate'
      ? 'Official Membership Certificate Preview'
      : activeDocMode === 'loan_certificate'
        ? 'Official Approved Loan Certificate Preview'
        : activeDocMode === 'application_status'
          ? 'Official Application Status Report Preview'
          : activeDocMode === 'application_receipt'
            ? 'Official Application Receipt Preview'
            : activeDocMode === 'receipt'
              ? (docSpec.type === 'receipt' && docSpec.receiptLabel) || 'Official Payment Receipt Preview'
              : 'Official Payment Voucher Preview';

  const handleDownloadPdf = () => {
    if (txRecord) {
      downloadPaymentVoucherPdf(txRecord, {
        members,
        treasurerName: resolvedTreasurer,
      });
    } else if (certMember) {
      downloadMembershipCertificatePdf(certMember, {
        members,
        variant: certVariant,
        sealConfig,
      });
    } else if (certLoan) {
      downloadLoanCertificatePdf(certLoan, {
        members,
        borrower: certLoanBorrower,
        sealConfig,
      });
    } else if (appSummary) {
      if (activeDocMode === 'application_receipt') {
        downloadApplicationReceiptPdf(appSummary, {
          membershipApp: appMembershipRecord,
          loan: appLoanRecord,
          welfareClaim: appWelfareRecord,
          members,
        });
      } else {
        downloadApplicationStatusPdf(appSummary, {
          membershipApp: appMembershipRecord,
          loan: appLoanRecord,
          welfareClaim: appWelfareRecord,
          members,
        });
      }
    }
  };

  const renderAllocationRows = (record: Contribution, category: VoucherSourceCategory) => {
    const total = record.amountPaid ?? (record.shareAmount + record.insuranceAmount + record.penaltyAmount);
    if (category === 'Loan Repayment') {
      return [
        {
          label: `Loan Principal & Interest Repayment (${record.loanId || 'Approved Loan'})`,
          ref: record.loanId || record.receiptNumber,
          amount: total,
        },
      ];
    }
    if (category === 'Registration Fee') {
      return [
        {
          label: record.paymentDescription || 'Membership Registration & Onboarding Fee',
          ref: record.receiptNumber,
          amount: total,
        },
      ];
    }
    if (category === 'Annual Retainer Fee') {
      return [
        {
          label: `Annual SACCO Retainer Fee${record.retainerYear ? ` (FY ${record.retainerYear})` : ''}`,
          ref: record.retainerYear ? `FY ${record.retainerYear}` : record.receiptNumber,
          amount: total,
        },
      ];
    }
    if (
      category === 'Loan Processing Fee' ||
      category === 'Meeting & Late Fine' ||
      category === 'Other Payment'
    ) {
      return [
        {
          label: record.paymentDescription || category,
          ref: record.receiptNumber,
          amount: total,
        },
      ];
    }

    const rows: { label: string; ref: string; amount: number }[] = [];
    if (record.shareAmount > 0 || category === 'Share Contribution' || category === 'Share & Insurance') {
      rows.push({
        label: 'Share Capital Contribution',
        ref: record.expectedPayDate || record.date,
        amount: record.shareAmount,
      });
    }
    if (record.insuranceAmount > 0 || category === 'Insurance Fund' || category === 'Share & Insurance') {
      rows.push({
        label: 'Mandatory Insurance & Welfare Fund (Article 14.2)',
        ref: record.expectedPayDate || record.date,
        amount: record.insuranceAmount,
      });
    }
    if (record.penaltyAmount > 0) {
      rows.push({
        label: 'Late Compliance Penalty (10%)',
        ref: record.date,
        amount: record.penaltyAmount,
      });
    }
    if (rows.length === 0) {
      rows.push({
        label: record.paymentDescription || category,
        ref: record.receiptNumber,
        amount: total,
      });
    }
    return rows;
  };

  const scaleClass =
    zoomPct === 85
      ? 'scale-[0.88] origin-top'
      : zoomPct === 115
        ? 'scale-[1.06] origin-top'
        : 'scale-100 origin-top';

  const modalNode = (
    <div
      className="official-print-portal fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      {/* Top Preview Action Toolbar (hidden when printing) */}
      <div className="print:hidden bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            {activeDocMode === 'membership_certificate' || activeDocMode === 'loan_certificate' ? (
              <Award className="w-5 h-5" />
            ) : activeDocMode === 'application_status' ? (
              <ClipboardCheck className="w-5 h-5" />
            ) : activeDocMode === 'receipt' || activeDocMode === 'application_receipt' ? (
              <Receipt className="w-5 h-5" />
            ) : (
              <FileText className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {headerTitle}
            </h2>
            <p className="text-xs text-slate-400 font-mono tabular-nums truncate">
              {docRefLabel} · {copyEdition} · A4 Portrait Print Layout
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Switch Voucher vs Receipt for financial records */}
          {isFinancialDoc && (
            <div className="flex items-center p-1 bg-slate-800 rounded-lg border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveDocMode('payment_voucher')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  activeDocMode === 'payment_voucher'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Payment Voucher
              </button>
              <button
                type="button"
                onClick={() => setActiveDocMode('receipt')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  activeDocMode === 'receipt'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Official Receipt
              </button>
            </div>
          )}

          {/* Switch Status Details vs Application Receipt (only show Official Receipt once eligible & validated) */}
          {isApplicationDoc && appSummary && isMembershipReceiptIssued && (
            <div className="flex items-center p-1 bg-slate-800 rounded-lg border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveDocMode('application_status')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  activeDocMode === 'application_status'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Status Details
              </button>
              <button
                type="button"
                onClick={() => setActiveDocMode('application_receipt')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  activeDocMode === 'application_receipt'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Official Receipt
              </button>
            </div>
          )}

          {/* Switch Certificate Variant for membership certificates */}
          {certMember && (
            <div className="flex items-center p-1 bg-slate-800 rounded-lg border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setCertVariant('membership');
                  setSealConfig((prev) => ({
                    ...prev,
                    stampOverlayText: 'ADMITTED & REGISTERED',
                  }));
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  certVariant === 'membership'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Membership Certificate
              </button>
              <button
                type="button"
                onClick={() => {
                  setCertVariant('share_capital');
                  setSealConfig((prev) => ({
                    ...prev,
                    stampOverlayText: 'SHARE CAPITAL VERIFIED',
                  }));
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  certVariant === 'share_capital'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Share Capital Standing
              </button>
            </div>
          )}

          {/* Toggle Interactive Digital Seal & Watermark Generator on Certificates */}
          {(activeDocMode === 'membership_certificate' || activeDocMode === 'loan_certificate') && (
            <button
              type="button"
              onClick={() => setShowSealGenerator((prev) => !prev)}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition whitespace-nowrap shrink-0 border ${
                showSealGenerator
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
              }`}
              title="Customize Official Digital Seal & Watermark Stamp"
            >
              <Stamp className="w-3.5 h-3.5" />
              <span>Seal &amp; Watermark</span>
            </button>
          )}

          {/* Copy Edition Selector */}
          <div className="hidden md:flex items-center p-1 bg-slate-800 rounded-lg border border-slate-700">
            {(['Original Copy', 'Duplicate File Copy'] as const).map((edition) => (
              <button
                key={edition}
                type="button"
                onClick={() => setCopyEdition(edition)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap shrink-0 ${
                  copyEdition === edition
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {edition === 'Original Copy' ? 'Original' : 'File Copy'}
              </button>
            ))}
          </div>

          {/* Zoom Controls */}
          <div className="hidden sm:flex items-center bg-slate-800 border border-slate-700 rounded-lg p-1 gap-1">
            <button
              type="button"
              onClick={() => setZoomPct((z) => (z === 115 ? 100 : 85))}
              disabled={zoomPct === 85}
              className="p-1.5 rounded text-slate-300 hover:text-white disabled:opacity-40"
              title="Zoom out preview"
              aria-label="Zoom out preview"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-200 px-1.5">
              {zoomPct}%
            </span>
            <button
              type="button"
              onClick={() => setZoomPct((z) => (z === 85 ? 100 : 115))}
              disabled={zoomPct === 115}
              className="p-1.5 rounded text-slate-300 hover:text-white disabled:opacity-40"
              title="Zoom in preview"
              aria-label="Zoom in preview"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-lg text-xs flex items-center space-x-1.5 transition whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPrintConfirm(true)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-lg text-xs flex items-center space-x-1.5 transition whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-2 rounded-lg text-xs flex items-center space-x-1 transition whitespace-nowrap shrink-0"
            aria-label="Close print preview"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </div>

      {/* Collapsible Digital Seal & Watermark Stamp Generator */}
      {showSealGenerator &&
        (activeDocMode === 'membership_certificate' || activeDocMode === 'loan_certificate') && (
          <DigitalSealStampGenerator
            config={sealConfig}
            onChange={setSealConfig}
            serialSeed={
              certMember
                ? `CERT-${certMember.id}-${certMember.admissionNo || certMember.id}`
                : `LNCERT-${certLoan?.id || 'LOAN'}`
            }
            issuedDate={
              certLoan
                ? certLoan.disbursementDate || certLoan.decisionDate || certLoan.applicationDate
                : new Date().toISOString().split('T')[0]
            }
            defaultStampText={
              certLoan
                ? certLoan.workflowStage === 'Completed'
                  ? 'LOAN SETTLED & CLEARED'
                  : 'BOARD APPROVED LOAN'
                : certVariant === 'share_capital'
                  ? 'SHARE CAPITAL VERIFIED'
                  : 'ADMITTED & REGISTERED'
            }
            onClose={() => setShowSealGenerator(false)}
          />
        )}

      {/* Scrollable A4 Sheet Preview Workspace */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 print:p-0 print:overflow-visible">
        <div
          className={`official-print-sheet max-w-[794px] mx-auto bg-white text-slate-900 shadow-2xl border border-slate-300 p-6 sm:p-10 transition-transform duration-150 ${scaleClass}`}
        >
          {/* MODE 1: OFFICIAL PAYMENT VOUCHER */}
          {txRecord && txCategory && activeDocMode === 'payment_voucher' && (
            <div className="space-y-6">
              <SaccoPrintLetterhead
                documentTitle="Official Payment Voucher"
                documentSubtitle={`${txRecord.receiptNumber} · ${txCategory} · ${copyEdition}`}
              />

              {/* Metadata Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-b border-slate-200 pb-3">
                <div className="font-mono tabular-nums">
                  Voucher No: <strong className="text-slate-900">{txRecord.receiptNumber}</strong> · Date:{' '}
                  <strong className="text-slate-900">
                    {txRecord.paymentTime ? `${txRecord.date} at ${txRecord.paymentTime}` : txRecord.date}
                  </strong>
                </div>
                <div className="font-semibold text-slate-800">
                  Status: {txRecord.status} · {copyEdition}
                </div>
              </div>

              {/* Section 1: Payer & Ledger Metadata */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
                  1. Payer &amp; Treasury Particulars
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs">
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Member Name</span>
                    <span className="font-bold text-slate-900">{txRecord.memberName}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Member ID</span>
                    <span className="font-mono font-semibold text-slate-900">{txRecord.memberId}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Depositing Account</span>
                    <span className="font-semibold text-slate-900">
                      {txRecord.depositingAccountName || txRecord.memberName}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Source Category</span>
                    <span className="font-semibold text-slate-900">{txCategory}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Payment Channel</span>
                    <span className="font-semibold text-slate-900">{txRecord.paymentMode}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Bank / Provider</span>
                    <span className="font-semibold text-slate-900">
                      {txRecord.bankName ||
                        (txRecord.paymentMode === 'Bank Transfer'
                          ? 'SACCO Designated Bank'
                          : txRecord.paymentMode)}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Phone Contact</span>
                    <span className="font-mono text-slate-900">
                      {txRecord.phoneNumber || matchedTxMember?.phone || 'On Record'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 py-1.5">
                    <span className="text-slate-500">Receiver / Officer</span>
                    <span className="font-semibold text-slate-900">
                      {txRecord.receiverName || resolvedTreasurer}
                    </span>
                  </div>
                  {txRecord.loanId && (
                    <div className="flex justify-between border-b border-slate-100 py-1.5">
                      <span className="text-slate-500">Loan Reference</span>
                      <span className="font-mono font-bold text-slate-900">{txRecord.loanId}</span>
                    </div>
                  )}
                  {txRecord.transactionId && (
                    <div className="flex justify-between border-b border-slate-100 py-1.5">
                      <span className="text-slate-500">Transaction Ref</span>
                      <span className="font-mono text-slate-900">{txRecord.transactionId}</span>
                    </div>
                  )}
                  {txRecord.expectedPayDate && (
                    <div className="flex justify-between border-b border-slate-100 py-1.5">
                      <span className="text-slate-500">Expected Weekly Pay Date</span>
                      <span className="font-mono text-slate-900">{txRecord.expectedPayDate}</span>
                    </div>
                  )}
                  {txRecord.proofTallied && (
                    <div className="sm:col-span-2 flex items-center space-x-1.5 py-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        Proof Tallied: Payment timestamp verified against attached receipt ({txRecord.proofPaymentDate || txRecord.date})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Ledger Breakdown Table */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
                  2. Voucher Allocation Breakdown
                </h3>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 font-bold uppercase">
                      <th className="py-2.5 px-3">Particulars / Fund Allocation</th>
                      <th className="py-2.5 px-3">Reference</th>
                      <th className="py-2.5 px-3 text-right">Amount (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {renderAllocationRows(txRecord, txCategory).map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{row.label}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{row.ref}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                          {formatUGX(row.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-900 text-white font-bold">
                      <td colSpan={2} className="py-3 px-3 uppercase tracking-wide">
                        Total Amount Paid
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-sm text-amber-300">
                        {formatUGX(txTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                <p className="text-[11px] text-slate-600 mt-2">
                  Amount in words: <strong className="text-slate-900">{ugxAmountToWords(txTotal)}</strong>
                </p>
              </div>

              {/* Section 3: Signatures & Verification Stamp */}
              <div className="pt-4 border-t border-slate-300 grid grid-cols-1 sm:grid-cols-3 gap-6 items-end text-xs">
                <div>
                  <div className="h-10 border-b border-slate-400" />
                  <p className="font-bold text-slate-900 mt-1.5">
                    {txRecord.receiverName || resolvedTreasurer}
                  </p>
                  <p className="text-[11px] text-slate-500">Received &amp; Verified By (Treasury)</p>
                </div>
                <div>
                  <div className="h-10 border-b border-slate-400" />
                  <p className="font-bold text-slate-900 mt-1.5">{txRecord.memberName}</p>
                  <p className="text-[11px] text-slate-500">Member / Depositing Payer</p>
                </div>
                <div className="border border-slate-900 p-2.5 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                    Golden Ray Capital Hub SACCO
                  </p>
                  <p className="text-[10px] font-bold text-amber-700 mt-0.5">
                    OFFICIAL TREASURY STAMP
                  </p>
                  <p className="text-[9px] font-mono text-slate-500 mt-1">
                    VOUCH-{txRecord.receiptNumber}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: OFFICIAL PAYMENT RECEIPT */}
          {txRecord && txCategory && activeDocMode === 'receipt' && (
            <div className="space-y-6">
              <SaccoPrintLetterhead
                documentTitle="Official SACCO Payment Receipt"
                documentSubtitle={`Receipt No: ${txRecord.receiptNumber} · ${copyEdition}`}
              />

              {/* Receipt Acknowledgment Banner */}
              <div className="border-y-2 border-slate-900 py-4 px-4 bg-slate-50 space-y-2">
                <div className="flex flex-wrap justify-between items-baseline gap-2">
                  <span className="text-xs uppercase font-bold tracking-wider text-slate-500">
                    Received With Thanks From
                  </span>
                  <span className="font-mono text-xs text-slate-600">
                    Date: <strong className="text-slate-900">{txRecord.date}</strong>
                    {txRecord.paymentTime ? ` at ${txRecord.paymentTime}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap justify-between items-baseline gap-4">
                  <p className="text-lg font-extrabold text-slate-900">
                    {txRecord.memberName}{' '}
                    <span className="text-xs font-mono font-normal text-slate-500">
                      ({txRecord.memberId})
                    </span>
                  </p>
                  <p className="text-xl font-black font-mono text-emerald-700 tabular-nums">
                    {formatUGX(txTotal)}
                  </p>
                </div>
                <p className="text-xs text-slate-700">
                  The Sum Of: <strong>{ugxAmountToWords(txTotal)}</strong>
                </p>
              </div>

              {/* Receipt Particulars Table */}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-900 text-slate-700 font-bold uppercase">
                    <th className="py-2 px-3">Payment Item</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3 text-right">Amount (UGX)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {renderAllocationRows(txRecord, txCategory).map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 text-slate-900 font-medium">{row.label}</td>
                      <td className="py-2.5 px-3 text-slate-600">{txCategory}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                        {formatUGX(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-900 font-extrabold text-sm">
                    <td colSpan={2} className="py-3 px-3 text-slate-900">
                      TOTAL RECEIPTED
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-700">
                      {formatUGX(txTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Payment Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs border-t border-slate-200 pt-4">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Payment Mode</span>
                  <span className="font-semibold text-slate-900">{txRecord.paymentMode}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Transaction ID / Ref</span>
                  <span className="font-mono text-slate-900">{txRecord.transactionId || txRecord.receiptNumber}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Depositing Account</span>
                  <span className="font-semibold text-slate-900">
                    {txRecord.depositingAccountName || txRecord.memberName}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Ledger Verification</span>
                  <span className="font-bold text-emerald-700">{txRecord.status}</span>
                </div>
              </div>

              {/* Footer Stamp & Signature */}
              <div className="pt-4 border-t border-slate-300 flex flex-wrap items-end justify-between gap-6 text-xs">
                <div>
                  <div className="w-52 h-10 border-b border-slate-400" />
                  <p className="font-bold text-slate-900 mt-1.5">
                    {txRecord.receiverName || resolvedTreasurer}
                  </p>
                  <p className="text-[11px] text-slate-500">Authorized SACCO Cashier / Treasurer</p>
                </div>
                <div className="border-2 border-emerald-700 px-4 py-2 text-center">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                    PAID · OFFICIAL RECEIPT
                  </p>
                  <p className="text-[10px] font-mono text-slate-700 mt-0.5">
                    RCP-{txRecord.receiptNumber} · {copyEdition}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* MODE 3: OFFICIAL SACCO MEMBERSHIP CERTIFICATE */}
          {certMember && activeDocMode === 'membership_certificate' && (
            <div className="border-4 border-slate-900 p-2">
              <div className="relative overflow-hidden border border-amber-600 p-6 sm:p-8 space-y-6">
                <CertificateWatermarkOverlay
                  config={sealConfig}
                  serialSeed={`CERT-${certMember.id}-${certMember.admissionNo || certMember.id}`}
                  secondaryCode={`GRCH-CERT-${certMember.id}`}
                />
                <div className="relative z-10 space-y-6">
                {/* Certificate Institutional Header */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b-2 border-slate-900 pb-5">
                  <div className="flex items-center space-x-3.5">
                    <div className="w-16 h-16 rounded-xl bg-slate-950 border-2 border-amber-500 p-1 flex items-center justify-center shrink-0">
                      <img
                        src="/icon.svg"
                        alt="Golden Ray Capital Hub SACCO Crest"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div>
                      <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                        {SACCO_CONTACT_INFO.name} SACCO
                      </h1>
                      <p className="text-xs font-serif italic font-bold text-amber-700">
                        Motto: &ldquo;{SACCO_CONTACT_INFO.motto}&rdquo; · Tier 4 Cooperative Society
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {SACCO_CONTACT_INFO.location} · {SACCO_CONTACT_INFO.phone}
                      </p>
                    </div>
                  </div>
                  <div className="text-center sm:text-right font-mono text-xs">
                    <p className="font-bold text-slate-900">GRCH-CERT-{certMember.id}</p>
                    <p className="text-slate-500">
                      Adm No: {certMember.admissionNo || certMember.id}
                    </p>
                    <p className="text-slate-500">{copyEdition}</p>
                  </div>
                </div>

                {/* Certificate Title & Recipient Proclamation */}
                <div className="text-center space-y-4 py-2">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
                    {certVariant === 'share_capital'
                      ? 'Official Equity & Standing Instrument'
                      : 'Official Charter of Cooperative Admission'}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 uppercase">
                    {certVariant === 'share_capital'
                      ? 'Certificate of Share Capital & Good Standing'
                      : 'Certificate of Membership'}
                  </h2>
                  <p className="text-sm text-slate-600">
                    This official certificate verifies and proclaims that
                  </p>
                  <p className="text-2xl sm:text-3xl font-black text-amber-700 tracking-tight border-b-2 border-amber-500 inline-block pb-1 px-6">
                    {certMember.name}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-700 max-w-2xl mx-auto leading-relaxed pt-1">
                    {certVariant === 'share_capital' ? (
                      <>
                        holding Admission Number <strong className="font-mono">{certMember.admissionNo || certMember.id}</strong> (Member ID:{' '}
                        <strong className="font-mono">{certMember.id}</strong>), is a verified equity shareholder of{' '}
                        <strong>{SACCO_CONTACT_INFO.name} SACCO</strong> in the <strong>{certMember.tier}</strong> tier, maintaining share capital and mandatory insurance contributions in accordance with Articles 6 and 14 of the SACCO Constitution.
                      </>
                    ) : (
                      <>
                        having fulfilled all KYC, common-bond, and admission obligations under Articles 4 and 6 of the{' '}
                        <strong>{SACCO_CONTACT_INFO.name} SACCO</strong> Constitution, is duly admitted and registered in the Official Members&apos; Register as an{' '}
                        <strong>{certMember.status} {certMember.role}</strong> in good standing.
                      </>
                    )}
                  </p>
                </div>

                {/* Register Particulars */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 border-y border-slate-300 py-4 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Member ID &amp; Admission No.</span>
                    <span className="font-mono font-bold text-slate-900">
                      {certMember.id} · {certMember.admissionNo || certMember.id}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Membership Status &amp; Role</span>
                    <span className="font-bold text-slate-900">
                      {certMember.status} · {certMember.role}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Share Tier &amp; Weekly Rate</span>
                    <span className="font-semibold text-slate-900">
                      {certMember.tier} ({formatUGX(getShareTierAmount(certMember.tier))}/wk)
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Date Admitted / Joined</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {certMember.joinedDate}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">National ID (NIN)</span>
                    <span className="font-mono text-slate-900">
                      {certMember.nin || 'Verified on SACCO File'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Declared Next of Kin</span>
                    <span className="font-semibold text-slate-900">
                      {certMember.nextOfKinName || 'On Record'} ({certMember.nextOfKinRelation || 'Beneficiary'})
                    </span>
                  </div>
                  {certVariant === 'share_capital' && (
                    <>
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-500">Verified Paid-Up Share Capital</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatUGX(certMember.sharesTotal || 0)}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-500">Cumulative Insurance Fund</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatUGX(certMember.insuranceFundTotal || 0)}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* Management Committee Digital Signature Verification Badges & Seal */}
                <div className="space-y-3 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Management Committee Digital Signature Verification Badges</span>
                    </p>
                    <span className="text-[10px] font-mono text-emerald-700 font-bold">
                      COMMON SEAL &amp; SIGNATORY HASHES VERIFIED
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(['Chairperson', 'Vice Chairperson', 'Secretary'] as const).map((cRole) => (
                      <CommitteeSignatureBadge
                        key={cRole}
                        signatory={resolveCommitteeSignatory(cRole, members)}
                        attestationDate={certMember.joinedDate}
                        sealConfig={sealConfig}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                    {(['Treasurer', 'Coordinator'] as const).map((cRole) => (
                      <CommitteeSignatureBadge
                        key={cRole}
                        signatory={resolveCommitteeSignatory(cRole, members)}
                        attestationDate={certMember.joinedDate}
                        sealConfig={sealConfig}
                      />
                    ))}
                    <OfficialDigitalSeal
                      config={sealConfig}
                      serialSeed={`CERT-${certMember.id}-${certMember.admissionNo || certMember.id}`}
                      issuedDate={new Date().toISOString().split('T')[0]}
                      verified
                      compact
                    />
                  </div>
                </div>

                <div className="text-[10px] font-mono text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <span>Issued: {new Date().toISOString().split('T')[0]} · Non-transferable</span>
                  <span>Verification: CERT-{certMember.id}-{certMember.admissionNo || certMember.id}</span>
                </div>
                </div>
              </div>
            </div>
          )}

          {/* MODE 3B: OFFICIAL APPROVED LOAN CERTIFICATE */}
          {certLoan && activeDocMode === 'loan_certificate' && (() => {
            const totals = getLoanTotals(certLoan);
            const approvalDate = certLoan.disbursementDate || certLoan.decisionDate || certLoan.applicationDate;
            const isApprovedFacility = Boolean(certLoan.chairpersonApproved && certLoan.workflowStage !== 'Rejected' && certLoan.workflowStage !== 'Declined');
            return (
              <div className="border-4 border-slate-900 p-2">
                <div className="relative overflow-hidden border border-amber-600 p-6 sm:p-8 space-y-6">
                  <CertificateWatermarkOverlay
                    config={sealConfig}
                    serialSeed={`LNCERT-${certLoan.id}`}
                    secondaryCode={`GRCH-LNCERT-${certLoan.id}`}
                  />
                  <div className="relative z-10 space-y-6">
                  {/* Certificate Institutional Header */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b-2 border-slate-900 pb-5">
                    <div className="flex items-center space-x-3.5">
                      <div className="w-16 h-16 rounded-xl bg-slate-950 border-2 border-amber-500 p-1 flex items-center justify-center shrink-0">
                        <img
                          src="/icon.svg"
                          alt="Golden Ray Capital Hub SACCO Crest"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div>
                        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                          {SACCO_CONTACT_INFO.name} SACCO
                        </h1>
                        <p className="text-xs font-serif italic font-bold text-amber-700">
                          Motto: &ldquo;{SACCO_CONTACT_INFO.motto}&rdquo; · Tier 4 Cooperative Society
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {SACCO_CONTACT_INFO.location} · {SACCO_CONTACT_INFO.phone}
                        </p>
                      </div>
                    </div>
                    <div className="text-center sm:text-right font-mono text-xs">
                      <p className="font-bold text-slate-900">GRCH-LNCERT-{certLoan.id}</p>
                      <p className="text-slate-500">Loan Ref: {certLoan.id}</p>
                      <p className="text-slate-500">{copyEdition}</p>
                    </div>
                  </div>

                  {/* Title & Recipient */}
                  <div className="text-center space-y-3 py-2">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
                      Official Cooperative Credit Authorization Instrument
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 uppercase">
                      {certLoan.workflowStage === 'Completed'
                        ? 'Certificate of Loan Clearance & Settlement'
                        : 'Certificate of Approved Loan Facility'}
                    </h2>
                    <p className="text-sm text-slate-600">
                      This official certificate verifies that the Executive Committee has approved credit for
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-amber-700 tracking-tight border-b-2 border-amber-500 inline-block pb-1 px-6">
                      {certLoan.borrowerName}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-700 max-w-2xl mx-auto leading-relaxed pt-1">
                      holding Member ID <strong className="font-mono">{certLoan.borrowerId || certLoanBorrower?.id || 'MEMBER'}</strong>, for an approved credit facility of{' '}
                      <strong className="font-mono">{formatUGX(certLoan.amountRequested)}</strong> at{' '}
                      <strong>{certLoan.interestRateMonthly || 2.5}% monthly reducing balance</strong> over{' '}
                      <strong>{certLoan.repaymentPeriodMonths} month(s)</strong> under Article 10 of the{' '}
                      <strong>{SACCO_CONTACT_INFO.name} SACCO</strong> Constitution.
                    </p>
                  </div>

                  {/* Facility Particulars */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 border-y border-slate-300 py-4 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Loan Reference &amp; Stage</span>
                      <span className="font-mono font-bold text-slate-900">
                        {certLoan.id} · {certLoan.workflowStage.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Approved Principal</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {formatUGX(certLoan.amountRequested)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Total Scheduled Interest</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatUGX(totals.totalInterest)} ({certLoan.interestRateMonthly || 2.5}%/mo)
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Total Repayable &amp; Balance</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatUGX(totals.totalRepayableWithPenalties)} · Bal {formatUGX(totals.outstandingBalance)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Approval / Disbursement Date</span>
                      <span className="font-mono font-semibold text-slate-900">{approvalDate}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Maturity Due Date</span>
                      <span className="font-mono font-semibold text-slate-900">{certLoan.dueDate}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Vetted Member Guarantor</span>
                      <span className="font-semibold text-slate-900">
                        {certLoan.guarantorName} ({certLoan.guarantorApproved ? 'Verified ✓' : 'Recorded'})
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Stated Loan Purpose</span>
                      <span className="font-semibold text-slate-900">{certLoan.purpose || 'Productive Credit'}</span>
                    </div>
                  </div>

                  {/* Management Committee Digital Signature Verification Badges & Seal */}
                  <div className="space-y-3 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Management Committee Digital Signature Verification Badges</span>
                      </p>
                      <span className="text-[10px] font-mono text-emerald-700 font-bold">
                        {isApprovedFacility ? 'BOARD & TREASURY DIGITAL APPROVAL VERIFIED' : 'PENDING FULL SIGN-OFF'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Chairperson', members, {
                          approved: Boolean(certLoan.chairpersonApproved),
                        })}
                        attestationDate={approvalDate}
                        sealConfig={sealConfig}
                      />
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Vice Chairperson', members, {
                          approved: Boolean(certLoan.chairpersonApproved || certLoan.viceChairpersonApproved),
                        })}
                        attestationDate={approvalDate}
                        sealConfig={sealConfig}
                      />
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Secretary', members, {
                          approved: Boolean(certLoan.chairpersonApproved),
                        })}
                        attestationDate={approvalDate}
                        sealConfig={sealConfig}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Treasurer', members, {
                          approved: Boolean(certLoan.treasurerValidated),
                        })}
                        attestationDate={approvalDate}
                        sealConfig={sealConfig}
                      />
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Coordinator', members, {
                          approved: Boolean(certLoan.chairpersonApproved || certLoan.treasurerValidated),
                        })}
                        attestationDate={approvalDate}
                        sealConfig={sealConfig}
                      />
                      <OfficialDigitalSeal
                        config={sealConfig}
                        serialSeed={`LNCERT-${certLoan.id}`}
                        issuedDate={approvalDate}
                        verified={isApprovedFacility}
                        compact
                      />
                    </div>
                  </div>

                  <div className="text-[10px] font-mono text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <span>Issued: {approvalDate} · Non-transferable Credit Instrument</span>
                    <span>Verification: LNCERT-{certLoan.id}</span>
                  </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* MODE 4: DEDICATED PRINT-FRIENDLY APPLICATION STATUS DETAILS */}
          {appSummary && activeDocMode === 'application_status' && (() => {
            const pipelineSteps =
              appSummary.steps && appSummary.steps.length > 0
                ? appSummary.steps
                : [
                    { step: 1, label: appSummary.step1Label, done: appSummary.step1Done },
                    { step: 2, label: appSummary.step2Label, done: appSummary.step2Done },
                    { step: 3, label: appSummary.step3Label, done: appSummary.step3Done },
                  ];
            const loanTotals = appLoanRecord ? getLoanTotals(appLoanRecord) : null;
            const shareTierKey = (appMembershipRecord?.shareTier || appSummary.shareTier || '') as keyof typeof SHARE_TIERS;
            const shareTierMeta = SHARE_TIERS[shareTierKey];
            const statusOutcomeColor =
              appSummary.isApproved
                ? 'text-emerald-700'
                : appSummary.isRejected || appSummary.isVoided
                  ? 'text-rose-700'
                  : appSummary.isReturnedForCorrection
                    ? 'text-amber-700'
                    : 'text-slate-900';

            return (
              <div className="space-y-6">
                <SaccoPrintLetterhead
                  documentTitle={
                    appSummary.applicationType === 'Welfare'
                      ? 'Official Welfare Claim Status Report'
                      : `Official ${appSummary.applicationType} Application Status Report`
                  }
                  documentSubtitle={`${appSummary.id} · ${appSummary.stageLabel} · ${copyEdition}`}
                />

                {/* Top Reference Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-slate-300 py-3 text-xs">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Application Ref
                    </span>
                    <span className="font-mono font-black text-sm text-slate-900 tabular-nums">
                      {appSummary.id}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Application Type
                    </span>
                    <span className="font-bold text-slate-900">
                      {appSummary.applicationType === 'Welfare'
                        ? 'Welfare Support Claim'
                        : `${appSummary.applicationType} Application`}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Submitted Date
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {appSummary.submittedDate}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Workflow Stage
                    </span>
                    <span className={`font-extrabold ${statusOutcomeColor}`}>
                      {appSummary.stageLabel}
                    </span>
                  </div>
                </div>

                {/* Section 1: Applicant & Request Particulars */}
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
                    1. Applicant &amp; Application Particulars
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs">
                    <div className="flex justify-between border-b border-slate-100 py-1.5">
                      <span className="text-slate-500">Applicant / Beneficiary</span>
                      <span className="font-bold text-slate-900">{appSummary.applicantName}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-100 py-1.5">
                      <span className="text-slate-500">Originator / Submitted By</span>
                      <span className="font-semibold text-slate-900">
                        {appSummary.submittedByName || appSummary.applicantName}
                      </span>
                    </div>
                    {appSummary.applicantRole && (
                      <div className="flex justify-between border-b border-slate-100 py-1.5">
                        <span className="text-slate-500">Member Role</span>
                        <span className="font-semibold text-slate-900">{appSummary.applicantRole}</span>
                      </div>
                    )}
                    {appSummary.assignedMemberId && (
                      <div className="flex justify-between border-b border-slate-100 py-1.5">
                        <span className="text-slate-500">Assigned Member ID</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {appSummary.assignedMemberId}
                          {appSummary.admissionNo ? ` · ${appSummary.admissionNo}` : ''}
                        </span>
                      </div>
                    )}

                    {/* Membership specifics */}
                    {appSummary.applicationType === 'Membership' && (
                      <>
                        {(appMembershipRecord?.shareTier || appSummary.shareTier) && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Selected Share Tier</span>
                            <span className="font-bold text-slate-900">
                              {appMembershipRecord?.shareTier || appSummary.shareTier}
                              {shareTierMeta ? ` (${formatUGX(shareTierMeta.amount)}/wk)` : ''}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between border-b border-slate-100 py-1.5">
                          <span className="text-slate-500">Registration Fee (UGX 100,000)</span>
                          <span className="font-semibold text-slate-900">
                            {(appMembershipRecord?.registrationFeePaid ?? appSummary.registrationFeePaid ?? true)
                              ? 'Paid & Recorded'
                              : 'Pending Settlement'}
                          </span>
                        </div>
                        {(appMembershipRecord?.paymentMethod || appSummary.paymentMethod) && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Payment Channel</span>
                            <span className="font-semibold text-slate-900">
                              {appMembershipRecord?.paymentMethod || appSummary.paymentMethod}
                            </span>
                          </div>
                        )}
                        {(appMembershipRecord?.recommenderName || appSummary.recommenderName) && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Recommender Member</span>
                            <span className="font-semibold text-slate-900">
                              {appMembershipRecord?.recommenderName || appSummary.recommenderName}
                            </span>
                          </div>
                        )}
                        {appMembershipRecord?.occupation && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Occupation</span>
                            <span className="font-semibold text-slate-900">{appMembershipRecord.occupation}</span>
                          </div>
                        )}
                        {appMembershipRecord?.address && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Residential Address</span>
                            <span className="font-semibold text-slate-900">{appMembershipRecord.address}</span>
                          </div>
                        )}
                      </>
                    )}

                    {/* Loan specifics */}
                    {appSummary.applicationType === 'Loan' && (
                      <>
                        <div className="flex justify-between border-b border-slate-100 py-1.5">
                          <span className="text-slate-500">Requested Principal</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {formatUGX(appLoanRecord?.amountRequested ?? appSummary.amountRequested ?? 0)}
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-slate-100 py-1.5">
                          <span className="text-slate-500">Repayment Term &amp; Rate</span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {appLoanRecord?.repaymentPeriodMonths ?? appSummary.repaymentPeriodMonths ?? 0} Months ·{' '}
                            {appLoanRecord?.interestRateMonthly ?? appSummary.interestRateMonthly ?? 2.5}%/mo
                          </span>
                        </div>
                        {loanTotals && (
                          <>
                            <div className="flex justify-between border-b border-slate-100 py-1.5">
                              <span className="text-slate-500">Total Repayable (With Interest)</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {formatUGX(loanTotals.totalRepayableWithPenalties)}
                              </span>
                            </div>
                            <div className="flex justify-between border-b border-slate-100 py-1.5">
                              <span className="text-slate-500">Paid / Outstanding Balance</span>
                              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                {formatUGX(loanTotals.totalRepaid)} / {formatUGX(loanTotals.outstandingBalance)}
                              </span>
                            </div>
                          </>
                        )}
                        {appLoanRecord?.guarantorName && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Guarantor Member</span>
                            <span className="font-semibold text-slate-900">
                              {appLoanRecord.guarantorName}
                              {appLoanRecord.guarantorId ? ` (${appLoanRecord.guarantorId})` : ''}
                            </span>
                          </div>
                        )}
                        {(appLoanRecord?.purpose || appSummary.purpose) && (
                          <div className="sm:col-span-2 flex justify-between gap-4 border-b border-slate-100 py-1.5">
                            <span className="text-slate-500 shrink-0">Loan Purpose</span>
                            <span className="font-medium text-slate-900 text-right">
                              {appLoanRecord?.purpose || appSummary.purpose}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    {/* Welfare specifics */}
                    {appSummary.applicationType === 'Welfare' && (
                      <>
                        <div className="flex justify-between border-b border-slate-100 py-1.5">
                          <span className="text-slate-500">Event Category</span>
                          <span className="font-bold text-slate-900">
                            {appWelfareRecord?.eventType || appSummary.eventType || 'Welfare Support'}
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-slate-100 py-1.5">
                          <span className="text-slate-500">Entitlement Amount</span>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums">
                            {formatUGX(
                              appWelfareRecord?.amountApproved ??
                                appWelfareRecord?.amountRequested ??
                                appSummary.amountApproved ??
                                appSummary.amountRequested ??
                                0
                            )}
                          </span>
                        </div>
                        {(appWelfareRecord?.occurrenceDate || appSummary.occurrenceDate) && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Occurrence Date</span>
                            <span className="font-mono text-slate-900">
                              {appWelfareRecord?.occurrenceDate || appSummary.occurrenceDate}
                            </span>
                          </div>
                        )}
                        {(appWelfareRecord?.preferredMode || appSummary.preferredMode) && (
                          <div className="flex justify-between border-b border-slate-100 py-1.5">
                            <span className="text-slate-500">Payout Channel</span>
                            <span className="font-semibold text-slate-900">
                              {appWelfareRecord?.preferredMode || appSummary.preferredMode}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Section 2: Sequential Approval Pipeline Table */}
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
                    2. Sequential Approval Pipeline Progress
                  </h3>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 font-bold uppercase">
                        <th className="py-2 px-3 w-20">Stage</th>
                        <th className="py-2 px-3">Review / Approval Authority</th>
                        <th className="py-2 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {pipelineSteps.map((st) => {
                        const stateText = st.optional
                          ? 'Auto-Skipped (Applicant Recused)'
                          : st.done
                            ? 'Completed & Signed Off'
                            : appSummary.isRejected || appSummary.isVoided
                              ? 'Halted / Closed'
                              : appSummary.isReturnedForCorrection
                                ? 'Paused — Returned for Correction'
                                : st.current
                                  ? 'In Active Review Queue'
                                  : 'Awaiting Prior Stage';
                        const tone = st.optional
                          ? 'text-indigo-700'
                          : st.done
                            ? 'text-emerald-700'
                            : appSummary.isRejected || appSummary.isVoided
                              ? 'text-rose-700'
                              : st.current
                                ? 'text-amber-700'
                                : 'text-slate-500';
                        return (
                          <tr key={st.step}>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                              Step {st.step}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">{st.label}</td>
                            <td className={`py-2.5 px-3 text-right font-bold ${tone}`}>
                              <span className="inline-flex items-center gap-1 justify-end">
                                {st.done ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 inline" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 inline" />
                                )}
                                <span>{stateText}</span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Section 3: Decision / Return Notes */}
                {(appSummary.correctionComment ||
                  appSummary.decisionComment ||
                  appSummary.probationUntil) && (
                  <div className="border border-slate-300 bg-slate-50 p-3.5 text-xs space-y-1.5">
                    <p className="font-extrabold uppercase tracking-wider text-slate-700 text-[10px]">
                      Governance Notes &amp; Remarks
                    </p>
                    {appSummary.probationUntil && (
                      <p className="text-amber-800 font-semibold">
                        Probation Review Date: {appSummary.probationUntil}
                      </p>
                    )}
                    {appSummary.correctionComment && (
                      <p className="text-slate-800">
                        <strong>
                          Returned for Correction
                          {appSummary.correctionRequestedBy
                            ? ` (${appSummary.correctionRequestedBy})`
                            : ''}
                          :
                        </strong>{' '}
                        {appSummary.correctionComment}
                      </p>
                    )}
                    {appSummary.decisionComment && (
                      <p className="text-slate-800">
                        <strong>
                          Decision Remark
                          {appSummary.decisionBy ? ` (${appSummary.decisionBy})` : ''}:
                        </strong>{' '}
                        {appSummary.decisionComment}
                      </p>
                    )}
                  </div>
                )}

                {/* Verification Footer & Sign-Off */}
                <div className="pt-4 border-t border-slate-300 space-y-3 text-xs">
                  {appSummary.isApproved ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Secretary', members)}
                        attestationDate={appSummary.decisionDate || appSummary.submittedDate}
                        compact
                      />
                      <CommitteeSignatureBadge
                        signatory={resolveCommitteeSignatory('Chairperson', members)}
                        attestationDate={appSummary.decisionDate || appSummary.submittedDate}
                        compact
                      />
                      <div className="border border-slate-900 rounded-xl p-2.5 text-center flex flex-col items-center justify-center">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                          APPROVED &amp; DIGITALLY VERIFIED
                        </p>
                        <p className="text-[10px] font-mono text-slate-700 mt-0.5">
                          STAT-{appSummary.id} · {copyEdition}
                        </p>
                        <p className="text-[9px] text-slate-500 mt-0.5">
                          Generated {new Date().toISOString().split('T')[0]}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end">
                      <div>
                        <div className="h-9 border-b border-slate-400" />
                        <p className="font-bold text-slate-900 mt-1.5">{secretaryName}</p>
                        <p className="text-[11px] text-slate-500">General Secretary / Registry</p>
                      </div>
                      <div>
                        <div className="h-9 border-b border-slate-400" />
                        <p className="font-bold text-slate-900 mt-1.5">{chairName}</p>
                        <p className="text-[11px] text-slate-500">Chairperson / Approving Authority</p>
                      </div>
                      <div className="border border-slate-900 p-2.5 text-center">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                          STATUS RECORD VERIFIED
                        </p>
                        <p className="text-[10px] font-mono text-slate-700 mt-0.5">
                          STAT-{appSummary.id} · {copyEdition}
                        </p>
                        <p className="text-[9px] text-slate-500 mt-0.5">
                          Generated {new Date().toISOString().split('T')[0]}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* MODE 5: DEDICATED PRINT-FRIENDLY APPLICATION / ENROLLMENT / CLAIM RECEIPT */}
          {appSummary && activeDocMode === 'application_receipt' && (() => {
            if (appSummary.applicationType === 'Membership' && !isMembershipReceiptIssued) {
              return (
                <div className="space-y-6">
                  <SaccoPrintLetterhead
                    documentTitle="Official Receipt Not Yet Issued"
                    documentSubtitle={`Ref: ${appSummary.id} · Validation Pending`}
                  />
                  <div className="border-2 border-amber-600 bg-amber-50 p-6 text-center space-y-2">
                    <p className="text-sm font-extrabold text-amber-900 uppercase">
                      Receipt Pending Governance Validation
                    </p>
                    <p className="text-xs text-slate-700 max-w-lg mx-auto leading-relaxed">
                      An Official SACCO Membership &amp; Onboarding Fee Receipt for <strong>{appSummary.applicantName}</strong> ({appSummary.id}) can only be issued after: (1) Proof of Payment (POP) for both the Onboarding Fee and First Weekly Contribution plus payment mode details are attached, (2) Recommender review is completed, and (3) the SACCO Treasurer validates the payment.
                    </p>
                  </div>
                </div>
              );
            }

            const isMembership = appSummary.applicationType === 'Membership';
            const isLoan = appSummary.applicationType === 'Loan';
            const receiptAmount = isMembership
              ? appMembershipRecord?.registrationFeeAmount ?? appSummary.registrationFeeAmount ?? 100000
              : isLoan
                ? appLoanRecord?.amountRequested ?? appSummary.amountRequested ?? 0
                : appWelfareRecord?.amountApproved ??
                  appWelfareRecord?.amountRequested ??
                  appSummary.amountApproved ??
                  appSummary.amountRequested ??
                  0;
            const channel = isMembership
              ? appMembershipRecord?.paymentMethod || appSummary.paymentMethod || 'Mobile Money'
              : isLoan
                ? 'SACCO Credit Desk'
                : appWelfareRecord?.preferredMode || appSummary.preferredMode || 'SACCO Welfare Fund';
            const payRef = isMembership
              ? appMembershipRecord?.paymentReference || appSummary.paymentReference
              : undefined;
            const payDate = isMembership
              ? appMembershipRecord?.paymentDate || appSummary.paymentDate || appSummary.submittedDate
              : appSummary.submittedDate;
            const validatorOfficer = isMembership
              ? appSummary.receiptIssuedBy || appMembershipRecord?.treasurerValidatedBy || resolvedTreasurer
              : resolvedTreasurer;
            const isPaidOrSettled = isMembership
              ? Boolean(appMembershipRecord?.treasurerValidated ?? appSummary.receiptIssued)
              : isLoan
                ? appSummary.isApproved
                : appSummary.isApproved;
            const itemTitle = isMembership
              ? `SACCO Membership Application & Onboarding Fee (${appMembershipRecord?.shareTier || appSummary.shareTier || 'GOLD'} Tier)`
              : isLoan
                ? `Approved Loan Request & Processing Schedule (${appLoanRecord?.repaymentPeriodMonths ?? appSummary.repaymentPeriodMonths ?? 0} Months)`
                : `Welfare Benefit Claim (${appWelfareRecord?.eventType || appSummary.eventType || 'Emergency Support'})`;

            return (
              <div className="space-y-6">
                <SaccoPrintLetterhead
                  documentTitle={
                    isMembership
                      ? 'Official Membership Application & Onboarding Fee Receipt'
                      : isLoan
                        ? 'Official Loan Application & Acknowledgment Receipt'
                        : 'Official Welfare Benefit Claim Receipt'
                  }
                  documentSubtitle={`Receipt No: ${appReceiptNo} · Ref: ${appSummary.id} · ${copyEdition}`}
                />

                {/* Receipt Acknowledgment Banner */}
                <div className="border-y-2 border-slate-900 py-4 px-4 bg-slate-50 space-y-2">
                  <div className="flex flex-wrap justify-between items-baseline gap-2">
                    <span className="text-xs uppercase font-bold tracking-wider text-slate-500">
                      {isMembership
                        ? 'Received With Thanks From Applicant'
                        : isLoan
                          ? 'Loan Application Recorded For Member'
                          : 'Welfare Entitlement Recorded For Beneficiary'}
                    </span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      Date: <strong className="text-slate-900">{payDate}</strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between items-baseline gap-4">
                    <p className="text-lg font-extrabold text-slate-900">
                      {appSummary.applicantName}{' '}
                      <span className="text-xs font-mono font-normal text-slate-500">
                        ({appSummary.assignedMemberId || appSummary.id})
                      </span>
                    </p>
                    <p className="text-xl font-black font-mono text-emerald-700 tabular-nums">
                      {formatUGX(receiptAmount)}
                    </p>
                  </div>
                  <p className="text-xs text-slate-700">
                    The Sum Of: <strong>{ugxAmountToWords(receiptAmount)}</strong>
                  </p>
                </div>

                {/* Particulars Table */}
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b-2 border-slate-900 text-slate-700 font-bold uppercase">
                      <th className="py-2 px-3">Particulars</th>
                      <th className="py-2 px-3">Application Ref</th>
                      <th className="py-2 px-3 text-right">Amount (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{itemTitle}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{appSummary.id}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatUGX(receiptAmount)}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-900 font-extrabold text-sm">
                      <td colSpan={2} className="py-3 px-3 text-slate-900">
                        {isMembership ? 'TOTAL ONBOARDING FEE RECEIPTED' : 'RECORDED REFERENCE AMOUNT'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-700 tabular-nums">
                        {formatUGX(receiptAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs border-t border-slate-200 pt-4">
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Receipt Number</span>
                    <span className="font-mono font-bold text-slate-900">{appReceiptNo}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Mode of Payment</span>
                    <span className="font-semibold text-slate-900">{channel}</span>
                  </div>
                  {payRef && (
                    <div className="flex justify-between py-1">
                      <span className="text-slate-500">Transaction / Slip Ref</span>
                      <span className="font-mono font-semibold text-slate-900">{payRef}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Proof of Payment (POP)</span>
                    <span className="font-bold text-emerald-700">Attached &amp; Verified</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Current Workflow Stage</span>
                    <span className="font-semibold text-slate-900">{appSummary.stageLabel}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Receipt Standing</span>
                    <span className={`font-bold ${isPaidOrSettled ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {isPaidOrSettled
                        ? isMembership
                          ? 'POP Verified & Treasurer Validated'
                          : 'Approved'
                        : 'Recorded · In Approval Queue'}
                    </span>
                  </div>
                  {isMembership && (appMembershipRecord?.recommenderName || appSummary.recommenderName) && (
                    <div className="sm:col-span-2 flex justify-between py-1 border-t border-slate-100 mt-1 pt-2">
                      <span className="text-slate-500">Recommender Review &amp; Copy Distribution</span>
                      <span className="font-semibold text-slate-900">
                        {appMembershipRecord?.recommenderName || appSummary.recommenderName} (Reviewed ✓ · Copy Sent)
                      </span>
                    </div>
                  )}
                  {isLoan && (
                    <div className="flex justify-between py-1">
                      <span className="text-slate-500">Repaid To Date</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatUGX(appLoanRecord?.totalRepaid ?? appSummary.totalRepaid ?? 0)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Footer Stamp & Signature */}
                <div className="pt-4 border-t border-slate-300 flex flex-wrap items-end justify-between gap-6 text-xs">
                  <div>
                    <div className="w-52 h-10 border-b border-slate-400" />
                    <p className="font-bold text-slate-900 mt-1.5">{validatorOfficer}</p>
                    <p className="text-[11px] text-slate-500">Validated By (SACCO Treasurer)</p>
                  </div>
                  <div className="border-2 border-emerald-700 px-4 py-2 text-center">
                    <p className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                      {isPaidOrSettled ? 'TREASURER VALIDATED · OFFICIAL RECEIPT' : 'ACKNOWLEDGED · OFFICIAL RECEIPT'}
                    </p>
                    <p className="text-[10px] font-mono text-slate-700 mt-0.5">
                      {appReceiptNo} · {copyEdition}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Confirmation Dialog Before Printing */}
      {showPrintConfirm && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Confirm Official Print
                </h3>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Send{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {activeDocMode === 'membership_certificate'
                      ? 'Membership Certificate'
                      : activeDocMode === 'loan_certificate'
                        ? 'Approved Loan Certificate'
                        : activeDocMode === 'application_status'
                          ? 'Application Status Report'
                          : activeDocMode === 'application_receipt'
                            ? 'Official Application Receipt'
                            : activeDocMode === 'receipt'
                              ? 'Official Payment Receipt'
                              : 'Official Payment Voucher'}
                  </strong>{' '}
                  (<span className="font-mono">{docRefLabel}</span> · {copyEdition}) to your printer?
                </p>
              </div>
            </div>
            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowPrintConfirm(false)}
                className="px-4 py-2 rounded-lg font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPrintConfirm(false);
                  setTimeout(() => {
                    window.print();
                  }, 60);
                }}
                className="px-4 py-2 rounded-lg font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
              >
                Proceed &amp; Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof window !== 'undefined' ? createPortal(modalNode, window.document.body) : null;
};
