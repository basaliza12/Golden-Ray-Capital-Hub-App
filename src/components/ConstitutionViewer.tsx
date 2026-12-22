import React, { useEffect, useRef, useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import { CONSTITUTION_ARTICLES, SACCO_CONTACT_INFO } from '../data/mockData';
import {
  COMMITTEE_ROLES,
  ConstitutionArticle,
  ConstitutionSignature,
  SaccoContactInfo,
} from '../types';
import {
  BookOpen,
  Search,
  MapPin,
  Phone,
  Mail,
  Download,
  Eye,
  Printer,
  X,
  Edit3,
  Plus,
  Trash2,
  ShieldCheck,
  Lock,
  CheckCircle2,
  RotateCcw,
  PenTool,
  Award,
  FileSignature,
  Eraser,
} from 'lucide-react';
import { downloadConstitutionPdf, getConstitutionPdfBlobUrl } from '../utils/pdfExport';
import { setActiveSaccoContactInfo } from '../utils/saccoLetterhead';

interface ConstitutionViewerProps {
  currentMemberId?: string;
  currentMemberName?: string;
  currentMemberRole?: string;
  authToken?: string | null;
  onArticlesUpdated?: (articles: ConstitutionArticle[]) => void;
  onContactUpdated?: (info: SaccoContactInfo) => void;
}

interface EditableSubsectionDraft {
  subtitle: string;
  textBlock: string;
}

export const ConstitutionViewer: React.FC<ConstitutionViewerProps> = ({
  currentMemberId,
  currentMemberName,
  currentMemberRole,
  authToken = null,
  onArticlesUpdated,
  onContactUpdated,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const [articles, setArticles] = useState<ConstitutionArticle[]>(CONSTITUTION_ARTICLES);
  const [contactInfo, setContactInfo] = useState<SaccoContactInfo>(SACCO_CONTACT_INFO);
  const [signatures, setSignatures] = useState<ConstitutionSignature[]>([]);
  const [charterVersion, setCharterVersion] = useState('2026.1 (Ratified Charter)');
  const [lastAmendedAt, setLastAmendedAt] = useState('2026-01-15');

  // Digital Signature Capture Modal state
  const [showSignModal, setShowSignModal] = useState(false);
  const [signatureText, setSignatureText] = useState('');
  const [amendmentNote, setAmendmentNote] = useState('');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Article Edit / Add Modal state
  const [editingMode, setEditingMode] = useState<'edit' | 'create' | null>(null);
  const [originalArticleNumber, setOriginalArticleNumber] = useState<number | null>(null);
  const [draftNumber, setDraftNumber] = useState<number>(1);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContentText, setDraftContentText] = useState('');
  const [draftSubsections, setDraftSubsections] = useState<EditableSubsectionDraft[]>([]);

  // Contact / Header Edit Modal state
  const [showContactModal, setShowContactModal] = useState(false);
  const [contactDraft, setContactDraft] = useState<SaccoContactInfo>(SACCO_CONTACT_INFO);

  // Delete confirmation state
  const [confirmDeleteNumber, setConfirmDeleteNumber] = useState<number | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isAdmin = currentMemberRole === 'System Admin' || currentMemberId === 'SYSADMIN';
  const canSignCharter = Boolean(
    authToken &&
      currentMemberRole &&
      (COMMITTEE_ROLES as string[]).includes(currentMemberRole)
  );
  const signatorySlots: string[] = [...COMMITTEE_ROLES];
  const currentUserExistingSig = signatures.find((s) => s.role === currentMemberRole);

  // Fetch latest Constitution & signatures from server on mount
  useEffect(() => {
    let active = true;
    fetch('/api/constitution')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.articles) && data.articles.length > 0) {
          setArticles(data.articles);
        }
        if (data.contactInfo && typeof data.contactInfo === 'object') {
          setContactInfo(data.contactInfo);
          setActiveSaccoContactInfo(data.contactInfo);
          if (onContactUpdated) onContactUpdated(data.contactInfo);
        }
        if (Array.isArray(data.signatures)) {
          setSignatures(data.signatures);
        }
        if (typeof data.version === 'string' && data.version) {
          setCharterVersion(data.version);
        }
        if (typeof data.lastAmendedAt === 'string' && data.lastAmendedAt) {
          setLastAmendedAt(data.lastAmendedAt);
        }
      })
      .catch(() => {
        // Fallback to local constants if offline
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showPdfPreview) {
      setPdfPreviewUrl(null);
      return;
    }
    const url = getConstitutionPdfBlobUrl(articles, contactInfo, {
      signatures,
      version: charterVersion,
      lastAmendedAt,
    });
    setPdfPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [showPdfPreview, articles, contactInfo, signatures, charterVersion, lastAmendedAt]);

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const filteredArticles = articles.filter((art) => {
    if (!normalizedQuery) return true;
    return (
      art.title.toLowerCase().includes(normalizedQuery) ||
      `article ${art.number}`.includes(normalizedQuery) ||
      art.number.toString().includes(normalizedQuery) ||
      art.content.some((c) => c.toLowerCase().includes(normalizedQuery)) ||
      art.subsections?.some(
        (sub) =>
          sub.subtitle.toLowerCase().includes(normalizedQuery) ||
          sub.text.some((t) => t.toLowerCase().includes(normalizedQuery))
      )
    );
  });

  const persistConstitution = async (
    nextArticles: ConstitutionArticle[],
    nextContact: SaccoContactInfo,
    noticeText: string
  ) => {
    setSaving(true);
    setSaveError(null);
    const sortedArticles = [...nextArticles].sort((a, b) => a.number - b.number);
    setArticles(sortedArticles);
    setContactInfo(nextContact);
    setActiveSaccoContactInfo(nextContact);
    if (onContactUpdated) onContactUpdated(nextContact);
    if (onArticlesUpdated) onArticlesUpdated(sortedArticles);

    try {
      if (authToken && navigator.onLine) {
        const res = await fetch('/api/constitution', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            articles: sortedArticles,
            contactInfo: nextContact,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSaveError(data.error || 'Failed to save constitutional update on server.');
          return;
        }
        if (Array.isArray(data.articles)) setArticles(data.articles);
        if (data.contactInfo) {
          setContactInfo(data.contactInfo);
          setActiveSaccoContactInfo(data.contactInfo);
          if (onContactUpdated) onContactUpdated(data.contactInfo);
        }
        if (Array.isArray(data.signatures)) setSignatures(data.signatures);
        if (typeof data.version === 'string') setCharterVersion(data.version);
        if (typeof data.lastAmendedAt === 'string') setLastAmendedAt(data.lastAmendedAt);
      }
      setSaveSuccessNotice(noticeText);
      setTimeout(() => setSaveSuccessNotice(null), 4000);
    } catch {
      setSaveError('Saved locally; unable to reach server right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadConstitution = async () => {
    setIsDownloading(true);
    try {
      await downloadConstitutionPdf(articles, contactInfo, {
        signatures,
        version: charterVersion,
        lastAmendedAt,
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const openSignatureModal = () => {
    if (!canSignCharter) return;
    setSignatureText(currentUserExistingSig?.signatureText || currentMemberName || '');
    setAmendmentNote(
      currentUserExistingSig?.amendmentNote ||
        `Ratified ${charterVersion} (${articles.length} Articles)`
    );
    setHasDrawnStroke(false);
    setSignError(null);
    setShowSignModal(true);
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
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerCoords(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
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

  const handlePadPointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleSubmitDigitalSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canSignCharter) return;
    if (!signatureText.trim()) {
      setSignError('Please enter your typed full signature name.');
      return;
    }

    setIsSigning(true);
    setSignError(null);
    try {
      let signatureImageUrl: string | undefined;
      if (hasDrawnStroke && canvasRef.current) {
        signatureImageUrl = canvasRef.current.toDataURL('image/png');
      }

      const res = await fetch('/api/constitution/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          signatureText: signatureText.trim(),
          amendmentNote: amendmentNote.trim(),
          signatureImageUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSignError(data.error || 'Failed to record ratification signature.');
        return;
      }
      if (Array.isArray(data.signatures)) {
        setSignatures(data.signatures);
      }
      setShowSignModal(false);
      setSaveSuccessNotice(`Official digital ratification recorded for ${currentMemberRole}.`);
      setTimeout(() => setSaveSuccessNotice(null), 4000);
    } catch {
      setSignError('Network error while saving ratification signature.');
    } finally {
      setIsSigning(false);
    }
  };

  const handleRevokeSignature = async (sigId: string) => {
    if (!authToken) return;
    setRevokingId(sigId);
    try {
      const res = await fetch(`/api/constitution/signatures/${encodeURIComponent(sigId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.signatures)) {
        setSignatures(data.signatures);
        setSaveSuccessNotice('Ratification signature removed.');
        setTimeout(() => setSaveSuccessNotice(null), 4000);
      }
    } finally {
      setRevokingId(null);
    }
  };

  const openEditModal = (art: ConstitutionArticle) => {
    if (!isAdmin) return;
    setEditingMode('edit');
    setOriginalArticleNumber(art.number);
    setDraftNumber(art.number);
    setDraftTitle(art.title);
    setDraftContentText((art.content || []).join('\n'));
    setDraftSubsections(
      (art.subsections || []).map((s) => ({
        subtitle: s.subtitle,
        textBlock: s.text.join('\n'),
      }))
    );
  };

  const openCreateModal = () => {
    if (!isAdmin) return;
    const nextNum =
      articles.length > 0 ? Math.max(...articles.map((a) => a.number)) + 1 : 1;
    setEditingMode('create');
    setOriginalArticleNumber(null);
    setDraftNumber(nextNum);
    setDraftTitle('');
    setDraftContentText('');
    setDraftSubsections([]);
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingMode) return;

    const parsedContent = draftContentText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const parsedSubsections = draftSubsections
      .map((sub) => ({
        subtitle: sub.subtitle.trim() || 'Subsection',
        text: sub.textBlock
          .split('\n')
          .map((t) => t.trim())
          .filter((t) => t.length > 0),
      }))
      .filter((s) => s.text.length > 0);

    const newArticle: ConstitutionArticle = {
      number: Number(draftNumber) || 1,
      title: draftTitle.trim(),
      content: parsedContent,
      subsections: parsedSubsections.length > 0 ? parsedSubsections : undefined,
    };

    let updated: ConstitutionArticle[];
    if (editingMode === 'create') {
      const filtered = articles.filter((a) => a.number !== newArticle.number);
      updated = [...filtered, newArticle];
    } else {
      updated = articles.map((a) =>
        a.number === originalArticleNumber ? newArticle : a
      );
    }

    setEditingMode(null);
    await persistConstitution(
      updated,
      contactInfo,
      editingMode === 'create'
        ? `Article ${newArticle.number} added by System Admin.`
        : `Article ${newArticle.number} amended by System Admin.`
    );
  };

  const handleDeleteArticle = async (articleNumber: number) => {
    if (!isAdmin) return;
    const updated = articles.filter((a) => a.number !== articleNumber);
    setConfirmDeleteNumber(null);
    await persistConstitution(
      updated,
      contactInfo,
      `Article ${articleNumber} removed from Constitution by System Admin.`
    );
  };

  const handleSaveContactInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setShowContactModal(false);
    await persistConstitution(
      articles,
      contactDraft,
      'SACCO Constitution Header & Contact Information updated by System Admin.'
    );
  };

  const handleResetDefaults = async () => {
    if (!isAdmin) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (authToken && navigator.onLine) {
        const res = await fetch('/api/constitution/reset', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSaveError(data.error || 'Failed to reset Constitution on server.');
          return;
        }
        if (Array.isArray(data.articles)) {
          setArticles(data.articles);
          if (data.contactInfo) {
            setContactInfo(data.contactInfo);
            setActiveSaccoContactInfo(data.contactInfo);
            if (onContactUpdated) onContactUpdated(data.contactInfo);
          }
          if (Array.isArray(data.signatures)) setSignatures(data.signatures);
          if (typeof data.version === 'string') setCharterVersion(data.version);
          if (typeof data.lastAmendedAt === 'string') setLastAmendedAt(data.lastAmendedAt);
        }
      } else {
        setArticles(CONSTITUTION_ARTICLES);
        setContactInfo(SACCO_CONTACT_INFO);
        setActiveSaccoContactInfo(SACCO_CONTACT_INFO);
        if (onContactUpdated) onContactUpdated(SACCO_CONTACT_INFO);
      }
      setSaveSuccessNotice('Constitution restored to latest ratified baseline.');
      setTimeout(() => setSaveSuccessNotice(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Search Input Bar + Header Controls */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-5 print:hidden">
        {/* Prominent Keyword Search Bar at the Top */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-3.5" />
            <input
              type="text"
              aria-label="Search Constitution articles and sections by keyword"
              placeholder="Search Constitution articles, subsections, or keywords (e.g. Loans, Savings, Dividends, Welfare, Elections, Guarantors)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-10 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-white p-0.5"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPdfPreview(true)}
              className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3.5 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition"
            >
              <Eye className="w-4 h-4" />
              <span>Preview PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadConstitution}
              disabled={isDownloading}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? 'Preparing PDF...' : 'Download Constitution (PDF)'}</span>
            </button>
          </div>
        </div>

        {/* Title & Admin Governance Toolbar */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <BookOpen className="w-6 h-6 mr-2 text-amber-500" />
              {contactInfo.name} SACCO Constitution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Supreme Law of the SACCO • {articles.length} Articles • Motto: {contactInfo.motto} • {contactInfo.location}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {isAdmin ? (
                <span className="inline-flex items-center space-x-1.5 text-[11px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>System Admin Full Edit Rights Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Constitutional Amendments Restricted to System Admin</span>
                </span>
              )}
              {normalizedQuery && (
                <span className="text-[11px] font-semibold text-emerald-500">
                  Showing {filteredArticles.length} of {articles.length} articles matching &quot;{searchTerm}&quot;
                </span>
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setContactDraft(contactInfo);
                  setShowContactModal(true);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 transition"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-500" />
                <span>Edit Charter Header &amp; Contacts</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold shadow transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Article</span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                disabled={saving}
                className="inline-flex items-center space-x-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-500 hover:text-rose-400 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition"
                title="Reset Constitution to ratified baseline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {saveSuccessNotice && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold px-4 py-3 rounded-xl flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{saveSuccessNotice}</span>
        </div>
      )}

      {saveError && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold px-4 py-3 rounded-xl">
          {saveError}
        </div>
      )}

      {/* Contact Card */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-6 shadow-xl border border-amber-500/30 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold flex-shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Location</p>
            <p className="text-sm font-bold text-white">{contactInfo.location}</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold flex-shrink-0">
            <Phone className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Phone / WhatsApp</p>
            <p className="text-sm font-bold text-white">{contactInfo.phone}</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold flex-shrink-0">
            <Mail className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Email &amp; Website</p>
            <p className="text-sm font-bold text-white truncate">{contactInfo.email}</p>
            {contactInfo.website && (
              <p className="text-[11px] text-amber-300/90 truncate">{contactInfo.website}</p>
            )}
          </div>
        </div>
      </div>

      {/* Articles List */}
      <div className="space-y-4">
        {filteredArticles.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-2">
            <Search className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              No Constitution articles matched &quot;{searchTerm}&quot;
            </p>
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="text-xs font-bold text-amber-500 hover:underline"
            >
              Clear keyword filter
            </button>
          </div>
        ) : (
          filteredArticles.map((art) => (
            <div
              key={art.number}
              className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center space-x-3">
                  <span className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center flex-shrink-0">
                    {art.number}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Article {art.number}: {art.title}
                  </h3>
                </div>
                {isAdmin && (
                  <div className="flex items-center space-x-2 print:hidden">
                    <button
                      type="button"
                      onClick={() => openEditModal(art)}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-400 hover:text-slate-950 text-xs font-bold transition"
                      title="Edit Article (System Admin)"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Article</span>
                    </button>
                    {confirmDeleteNumber === art.number ? (
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteArticle(art.number)}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNumber(null)}
                          className="px-2 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNumber(art.number)}
                        className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500 text-rose-500 hover:text-white transition"
                        title="Delete Article (System Admin)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {art.content && art.content.length > 0 && (
                <ul className="list-disc list-inside space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-3">
                  {art.content.map((c, i) => (
                    <li key={i} className="leading-relaxed">{c}</li>
                  ))}
                </ul>
              )}

              {art.subsections && art.subsections.length > 0 && (
                <div className="space-y-3">
                  {art.subsections.map((sub, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800"
                    >
                      <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1">
                        {sub.subtitle}
                      </h4>
                      <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {sub.text.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Interactive AGM Ratification Tracking Timeline */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-6 text-white space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30">
              AGM Ratification Tracking Timeline (5-Step Sequential Workflow)
            </span>
            <h4 className="text-base font-extrabold text-white mt-1">
              Management Committee Sequential Approval Log
            </h4>
          </div>
          <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-lg border border-emerald-500/30">
            {signatures.length} / 5 Signed in Sequence
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2">
          {signatorySlots.map((role, idx) => {
            const sig = signatures.find((s) => s.role === role);
            const isSigned = Boolean(sig);
            const stepNumber = idx + 1;
            return (
              <div
                key={role}
                className={`relative rounded-xl p-3.5 border flex flex-col justify-between gap-2 transition ${
                  isSigned
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-white shadow-md'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center ${
                    isSigned ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}>
                    {stepNumber}
                  </span>
                  {isSigned ? (
                    <span className="text-[10px] font-bold text-emerald-400 flex items-center space-x-0.5">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>RATIFIED</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-400/90">
                      PENDING
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white uppercase tracking-wider">
                    {role}
                  </p>
                  {isSigned && sig ? (
                    <div className="mt-1.5 space-y-0.5 text-[11px]">
                      <p className="font-bold text-emerald-300 truncate">{sig.signerName}</p>
                      <p className="font-mono text-[10px] text-slate-300">
                        {sig.signedAt.slice(0, 16).replace('T', ' ')}
                      </p>
                      <p className="font-mono text-[9px] text-amber-300 truncate">
                        Ref: {sig.verificationCode}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] italic text-slate-500 mt-1">
                      Awaiting step {stepNumber} sign-off
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Executive Committee Ratification & Digital Signatures Block */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30 text-[11px] font-bold">
                <Award className="w-3.5 h-3.5" />
                <span>Charter Version: {charterVersion}</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Last Amended: {lastAmendedAt}
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
                  signatures.length > 0
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                }`}
              >
                {signatures.length} of {signatorySlots.length} Executive Sign-offs
              </span>
            </div>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center mt-2">
              <FileSignature className="w-5 h-5 mr-2 text-amber-500" />
              Executive Committee Ratification &amp; Digital Signature Block
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Duly elected Executive Committee officers sign below to attest and ratify constitutional amendments on behalf of SACCO members. All verified signatures automatically embed into the exported Constitution PDF.
            </p>
          </div>

          {canSignCharter ? (
            <button
              type="button"
              onClick={openSignatureModal}
              className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition print:hidden whitespace-nowrap"
            >
              <PenTool className="w-4 h-4" />
              <span>
                {currentUserExistingSig
                  ? `Update Signature (${currentMemberRole})`
                  : `Sign as ${currentMemberRole}`}
              </span>
            </button>
          ) : (
            <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl print:hidden">
              <Lock className="w-3.5 h-3.5" />
              <span>Executive Officers Sign-off Required</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {signatorySlots.map((roleSlot) => {
            const sig = signatures.find((s) => s.role === roleSlot);
            const canRevoke = Boolean(sig && authToken && isAdmin);

            return (
              <div
                key={roleSlot}
                className={`rounded-xl p-4 border flex flex-col justify-between gap-3 transition ${
                  sig
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : 'bg-slate-50 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                      {roleSlot}
                    </span>
                    {sig ? (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-bold border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>RATIFIED</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-semibold">
                        AWAITING SIGN-OFF
                      </span>
                    )}
                  </div>

                  {sig ? (
                    <div className="space-y-2">
                      {sig.signatureImageUrl ? (
                        <div className="bg-white rounded-lg border border-slate-200 p-2 h-16 flex items-center justify-center overflow-hidden">
                          <img
                            src={sig.signatureImageUrl}
                            alt={`${sig.signerName} digital signature`}
                            className="max-h-12 object-contain"
                          />
                        </div>
                      ) : (
                        <div className="bg-slate-100 dark:bg-slate-950/60 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-3 text-center">
                          <span className="font-serif italic text-base font-bold text-slate-800 dark:text-amber-300">
                            /s/ {sig.signatureText}
                          </span>
                        </div>
                      )}

                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-slate-800 dark:text-slate-100">
                          {sig.signerName}{' '}
                          <span className="font-mono text-[10px] text-slate-500">({sig.signerId})</span>
                        </p>
                        <p className="font-mono text-[10px] text-slate-500">
                          Signed: {sig.signedAt.slice(0, 16).replace('T', ' ')} UTC
                        </p>
                        <p className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                          Ref: {sig.verificationCode}
                        </p>
                        {sig.amendmentNote && (
                          <p className="text-[11px] italic text-slate-500 dark:text-slate-400 pt-1">
                            &ldquo;{sig.amendmentNote}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-5 text-center space-y-1">
                      <div className="border-b border-dashed border-slate-300 dark:border-slate-700 w-4/5 mx-auto mb-2" />
                      <p className="text-[11px] font-medium text-slate-400">
                        Executive signature pending for current charter revision
                      </p>
                    </div>
                  )}
                </div>

                {canRevoke && sig && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex justify-end print:hidden">
                    <button
                      type="button"
                      disabled={revokingId === sig.id}
                      onClick={() => handleRevokeSignature(sig.id)}
                      className="text-[11px] font-semibold text-rose-500 hover:text-rose-400 flex items-center space-x-1 disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{revokingId === sig.id ? 'Removing...' : 'Revoke Sign-off'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Executive Digital Signature Modal */}
      {showSignModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center">
                  <PenTool className="w-4 h-4 mr-2 text-emerald-500" />
                  Official Constitutional Ratification Sign-Off
                </h3>
                <p className="text-xs text-slate-500">
                  Signing Office: <strong className="text-amber-500">{currentMemberRole}</strong> • {charterVersion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {signError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 px-3 py-2 rounded-xl text-xs font-semibold">
                {signError}
              </div>
            )}

            <form onSubmit={handleSubmitDigitalSignature} className="space-y-4 text-xs sm:text-sm">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Typed Legal Signature / Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  placeholder="Enter your full official name"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Handwritten Signature Pad (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={clearSignaturePad}
                    className="text-[11px] font-semibold text-amber-500 hover:text-amber-400 flex items-center space-x-1"
                  >
                    <Eraser className="w-3 h-3" />
                    <span>Clear Pad</span>
                  </button>
                </div>
                <div className="bg-white rounded-xl border-2 border-dashed border-slate-300 overflow-hidden">
                  <canvas
                    ref={canvasRef}
                    width={460}
                    height={120}
                    onPointerDown={handlePadPointerDown}
                    onPointerMove={handlePadPointerMove}
                    onPointerUp={handlePadPointerUp}
                    onPointerCancel={handlePadPointerUp}
                    className="w-full h-28 touch-none cursor-crosshair block"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Sign above with mouse, trackpad, or touch — or leave blank to use your verified typed electronic signature.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Ratification / Amendment Attestation Note
                </label>
                <input
                  type="text"
                  maxLength={280}
                  value={amendmentNote}
                  onChange={(e) => setAmendmentNote(e.target.value)}
                  placeholder="e.g. Ratified General Assembly Amendments Articles 1–23"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowSignModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSigning}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow disabled:opacity-60 flex items-center space-x-1.5"
                >
                  <FileSignature className="w-4 h-4" />
                  <span>{isSigning ? 'Recording...' : 'Record Official Signature'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Article Add/Edit Modal */}
      {editingMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {editingMode === 'create'
                    ? 'ADD NEW CONSTITUTION ARTICLE'
                    : `EDIT CONSTITUTION ARTICLE ${originalArticleNumber}`}
                </h3>
                <p className="text-xs text-slate-500">
                  System Admin Exclusive Constitutional Authority
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMode(null)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveArticle} className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Article # *
                  </label>
                  <FormattedNumberInput
                    min={1}
                    required
                    value={draftNumber}
                    onValueChange={(num) => setDraftNumber(num)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Article Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="e.g. LOANS AND INTEREST"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Article Clauses (One clause per line; leave empty if using only Subsections)
                </label>
                <textarea
                  rows={5}
                  value={draftContentText}
                  onChange={(e) => setDraftContentText(e.target.value)}
                  placeholder="Enter main clauses, one per line..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs"
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Subsections ({draftSubsections.length})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSubsections((prev) => [
                        ...prev,
                        { subtitle: `${draftNumber}.${prev.length + 1} SUBSECTION TITLE`, textBlock: '' },
                      ])
                    }
                    className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-500 hover:text-slate-950 text-xs font-bold transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Subsection</span>
                  </button>
                </div>

                {draftSubsections.map((sub, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={sub.subtitle}
                        onChange={(e) =>
                          setDraftSubsections((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, subtitle: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Subsection heading (e.g. 4.1 ELIGIBILITY)"
                        className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSubsections((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15"
                        title="Remove Subsection"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={sub.textBlock}
                      onChange={(e) =>
                        setDraftSubsections((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, textBlock: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Subsection items, one per line..."
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-xs"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingMode(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Constitutional Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Header & Contact Info Edit Modal */}
      {showContactModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Edit Constitution Header &amp; Contact Information
                </h3>
                <p className="text-xs text-slate-500">
                  Changes apply live to the Constitution tab and exported PDF
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveContactInfo} className="space-y-3 text-xs sm:text-sm">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">SACCO Name *</label>
                <input
                  type="text"
                  required
                  value={contactDraft.name}
                  onChange={(e) => setContactDraft({ ...contactDraft, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">SACCO Motto *</label>
                <input
                  type="text"
                  required
                  value={contactDraft.motto}
                  onChange={(e) => setContactDraft({ ...contactDraft, motto: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Location *</label>
                <input
                  type="text"
                  required
                  value={contactDraft.location}
                  onChange={(e) => setContactDraft({ ...contactDraft, location: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone / WhatsApp *</label>
                <input
                  type="text"
                  required
                  value={contactDraft.phone}
                  onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={contactDraft.email}
                    onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Website</label>
                  <input
                    type="text"
                    value={contactDraft.website}
                    onChange={(e) => setContactDraft({ ...contactDraft, website: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowContactModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow"
                >
                  Save Charter Details
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Constitution PDF Preview Modal */}
      {showPdfPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {contactInfo.name} SACCO Constitution (PDF Preview)
                </h3>
                <p className="text-xs text-slate-500">Exact export matching Constitution tab content</p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleDownloadConstitution}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPdfPreview(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {pdfPreviewUrl && (
              <iframe
                src={pdfPreviewUrl}
                title="SACCO Constitution PDF"
                className="w-full h-[70vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
