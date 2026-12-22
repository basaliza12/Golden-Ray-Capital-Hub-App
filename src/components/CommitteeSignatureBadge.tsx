import React, { useId, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stamp,
} from 'lucide-react';
import { Member, MemberRole } from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';

export interface ResolvedCommitteeSignatory {
  role: MemberRole;
  roleLabel: string;
  name: string;
  memberId: string;
  digitalSignature: string;
  verificationHash: string;
  isVerified: boolean;
  joinedDate?: string;
}

export type DigitalSealStyle =
  | 'gold_seal'
  | 'emerald_notary'
  | 'navy_executive'
  | 'crimson_audit';

export interface DigitalSealConfig {
  sealStyle: DigitalSealStyle;
  sealTextTop: string;
  sealTextBottom: string;
  stampOverlayText: string;
  watermarkOpacity: number;
  watermarkAngle: number;
  includeWatermark: boolean;
  includeSignatoryMicroStamp: boolean;
  customSerial?: string;
  issuedDate?: string;
}

export const DEFAULT_DIGITAL_SEAL_CONFIG: DigitalSealConfig = {
  sealStyle: 'gold_seal',
  sealTextTop: 'GOLDEN RAY CAPITAL HUB SACCO',
  sealTextBottom: 'OFFICIAL DIGITAL SEAL · VERIFIED',
  stampOverlayText: 'VERIFIED & SEALED',
  watermarkOpacity: 0.09,
  watermarkAngle: -24,
  includeWatermark: true,
  includeSignatoryMicroStamp: true,
};

export interface SealPaletteMeta {
  id: DigitalSealStyle;
  label: string;
  primaryHex: string;
  accentHex: string;
  inkHex: string;
  surfaceClass: string;
  borderClass: string;
  pillClass: string;
  primaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  tintRgb: [number, number, number];
}

export const DIGITAL_SEAL_PALETTES: Record<DigitalSealStyle, SealPaletteMeta> = {
  gold_seal: {
    id: 'gold_seal',
    label: 'Royal Gold Seal',
    primaryHex: '#b45309',
    accentHex: '#d97706',
    inkHex: '#0f172a',
    surfaceClass: 'bg-amber-50/50',
    borderClass: 'border-amber-600',
    pillClass: 'bg-amber-600 text-white border-amber-700',
    primaryRgb: [180, 83, 9],
    accentRgb: [217, 119, 6],
    tintRgb: [250, 240, 224],
  },
  emerald_notary: {
    id: 'emerald_notary',
    label: 'Emerald Treasury',
    primaryHex: '#047857',
    accentHex: '#10b981',
    inkHex: '#064e3b',
    surfaceClass: 'bg-emerald-50/50',
    borderClass: 'border-emerald-700',
    pillClass: 'bg-emerald-700 text-white border-emerald-800',
    primaryRgb: [4, 120, 87],
    accentRgb: [16, 185, 129],
    tintRgb: [228, 246, 238],
  },
  navy_executive: {
    id: 'navy_executive',
    label: 'Navy Charter',
    primaryHex: '#1e3a8a',
    accentHex: '#2563eb',
    inkHex: '#0f172a',
    surfaceClass: 'bg-blue-50/45',
    borderClass: 'border-blue-900',
    pillClass: 'bg-blue-900 text-white border-blue-950',
    primaryRgb: [30, 58, 138],
    accentRgb: [37, 99, 235],
    tintRgb: [232, 239, 250],
  },
  crimson_audit: {
    id: 'crimson_audit',
    label: 'Crimson Audit',
    primaryHex: '#9f1239',
    accentHex: '#e11d48',
    inkHex: '#4c0519',
    surfaceClass: 'bg-rose-50/45',
    borderClass: 'border-rose-800',
    pillClass: 'bg-rose-800 text-white border-rose-900',
    primaryRgb: [159, 18, 57],
    accentRgb: [225, 29, 72],
    tintRgb: [250, 234, 238],
  },
};

export function generateDeterministicSealSerial(seed: string): string {
  const clean = (seed || 'GRCH').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hexA = ((hash >>> 0) % 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const hexB = (((hash >>> 16) ^ clean.length * 131) >>> 0).toString(36).toUpperCase().slice(0, 4).padStart(4, '0');
  return `SEAL-${clean.slice(-4).padStart(4, 'X')}-${hexA}-${hexB}`;
}

export function generateRandomSealNonce(): string {
  const randA = Math.floor(1000 + Math.random() * 8999).toString(16).toUpperCase().padStart(4, '0');
  const randB = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `GRCH-SEAL-${randA}-${randB}`;
}

const ROLE_DISPLAY_LABELS: Record<MemberRole, string> = {
  Chairperson: 'Executive Chairperson',
  'Vice Chairperson': 'Vice Chairperson',
  Secretary: 'General Secretary',
  Treasurer: 'SACCO Treasurer',
  Coordinator: 'Coordinator/Publicity Officer',
  Member: 'SACCO Member',
};

export function resolveCommitteeSignatory(
  role: MemberRole,
  members: Member[] = [],
  opts?: {
    fallbackName?: string;
    roleLabel?: string;
    approved?: boolean;
  }
): ResolvedCommitteeSignatory {
  const officer =
    members.find(
      (m) => m.id !== 'SYSADMIN' && m.role === role && m.status !== 'Suspended'
    ) || members.find((m) => m.id !== 'SYSADMIN' && m.role === role);

  const name =
    officer?.name || opts?.fallbackName || ROLE_DISPLAY_LABELS[role] || role;
  const memberId = officer?.id || 'PENDING-REG';
  const cleanId = memberId.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const verificationHash =
    officer?.digitalSignatureHash ||
    (officer
      ? `SIG-${cleanId}-${role.slice(0, 3).toUpperCase()}`
      : `PENDING-${role.slice(0, 3).toUpperCase()}`);

  return {
    role,
    roleLabel: opts?.roleLabel || ROLE_DISPLAY_LABELS[role] || role,
    name,
    memberId,
    digitalSignature: officer?.digitalSignature || name,
    verificationHash,
    isVerified: Boolean(officer) && (opts?.approved ?? true),
    joinedDate: officer?.joinedDate,
  };
}

function buildSealSvgMarkup(opts: {
  topPathId: string;
  bottomPathId: string;
  config: DigitalSealConfig;
  serial: string;
  issuedDate: string;
  verified: boolean;
  sizePx?: number;
}): string {
  const palette = DIGITAL_SEAL_PALETTES[opts.config.sealStyle];
  const color = opts.verified ? palette.primaryHex : '#64748b';
  const accent = opts.verified ? palette.accentHex : '#94a3b8';
  const brand = resolveSaccoBrand();
  const topText = (
    opts.config.sealTextTop === DEFAULT_DIGITAL_SEAL_CONFIG.sealTextTop
      ? brand.name
      : opts.config.sealTextTop || brand.name
  ).toUpperCase();
  const bottomText = (opts.config.sealTextBottom || 'OFFICIAL DIGITAL SEAL · VERIFIED').toUpperCase();
  const stampText = (opts.config.stampOverlayText || 'VERIFIED & SEALED').toUpperCase().slice(0, 22);
  const size = opts.sizePx ?? 160;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="${size}" height="${size}" role="img" aria-label="Official SACCO Digital Seal">
    <defs>
      <path id="${opts.topPathId}" d="M 32,110 A 78,78 0 1,1 188,110" />
      <path id="${opts.bottomPathId}" d="M 30,114 A 80,80 0 0,0 190,114" />
    </defs>
    <circle cx="110" cy="110" r="102" fill="#ffffff" fill-opacity="0.96" stroke="${color}" stroke-width="3.5" />
    <circle cx="110" cy="110" r="95" fill="none" stroke="${accent}" stroke-width="1.4" stroke-dasharray="3.5 2.5" />
    <circle cx="110" cy="110" r="64" fill="none" stroke="${color}" stroke-width="2" />
    <circle cx="110" cy="110" r="59" fill="none" stroke="${accent}" stroke-width="0.9" stroke-dasharray="2 2" />
    <text fill="${color}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="10.2" font-weight="800" letter-spacing="1.8">
      <textPath href="#${opts.topPathId}" startOffset="50%" text-anchor="middle">${escapeXml(topText)}</textPath>
    </text>
    <text fill="${color}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="8.6" font-weight="800" letter-spacing="1.5">
      <textPath href="#${opts.bottomPathId}" startOffset="50%" text-anchor="middle">${escapeXml(bottomText)}</textPath>
    </text>
    <polygon points="110,60 113.5,67 121,67.8 115.2,72.8 116.8,80.2 110,76.3 103.2,80.2 104.8,72.8 99,67.8 106.5,67" fill="${accent}" />
    <text x="110" y="92" text-anchor="middle" fill="${palette.inkHex}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="8.5" font-weight="900" letter-spacing="1.1">COMMON SEAL</text>
    <g transform="rotate(-7 110 111)">
      <rect x="34" y="97" width="152" height="26" rx="4" fill="#ffffff" fill-opacity="0.95" stroke="${color}" stroke-width="2.2" />
      <rect x="37" y="100" width="146" height="20" rx="2.5" fill="${color}" fill-opacity="0.09" stroke="${accent}" stroke-width="0.8" />
      <text x="110" y="113.5" text-anchor="middle" fill="${color}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="10.2" font-weight="900" letter-spacing="1.4">${escapeXml(stampText)}</text>
    </g>
    <text x="110" y="137" text-anchor="middle" fill="${palette.inkHex}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="7.4" font-weight="700">${escapeXml(opts.serial.slice(0, 22))}</text>
    <text x="110" y="149" text-anchor="middle" fill="#475569" font-family="ui-monospace, SFMono-Regular, monospace" font-size="7.2" font-weight="600">${escapeXml(opts.issuedDate)}</text>
  </svg>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface OfficialDigitalSealProps {
  config?: Partial<DigitalSealConfig>;
  serialSeed: string;
  issuedDate?: string;
  verified?: boolean;
  compact?: boolean;
  showCardFrame?: boolean;
}

export const OfficialDigitalSeal: React.FC<OfficialDigitalSealProps> = ({
  config,
  serialSeed,
  issuedDate,
  verified = true,
  compact = false,
  showCardFrame = true,
}) => {
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const merged: DigitalSealConfig = { ...DEFAULT_DIGITAL_SEAL_CONFIG, ...config };
  const palette = DIGITAL_SEAL_PALETTES[merged.sealStyle];
  const serial = merged.customSerial?.trim() || generateDeterministicSealSerial(serialSeed);
  const dateLabel = merged.issuedDate || issuedDate || new Date().toISOString().split('T')[0];
  const sizePx = compact ? 102 : 124;

  const topId = `seal-top-${rawUid}`;
  const bottomId = `seal-bot-${rawUid}`;
  const svgMarkup = buildSealSvgMarkup({
    topPathId: topId,
    bottomPathId: bottomId,
    config: merged,
    serial,
    issuedDate: dateLabel,
    verified,
    sizePx,
  });

  const sealSvg = (
    <div
      className="inline-flex items-center justify-center shrink-0"
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );

  if (!showCardFrame) {
    return sealSvg;
  }

  return (
    <div
      className={`rounded-xl border-2 ${
        verified ? `${palette.borderClass} ${palette.surfaceClass}` : 'border-slate-300 bg-slate-50'
      } ${compact ? 'p-2' : 'p-2.5'} flex flex-col items-center justify-center text-center gap-1`}
    >
      {sealSvg}
      <div className="text-[8.5px] font-mono font-bold text-slate-600 leading-tight">
        <span className="uppercase">{verified ? 'Cryptographic Seal Active' : 'Pending Full Seal'}</span>
      </div>
    </div>
  );
};

interface CertificateWatermarkOverlayProps {
  config?: Partial<DigitalSealConfig>;
  serialSeed: string;
  secondaryCode?: string;
}

export const CertificateWatermarkOverlay: React.FC<CertificateWatermarkOverlayProps> = ({
  config,
  serialSeed,
  secondaryCode,
}) => {
  const merged: DigitalSealConfig = { ...DEFAULT_DIGITAL_SEAL_CONFIG, ...config };
  if (!merged.includeWatermark) return null;

  const palette = DIGITAL_SEAL_PALETTES[merged.sealStyle];
  const serial = merged.customSerial?.trim() || generateDeterministicSealSerial(serialSeed);
  const opacity = Math.min(0.28, Math.max(0.03, merged.watermarkOpacity ?? 0.09));
  const angle = Math.min(0, Math.max(-45, merged.watermarkAngle ?? -24));
  const stampText = (merged.stampOverlayText || 'VERIFIED & SEALED').toUpperCase();

  return (
    <div
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0 flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Center concentric SACCO guilloche watermark crest */}
      <svg
        viewBox="0 0 360 360"
        className="w-[330px] h-[330px] sm:w-[410px] sm:h-[410px]"
        style={{ opacity }}
      >
        <circle
          cx="180"
          cy="180"
          r="165"
          fill="none"
          stroke={palette.primaryHex}
          strokeWidth="5"
        />
        <circle
          cx="180"
          cy="180"
          r="152"
          fill="none"
          stroke={palette.accentHex}
          strokeWidth="2"
          strokeDasharray="6 4"
        />
        <circle
          cx="180"
          cy="180"
          r="112"
          fill="none"
          stroke={palette.primaryHex}
          strokeWidth="2.5"
        />
        <polygon
          points="180,84 190,111 218,113 196,131 203,158 180,143 157,158 164,131 142,113 170,111"
          fill={palette.accentHex}
          fillOpacity="0.45"
        />
        <text
          x="180"
          y="206"
          textAnchor="middle"
          fill={palette.primaryHex}
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fontSize="16"
          fontWeight="900"
          letterSpacing="3"
        >
          {resolveSaccoBrand().name}
        </text>
        <text
          x="180"
          y="228"
          textAnchor="middle"
          fill={palette.primaryHex}
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          fontSize="11"
          fontWeight="800"
          letterSpacing="2"
        >
          {serial}
        </text>
      </svg>

      {/* Tilted diagonal verification stamp overlay */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{
          transform: `rotate(${angle}deg)`,
          opacity: Math.min(0.32, opacity * 1.45),
        }}
      >
        <div
          className="border-4 rounded-xl px-8 py-3 text-center"
          style={{
            borderColor: palette.primaryHex,
            color: palette.primaryHex,
            backgroundColor: 'rgba(255,255,255,0.18)',
          }}
        >
          <p className="text-2xl sm:text-3xl font-black uppercase tracking-[0.22em] whitespace-nowrap">
            {stampText}
          </p>
          <p className="text-[10px] sm:text-xs font-mono font-bold tracking-[0.18em] mt-1 whitespace-nowrap">
            {(merged.sealTextTop === DEFAULT_DIGITAL_SEAL_CONFIG.sealTextTop
              ? resolveSaccoBrand().name
              : merged.sealTextTop || resolveSaccoBrand().name
            ).toUpperCase()} · {secondaryCode || serial}
          </p>
        </div>
      </div>
    </div>
  );
};

interface CommitteeSignatureBadgeProps {
  signatory: ResolvedCommitteeSignatory;
  attestationDate?: string;
  compact?: boolean;
  sealConfig?: Partial<DigitalSealConfig>;
  showMicroSeal?: boolean;
}

export const CommitteeSignatureBadge: React.FC<CommitteeSignatureBadgeProps> = ({
  signatory,
  attestationDate,
  compact = false,
  sealConfig,
  showMicroSeal = true,
}) => {
  const mergedConfig: DigitalSealConfig = {
    ...DEFAULT_DIGITAL_SEAL_CONFIG,
    ...sealConfig,
  };
  const palette = DIGITAL_SEAL_PALETTES[mergedConfig.sealStyle];
  const enableMicroSeal =
    showMicroSeal && mergedConfig.includeSignatoryMicroStamp !== false;
  const roleShort = signatory.role
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border ${
        signatory.isVerified
          ? 'border-emerald-300 bg-emerald-50/40'
          : 'border-slate-300 bg-slate-50/60'
      } ${compact ? 'p-2.5' : 'p-3'} flex flex-col justify-between space-y-2 text-left`}
    >
      {/* Micro Notary Digital Seal Stamp in card corner */}
      {enableMicroSeal && (
        <div
          className="pointer-events-none select-none absolute -right-1.5 bottom-4 opacity-25"
          aria-hidden="true"
        >
          <svg viewBox="0 0 64 64" className="w-12 h-12">
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="none"
              stroke={signatory.isVerified ? palette.primaryHex : '#94a3b8'}
              strokeWidth="2.4"
            />
            <circle
              cx="32"
              cy="32"
              r="23"
              fill="none"
              stroke={signatory.isVerified ? palette.accentHex : '#cbd5e1'}
              strokeWidth="1.1"
              strokeDasharray="2.5 2"
            />
            <text
              x="32"
              y="28"
              textAnchor="middle"
              fill={signatory.isVerified ? palette.primaryHex : '#64748b'}
              fontSize="7"
              fontWeight="900"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
            >
              {signatory.isVerified ? 'SEALED' : 'PEND'}
            </text>
            <text
              x="32"
              y="38"
              textAnchor="middle"
              fill={signatory.isVerified ? palette.primaryHex : '#64748b'}
              fontSize="8.5"
              fontWeight="900"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {roleShort}
            </text>
          </svg>
        </div>
      )}

      {/* Top verification pill */}
      <div className="relative z-10 flex items-center justify-between gap-1.5">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
            signatory.isVerified
              ? 'bg-emerald-600 text-white border-emerald-700'
              : 'bg-amber-100 text-amber-800 border-amber-300'
          }`}
        >
          {signatory.isVerified ? (
            <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
          ) : (
            <Clock className="w-2.5 h-2.5 shrink-0" />
          )}
          <span>{signatory.isVerified ? 'Verified Digital Sig' : 'Seal Pending'}</span>
        </span>
        {signatory.isVerified && (
          <CheckCircle2
            className="w-3.5 h-3.5 text-emerald-600 shrink-0"
            aria-hidden="true"
          />
        )}
      </div>

      {/* Cursive Digital Signature Display */}
      <div className="relative z-10 border-b border-slate-300 pb-1.5 pt-0.5 min-h-[28px] flex items-end">
        <span className="font-serif italic font-semibold text-sm text-slate-900 leading-tight truncate pr-6">
          {signatory.digitalSignature}
        </span>
      </div>

      {/* Officer Name, Role & Cryptographic Verification Hash */}
      <div className="relative z-10 space-y-0.5">
        <p className="font-bold text-slate-900 text-xs leading-tight truncate">
          {signatory.name}
        </p>
        <p className="text-[10px] font-semibold text-slate-600 leading-tight">
          {signatory.roleLabel}
        </p>
        <div className="pt-1 flex flex-wrap items-center justify-between gap-1 text-[9px] font-mono text-slate-500">
          <span
            className={
              signatory.isVerified
                ? 'text-emerald-700 font-bold'
                : 'text-slate-500'
            }
          >
            {signatory.verificationHash}
          </span>
          <span>
            {signatory.memberId !== 'PENDING-REG' ? signatory.memberId : ''}
            {attestationDate ? ` · ${attestationDate}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

interface DigitalSealStampGeneratorProps {
  config: DigitalSealConfig;
  onChange: (next: DigitalSealConfig) => void;
  serialSeed: string;
  issuedDate?: string;
  defaultStampText?: string;
  onClose?: () => void;
}

const STAMP_VERDICT_PRESETS = [
  'VERIFIED & SEALED',
  'ADMITTED & REGISTERED',
  'SHARE CAPITAL VERIFIED',
  'BOARD APPROVED LOAN',
  'LOAN SETTLED & CLEARED',
  'TREASURY CERTIFIED',
];

export const DigitalSealStampGenerator: React.FC<DigitalSealStampGeneratorProps> = ({
  config,
  onChange,
  serialSeed,
  issuedDate,
  defaultStampText = 'VERIFIED & SEALED',
  onClose,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const effectiveSerial =
    config.customSerial?.trim() || generateDeterministicSealSerial(serialSeed);
  const effectiveDate =
    config.issuedDate || issuedDate || new Date().toISOString().split('T')[0];

  const handleDownloadSvg = () => {
    const svgText = buildSealSvgMarkup({
      topPathId: `dl-top-${uid}`,
      bottomPathId: `dl-bot-${uid}`,
      config,
      serial: effectiveSerial,
      issuedDate: effectiveDate,
      verified: true,
      sizePx: 440,
    });
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `SACCO_Digital_Seal_${effectiveSerial}.svg`;
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloadMsg('SVG stamp downloaded');
    setTimeout(() => setDownloadMsg(null), 2500);
  };

  const handleDownloadPng = () => {
    const svgText = buildSealSvgMarkup({
      topPathId: `png-top-${uid}`,
      bottomPathId: `png-bot-${uid}`,
      config,
      serial: effectiveSerial,
      issuedDate: effectiveDate,
      verified: true,
      sizePx: 512,
    });
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = window.document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 512, 512);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob);
            const link = window.document.createElement('a');
            link.href = pngUrl;
            link.download = `SACCO_Digital_Seal_${effectiveSerial}.png`;
            window.document.body.appendChild(link);
            link.click();
            window.document.body.removeChild(link);
            URL.revokeObjectURL(pngUrl);
            setDownloadMsg('PNG stamp downloaded');
            setTimeout(() => setDownloadMsg(null), 2500);
          }
          URL.revokeObjectURL(svgUrl);
        }, 'image/png');
      } else {
        URL.revokeObjectURL(svgUrl);
      }
    };
    img.src = svgUrl;
  };

  return (
    <div className="print:hidden bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-4 text-slate-100">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Live Seal Preview & Quick Export */}
        <div className="lg:col-span-4 bg-slate-950/70 border border-slate-800 rounded-2xl p-4 flex flex-col items-center justify-center gap-3">
          <div className="w-full flex items-center justify-between text-[11px] font-bold text-amber-400">
            <span className="flex items-center gap-1.5">
              <Stamp className="w-3.5 h-3.5" />
              <span>Live Seal &amp; Stamp Preview</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400">{effectiveSerial}</span>
          </div>
          <div className="bg-white rounded-2xl p-3 shadow-inner">
            <OfficialDigitalSeal
              config={config}
              serialSeed={serialSeed}
              issuedDate={effectiveDate}
              verified
              showCardFrame={false}
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 transition"
            >
              <Download className="w-3 h-3" />
              <span>PNG Stamp</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 border border-slate-700 transition"
            >
              <Download className="w-3 h-3" />
              <span>SVG Stamp</span>
            </button>
            {downloadMsg && (
              <span className="text-[10px] font-semibold text-emerald-400">{downloadMsg}</span>
            )}
          </div>
        </div>

        {/* Customization Controls */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                Official Digital Seal &amp; Watermark Stamp Generator
              </h3>
              <p className="text-[11px] text-slate-400">
                Customize the concentric Common Seal, diagonal watermark, and signatory micro-stamps across screen, print, and PDF exports.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...DEFAULT_DIGITAL_SEAL_CONFIG,
                    stampOverlayText: defaultStampText,
                    customSerial: undefined,
                  })
                }
                className="text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg"
                >
                  Done
                </button>
              )}
            </div>
          </div>

          {/* Seal Style Presets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.values(DIGITAL_SEAL_PALETTES) as SealPaletteMeta[]).map((pal) => {
              const active = config.sealStyle === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => onChange({ ...config, sealStyle: pal.id })}
                  className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-bold transition flex items-center gap-2 ${
                    active
                      ? 'bg-slate-800 border-amber-400 text-white shadow'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: pal.primaryHex }}
                  />
                  <span className="truncate">{pal.label}</span>
                </button>
              );
            })}
          </div>

          {/* Text Inputs & Verdict Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Stamp Verdict Banner
              </label>
              <input
                type="text"
                maxLength={24}
                value={config.stampOverlayText}
                onChange={(e) =>
                  onChange({ ...config, stampOverlayText: e.target.value })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Upper Seal Ring Legend
              </label>
              <input
                type="text"
                maxLength={34}
                value={config.sealTextTop}
                onChange={(e) => onChange({ ...config, sealTextTop: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Lower Seal Ring Sub-Text
              </label>
              <input
                type="text"
                maxLength={34}
                value={config.sealTextBottom}
                onChange={(e) =>
                  onChange({ ...config, sealTextBottom: e.target.value })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">
              Quick Verdict:
            </span>
            {STAMP_VERDICT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChange({ ...config, stampOverlayText: preset })}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                  config.stampOverlayText.toUpperCase() === preset
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Watermark Sliders, Micro-Stamp & Seal Serial Nonce */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 items-center text-[11px]">
            <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
              <input
                type="checkbox"
                checked={config.includeWatermark}
                onChange={(e) =>
                  onChange({ ...config, includeWatermark: e.target.checked })
                }
                className="rounded border-slate-600 bg-slate-950 text-amber-500"
              />
              <span>Certificate Watermark</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
              <input
                type="checkbox"
                checked={config.includeSignatoryMicroStamp}
                onChange={(e) =>
                  onChange({
                    ...config,
                    includeSignatoryMicroStamp: e.target.checked,
                  })
                }
                className="rounded border-slate-600 bg-slate-950 text-emerald-500"
              />
              <span>Badge Micro-Seals</span>
            </label>

            <div>
              <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                <span>Watermark Opacity</span>
                <span className="font-mono">{Math.round(config.watermarkOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.04}
                max={0.22}
                step={0.01}
                disabled={!config.includeWatermark}
                value={config.watermarkOpacity}
                onChange={(e) =>
                  onChange({
                    ...config,
                    watermarkOpacity: Number(e.target.value),
                  })
                }
                className="w-full accent-amber-500 disabled:opacity-40"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex-1">
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>Tilt Angle</span>
                  <span className="font-mono">{config.watermarkAngle}°</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={0}
                  step={2}
                  disabled={!config.includeWatermark}
                  value={config.watermarkAngle}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      watermarkAngle: Number(e.target.value),
                    })
                  }
                  className="w-full accent-amber-500 disabled:opacity-40"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange({ ...config, customSerial: generateRandomSealNonce() })
                }
                title="Generate fresh cryptographic seal serial nonce"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-[10px] flex items-center gap-1 shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>New Serial</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
