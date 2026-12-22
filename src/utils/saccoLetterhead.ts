import type { jsPDF } from 'jspdf';
import type { Member, SaccoContactInfo } from '../types.ts';

let activeSaccoMembers: Member[] = [];

export function setActiveSaccoMembers(members?: Member[] | null) {
  if (!Array.isArray(members)) return;
  activeSaccoMembers = members;
}

export function getActiveSaccoMembers(): Member[] {
  return activeSaccoMembers;
}

export const SACCO_BRAND = {
  name: 'GOLDEN RAY CAPITAL HUB SACCO',
  shortName: 'GOLDEN RAY CAPITAL HUB',
  motto: 'Unity, Savings & Success',
  location: 'Najjera, Kampala, Uganda',
  phone: '+256 700 123456 / +256 772 987654',
  email: 'goldenray.capitalhub@gmail.com',
  website: 'www.goldenraycapitalhub.com',
  regNote: 'Tier 4 Cooperative Savings & Credit Society',
} as const;

export interface ResolvedSaccoBrand {
  name: string;
  shortName: string;
  displayTitle: string;
  monogram: string;
  motto: string;
  location: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  regNote: string;
}

let activeSaccoContactInfo: SaccoContactInfo = {
  name: SACCO_BRAND.shortName,
  location: SACCO_BRAND.location,
  phone: SACCO_BRAND.phone,
  whatsapp: '+256 700 123456',
  email: SACCO_BRAND.email,
  website: SACCO_BRAND.website,
  motto: SACCO_BRAND.motto,
};

export function setActiveSaccoContactInfo(info?: Partial<SaccoContactInfo> | null) {
  if (!info) return;
  activeSaccoContactInfo = {
    ...activeSaccoContactInfo,
    ...info,
    name: (info.name || activeSaccoContactInfo.name).trim(),
    location: (info.location || activeSaccoContactInfo.location).trim(),
    phone: (info.phone || activeSaccoContactInfo.phone).trim(),
    whatsapp: (info.whatsapp || activeSaccoContactInfo.whatsapp).trim(),
    email: (info.email || activeSaccoContactInfo.email).trim(),
    website: (info.website || activeSaccoContactInfo.website).trim(),
    motto: (info.motto || activeSaccoContactInfo.motto).trim(),
  };
}

export function getActiveSaccoContactInfo(): SaccoContactInfo {
  return activeSaccoContactInfo;
}

export function computeSaccoMonogram(rawName: string): string {
  const words = rawName
    .replace(/\bsacco\b/gi, '')
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return 'SC';
}

export function resolveSaccoBrand(contactInfo?: Partial<SaccoContactInfo>): ResolvedSaccoBrand {
  const source = contactInfo && Object.keys(contactInfo).length > 0
    ? { ...activeSaccoContactInfo, ...contactInfo }
    : activeSaccoContactInfo;
  const rawName = (source.name || SACCO_BRAND.shortName).trim();
  const shortNameUpper = rawName.replace(/\s+SACCO$/i, '').trim().toUpperCase() || SACCO_BRAND.shortName;
  const normalizedName = rawName.toUpperCase().includes('SACCO')
    ? rawName.toUpperCase()
    : `${shortNameUpper} SACCO`;
  const titleWords = rawName
    .replace(/\s+SACCO$/i, '')
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
  const displayTitle = `${titleWords || 'Golden Ray Capital Hub'} SACCO`;

  return {
    name: normalizedName,
    shortName: shortNameUpper,
    displayTitle,
    monogram: computeSaccoMonogram(shortNameUpper),
    motto: (source.motto || SACCO_BRAND.motto).trim(),
    location: (source.location || SACCO_BRAND.location).trim(),
    phone: (source.phone || SACCO_BRAND.phone).trim(),
    whatsapp: (source.whatsapp || activeSaccoContactInfo.whatsapp || SACCO_BRAND.phone).trim(),
    email: (source.email || SACCO_BRAND.email).trim(),
    website: (source.website || SACCO_BRAND.website).trim(),
    regNote: SACCO_BRAND.regNote,
  };
}

export interface SaccoLetterheadOptions {
  documentRef?: string;
  issueDate?: string;
  badgeText?: string;
  isConfidential?: boolean;
  contactInfo?: Partial<SaccoContactInfo>;
}

export function drawSaccoLogoEmblem(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  monogram?: string
) {
  // Outer rounded navy & gold institutional shield
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.55);
  doc.roundedRect(x, y, size, size, size * 0.2, size * 0.2, 'FD');

  // Radiating golden sun rays near upper crown
  const cx = x + size / 2;
  const crownY = y + size * 0.24;
  doc.setDrawColor(251, 191, 36);
  doc.setLineWidth(0.32);
  const rayOffsets = [-0.28, -0.15, 0, 0.15, 0.28];
  rayOffsets.forEach((offset, idx) => {
    const startX = cx + offset * size * 0.4;
    const endX = cx + offset * size * 1.1;
    const endY = y + size * (idx === 2 ? 0.08 : 0.12);
    doc.line(startX, crownY, endX, endY);
  });

  // Inner warm gold crest card
  const inset = size * 0.18;
  const innerSize = size - inset * 2;
  doc.setFillColor(245, 158, 11);
  doc.roundedRect(
    x + inset,
    y + inset + size * 0.06,
    innerSize,
    innerSize - size * 0.04,
    size * 0.14,
    size * 0.14,
    'F'
  );

  // Monogram
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(5.5, size * 0.48));
  doc.text(monogram || resolveSaccoBrand().monogram, cx, y + size * 0.67, { align: 'center' });
}

export function drawSaccoLetterhead(
  doc: jsPDF,
  subtitle: string,
  options: SaccoLetterheadOptions = {}
): number {
  const brand = resolveSaccoBrand(options.contactInfo);
  const issueDate = options.issueDate || new Date().toISOString().split('T')[0];

  // Primary navy header banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');

  // Official Logo Emblem
  drawSaccoLogoEmblem(doc, 14, 6, 20, brand.monogram);

  // Organization Name
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.8);
  const orgTitle = doc.splitTextToSize(brand.name, 122)[0] || brand.name;
  doc.text(orgTitle, 38, 12.6);

  // Motto & Registration classification
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8.2);
  doc.setTextColor(251, 191, 36);
  doc.text(`Motto: "${brand.motto}"  |  ${brand.regNote}`, 38, 18.2);

  // Location & Contacts
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(226, 232, 240);
  const line1 = doc.splitTextToSize(`Location: ${brand.location}  |  Tel: ${brand.phone}`, 124)[0];
  doc.text(line1 || '', 38, 23.6);
  doc.setTextColor(203, 213, 225);
  const line2 = doc.splitTextToSize(`Email: ${brand.email}  |  Web: ${brand.website}`, 154)[0];
  doc.text(line2 || '', 38, 28.1);

  // Top-right standardized classification badge
  const badgeText = options.isConfidential
    ? 'RESTRICTED'
    : (options.badgeText || 'OFFICIAL RECORD').toUpperCase();
  doc.setFillColor(
    options.isConfidential ? 190 : 30,
    options.isConfidential ? 18 : 41,
    options.isConfidential ? 60 : 59
  );
  doc.setDrawColor(
    options.isConfidential ? 251 : 245,
    options.isConfidential ? 113 : 158,
    options.isConfidential ? 133 : 11
  );
  doc.setLineWidth(0.35);
  doc.roundedRect(164, 7.5, 32, 6.4, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(254, 243, 199);
  doc.text(badgeText, 180, 11.6, { align: 'center' });

  // Double gold signature rule
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 32, 210, 1.3, 'F');
  doc.setFillColor(180, 83, 9);
  doc.rect(0, 33.3, 210, 0.35, 'F');

  // Standardized Document Subtitle Bar
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(14, 35.8, 182, 9.2, 'FD');
  doc.setFillColor(245, 158, 11);
  doc.rect(14, 35.8, 2.8, 9.2, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const titleText = doc.splitTextToSize(subtitle.toUpperCase(), 116)[0] || subtitle.toUpperCase();
  doc.text(titleText, 19.5, 41.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const metaRight = options.documentRef ? `Ref: ${options.documentRef}  |  ${issueDate}` : `Issued: ${issueDate}`;
  doc.text(metaRight, 193, 41.5, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  return 50;
}

export function drawSaccoContinuationHeader(
  doc: jsPDF,
  subtitle: string,
  options: { contactInfo?: Partial<SaccoContactInfo> } = {}
): number {
  const brand = resolveSaccoBrand(options.contactInfo);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 14, 'F');
  drawSaccoLogoEmblem(doc, 14, 2.5, 9);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(brand.name, 25.5, 6.8);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  doc.setTextColor(251, 191, 36);
  doc.text(`"${brand.motto}"  |  ${brand.location}`, 25.5, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(226, 232, 240);
  const shortSub = doc.splitTextToSize(subtitle.toUpperCase(), 75)[0] || subtitle.toUpperCase();
  doc.text(shortSub, 196, 8.8, { align: 'right' });

  doc.setFillColor(245, 158, 11);
  doc.rect(0, 14, 210, 0.8, 'F');

  doc.setTextColor(15, 23, 42);
  return 21;
}

export function drawSaccoSectionTitle(
  doc: jsPDF,
  y: number,
  title: string,
  accentColor: [number, number, number] = [30, 58, 95]
): number {
  doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.rect(14, y, 182, 7.2, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(14, y, 2.5, 7.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const safeTitle = doc.splitTextToSize(title.toUpperCase(), 172)[0] || title.toUpperCase();
  doc.text(safeTitle, 19, y + 4.9);
  doc.setTextColor(15, 23, 42);
  return y + 10.5;
}

export function drawSaccoKeyValueRow(
  doc: jsPDF,
  y: number,
  label: string,
  value: string,
  options: {
    striped?: boolean;
    labelWidth?: number;
    valueBold?: boolean;
    valueColor?: [number, number, number];
    continuationSubtitle?: string;
    contactInfo?: Partial<SaccoContactInfo>;
  } = {}
): number {
  const brand = resolveSaccoBrand(options.contactInfo);
  const labelWidth = options.labelWidth ?? 56;
  const maxValWidth = 178 - labelWidth;
  doc.setFont('helvetica', options.valueBold ? 'bold' : 'normal');
  doc.setFontSize(8.6);
  const wrapped = doc.splitTextToSize(value || '-', maxValWidth);
  const rowHeight = Math.max(6.4, wrapped.length * 4.3 + 2);

  if (y + rowHeight > 274) {
    doc.addPage();
    y = drawSaccoContinuationHeader(doc, options.continuationSubtitle || brand.name, {
      contactInfo: options.contactInfo,
    });
  }

  if (options.striped) {
    doc.setFillColor(248, 250, 252);
    doc.rect(14, y - 4, 182, rowHeight, 'F');
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(14, y - 4 + rowHeight, 196, y - 4 + rowHeight);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(71, 85, 105);
  doc.text(`${label}:`, 16.5, y);

  doc.setFont('helvetica', options.valueBold ? 'bold' : 'normal');
  doc.setFontSize(8.6);
  const valRgb = options.valueColor || [15, 23, 42];
  doc.setTextColor(valRgb[0], valRgb[1], valRgb[2]);
  doc.text(wrapped, 16.5 + labelWidth, y);

  doc.setTextColor(15, 23, 42);
  return y + rowHeight;
}

export function applySaccoDocumentFooters(
  doc: jsPDF,
  options: {
    confidential?: boolean;
    verificationCode?: string;
    contactInfo?: Partial<SaccoContactInfo>;
    skipPages?: number[];
  } = {}
) {
  const brand = resolveSaccoBrand(options.contactInfo);
  const totalPages = doc.getNumberOfPages();
  const dateStr = new Date().toISOString().split('T')[0];
  const skipSet = new Set(options.skipPages || []);

  for (let p = 1; p <= totalPages; p += 1) {
    if (skipSet.has(p)) continue;
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(14, 281.5, 196, 281.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    doc.setTextColor(30, 41, 59);
    doc.text(`${brand.name}  |  ${brand.location}  |  Tel: ${brand.phone}`, 14, 285.5);

    doc.setFont('helvetica', options.confidential ? 'bold' : 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(
      options.confidential ? 190 : 100,
      options.confidential ? 18 : 116,
      options.confidential ? 60 : 139
    );
    const secondLine = options.confidential
      ? `RESTRICTED RECORD - SYSTEM ADMIN & MANAGEMENT COMMITTEE ONLY  |  ${brand.email}`
      : `"${brand.motto}"  |  ${brand.email}  |  ${brand.website}`;
    doc.text(secondLine, 14, 289.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Page ${p} of ${totalPages}`, 196, 285.5, { align: 'right' });

    doc.setFont('courier', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      options.verificationCode ? `${options.verificationCode}` : `Generated ${dateStr}`,
      196,
      289.2,
      { align: 'right' }
    );
  }
}
