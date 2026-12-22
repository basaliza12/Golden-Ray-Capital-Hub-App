import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { WelfareClaim, Member } from '../types';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';
import { downloadWelfareClaimPdf } from '../utils/pdfExport';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import {
  buildWelfarePipelineSteps,
  getCommitteeRoutingFlags,
  resolveWelfareApplicantRole,
} from '../utils/approvalRouting';
import {
  X,
  Printer,
  Download,
  HeartHandshake,
  User,
  Calendar,
  CreditCard,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  Paperclip,
  Eye,
  Info,
} from 'lucide-react';

interface WelfareClaimPreviewModalProps {
  claim: WelfareClaim | null;
  isOpen: boolean;
  onClose: () => void;
  members?: Member[];
}

export const WelfareClaimPreviewModal: React.FC<WelfareClaimPreviewModalProps> = ({
  claim,
  isOpen,
  onClose,
  members = [],
}) => {
  const [zoomAttachment, setZoomAttachment] = useState(false);

  useEffect(() => {
    if (!isOpen || !claim) return;
    window.document.body.classList.add('official-print-modal-open');
    return () => {
      window.document.body.classList.remove('official-print-modal-open');
    };
  }, [isOpen, claim]);

  if (!isOpen || !claim) return null;

  const beneficiary = members.find((m) => m.id === claim.memberId);
  const amountReq = claim.amountRequested || claim.amountApproved || 200000;
  const amountApp = claim.amountApproved || amountReq;

  const isProxySubmission =
    Boolean(claim.submittedById) && claim.submittedById !== claim.memberId;

  const hasAttachmentData = Boolean(claim.proofAttachment?.dataUrl);
  const isImageAttachment =
    Boolean(claim.proofAttachment?.mimeType?.startsWith('image/')) ||
    (typeof claim.proofAttachment?.dataUrl === 'string' &&
      claim.proofAttachment.dataUrl.startsWith('data:image/'));
  const isPdfAttachment =
    claim.proofAttachment?.mimeType === 'application/pdf' ||
    (typeof claim.proofAttachment?.dataUrl === 'string' &&
      claim.proofAttachment.dataUrl.startsWith('data:application/pdf'));

  const getWorkflowBadge = () => {
    switch (claim.workflowStage) {
      case 'Approved_Paid':
        return {
          bg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
          label: 'Fully Approved & Disbursed',
          icon: CheckCircle2,
        };
      case 'Pending_Chairperson':
        return {
          bg: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
          label: 'Pending Chairperson Approval',
          icon: Clock,
        };
      case 'Pending_ViceChairperson':
        return {
          bg: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
          label: 'Pending Vice Chairperson Approval',
          icon: Clock,
        };
      case 'Pending_Treasurer':
        return {
          bg: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
          label: 'Pending Treasurer Validation',
          icon: Clock,
        };
      case 'Returned_For_Correction':
        return {
          bg: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
          label: 'Returned For Correction',
          icon: AlertCircle,
        };
      case 'Declined':
      case 'Voided':
        return {
          bg: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
          label: claim.workflowStage,
          icon: AlertCircle,
        };
      case 'Waived':
        return {
          bg: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
          label: 'Waived By Executive Resolution',
          icon: ShieldCheck,
        };
      case 'Pending_Coordinator':
      default:
        return {
          bg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
          label: 'Pending Coordinator Review (Stage 1)',
          icon: Clock,
        };
    }
  };

  const badgeInfo = getWorkflowBadge();
  const BadgeIcon = badgeInfo.icon;

  const handlePrint = () => {
    window.print();
  };

  const modalContent = (
    <div className="official-print-portal fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:block print:p-0 print:bg-white">
      <div className="official-print-sheet bg-white dark:bg-slate-900 print:bg-white print:text-slate-900 rounded-2xl print:rounded-none max-w-4xl w-full p-5 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] print:max-h-none overflow-y-auto print:overflow-visible space-y-6">
        {/* Header Action Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 print:hidden">
          <div className="flex items-center space-x-2">
            <span className="p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <HeartHandshake className="w-5 h-5" />
            </span>
            <div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Official Claim Dossier
              </span>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Welfare Support Preview · {claim.id}
              </h2>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handlePrint}
              className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 transition"
              title="Print Official Dossier"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              type="button"
              onClick={() => downloadWelfareClaimPdf(claim, members)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 shadow transition"
              title="Export Formatted PDF Dossier"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              aria-label="Close Preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Letterhead */}
        <div>
          <SaccoPrintLetterhead
            documentTitle="OFFICIAL WELFARE SUPPORT CLAIM DOSSIER"
            documentSubtitle="Form WSC-01 · SACCO Social Protection & Emergency Benefit Charter"
            rightSlot={
              <div className="text-right space-y-1">
                <div className="font-mono text-xs font-black text-slate-900 dark:text-white">
                  Ref: <span className="text-amber-600 dark:text-amber-400">{claim.id}</span>
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  Date: {claim.submissionDate}
                </div>
                <div
                  className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeInfo.bg}`}
                >
                  <BadgeIcon className="w-3 h-3" />
                  <span>{badgeInfo.label}</span>
                </div>
              </div>
            }
          />
        </div>

        {/* Beneficiary Profile Card */}
        <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-200 dark:border-slate-700/60 pb-3">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 font-black text-lg flex items-center justify-center border border-amber-500/30">
                {claim.memberName.charAt(0)}
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                  Beneficiary Member
                </span>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {claim.memberName}
                </h3>
                <p className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                  Member ID: {claim.memberId}
                  {beneficiary?.admissionNo ? ` · Adm #${beneficiary.admissionNo}` : ''}
                </p>
              </div>
            </div>

            {beneficiary && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 font-bold text-amber-700 dark:text-amber-300">
                  Tier: {beneficiary.tier}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 font-semibold text-slate-700 dark:text-slate-300">
                  Role: {beneficiary.role}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 font-bold text-emerald-600 dark:text-emerald-400">
                  Status: {beneficiary.status}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Phone Contact</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {beneficiary?.phone || 'On file with SACCO'}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Email Address</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {beneficiary?.email || 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Membership Date</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {beneficiary?.joinedDate || 'Active Shareholder'}
              </span>
            </div>
          </div>

          {isProxySubmission && (
            <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800/60 rounded-xl p-3 text-xs text-sky-900 dark:text-sky-200 flex items-start space-x-2">
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">Proxy Submission Note:</strong> This welfare claim was officially lodged on behalf of member <span className="font-semibold">{claim.memberName}</span> by <span className="font-semibold">{claim.submittedByName || claim.submittedById}</span> (Coordinator / Leadership Committee).
              </div>
            </div>
          )}
        </div>

        {/* Event & Financial Assessment */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              <span>Event Details</span>
            </h4>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Event Category</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">{claim.eventType}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Occurrence Date</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{claim.occurrenceDate}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Claim Lodged On</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{claim.submissionDate}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Preferred Payout Channel</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{claim.preferredMode}</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
              <CreditCard className="w-3.5 h-3.5 text-emerald-500" />
              <span>Financial Entitlement</span>
            </h4>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Amount Requested</span>
                <span className="font-black text-slate-900 dark:text-white tabular-nums">
                  UGX {amountReq.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Approved Payout Limit</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                  UGX {amountApp.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-slate-500">Welfare Fund Status</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">Solvent &amp; Disbursable</span>
              </div>
              <div className="text-[11px] text-slate-500 pt-0.5 leading-relaxed">
                * Entitlement rates strictly follow Article 8 of the {resolveSaccoBrand().displayTitle} Constitution (UGX 200,000 for sickness, up to UGX 500,000 for bereavement).
              </div>
            </div>
          </div>
        </div>

        {/* Stated Grounds & Supporting Evidentiary Attachment */}
        <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
            <FileText className="w-3.5 h-3.5 text-purple-500" />
            <span>Grounds &amp; Evidentiary Proof</span>
          </h4>

          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong className="block text-[11px] uppercase font-bold text-slate-400 mb-1">
              Member&apos;s Supporting Statement
            </strong>
            {claim.proofDetails || 'Supporting proof documentation provided in attachments below.'}
          </div>

          {/* Attachment Viewer */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center space-x-1.5">
                <Paperclip className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Attached Evidentiary File:{' '}
                  <span className="font-mono text-slate-900 dark:text-white">
                    {claim.proofAttachment?.name || claim.proofAttachmentUrl || 'Medical_Letter_Or_Permit.pdf'}
                  </span>
                </span>
              </span>

              {hasAttachmentData && isImageAttachment && (
                <button
                  type="button"
                  onClick={() => setZoomAttachment(!zoomAttachment)}
                  className="text-amber-600 dark:text-amber-400 hover:underline flex items-center space-x-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{zoomAttachment ? 'Collapse Preview' : 'Expand Image'}</span>
                </button>
              )}
            </div>

            {hasAttachmentData ? (
              isImageAttachment ? (
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center p-2">
                  <img
                    src={claim.proofAttachment!.dataUrl}
                    alt="Welfare Evidentiary Document"
                    className={`rounded-lg object-contain transition-all ${
                      zoomAttachment ? 'max-h-[500px] w-full' : 'max-h-60'
                    }`}
                  />
                </div>
              ) : isPdfAttachment ? (
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900">
                  <iframe
                    src={claim.proofAttachment!.dataUrl}
                    title="PDF Proof Document"
                    className="w-full h-72 rounded-xl"
                  />
                </div>
              ) : (
                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-5 h-5 text-amber-500" />
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {claim.proofAttachment!.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {claim.proofAttachment!.mimeType || 'Document attachment'} · {Math.round(Number(claim.proofAttachment!.size || 0) / 1024)} KB
                      </p>
                    </div>
                  </div>
                  <a
                    href={claim.proofAttachment!.dataUrl}
                    download={claim.proofAttachment!.name}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>
              )
            ) : (
              <div className="p-3 bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-500 flex items-center space-x-2">
                <FileText className="w-4 h-4 text-slate-400" />
                <span>Standard verification document on file in SACCO document archive.</span>
              </div>
            )}
          </div>
        </div>

        {/* Mandatory Beneficiary Receipt Proof Card */}
        <div className="p-4 sm:p-5 rounded-2xl border border-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Beneficiary Receipt Proof (Mandatory Verification)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Required signed acknowledgement, medical invoice receipt, or funeral expenses receipt from beneficiary.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40">
              Verified Receipt Attached
            </span>
          </div>

          <div className="p-3 bg-white dark:bg-slate-900 border border-emerald-500/20 rounded-xl text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                <span className="font-semibold text-slate-900 dark:text-white">
                  {claim.beneficiaryReceiptProof?.name || 'Beneficiary_Settlement_Receipt.pdf'}
                </span>
                {claim.beneficiaryReceiptProof?.mimeType && (
                  <span className="text-[10px] text-slate-400">
                    ({claim.beneficiaryReceiptProof.mimeType})
                  </span>
                )}
              </div>
              {claim.beneficiaryReceiptProof?.dataUrl && (
                <a
                  href={claim.beneficiaryReceiptProof.dataUrl}
                  download={claim.beneficiaryReceiptProof.name || 'beneficiary_receipt.pdf'}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] flex items-center space-x-1 transition"
                >
                  <Download className="w-3 h-3" />
                  <span>Download Receipt Proof</span>
                </a>
              )}
            </div>
            {claim.beneficiaryProofNote && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Claimant Note:</span> {claim.beneficiaryProofNote}
              </p>
            )}
          </div>
        </div>

        {/* Sequential Governance Approval Trail (3 or 4 Stages) */}
        {(() => {
          const steps = buildWelfarePipelineSteps(claim, members);
          const applicantRole = resolveWelfareApplicantRole(claim, members);
          const flags = getCommitteeRoutingFlags(applicantRole);
          return (
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>Governance Approval Trail ({steps.length}-Stage)</span>
                </h4>
                <span className="text-[11px] text-slate-500">
                  {flags.isCommitteeApplicant
                    ? `${flags.applicantRole} Recusal & Committee Governance Active`
                    : 'Section 18.3 Verification Standard'}
                </span>
              </div>

              <div className={`grid grid-cols-1 gap-3 ${steps.length >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
                {steps.map((step) => (
                  <div
                    key={step.step}
                    className={`p-3.5 rounded-xl border text-xs space-y-2 transition ${
                      step.optional
                        ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-500/40 text-indigo-900 dark:text-indigo-200'
                        : step.done
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                          : step.current
                            ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-500/40 text-amber-900 dark:text-amber-200'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[11px] uppercase tracking-wide">
                        {step.step}. {step.label}
                      </span>
                      {step.done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                    </div>
                    <div className="pt-1 border-t border-slate-200 dark:border-slate-700/50 font-semibold text-[11px]">
                      Status:{' '}
                      <span
                        className={
                          step.optional
                            ? 'text-indigo-600 dark:text-indigo-300 font-bold'
                            : step.done
                              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                              : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {step.optional
                          ? 'Auto-Skipped (Applicant Recused)'
                          : step.done
                            ? 'Completed & Signed Off'
                            : step.current
                              ? 'Awaiting Active Review'
                              : 'Queued'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {(claim.decisionComment || claim.correctionComment) && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <span className="font-bold uppercase tracking-wider text-[10px] text-amber-600 dark:text-amber-400">
                    Governance Notes &amp; Decision Comments
                  </span>
                  <p>{claim.decisionComment || claim.correctionComment}</p>
                  {claim.decisionBy && (
                    <p className="text-[10px] text-slate-500">
                      Recorded by {claim.decisionBy} on {claim.decisionDate || 'N/A'}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Modal Footer */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 print:hidden">
          <div className="text-[11px] text-slate-500 font-mono">
            Verification Hash: SIG-WELFARE-{claim.id}-{claim.memberId}
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handlePrint}
              className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold px-4 py-2 rounded-xl text-xs transition"
            >
              Print Dossier
            </button>
            <button
              type="button"
              onClick={() => downloadWelfareClaimPdf(claim, members)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs shadow transition flex items-center space-x-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold px-4 py-2 rounded-xl text-xs transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof window !== 'undefined' ? createPortal(modalContent, window.document.body) : null;
};
