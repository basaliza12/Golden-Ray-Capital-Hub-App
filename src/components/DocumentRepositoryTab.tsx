import React, { useMemo, useState } from 'react';
import {
  AttachmentFile,
  DocumentCategory,
  Loan,
  Member,
  MemberDocument,
} from '../types';
import {
  FolderLock,
  Upload,
  Search,
  Eye,
  Download,
  Trash2,
  ShieldCheck,
  FileText,
  Plus,
  X,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { downloadAttachmentDocument, readFileAsAttachment } from '../utils/pdfExport';
import { StandardDocumentsPanel } from './StandardDocumentsPanel';

interface DocumentRepositoryTabProps {
  documents: MemberDocument[];
  members: Member[];
  loans?: Loan[];
  currentMember: Member;
  isCommittee: boolean;
  canAccessVault?: boolean;
  onUploadDocument: (payload: {
    memberId: string;
    title: string;
    category: DocumentCategory;
    file: AttachmentFile;
    notes?: string;
  }) => Promise<boolean>;
  onDeleteDocument?: (docId: string) => Promise<boolean>;
}

const CATEGORIES: DocumentCategory[] = [
  'Signed Compliance Declaration',
  'National ID Copy',
  'Signed Agreement',
  'Official Letter',
  'Tax Form',
  'Passport Photo',
  'Proof of Residence',
  'Proof of Payment',
  'Other',
];

const COMMITTEE_CATEGORIES: DocumentCategory[] = [
  ...CATEGORIES,
  'Rejected Application',
];

const ALLOWED_CLIENT_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export const DocumentRepositoryTab: React.FC<DocumentRepositoryTabProps> = ({
  documents,
  members,
  loans = [],
  currentMember,
  isCommittee,
  canAccessVault,
  onUploadDocument,
  onDeleteDocument,
}) => {
  const hasVaultAccess = Boolean(canAccessVault ?? isCommittee);
  const [workspaceTab, setWorkspaceTab] = useState<'vault' | 'templates'>('vault');
  const [selectedMemberFilter, setSelectedMemberFilter] = useState<string>(
    hasVaultAccess ? 'ALL' : currentMember.id
  );
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | DocumentCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Upload modal state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const defaultMemberTarget =
    currentMember.id === 'SYSADMIN'
      ? members.find((m) => !m.isConfidentialMasked)?.id || currentMember.id
      : currentMember.id;
  const [targetMemberId, setTargetMemberId] = useState<string>(defaultMemberTarget);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<DocumentCategory>('National ID Copy');
  const [docNotes, setDocNotes] = useState('');
  const [selectedAttachment, setSelectedAttachment] = useState<AttachmentFile | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Preview state
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);

  const selectableMembers = useMemo(
    () => members.filter((m) => !m.isConfidentialMasked),
    [members]
  );

  const filterCategories = hasVaultAccess ? COMMITTEE_CATEGORIES : CATEGORIES;

  const visibleDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const isRestrictedArchive = Boolean(doc.committeeOnly || doc.category === 'Rejected Application');
      if (!hasVaultAccess && (isRestrictedArchive || doc.memberId !== currentMember.id)) return false;
      if (hasVaultAccess && selectedMemberFilter !== 'ALL' && doc.memberId !== selectedMemberFilter) {
        return false;
      }
      if (selectedCategory !== 'ALL' && doc.category !== selectedCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          doc.title.toLowerCase().includes(q) ||
          doc.memberName.toLowerCase().includes(q) ||
          doc.memberId.toLowerCase().includes(q) ||
          doc.category.toLowerCase().includes(q) ||
          doc.file.name.toLowerCase().includes(q) ||
          (doc.applicationId || '').toLowerCase().includes(q) ||
          (doc.rejectionReason || '').toLowerCase().includes(q) ||
          (doc.rejectedBy || '').toLowerCase().includes(q) ||
          (doc.notes || '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [documents, hasVaultAccess, currentMember.id, selectedMemberFilter, selectedCategory, searchQuery]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_CLIENT_MIME.has(file.type)) {
      setUploadError('Unsupported file format. Please upload a PDF, PNG, JPG, WEBP, or GIF file.');
      setSelectedAttachment(null);
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setUploadError('File exceeds 7 MB size limit. Please select a smaller scan or PDF.');
      setSelectedAttachment(null);
      return;
    }

    try {
      const att = await readFileAsAttachment(file, docCategory);
      setSelectedAttachment(att);
      if (!docTitle.trim()) {
        setDocTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
    } catch {
      setUploadError('Could not read the selected file. Please try another file.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);

    if (!docTitle.trim()) {
      setUploadError('Please enter a document title.');
      return;
    }
    if (!selectedAttachment) {
      setUploadError('Please select a PDF or image file to upload.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await onUploadDocument({
        memberId: hasVaultAccess ? targetMemberId : currentMember.id,
        title: docTitle.trim(),
        category: docCategory,
        file: { ...selectedAttachment, category: docCategory },
        notes: docNotes.trim() || undefined,
      });
      if (ok) {
        setDocTitle('');
        setDocNotes('');
        setSelectedAttachment(null);
        setIsUploadModalOpen(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const getCategoryBadgeClass = (category: DocumentCategory) => {
    switch (category) {
      case 'Signed Compliance Declaration':
        return 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30';
      case 'National ID Copy':
        return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
      case 'Signed Agreement':
        return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
      case 'Official Letter':
        return 'bg-indigo-500/10 text-indigo-400 border-indigo-500/25';
      case 'Tax Form':
        return 'bg-purple-500/10 text-purple-500 border-purple-500/20';
      case 'Passport Photo':
        return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
      case 'Proof of Residence':
        return 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20';
      case 'Proof of Payment':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';
      case 'Rejected Application':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
      default:
        return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Workspace Switcher */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <FolderLock className="w-6 h-6 mr-2 text-amber-500" />
              Signed Documents Vault &amp; Official Letters Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Restricted to Chairperson, Vice Chairperson, Secretary, and Treasurer. Stores Treasurer-validated Code of Conduct &amp; COI declarations plus confidential member records and standard SACCO letters.
            </p>
          </div>
          {workspaceTab === 'vault' && (
            <button
              type="button"
              onClick={() => {
                setTargetMemberId(
                  hasVaultAccess && selectedMemberFilter !== 'ALL'
                    ? selectedMemberFilter
                    : defaultMemberTarget
                );
                setUploadError(null);
                setIsUploadModalOpen(true);
              }}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Document</span>
            </button>
          )}
        </div>

        <div className="inline-flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setWorkspaceTab('vault')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition ${
              workspaceTab === 'vault'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FolderLock className="w-3.5 h-3.5" />
            <span>Signed Documents Vault ({visibleDocuments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab('templates')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition ${
              workspaceTab === 'templates'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Standard SACCO Letters &amp; Forms</span>
          </button>
        </div>
      </div>

      {workspaceTab === 'templates' ? (
        <StandardDocumentsPanel
          members={members}
          loans={loans}
          currentMember={currentMember}
          isCommittee={hasVaultAccess}
          onArchiveToVault={async (payload) => {
            const ok = await onUploadDocument(payload);
            return ok;
          }}
        />
      ) : (
        <>

      {/* Strict Privacy & RBAC Notice */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 text-xs text-slate-300 flex items-center justify-between gap-4 print:hidden">
        <div className="flex items-center space-x-3">
          <ShieldCheck className="w-5 h-5 text-amber-400 flex-shrink-0" />
          <span>
            Restricted Vault Access: Accessible exclusively to the Chairperson, Vice Chairperson, Secretary, and Treasurer (plus System Admin). Contains validated compliance filings, member IDs, and archived files.
          </span>
        </div>
        <span className="text-[11px] font-bold text-amber-400 whitespace-nowrap">
          {visibleDocuments.length} {visibleDocuments.length === 1 ? 'document' : 'documents'}
        </span>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-3 print:hidden">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search by document title, filename, or category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {hasVaultAccess && (
            <select
              value={selectedMemberFilter}
              onChange={(e) => setSelectedMemberFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            >
              <option value="ALL">All Members ({members.length})</option>
              {selectableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              selectedCategory === 'ALL'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            All Categories
          </button>
          {filterCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                selectedCategory === cat
                  ? cat === 'Rejected Application'
                    ? 'bg-rose-600 text-white font-bold'
                    : 'bg-amber-500 text-slate-950 font-bold'
                  : cat === 'Rejected Application'
                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Documents List */}
      {visibleDocuments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-3">
          <FileText className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Documents Match Your Filter</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload your National ID copy, signed SACCO agreement, or tax form using the &quot;Upload Document&quot; button above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleDocuments.map((doc) => (
            <div
              key={doc.id}
              className="bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4 hover:border-amber-500/40 transition"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`px-2.5 py-0.5 rounded-md border text-[10px] font-bold ${getCategoryBadgeClass(doc.category)}`}>
                      {doc.category}
                    </span>
                    {(doc.committeeOnly || doc.category === 'Rejected Application') && (
                      <span className="px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-400 text-[10px] font-bold">
                        Admin &amp; Committee Only
                      </span>
                    )}
                    {(doc.complianceVerificationCode || doc.category === 'Signed Compliance Declaration' || doc.category === 'Ratified Constitution' || doc.category === 'Signed Agreement') && (
                      <div className="relative group/seal inline-flex items-center">
                        <span className="relative overflow-hidden inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-500 text-[10px] font-extrabold shadow-sm before:absolute before:inset-0 before:animate-pulse before:bg-amber-500/25">
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                          <span>VERIFIED SEAL</span>
                        </span>

                        {/* Hover Verified Signature Preview Card */}
                        <div className="absolute left-0 bottom-full mb-2 hidden group-hover/seal:block z-30 w-72 bg-slate-900 border border-amber-500/40 rounded-xl p-3 shadow-2xl text-white text-xs space-y-1.5 pointer-events-none">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                            <span className="font-bold text-amber-400 flex items-center space-x-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Verified Signature Seal</span>
                            </span>
                            <span className="font-mono text-[10px] text-emerald-400">VALIDATED</span>
                          </div>
                          <p className="font-semibold text-slate-200">{doc.title}</p>
                          <p className="text-[11px] text-slate-300">
                            Signer / Owner: <strong className="text-white">{doc.memberName}</strong>
                          </p>
                          {doc.complianceVerificationCode && (
                            <p className="font-mono text-[10px] text-amber-300">
                              Ref Code: {doc.complianceVerificationCode}
                            </p>
                          )}
                          {doc.validatedByName && (
                            <p className="text-[11px] text-teal-300">
                              Validated By: {doc.validatedByName} ({doc.validatedByRole || 'Treasurer'})
                            </p>
                          )}
                          <p className="font-mono text-[10px] text-slate-400">
                            Archived: {doc.uploadedAt} • Custody: {doc.uploadedByName}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{doc.id}</span>
                </div>

                <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  {doc.title}
                </h4>

                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <p>
                    {doc.category === 'Rejected Application' ? 'Applicant / Borrower:' : 'Owner:'}{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{doc.memberName}</strong> ({doc.applicationId || doc.memberId})
                  </p>
                  <p>
                    File: <span className="font-mono text-[11px]">{doc.file.name}</span> ({doc.file.size || 'Verified'})
                  </p>
                  <p>
                    Archived / Uploaded: {doc.uploadedAt} by {doc.uploadedByName}
                  </p>
                  {doc.category === 'Rejected Application' && (
                    <div className="mt-2 rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5 text-[11px] text-rose-300 space-y-1">
                      <p>
                        <strong>Type:</strong> {doc.applicationType || 'Application'} •{' '}
                        <strong>Stage:</strong> {doc.rejectionStage || 'Committee Review'}
                      </p>
                      {doc.rejectionReason && (
                        <p>
                          <strong>Rejection Reason:</strong> {doc.rejectionReason}
                        </p>
                      )}
                      {doc.archivedAttachments && doc.archivedAttachments.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-1.5 items-center">
                          <span className="font-semibold text-rose-200">Submitted Files:</span>
                          {doc.archivedAttachments.map((att, idx) => (
                            <button
                              key={`${doc.id}-att-${idx}`}
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  title: att.name,
                                  type: att.category || 'Archived Supporting File',
                                  applicant: doc.memberName,
                                  date: doc.rejectedAt || doc.uploadedAt,
                                  attachment: att,
                                })
                              }
                              className="px-2 py-0.5 rounded bg-slate-900/70 hover:bg-rose-600/40 text-amber-300 font-medium text-[10px] border border-slate-700"
                            >
                              {att.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {doc.category === 'Signed Compliance Declaration' && doc.validatedByName && (
                    <div className="mt-2 rounded-xl bg-teal-500/10 border border-teal-500/25 p-2.5 text-[11px] text-teal-800 dark:text-teal-300 space-y-0.5">
                      <p>
                        <strong>Treasurer / Compliance Validated:</strong> {doc.validatedByName} ({doc.validatedByRole})
                      </p>
                      {doc.complianceVerificationCode && (
                        <p className="font-mono">
                          Verification Ref: {doc.complianceVerificationCode}
                        </p>
                      )}
                    </div>
                  )}
                  {doc.notes && doc.category !== 'Rejected Application' && (
                    <p className="italic text-[11px] text-slate-400 pt-1">Note: {doc.notes}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({
                        title: doc.title,
                        type: doc.category,
                        applicant: doc.memberName,
                        date: doc.uploadedAt,
                        attachment: doc.file,
                      })
                    }
                    className="bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAttachmentDocument({
                        title: doc.title,
                        type: doc.category,
                        applicantName: doc.memberName,
                        date: doc.uploadedAt,
                        attachment: doc.file,
                      })
                    }
                    className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>

                {(currentMember.role === 'System Admin' || currentMember.id === 'SYSADMIN') && onDeleteDocument && (
                  confirmDeleteId === doc.id ? (
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteDocument(doc.id);
                          setConfirmDeleteId(null);
                        }}
                        className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-slate-400 hover:text-white px-2 py-1 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(doc.id)}
                      className="text-rose-500 hover:bg-rose-500/10 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}
        </>
      )}

      {/* Upload Document Modal */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center">
                  <Upload className="w-5 h-5 mr-2 text-amber-500" />
                  Upload Confidential SACCO Document
                </h3>
                <p className="text-xs text-slate-500">
                  Stored securely and accessible only to the member and Leadership Committee.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {uploadError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 px-3 py-2.5 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-4 text-xs sm:text-sm">
              {hasVaultAccess ? (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Target Member *
                  </label>
                  <select
                    value={targetMemberId}
                    onChange={(e) => setTargetMemberId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    {selectableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  Owner: <strong>{currentMember.name}</strong> ({currentMember.id})
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Document Category *
                </label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as DocumentCategory)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Document Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. National ID Scan / Signed Agreement / 2026 Tax Form"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Select File (PDF, PNG, JPG, WEBP, GIF — max 7 MB) *
                </label>
                <input
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFilePick}
                  className="w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold"
                />
                {selectedAttachment && (
                  <p className="text-[11px] text-emerald-500 font-semibold mt-1.5">
                    Ready to upload: {selectedAttachment.name} ({selectedAttachment.size})
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Verified copy for annual audit"
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md disabled:opacity-60"
                >
                  {isSubmitting ? 'Uploading...' : 'Save to Vault'}
                </button>
              </div>
            </form>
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
    </div>
  );
};
