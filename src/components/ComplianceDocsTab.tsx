import React, { useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ComplianceDocumentTemplate,
  ComplianceDocumentType,
  ComplianceSigningContext,
  Member,
  MemberComplianceSignature,
  SaccoContactInfo,
} from '../types';
import { buildComplianceDocuments } from '../data/complianceDocs';
import { SACCO_CONTACT_INFO } from '../data/mockData';
import { applySaccoDocumentFooters, drawSaccoLetterhead, resolveSaccoBrand } from '../utils/saccoLetterhead';
import { triggerBlobDownload } from '../utils/pdfExport';
import {
  FileSignature,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  PenTool,
  X,
  Eraser,
  Search,
  Trash2,
  Users,
  Calendar,
  Award,
  BookOpen,
  FolderLock,
  RotateCcw,
} from 'lucide-react';

interface ComplianceDocsTabProps {
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  isSystemAdmin: boolean;
  canValidateCompliance?: boolean;
  canAccessVault?: boolean;
  complianceSignatures: MemberComplianceSignature[];
  authToken: string | null;
  saccoContactInfo?: SaccoContactInfo;
  onSignComplianceDoc: (payload: {
    documentType: ComplianceDocumentType;
    complianceYear: number;
    signingContext: ComplianceSigningContext;
    signatureText: string;
    signatureImageUrl?: string;
    conflictDeclared?: boolean;
    conflictDetails?: string;
  }) => Promise<boolean>;
  onValidateComplianceSignature?: (signatureId: string, validationNotes?: string) => Promise<boolean>;
  onRejectComplianceSignature?: (signatureId: string, reason: string) => Promise<boolean>;
  onRevokeComplianceSignature?: (signatureId: string) => Promise<boolean>;
  onOpenDocumentVault?: () => void;
}

export const ComplianceDocsTab: React.FC<ComplianceDocsTabProps> = ({
  members,
  currentMember,
  isCommittee,
  isSystemAdmin,
  canValidateCompliance = false,
  canAccessVault = false,
  complianceSignatures,
  saccoContactInfo = SACCO_CONTACT_INFO,
  onSignComplianceDoc,
  onValidateComplianceSignature,
  onRejectComplianceSignature,
  onRevokeComplianceSignature,
  onOpenDocumentVault,
}) => {
  const brand = useMemo(() => resolveSaccoBrand(saccoContactInfo), [saccoContactInfo]);
  const dynamicComplianceDocs = useMemo(
    () => buildComplianceDocuments(saccoContactInfo),
    [saccoContactInfo]
  );
  const codeOfConductDoc = dynamicComplianceDocs.CODE_OF_CONDUCT;
  const conflictOfInterestDoc = dynamicComplianceDocs.CONFLICT_OF_INTEREST;
  const currentCalendarYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentCalendarYear);
  const [activeDocTab, setActiveDocTab] = useState<ComplianceDocumentType>('CODE_OF_CONDUCT');
  const [registerFilter, setRegisterFilter] = useState<
    'ALL' | 'COMPLIANT' | 'DUE' | 'CONFLICT_DISCLOSED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Signing modal state
  const [signingDoc, setSigningDoc] = useState<ComplianceDocumentTemplate | null>(null);
  const [signingContext, setSigningContext] = useState<ComplianceSigningContext>('Annual Renewal');
  const [signatureText, setSignatureText] = useState('');
  const [conflictDeclared, setConflictDeclared] = useState(false);
  const [conflictDetails, setConflictDetails] = useState('');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [validatingId, setValidatingId] = useState<string | null>(null);
  const [validationNotesMap, setValidationNotesMap] = useState<Record<string, string>>({});
  const [returningId, setReturningId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const getValidationStatus = (sig?: MemberComplianceSignature) =>
    sig?.validationStatus || 'Pending_Validation';

  const yearOptions = useMemo(() => {
    const base = [currentCalendarYear - 1, currentCalendarYear, currentCalendarYear + 1];
    const fromData = complianceSignatures.map((s) => s.complianceYear);
    return Array.from(new Set([...base, ...fromData])).sort((a, b) => b - a);
  }, [currentCalendarYear, complianceSignatures]);

  const saccoMembers = useMemo(
    () =>
      members.filter(
        (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked
      ),
    [members]
  );

  const activeSaccoMembers = useMemo(
    () => saccoMembers.filter((m) => m.status === 'Active'),
    [saccoMembers]
  );

  const getMemberSigForYear = (
    memberId: string,
    docType: ComplianceDocumentType,
    year: number
  ): MemberComplianceSignature | undefined =>
    complianceSignatures.find(
      (s) =>
        s.signerId === memberId &&
        s.documentType === docType &&
        s.complianceYear === year
    );

  const myCodeOfConductSig = getMemberSigForYear(
    currentMember.id,
    'CODE_OF_CONDUCT',
    selectedYear
  );
  const myConflictSig = getMemberSigForYear(
    currentMember.id,
    'CONFLICT_OF_INTEREST',
    selectedYear
  );

  const myYearComplete = Boolean(
    myCodeOfConductSig &&
      myConflictSig &&
      getValidationStatus(myCodeOfConductSig) !== 'Rejected' &&
      getValidationStatus(myConflictSig) !== 'Rejected'
  );

  const myYearFullyValidated = Boolean(
    myCodeOfConductSig &&
      myConflictSig &&
      getValidationStatus(myCodeOfConductSig) === 'Validated' &&
      getValidationStatus(myConflictSig) === 'Validated'
  );

  const pendingValidationQueue = useMemo(
    () =>
      complianceSignatures
        .filter((s) => getValidationStatus(s) === 'Pending_Validation')
        .sort((a, b) => b.signedAt.localeCompare(a.signedAt)),
    [complianceSignatures]
  );

  const activeComplianceStats = useMemo(() => {
    let cocSigned = 0;
    let coiSigned = 0;
    let bothSigned = 0;
    let conflictsDisclosed = 0;

    for (const m of activeSaccoMembers) {
      const coc = getMemberSigForYear(m.id, 'CODE_OF_CONDUCT', selectedYear);
      const coi = getMemberSigForYear(m.id, 'CONFLICT_OF_INTEREST', selectedYear);
      if (coc) cocSigned += 1;
      if (coi) {
        coiSigned += 1;
        if (coi.conflictDeclared) conflictsDisclosed += 1;
      }
      if (coc && coi) bothSigned += 1;
    }

    const totalActive = activeSaccoMembers.length;
    const dueCount = Math.max(0, totalActive - bothSigned);
    const completionPct =
      totalActive > 0 ? Math.round((bothSigned / totalActive) * 100) : 0;

    return {
      totalActive,
      cocSigned,
      coiSigned,
      bothSigned,
      dueCount,
      conflictsDisclosed,
      completionPct,
    };
  }, [activeSaccoMembers, complianceSignatures, selectedYear]);

  const registerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return saccoMembers
      .map((m) => {
        const coc = getMemberSigForYear(m.id, 'CODE_OF_CONDUCT', selectedYear);
        const coi = getMemberSigForYear(m.id, 'CONFLICT_OF_INTEREST', selectedYear);
        const isCompliant = Boolean(coc && coi);
        const hasConflict = Boolean(coi?.conflictDeclared);
        return {
          member: m,
          coc,
          coi,
          isCompliant,
          hasConflict,
        };
      })
      .filter((row) => {
        if (registerFilter === 'COMPLIANT' && !row.isCompliant) return false;
        if (registerFilter === 'DUE' && row.isCompliant) return false;
        if (registerFilter === 'CONFLICT_DISCLOSED' && !row.hasConflict) return false;
        if (!q) return true;
        return (
          row.member.name.toLowerCase().includes(q) ||
          row.member.id.toLowerCase().includes(q) ||
          row.member.role.toLowerCase().includes(q) ||
          (row.coi?.conflictDetails || '').toLowerCase().includes(q)
        );
      });
  }, [saccoMembers, complianceSignatures, selectedYear, registerFilter, searchQuery]);

  const myHistorySignatures = useMemo(
    () =>
      complianceSignatures
        .filter((s) => s.signerId === currentMember.id)
        .sort((a, b) => b.complianceYear - a.complianceYear || b.signedAt.localeCompare(a.signedAt)),
    [complianceSignatures, currentMember.id]
  );

  const activeDoc =
    activeDocTab === 'CODE_OF_CONDUCT'
      ? codeOfConductDoc
      : conflictOfInterestDoc;

  const currentDocSignature =
    activeDocTab === 'CODE_OF_CONDUCT' ? myCodeOfConductSig : myConflictSig;

  const openSignModal = (doc: ComplianceDocumentTemplate) => {
    const existing = getMemberSigForYear(currentMember.id, doc.documentType, selectedYear);
    setSigningDoc(doc);
    setSigningContext(
      existing?.signingContext ||
        (myHistorySignatures.length === 0 ? 'New Member Onboarding' : 'Annual Renewal')
    );
    setSignatureText(existing?.signatureText || currentMember.name);
    setConflictDeclared(Boolean(existing?.conflictDeclared));
    setConflictDetails(existing?.conflictDetails || '');
    setHasDrawnStroke(false);
    setSignError(null);
  };

  const clearSignaturePad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawnStroke(false);
  };

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerCoords(e);
    isDrawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setHasDrawnStroke(true);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleSubmitSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signingDoc) return;
    setSignError(null);

    const cleanName = signatureText.trim();
    if (!cleanName) {
      setSignError('Please type your legal full name to digitally sign this governance document.');
      return;
    }
    if (signingDoc.documentType === 'CONFLICT_OF_INTEREST' && conflictDeclared && !conflictDetails.trim()) {
      setSignError('Please enter details for the conflict of interest you are declaring.');
      return;
    }

    const signatureImageUrl =
      hasDrawnStroke && canvasRef.current ? canvasRef.current.toDataURL('image/png') : undefined;

    setIsSubmitting(true);
    try {
      const ok = await onSignComplianceDoc({
        documentType: signingDoc.documentType,
        complianceYear: selectedYear,
        signingContext,
        signatureText: cleanName,
        signatureImageUrl,
        ...(signingDoc.documentType === 'CONFLICT_OF_INTEREST'
          ? {
              conflictDeclared,
              conflictDetails: conflictDeclared ? conflictDetails.trim() : undefined,
            }
          : {}),
      });
      if (ok) {
        setActionNotice(
          `Signed ${signingDoc.shortTitle} (${selectedYear}). Sent to the Treasurer / Compliance Officer for validation before archiving in the Signed Documents Vault.`
        );
        setTimeout(() => setActionNotice(null), 6000);
        setSigningDoc(null);
      } else {
        setSignError('Could not save your digital signature. Please verify your connection and retry.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleValidateSignature = async (sig: MemberComplianceSignature) => {
    if (!onValidateComplianceSignature) return;
    setValidatingId(sig.id);
    setReturnError(null);
    try {
      const note = validationNotesMap[sig.id]?.trim();
      const ok = await onValidateComplianceSignature(sig.id, note);
      if (ok) {
        setActionNotice(
          `Validated ${sig.signerName}'s ${
            sig.documentType === 'CODE_OF_CONDUCT' ? 'Code of Conduct' : 'Conflict of Interest'
          } (${sig.complianceYear}) and archived to the Signed Documents Vault.`
        );
        setValidationNotesMap((prev) => {
          const next = { ...prev };
          delete next[sig.id];
          return next;
        });
        setTimeout(() => setActionNotice(null), 6000);
      }
    } finally {
      setValidatingId(null);
    }
  };

  const handleReturnSignature = async (sig: MemberComplianceSignature) => {
    if (!onRejectComplianceSignature) return;
    const cleanReason = returnReason.trim();
    if (!cleanReason) {
      setReturnError('Please specify a reason before returning this declaration to the member.');
      return;
    }
    setValidatingId(sig.id);
    setReturnError(null);
    try {
      const ok = await onRejectComplianceSignature(sig.id, cleanReason);
      if (ok) {
        setActionNotice(
          `Returned ${sig.signerName}'s declaration for re-signing.`
        );
        setReturningId(null);
        setReturnReason('');
        setTimeout(() => setActionNotice(null), 5000);
      }
    } finally {
      setValidatingId(null);
    }
  };

  const handleDownloadSignedCertificatePdf = (sig: MemberComplianceSignature) => {
    const doc = new jsPDF();
    const template =
      sig.documentType === 'CODE_OF_CONDUCT'
        ? codeOfConductDoc
        : conflictOfInterestDoc;

    let y = drawSaccoLetterhead(doc, `${template.title} (${sig.complianceYear})`, {
      documentRef: sig.verificationCode,
      issueDate: sig.signedAt.split('T')[0],
      badgeText: `ANNUAL ATTESTATION · ${sig.complianceYear}`,
      contactInfo: saccoContactInfo,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(template.title.toUpperCase(), 14, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const introLines = doc.splitTextToSize(template.summary, 182);
    doc.text(introLines, 14, y);
    y += introLines.length * 4.5 + 4;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, y, 182, 28, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Member / Signatory: ${sig.signerName} (${sig.signerId})`, 18, y + 7);
    doc.text(`SACCO Role: ${sig.signerRole}`, 18, y + 13);
    doc.text(`Signing Context: ${sig.signingContext} (${sig.complianceYear})`, 18, y + 19);
    doc.text(`Verification Ref: ${sig.verificationCode}`, 18, y + 25);
    doc.text(`Signed Timestamp: ${new Date(sig.signedAt).toLocaleString()}`, 112, y + 7);
    doc.text(`Document Version: v${sig.documentVersion}`, 112, y + 13);
    const vStatus = getValidationStatus(sig);
    doc.text(
      `Compliance Status: ${
        vStatus === 'Validated'
          ? `Validated & Vaulted (${sig.validatedByName || 'Treasurer'})`
          : vStatus === 'Rejected'
            ? 'Returned for Re-signing'
            : 'Pending Treasurer Validation'
      }`,
      112,
      y + 19
    );
    y += 34;

    if (sig.documentType === 'CONFLICT_OF_INTEREST') {
      doc.setFillColor(sig.conflictDeclared ? 254 : 236, sig.conflictDeclared ? 243 : 253, sig.conflictDeclared ? 199 : 245);
      doc.roundedRect(14, y, 182, sig.conflictDeclared ? 24 : 14, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(
        sig.conflictDeclared
          ? 'DISCLOSURE STATUS: POTENTIAL / ACTUAL CONFLICT DISCLOSED'
          : 'DISCLOSURE STATUS: NO CONFLICT OF INTEREST TO DECLARE',
        18,
        y + 7
      );
      if (sig.conflictDeclared && sig.conflictDetails) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        const detailLines = doc.splitTextToSize(`Details: ${sig.conflictDetails}`, 174);
        doc.text(detailLines.slice(0, 2), 18, y + 14);
      }
      y += (sig.conflictDeclared ? 24 : 14) + 6;
    }

    for (const clause of template.clauses) {
      if (y > 250) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(180, 83, 9);
      doc.text(`${clause.number}. ${clause.title}`, 14, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      for (const pt of clause.points) {
        const lines = doc.splitTextToSize(`• ${pt}`, 178);
        doc.text(lines, 17, y);
        y += lines.length * 4.2 + 1.5;
      }
      y += 2;
    }

    if (y > 245) {
      doc.addPage();
      y = 22;
    }
    doc.setDrawColor(148, 163, 184);
    doc.line(14, y + 4, 196, y + 4);
    y += 12;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`Digitally Signed By: ${sig.signatureText}`, 14, y);
    if (sig.signatureImageUrl && sig.signatureImageUrl.startsWith('data:image/')) {
      try {
        doc.addImage(sig.signatureImageUrl, 'PNG', 14, y + 3, 48, 16);
      } catch {
        // ignore invalid canvas image
      }
    }

    applySaccoDocumentFooters(doc, { contactInfo: saccoContactInfo });
    const blob = doc.output('blob');
    triggerBlobDownload(
      blob,
      `${brand.shortName.replace(/[^A-Za-z0-9]+/g, '_')}_${sig.documentType}_${sig.signerId}_${sig.complianceYear}.pdf`
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSignature className="w-5 h-5 text-amber-500" />
              <span>Code of Conduct &amp; Conflict of Interest</span>
            </h2>
            <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 tabular-nums">
              Compliance Year {selectedYear}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl">
            Mandatory governance attestation signed by all new members upon admission and renewed annually by every member and officer of {brand.displayTitle}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs">
            <Calendar className="w-3.5 h-3.5 text-amber-500" />
            <label htmlFor="compliance-year-select" className="font-semibold text-slate-500 dark:text-slate-400">
              Year:
            </label>
            <select
              id="compliance-year-select"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent font-mono font-bold text-slate-900 dark:text-white focus:outline-none"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr} className="dark:bg-slate-900">
                  {yr}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionNotice}</span>
          </div>
          <button type="button" onClick={() => setActionNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Treasurer / Compliance Officer Validation Queue */}
      {canValidateCompliance && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-500/35 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-500/5">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-500" />
                <span>Treasurer / Compliance Validation Queue</span>
                <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                  ({pendingValidationQueue.length} Pending)
                </span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Signed Code of Conduct and Conflict of Interest declarations must be validated here before automatic filing into the Signed Documents Vault.
              </p>
            </div>
            {canAccessVault && onOpenDocumentVault && (
              <button
                type="button"
                onClick={onOpenDocumentVault}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/15 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition shrink-0"
              >
                <FolderLock className="w-3.5 h-3.5 text-amber-500" />
                <span>Open Signed Documents Vault</span>
              </button>
            )}
          </div>

          {pendingValidationQueue.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              All submitted Code of Conduct and Conflict of Interest declarations have been reviewed and archived to the Signed Documents Vault.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingValidationQueue.map((sig) => (
                <div key={sig.id} className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {sig.signerName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {sig.signerId} · {sig.signerRole}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[11px]">
                        {sig.documentType === 'CODE_OF_CONDUCT'
                          ? 'Code of Conduct'
                          : 'Conflict of Interest'}{' '}
                        · {sig.complianceYear}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                      <span>Context: <strong>{sig.signingContext}</strong></span>
                      <span>Digital Signature: <strong className="font-mono">{sig.signatureText}</strong></span>
                      <span>Signed: <strong className="font-mono tabular-nums">{new Date(sig.signedAt).toLocaleString()}</strong></span>
                      <span>Ref: <strong className="font-mono">{sig.verificationCode}</strong></span>
                    </div>
                    {sig.documentType === 'CONFLICT_OF_INTEREST' && (
                      <div
                        className={`text-xs mt-1 ${
                          sig.conflictDeclared
                            ? 'text-amber-700 dark:text-amber-300 font-semibold'
                            : 'text-emerald-600 dark:text-emerald-400 font-medium'
                        }`}
                      >
                        {sig.conflictDeclared
                          ? `Conflict Disclosed: ${sig.conflictDetails || 'No description provided'}`
                          : 'Conflict Status: No conflict of interest declared'}
                      </div>
                    )}
                    {sig.signatureImageUrl && sig.signatureImageUrl.startsWith('data:image/') && (
                      <div className="pt-1">
                        <img
                          src={sig.signatureImageUrl}
                          alt={`Signature of ${sig.signerName}`}
                          className="h-10 bg-white rounded border border-slate-200 px-2 py-0.5"
                        />
                      </div>
                    )}
                    {returningId === sig.id && (
                      <div className="pt-2 space-y-2 max-w-xl">
                        <input
                          type="text"
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          placeholder="Reason for returning to member (e.g. clarification needed on conflict disclosure)..."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-rose-500/40 text-xs text-slate-900 dark:text-white"
                        />
                        {returnError && (
                          <p className="text-[11px] text-rose-500 font-semibold">{returnError}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={validatingId === sig.id}
                            onClick={() => handleReturnSignature(sig)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
                          >
                            Confirm Return
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReturningId(null);
                              setReturnReason('');
                              setReturnError(null);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
                    <input
                      type="text"
                      value={validationNotesMap[sig.id] || ''}
                      onChange={(e) =>
                        setValidationNotesMap((prev) => ({ ...prev, [sig.id]: e.target.value }))
                      }
                      placeholder="Optional compliance note..."
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white w-full sm:w-52"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={validatingId === sig.id}
                        onClick={() => handleValidateSignature(sig)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition disabled:opacity-60 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {validatingId === sig.id ? 'Validating...' : 'Validate & Archive to Vault'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={validatingId === sig.id}
                        onClick={() => {
                          setReturningId(returningId === sig.id ? null : sig.id);
                          setReturnReason('');
                          setReturnError(null);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold text-xs transition whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Return</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Personal Annual Compliance Summary Strip */}
      {!isSystemAdmin && (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {myYearFullyValidated ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              ) : (
                <Clock className="w-5 h-5 text-amber-500" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Your {selectedYear} Annual Compliance Status
                </h3>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                    myYearFullyValidated
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                      : myYearComplete
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  {myYearFullyValidated
                    ? `Validated & Archived (${selectedYear})`
                    : myYearComplete
                      ? `Pending Treasurer Validation (${selectedYear})`
                      : `Signature / Action Due (${selectedYear})`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  1. Code of Conduct:{' '}
                  <strong
                    className={
                      !myCodeOfConductSig || getValidationStatus(myCodeOfConductSig) === 'Rejected'
                        ? 'text-amber-600 dark:text-amber-400'
                        : getValidationStatus(myCodeOfConductSig) === 'Validated'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-sky-600 dark:text-sky-400'
                    }
                  >
                    {myCodeOfConductSig
                      ? getValidationStatus(myCodeOfConductSig) === 'Validated'
                        ? `Validated & Vaulted (${new Date(myCodeOfConductSig.validatedAt || myCodeOfConductSig.signedAt).toLocaleDateString()})`
                        : getValidationStatus(myCodeOfConductSig) === 'Rejected'
                          ? `Returned: ${myCodeOfConductSig.rejectionReason || 'Please re-sign'}`
                          : 'Pending Treasurer / Compliance Validation'
                      : 'Not Signed Yet'}
                  </strong>
                </span>
                <span>
                  2. Conflict of Interest:{' '}
                  <strong
                    className={
                      !myConflictSig || getValidationStatus(myConflictSig) === 'Rejected'
                        ? 'text-amber-600 dark:text-amber-400'
                        : getValidationStatus(myConflictSig) === 'Validated'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-sky-600 dark:text-sky-400'
                    }
                  >
                    {myConflictSig
                      ? getValidationStatus(myConflictSig) === 'Validated'
                        ? `${myConflictSig.conflictDeclared ? 'Conflict Disclosed' : 'No Conflict'} · Validated & Vaulted`
                        : getValidationStatus(myConflictSig) === 'Rejected'
                          ? `Returned: ${myConflictSig.rejectionReason || 'Please re-sign'}`
                          : `${myConflictSig.conflictDeclared ? 'Conflict Disclosed' : 'No Conflict'} · Pending Validation`
                      : 'Not Signed Yet'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(!myCodeOfConductSig || getValidationStatus(myCodeOfConductSig) === 'Rejected') && (
              <button
                type="button"
                onClick={() => openSignModal(codeOfConductDoc)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{myCodeOfConductSig ? 'Re-sign Code of Conduct' : 'Sign Code of Conduct'}</span>
              </button>
            )}
            {(!myConflictSig || getValidationStatus(myConflictSig) === 'Rejected') && (
              <button
                type="button"
                onClick={() => openSignModal(conflictOfInterestDoc)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white hover:opacity-90 text-white dark:text-slate-950 font-bold text-xs transition whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{myConflictSig ? 'Re-sign Conflict Declaration' : 'Sign Conflict Declaration'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Document Switcher + Full Governance Document Viewer */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-fit">
            {(
              [
                {
                  id: 'CODE_OF_CONDUCT',
                  label: 'Members Code of Conduct',
                  signed: Boolean(myCodeOfConductSig),
                },
                {
                  id: 'CONFLICT_OF_INTEREST',
                  label: 'Conflict of Interest Declaration',
                  signed: Boolean(myConflictSig),
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDocTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  activeDocTab === tab.id
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {!isSystemAdmin && tab.signed && (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      activeDocTab === tab.id ? 'text-slate-950' : 'text-emerald-500'
                    }`}
                  />
                )}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentDocSignature && (
              <button
                type="button"
                onClick={() => handleDownloadSignedCertificatePdf(currentDocSignature)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-500" />
                <span>Download Signed PDF ({selectedYear})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openSignModal(activeDoc)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition whitespace-nowrap"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>
                {currentDocSignature
                  ? `Update ${selectedYear} Signature`
                  : `Sign ${activeDoc.shortTitle} (${selectedYear})`}
              </span>
            </button>
          </div>
        </div>

        {/* Document Clauses Body */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {activeDoc.title}
                </h3>
                <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                  v{activeDoc.version} · Effective {activeDoc.effectiveDate}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                {activeDoc.summary}
              </p>
            </div>

            {currentDocSignature && (() => {
              const vStatus = getValidationStatus(currentDocSignature);
              return (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs shrink-0 space-y-0.5 ${
                    vStatus === 'Validated'
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : vStatus === 'Rejected'
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : 'bg-sky-500/10 border-sky-500/30'
                  }`}
                >
                  <div
                    className={`font-bold flex items-center gap-1.5 ${
                      vStatus === 'Validated'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : vStatus === 'Rejected'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {vStatus === 'Validated'
                        ? `Validated & Vaulted (${selectedYear})`
                        : vStatus === 'Rejected'
                          ? `Returned for Re-signing (${selectedYear})`
                          : `Signed · Pending Treasurer Validation`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                    Ref: {currentDocSignature.verificationCode}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {vStatus === 'Validated' && currentDocSignature.validatedByName
                      ? `Validated by ${currentDocSignature.validatedByName} (${currentDocSignature.validatedByRole})`
                      : vStatus === 'Rejected' && currentDocSignature.rejectionReason
                        ? currentDocSignature.rejectionReason
                        : `Context: ${currentDocSignature.signingContext}`}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeDoc.clauses.map((clause) => (
              <div
                key={clause.number}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  Article {clause.number}. {clause.title}
                </h4>
                <ul className="space-y-1.5">
                  {clause.points.map((pt, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                    >
                      • {pt}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Personal Signed History Table */}
      {myHistorySignatures.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              <span>Your Signed Compliance Archive</span>
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {myHistorySignatures.length} Record(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-4 font-bold">Year</th>
                  <th className="py-2.5 px-4 font-bold">Document</th>
                  <th className="py-2.5 px-4 font-bold">Signing Context</th>
                  <th className="py-2.5 px-4 font-bold">Disclosure / Attestation</th>
                  <th className="py-2.5 px-4 font-bold">Validation &amp; Vault Status</th>
                  <th className="py-2.5 px-4 font-bold">Signed At</th>
                  <th className="py-2.5 px-4 font-bold">Verification Ref</th>
                  <th className="py-2.5 px-4 font-bold text-right">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {myHistorySignatures.map((sig) => {
                  const vStatus = getValidationStatus(sig);
                  return (
                  <tr key={sig.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {sig.complianceYear}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                      {sig.documentTitle}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {sig.signingContext}
                    </td>
                    <td className="py-2.5 px-4">
                      {sig.documentType === 'CONFLICT_OF_INTEREST' ? (
                        sig.conflictDeclared ? (
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            Declared: {sig.conflictDetails}
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            No Conflict Declared
                          </span>
                        )
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Charter Accepted
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {vStatus === 'Validated' ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Validated · Vaulted ({sig.validatedByName || 'Treasurer'})
                        </span>
                      ) : vStatus === 'Rejected' ? (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          Returned: {sig.rejectionReason || 'Re-signing required'}
                        </span>
                      ) : (
                        <span className="text-sky-600 dark:text-sky-400 font-semibold">
                          Pending Treasurer Validation
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(sig.signedAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                      {sig.verificationCode}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownloadSignedCertificatePdf(sig)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 font-semibold transition"
                      >
                        <Download className="w-3 h-3" />
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Committee & System Admin Annual Member Compliance Register */}
      {(isCommittee || isSystemAdmin) && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-500" />
                <span>Annual Member Compliance Register ({selectedYear})</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {activeComplianceStats.bothSigned} of {activeComplianceStats.totalActive} active members fully compliant ({activeComplianceStats.completionPct}%) · {activeComplianceStats.dueCount} due · {activeComplianceStats.conflictsDisclosed} conflict(s) disclosed
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search member or conflict note..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'COMPLIANT', label: 'Compliant' },
                    { id: 'DUE', label: 'Renewal Due' },
                    { id: 'CONFLICT_DISCLOSED', label: 'Conflicts' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRegisterFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      registerFilter === f.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-4 font-bold">Member</th>
                  <th className="py-2.5 px-4 font-bold">Account Status</th>
                  <th className="py-2.5 px-4 font-bold">Code of Conduct ({selectedYear})</th>
                  <th className="py-2.5 px-4 font-bold">Conflict of Interest ({selectedYear})</th>
                  <th className="py-2.5 px-4 font-bold">Disclosure Notes</th>
                  <th className="py-2.5 px-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {registerRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No members match the selected compliance filter for {selectedYear}.
                    </td>
                  </tr>
                ) : (
                  registerRows.map(({ member, coc, coi, hasConflict }) => (
                    <tr key={member.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{member.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {member.id} · {member.role}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {member.status}
                      </td>
                      <td className="py-3 px-4">
                        {coc ? (
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                getValidationStatus(coc) === 'Validated'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : getValidationStatus(coc) === 'Rejected'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {getValidationStatus(coc) === 'Validated'
                                  ? 'Validated · Vaulted'
                                  : getValidationStatus(coc) === 'Rejected'
                                    ? 'Returned'
                                    : 'Pending Validation'}
                              </span>
                            </span>
                            <div className="text-[10px] font-mono text-slate-400">
                              {new Date(coc.signedAt).toLocaleDateString()} · {coc.verificationCode}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Due for {selectedYear}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {coi ? (
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                getValidationStatus(coi) === 'Rejected'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : hasConflict
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : getValidationStatus(coi) === 'Validated'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              {hasConflict ? (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {hasConflict ? 'Conflict Disclosed' : 'No Conflict'} ·{' '}
                                {getValidationStatus(coi) === 'Validated'
                                  ? 'Vaulted'
                                  : getValidationStatus(coi) === 'Rejected'
                                    ? 'Returned'
                                    : 'Pending Validation'}
                              </span>
                            </span>
                            <div className="text-[10px] font-mono text-slate-400">
                              {new Date(coi.signedAt).toLocaleDateString()} · {coi.verificationCode}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Due for {selectedYear}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        {coi?.conflictDeclared && coi.conflictDetails ? (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                            {coi.conflictDetails}
                          </p>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {canValidateCompliance && coc && getValidationStatus(coc) === 'Pending_Validation' && (
                          <button
                            type="button"
                            disabled={validatingId === coc.id}
                            onClick={() => handleValidateSignature(coc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            title="Validate Code of Conduct & Archive to Vault"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Validate CoC</span>
                          </button>
                        )}
                        {canValidateCompliance && coi && getValidationStatus(coi) === 'Pending_Validation' && (
                          <button
                            type="button"
                            disabled={validatingId === coi.id}
                            onClick={() => handleValidateSignature(coi)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            title="Validate Conflict of Interest & Archive to Vault"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Validate COI</span>
                          </button>
                        )}
                        {coc && (
                          <button
                            type="button"
                            onClick={() => handleDownloadSignedCertificatePdf(coc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 font-semibold"
                            title="Download signed Code of Conduct PDF"
                          >
                            <Download className="w-3 h-3" />
                            <span>CoC</span>
                          </button>
                        )}
                        {coi && (
                          <button
                            type="button"
                            onClick={() => handleDownloadSignedCertificatePdf(coi)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 font-semibold"
                            title="Download signed Conflict of Interest PDF"
                          >
                            <Download className="w-3 h-3" />
                            <span>COI</span>
                          </button>
                        )}
                        {isSystemAdmin && onRevokeComplianceSignature && (coc || coi) && (
                          <button
                            type="button"
                            disabled={revokingId === (coc?.id || coi?.id)}
                            onClick={async () => {
                              const targetSig = coi || coc;
                              if (!targetSig) return;
                              setRevokingId(targetSig.id);
                              try {
                                await onRevokeComplianceSignature(targetSig.id);
                              } finally {
                                setRevokingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold"
                            title="System Admin: Reset signature for testing"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Reset</span>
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
      )}

      {/* Digital Signing Modal */}
      {signingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-amber-500" />
                  <span>Digitally Sign {signingDoc.shortTitle}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compliance Year <strong className="font-mono">{selectedYear}</strong> · Version {signingDoc.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSigningDoc(null)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSignature} className="space-y-4 text-xs sm:text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">{signingDoc.title}</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {signingDoc.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Signing Context *
                  </label>
                  <select
                    value={signingContext}
                    onChange={(e) => setSigningContext(e.target.value as ComplianceSigningContext)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                  >
                    <option value="Annual Renewal">Annual Renewal ({selectedYear})</option>
                    <option value="New Member Onboarding">New Member Onboarding</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Signatory Account
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`${currentMember.name} (${currentMember.id})`}
                    className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 font-mono text-slate-600 dark:text-slate-300"
                  />
                </div>
              </div>

              {signingDoc.documentType === 'CONFLICT_OF_INTEREST' && (
                <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-3 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Annual Conflict of Interest Disclosure *
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="coiModalDisclosure"
                        checked={!conflictDeclared}
                        onChange={() => setConflictDeclared(false)}
                      />
                      <span>I have NO conflict of interest to declare for {selectedYear}.</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-amber-700 dark:text-amber-300">
                      <input
                        type="radio"
                        name="coiModalDisclosure"
                        checked={conflictDeclared}
                        onChange={() => setConflictDeclared(true)}
                      />
                      <span>I wish to DISCLOSE a real or potential conflict of interest.</span>
                    </label>
                  </div>
                  {conflictDeclared && (
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Conflict Disclosure Details *
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={conflictDetails}
                        onChange={(e) => setConflictDetails(e.target.value)}
                        placeholder="State the nature of the business, vendor, family, borrower, or guarantor interest and any committee/voting recusal needed..."
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 text-xs">
                  Typed Legal Full Name (Digital Signature) *
                </label>
                <input
                  type="text"
                  required
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  placeholder="Type your full legal name"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                />
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Handwritten Signature Pad (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={clearSignaturePad}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-amber-500 font-semibold"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Clear Pad</span>
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={480}
                  height={120}
                  onPointerDown={handlePadPointerDown}
                  onPointerMove={handlePadPointerMove}
                  onPointerUp={handlePadPointerUp}
                  className="w-full h-28 bg-white border border-slate-300 rounded-xl touch-none cursor-crosshair"
                />
              </div>

              {signError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {signError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSigningDoc(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 shadow-sm transition"
                >
                  {isSubmitting ? 'Recording Signature...' : `Confirm & Sign (${selectedYear})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
