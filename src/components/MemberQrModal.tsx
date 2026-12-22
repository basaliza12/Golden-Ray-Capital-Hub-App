import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { Member } from '../types';
import { generateMemberQrDataUrl } from '../utils/qrCode';

export interface MemberQrModalProps {
  member: Member | null;
  isOpen: boolean;
  onClose: () => void;
  saccoName?: string;
}

type QrPayloadMode = 'id' | 'profile';

const STATUS_STYLE: Record<
  Member['status'],
  { label: string; badge: string; icon: React.ReactNode }
> = {
  Active: {
    label: 'Verified Active',
    badge:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
  },
  Pending: {
    label: 'Pending Activation',
    badge:
      'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    icon: <UserCheck className="w-3.5 h-3.5 shrink-0" />,
  },
  Suspended: {
    label: 'Suspended',
    badge:
      'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0" />,
  },
  Blacklisted: {
    label: 'Blacklisted',
    badge:
      'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
    icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0" />,
  },
};

function buildInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const MemberQrModal: React.FC<MemberQrModalProps> = ({
  member,
  isOpen,
  onClose,
  saccoName = 'Takaful SACCO',
}) => {
  const [mode, setMode] = useState<QrPayloadMode>('id');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'id' | 'payload' | null>(null);

  const issuedDate = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const qrPayload = useMemo(() => {
    if (!member) return '';
    if (mode === 'id') {
      return (member.id || '').trim();
    }
    const roleLabel =
      member.role === 'Coordinator'
        ? 'Coordinator / Publicity Officer'
        : member.role;
    const lines = [
      `${saccoName} — Member Verification`,
      `ID: ${member.id}`,
      `Name: ${member.name}`,
      member.admissionNo ? `Admission No: ${member.admissionNo}` : null,
      `Role: ${roleLabel}`,
      `Share Tier: ${member.tier}`,
      `Status: ${member.status}`,
      member.joinedDate ? `Joined: ${member.joinedDate}` : null,
      `Issued: ${issuedDate}`,
    ].filter(Boolean);
    return lines.join('\n');
  }, [member, mode, saccoName, issuedDate]);

  useEffect(() => {
    if (!isOpen || !member || !qrPayload) return;
    let cancelled = false;
    setIsGenerating(true);
    setErrorMsg(null);
    generateMemberQrDataUrl(qrPayload, 320)
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setIsGenerating(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Unable to generate QR code right now.');
          setIsGenerating(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, member, qrPayload]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const handleCopy = async (kind: 'id' | 'payload') => {
    if (!member) return;
    const value = kind === 'id' ? member.id : qrPayload;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl || !member) return;
    const safeId = member.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const suffix = mode === 'id' ? 'checkin-qr' : 'verification-qr';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${safeId}-${suffix}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const statusMeta = member ? STATUS_STYLE[member.status] || STATUS_STYLE.Active : STATUS_STYLE.Active;

  return (
    <AnimatePresence>
      {isOpen && member && (
        <motion.div
          key="member-qr-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-qr-modal-title"
        >
          <motion.div
            key="member-qr-sheet"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl overflow-hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/70 shadow-2xl dark:shadow-[0_28px_60px_-16px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.08)]"
          >
            {/* Subtle top glass sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none h-px w-full bg-gradient-to-r from-transparent via-amber-400/60 to-transparent"
            />

            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3.5 border-b border-slate-200/70 dark:border-slate-800/80">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="member-qr-modal-title"
                    className="text-base font-bold text-slate-900 dark:text-white tracking-tight truncate"
                  >
                    Member QR Verification
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Scan with any mobile camera for instant check-in
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0"
                aria-label="Close QR verification modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-4">
              {/* Member Identity Strip */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/55 border border-slate-200/70 dark:border-slate-700/60">
                {member.avatarUrl ? (
                  <img
                    src={member.avatarUrl}
                    alt={member.name}
                    className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-bold text-sm flex items-center justify-center shrink-0">
                    {buildInitials(member.name)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {member.name}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {member.id}
                    {member.admissionNo ? ` · ${member.admissionNo}` : ''}
                    {` · ${member.tier}`}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 ${statusMeta.badge}`}
                >
                  {statusMeta.icon}
                  <span>{statusMeta.label}</span>
                </span>
              </div>

              {/* Scan Mode Switcher */}
              <div
                className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60"
                role="tablist"
                aria-label="QR Code Mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'id'}
                  onClick={() => setMode('id')}
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    mode === 'id'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Check-in ID
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'profile'}
                  onClick={() => setMode('profile')}
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    mode === 'profile'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Verification Profile
                </button>
              </div>

              {/* High-Contrast Scannable QR Stage */}
              <div className="flex flex-col items-center">
                <div
                  data-qr-surface="true"
                  className="relative p-4 rounded-2xl bg-white border border-slate-200 shadow-inner"
                >
                  {/* Subtle scanner corner ticks */}
                  <span
                    aria-hidden="true"
                    className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-amber-500/80 rounded-tl-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-amber-500/80 rounded-tr-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-amber-500/80 rounded-bl-sm"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-amber-500/80 rounded-br-sm"
                  />

                  <div className="w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center">
                    {isGenerating ? (
                      <div className="w-full h-full rounded-xl bg-slate-100 animate-pulse flex items-center justify-center text-xs text-slate-500 font-medium">
                        Generating QR...
                      </div>
                    ) : errorMsg ? (
                      <div className="text-center px-4 text-xs text-rose-600 font-medium">
                        {errorMsg}
                      </div>
                    ) : (
                      <img
                        src={qrDataUrl}
                        alt={`QR code for ${member.name} (${member.id})`}
                        className="w-full h-full object-contain rounded-lg select-none"
                      />
                    )}
                  </div>
                </div>

                <p className="mt-2.5 text-[11px] text-center text-slate-500 dark:text-slate-400">
                  {mode === 'id'
                    ? `Encodes member ID "${member.id}" for fast meeting attendance & ledger lookup.`
                    : `Encodes full verified member snapshot issued on ${issuedDate}.`}
                </p>
              </div>

              {/* Action Controls */}
              <div className="grid grid-cols-3 gap-2 pt-1 print:hidden">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!qrDataUrl || isGenerating}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-semibold text-xs transition whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Save PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(mode === 'id' ? 'id' : 'payload')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold text-xs transition whitespace-nowrap"
                >
                  {copiedKey ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>{mode === 'id' ? 'Copy ID' : 'Copy Info'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold text-xs transition whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  <span>Print</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
