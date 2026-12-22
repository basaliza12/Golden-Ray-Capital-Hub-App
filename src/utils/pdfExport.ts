import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { buildMemberStatusBarcodeValue, generateCode39Bars } from './barcode';
import { generateMemberQrDataUrl } from './qrCode';
import {
  ApplicationStatusSummary,
  AttachmentFile,
  COMMITTEE_ROLES,
  CONSTITUTION_RATIFICATION_ORDER,
  ConstitutionArticle,
  ConstitutionRatificationCycle,
  ConstitutionSignature,
  Contribution,
  EqualProfitDistribution,
  Investment,
  InvestmentReturnEntry,
  Loan,
  Member,
  MemberLoyaltyProfile,
  MemberRole,
  MembershipApplication,
  RepaymentInstallment,
  SaccoContactInfo,
  SaccoStatementSummary,
  SHARE_TIERS,
  getShareTierAmount,
  StandardSaccoDocumentDraft,
  VoucherSourceCategory,
  WelfareClaim,
  WelfareExpenditure,
  YearEndReconciliationReport,
} from '../types';
import { SACCO_CONTACT_INFO } from '../data/mockData';
import { computeMemberWalletBreakdown, getLatestContributionEntry, getSaccoFinancialYearSchedule } from './financialYear';
import { getLoanTotals } from './loanSchedule';
import { resolveNameParts, splitFullName } from './nameParts';
import {
  buildLoanPipelineSteps,
  buildMembershipPipelineSteps,
  buildWelfarePipelineSteps,
} from './approvalRouting';
import {
  buildAnnualContributionsReport,
  type AnnualContributionsReportData,
} from './annualContributionsReport';
import { computeMemberTierScore } from './memberScoring';
import {
  SACCO_BRAND,
  applySaccoDocumentFooters,
  drawSaccoContinuationHeader,
  drawSaccoKeyValueRow,
  drawSaccoLetterhead,
  drawSaccoLogoEmblem,
  drawSaccoSectionTitle,
  getActiveSaccoContactInfo,
  getActiveSaccoMembers,
  resolveSaccoBrand,
} from './saccoLetterhead';
import {
  DEFAULT_DIGITAL_SEAL_CONFIG,
  DIGITAL_SEAL_PALETTES,
  DigitalSealConfig,
  generateDeterministicSealSerial,
} from '../components/CommitteeSignatureBadge';

export function readFileAsAttachment(file: File, category?: string): Promise<AttachmentFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      const sizeStr = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(2)} MB` : `${sizeKb} KB`;
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: sizeStr,
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
        category,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function addHighlightSummaryCards(
  doc: jsPDF,
  y: number,
  cards: { label: string; value: string; accentColor?: [number, number, number] }[]
): number {
  const gap = 3;
  const totalW = 182;
  const cardW = (totalW - gap * (cards.length - 1)) / cards.length;

  cards.forEach((card, idx) => {
    const x = 14 + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, 15.5, 1.5, 1.5, 'FD');

    const topBarColor = card.accentColor || [245, 158, 11];
    doc.setFillColor(topBarColor[0], topBarColor[1], topBarColor[2]);
    doc.rect(x, y, cardW, 1.4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label.toUpperCase(), x + 3, y + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    const valLine = doc.splitTextToSize(card.value, cardW - 6)[0] || card.value;
    doc.text(valLine, x + 3, y + 12.2);
  });

  doc.setTextColor(15, 23, 42);
  return y + 20;
}

function ensurePageSpace(
  doc: jsPDF,
  y: number,
  neededHeight: number,
  subtitle: string,
  contactInfo?: Partial<SaccoContactInfo>
): number {
  if (y + neededHeight <= 274) return y;
  doc.addPage();
  return drawSaccoContinuationHeader(doc, subtitle, { contactInfo });
}

export interface ConstitutionPdfExportOptions {
  signatures?: ConstitutionSignature[];
  version?: string;
  lastAmendedAt?: string;
  ratificationCycle?: ConstitutionRatificationCycle | null;
}

export function buildConstitutionPdfDoc(
  articles: ConstitutionArticle[],
  contactInfo: SaccoContactInfo = getActiveSaccoContactInfo(),
  options: ConstitutionPdfExportOptions = {}
): jsPDF {
  const doc = new jsPDF();
  const brand = resolveSaccoBrand(contactInfo);
  const activeCycle = options.ratificationCycle || null;
  const signatures = options.signatures || activeCycle?.signatures || [];
  const version = options.version || activeCycle?.charterVersion || '2026.1 (Ratified Charter)';
  const lastAmendedAt = options.lastAmendedAt || new Date().toISOString().split('T')[0];
  const subtitle = 'Official SACCO Constitution & Governing Bylaws';

  // ============================================================================
  // PAGE 1: FORMAL INSTITUTIONAL COVER PAGE
  // ============================================================================
  // Background architectural navy crest band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 108, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 108, 210, 2, 'F');
  doc.setFillColor(180, 83, 9);
  doc.rect(0, 110, 210, 0.6, 'F');

  // Subtle decorative outer border frame for cover sheet
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.5);
  doc.rect(8, 8, 194, 281);
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.25);
  doc.rect(10.5, 10.5, 189, 276);

  // Centered Emblem
  drawSaccoLogoEmblem(doc, 91, 18, 28, brand.monogram);

  // Classification Pill Text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(251, 191, 36);
  doc.text('SUPREME GOVERNING INSTRUMENT  |  TIER 4 COOPERATIVE SOCIETY', 105, 54, { align: 'center' });

  // SACCO Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  const heroTitle = doc.splitTextToSize(brand.name, 175);
  doc.text(heroTitle, 105, 65, { align: 'center' });

  // Main Cover Title
  const titleOffsetY = heroTitle.length > 1 ? 81 : 76;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(254, 243, 199);
  doc.text('SACCO CONSTITUTION & GOVERNING BYLAWS', 105, titleOffsetY, { align: 'center' });

  // Motto Ribbon
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(`Motto: "${brand.motto}"  |  ${brand.location}`, 105, titleOffsetY + 9, { align: 'center' });

  // Document Control & Ratification Metadata Grid
  let cy = 120;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(16, cy, 178, 30, 2, 2, 'FD');
  doc.setFillColor(245, 158, 11);
  doc.rect(16, cy, 3, 30, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('CHARTER REFERENCE', 23, cy + 7.5);
  doc.text('CHARTER VERSION', 76, cy + 7.5);
  doc.text('AMENDED / RATIFIED', 128, cy + 7.5);
  doc.text('GOVERNING ARTICLES', 166, cy + 7.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text('GRCH-CONST-2026', 23, cy + 13.5);
  doc.text(doc.splitTextToSize(version, 48)[0] || version, 76, cy + 13.5);
  doc.text(lastAmendedAt, 128, cy + 13.5);
  doc.text(`${articles.length} Articles`, 166, cy + 13.5);

  doc.setDrawColor(226, 232, 240);
  doc.line(23, cy + 17.5, 188, cy + 17.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('EXECUTIVE SIGNATURES:', 23, cy + 23.8);
  doc.setTextColor(signatures.length > 0 ? 5 : 180, signatures.length > 0 ? 150 : 83, signatures.length > 0 ? 105 : 9);
  doc.text(
    signatures.length > 0
      ? `${signatures.length} Executive Sign-off(s) Recorded & Verified`
      : 'Pending Executive Committee Digital Ratification',
    63,
    cy + 23.8
  );

  // Registered Office & Contact Details Card
  cy += 36;
  doc.setFillColor(15, 23, 42);
  doc.rect(16, cy, 178, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(251, 191, 36);
  doc.text('REGISTERED OFFICE & OFFICIAL CHANNELS', 20, cy + 4.8);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.rect(16, cy + 7, 178, 21, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('HEAD OFFICE LOCATION', 20, cy + 12.5);
  doc.text('TELEPHONE & WHATSAPP', 78, cy + 12.5);
  doc.text('EMAIL & PORTAL', 136, cy + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(brand.location, 54).slice(0, 2), 20, cy + 17.5);
  doc.text(doc.splitTextToSize(brand.phone, 54).slice(0, 2), 78, cy + 17.5);
  doc.text(doc.splitTextToSize(`${brand.email} | ${brand.website}`, 54).slice(0, 2), 136, cy + 17.5);

  // Table of Articles Index (2-column compact schedule on Cover Page)
  cy += 34;
  doc.setFillColor(30, 58, 95);
  doc.rect(16, cy, 178, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('CONSTITUTION INDEX & TABLE OF ARTICLES', 20, cy + 4.8);

  const indexBoxY = cy + 7;
  const maxIndexRows = 13;
  const indexSlice = articles.slice(0, maxIndexRows * 2);
  const leftCount = Math.ceil(indexSlice.length / 2);
  const indexBoxH = Math.max(24, leftCount * 4.5 + 6);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(16, indexBoxY, 178, indexBoxH, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(30, 41, 59);
  indexSlice.forEach((art, idx) => {
    const isRight = idx >= leftCount;
    const row = isRight ? idx - leftCount : idx;
    const colX = isRight ? 107 : 20;
    const rowY = indexBoxY + 5.2 + row * 4.5;
    const label = doc.splitTextToSize(`Art. ${art.number}: ${art.title}`, 82)[0] || `Art. ${art.number}`;
    doc.text(label, colX, rowY);
  });

  // Cover Footer Notice
  doc.setDrawColor(203, 213, 225);
  doc.line(16, 266, 194, 266);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    'ISSUED UNDER THE AUTHORITY OF THE GENERAL ASSEMBLY & EXECUTIVE COMMITTEE',
    105,
    272,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Binding upon all Founding Members, Active Shareholders, Guarantors, and Executive Officers of ${brand.name}.`,
    105,
    277.5,
    { align: 'center' }
  );

  // ============================================================================
  // PAGE 2+: GOVERNING ARTICLES WITH STANDARDIZED SACCO DOCUMENT HEADER
  // ============================================================================
  doc.addPage();
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: 'GRCH-CONST-2026',
    issueDate: lastAmendedAt,
    badgeText: 'CONSTITUTION',
    contactInfo,
  });

  // Governing Articles
  articles.forEach((art) => {
    y = ensurePageSpace(doc, y, 22, subtitle, contactInfo);
    y = drawSaccoSectionTitle(doc, y, `Article ${art.number}: ${art.title}`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);

    if (art.content && art.content.length > 0) {
      art.content.forEach((line) => {
        const wrapped = doc.splitTextToSize(`- ${line}`, 178);
        y = ensurePageSpace(doc, y, wrapped.length * 4.4 + 3, subtitle, contactInfo);
        doc.text(wrapped, 16, y);
        y += wrapped.length * 4.4 + 1.5;
      });
    }

    if (art.subsections && art.subsections.length > 0) {
      art.subsections.forEach((sub) => {
        y = ensurePageSpace(doc, y, 14, subtitle, contactInfo);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(180, 83, 9);
        doc.text(sub.subtitle, 16, y);
        y += 5;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        sub.text.forEach((t) => {
          const wrapped = doc.splitTextToSize(`  - ${t}`, 174);
          y = ensurePageSpace(doc, y, wrapped.length * 4.4 + 3, subtitle, contactInfo);
          doc.text(wrapped, 18, y);
          y += wrapped.length * 4.4 + 1.2;
        });
      });
    }
    y += 4;
  });

  // ============================================================================
  // FINAL SECTION: EXECUTIVE COMMITTEE RATIFICATION & DIGITAL SIGNATURE BLOCK
  // ============================================================================
  const orderedOffices: string[] = [...CONSTITUTION_RATIFICATION_ORDER];
  const sigSlots = orderedOffices.map((role, index) => ({
    orderNum: index + 1,
    role,
    sig: signatures.find((s) => s.role === role),
  }));

  y = ensurePageSpace(doc, y, 115, subtitle, contactInfo);
  y += 2;
  y = drawSaccoSectionTitle(
    doc,
    y,
    'Management Committee Sequential Ratification (Coordinator to Chairperson)',
    [15, 23, 42]
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(51, 65, 85);
  const cycleContextText = activeCycle
    ? `Ratification Cycle: ${activeCycle.title} (${activeCycle.triggerType.replace('_', ' ')}${activeCycle.agmDate ? ` · AGM Date: ${activeCycle.agmDate}` : ''}). `
    : '';
  const declLines = doc.splitTextToSize(
    `${cycleContextText}We, the Management Committee of ${brand.name}, attest in strict statutory order (1. Coordinator, 2. Treasurer, 3. Secretary, 4. Vice Chairperson, 5. Chairperson) that this Constitution (${version}, amended ${lastAmendedAt}) is duly adopted and ratified.`,
    180
  );
  doc.text(declLines, 15, y);
  y += declLines.length * 4.3 + 4;

  const colW = 88;
  const colGap = 6;
  const boxH = 34;

  for (let i = 0; i < sigSlots.length; i += 2) {
    y = ensurePageSpace(doc, y, boxH + 5, subtitle, contactInfo);
    const pair = sigSlots.slice(i, i + 2);
    pair.forEach((slot, colIdx) => {
      const x = 14 + colIdx * (colW + colGap);
      const signed = Boolean(slot.sig);

      doc.setFillColor(signed ? 248 : 252, signed ? 253 : 252, signed ? 250 : 253);
      doc.setDrawColor(signed ? 16 : 203, signed ? 185 : 213, signed ? 129 : 225);
      doc.setLineWidth(signed ? 0.45 : 0.3);
      doc.roundedRect(x, y, colW, boxH, 1.5, 1.5, 'FD');

      // Office Role Header Strip
      doc.setFillColor(signed ? 15 : 241, signed ? 23 : 245, signed ? 42 : 249);
      doc.rect(x, y, colW, 6.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(signed ? 251 : 71, signed ? 191 : 85, signed ? 36 : 105);
      doc.text(`${slot.orderNum}. ${slot.role.toUpperCase()}`, x + 3, y + 4.3);

      doc.setFontSize(6.4);
      doc.setTextColor(signed ? 110 : 148, signed ? 231 : 163, signed ? 183 : 184);
      doc.text(signed ? 'RATIFIED' : 'AWAITING SIGN-OFF', x + colW - 3, y + 4.3, { align: 'right' });

      if (slot.sig) {
        const sig = slot.sig;
        let textStartY = y + 14;
        if (sig.signatureImageUrl && sig.signatureImageUrl.startsWith('data:image/')) {
          try {
            const fmt = sig.signatureImageUrl.includes('image/png')
              ? 'PNG'
              : sig.signatureImageUrl.includes('image/webp')
                ? 'WEBP'
                : 'JPEG';
            doc.addImage(sig.signatureImageUrl, fmt, x + 3, y + 7.2, 34, 11);
            textStartY = y + 21.5;
          } catch {
            // Fallback to typed signature below
          }
        }

        if (!sig.signatureImageUrl) {
          doc.setFont('helvetica', 'bolditalic');
          doc.setFontSize(9.5);
          doc.setTextColor(15, 23, 42);
          doc.text(doc.splitTextToSize(`/s/ ${sig.signatureText}`, colW - 6)[0] || sig.signatureText, x + 3, y + 13.5);
          doc.setDrawColor(148, 163, 184);
          doc.line(x + 3, y + 15.5, x + colW - 3, y + 15.5);
          textStartY = y + 20.5;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(15, 23, 42);
        doc.text(`${sig.signerName} (${sig.signerId})`, x + 3, textStartY);

        doc.setFont('courier', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(71, 85, 105);
        doc.text(
          `Signed: ${sig.signedAt.slice(0, 16).replace('T', ' ')} UTC | ${sig.verificationCode}`,
          x + 3,
          y + 27.2
        );
        if (sig.amendmentNote) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(6.3);
          doc.setTextColor(100, 116, 139);
          doc.text(doc.splitTextToSize(`Note: ${sig.amendmentNote}`, colW - 6)[0] || '', x + 3, y + 31.6);
        }
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.line(x + 4, y + 20, x + colW - 4, y + 20);
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.2);
        doc.setTextColor(148, 163, 184);
        doc.text('Executive Officer Digital Signature Pending', x + colW / 2, y + 16.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.text('Name / Member ID / Timestamp', x + colW / 2, y + 25.5, { align: 'center' });
      }
    });
    y += boxH + 4;
  }

  // Standardized SACCO Document Footers (skip cover page 1)
  applySaccoDocumentFooters(doc, {
    verificationCode: `GRCH-CONST-${version.split(' ')[0]}`,
    contactInfo,
    skipPages: [1],
  });
  return doc;
}

export function getConstitutionPdfBlobUrl(
  articles: ConstitutionArticle[],
  contactInfo: SaccoContactInfo = getActiveSaccoContactInfo(),
  options: ConstitutionPdfExportOptions = {}
): string {
  const doc = buildConstitutionPdfDoc(articles, contactInfo, options);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function downloadConstitutionPdf(
  articles: ConstitutionArticle[],
  contactInfo: SaccoContactInfo = getActiveSaccoContactInfo(),
  options: ConstitutionPdfExportOptions = {}
) {
  const resolved = resolveSaccoBrand(contactInfo);
  const doc = buildConstitutionPdfDoc(articles, contactInfo, options);
  const safeName = resolved.displayTitle.replace(/[^\w.-]+/g, '_');
  doc.save(`${safeName}_Constitution.pdf`);
}

function drawPassportPhotoBox(doc: jsPDF, x: number, y: number, w: number, h: number, dataUrl?: string) {
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  if (dataUrl && dataUrl.startsWith('data:image/')) {
    try {
      const fmt = dataUrl.includes('image/png') ? 'PNG' : dataUrl.includes('image/webp') ? 'WEBP' : 'JPEG';
      doc.addImage(dataUrl, fmt, x + 0.8, y + 0.8, w - 1.6, h - 1.6);
      return;
    } catch {
      // Fallback placeholder text below
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('PASSPORT', x + w / 2, y + h / 2 - 1.5, { align: 'center' });
  doc.text('PHOTO', x + w / 2, y + h / 2 + 2.5, { align: 'center' });
  doc.setTextColor(15, 23, 42);
}

export function downloadMembershipApplicationPdf(app: MembershipApplication, membersList: Member[] = []) {
  const doc = new jsPDF();
  const subtitle = 'Official Membership Application Form';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: app.id,
    issueDate: app.applicationDate,
    badgeText: 'MEMBERSHIP KYC',
  });

  const passportPhotoDataUrl =
    app.attachments?.find((a) => a.category === 'Passport Photo' && a.dataUrl?.startsWith('data:image/'))?.dataUrl ||
    app.attachments?.find(
      (a) =>
        a.dataUrl?.startsWith('data:image/') &&
        (a.name.toLowerCase().includes('passport') || a.name.toLowerCase().includes('photo'))
    )?.dataUrl;

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { labelWidth?: number; valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, 'Application Metadata');
  kv('Application No.', app.id, { valueBold: true });
  kv('Application Date', app.applicationDate);
  kv('Workflow Stage', (app.workflowStage || 'Submitted').replace(/_/g, ' '));
  if (app.decisionBy && app.decisionComment) {
    kv('Review Decision Note', `${app.decisionBy}: ${app.decisionComment}`);
  }
  if (app.admissionNo) kv('Admission No.', app.admissionNo);
  if (app.assignedMemberId) kv('Assigned Member ID', app.assignedMemberId);

  y += 3;
  y = ensurePageSpace(doc, y, 54, subtitle);
  y = drawSaccoSectionTitle(doc, y, '1. Applicant Details & Passport Photo');
  const photoTopY = y - 1;
  drawPassportPhotoBox(doc, 162, photoTopY, 32, 38, passportPhotoDataUrl);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Applicant Passport Photo', 178, photoTopY + 41.5, { align: 'center' });
  doc.setTextColor(15, 23, 42);

  // Use shorter column widths beside the photo box
  const applicantNameParts = resolveNameParts(app);
  const narrowRows: [string, string][] = [
    ['First Name', applicantNameParts.firstName],
    ['Middle Name', applicantNameParts.middleName || '-'],
    ['Surname', applicantNameParts.surname],
    ['Gender', app.gender],
    ['Date of Birth', app.dateOfBirth],
    ['National ID / NIN', app.nin],
    ['Phone Number', app.phone],
    ['Email Address', app.email],
    ['Address', app.address],
    ['Occupation', app.occupation],
    ['Marital Status', app.maritalStatus],
  ];
  narrowRows.forEach(([lbl, val], idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(71, 85, 105);
    doc.text(`${lbl}:`, 16.5, y);
    doc.setFont('helvetica', idx === 0 || idx === 2 ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(val || '-', 96);
    doc.text(wrapped, 58, y);
    const step = Math.max(5.6, wrapped.length * 4.2 + 1.2);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(14, y - 3.6 + step, 158, y - 3.6 + step);
    y += step;
  });
  y = Math.max(y + 2, photoTopY + 45);

  y = ensurePageSpace(doc, y, 38, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Next of Kin Details');
  rowIdx = 0;
  const nokNameParts = splitFullName(app.nokName);
  kv('First Name', nokNameParts.firstName);
  kv('Middle Name', nokNameParts.middleName || '-');
  kv('Surname', nokNameParts.surname);
  kv('Relationship', app.nokRelation);
  kv('Phone Number', app.nokPhone);

  y += 3;
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '3. Membership & Payment Details');
  rowIdx = 0;
  kv('Registration Fee', `UGX 100,000 (${app.registrationFeePaid ? 'Paid' : 'Not Paid'})`);
  kv('Share Tier', app.shareTier, { valueBold: true });
  kv('Payment Method', app.paymentMethod);
  kv(
    'Recommender',
    `${app.recommenderName || 'Unassigned'}${app.recommenderId ? ` (${app.recommenderId}` : ''}${app.recommenderRole ? ` · ${app.recommenderRole})` : app.recommenderId ? ')' : ''}`
  );
  if (app.recommenderPhone) kv('Recommender Phone', app.recommenderPhone);
  if (app.recommenderEmail) kv('Recommender Email', app.recommenderEmail);

  y += 3;
  y = ensurePageSpace(doc, y, 40, subtitle);
  y = drawSaccoSectionTitle(doc, y, '4. Official Digital Approvals & Verified Signature');
  rowIdx = 0;
  const membershipSteps = buildMembershipPipelineSteps(app, membersList);
  membershipSteps.forEach((step) => {
    const statusText = step.optional
      ? 'Auto-Skipped (Applicant Recused)'
      : step.done
        ? 'Approved / Completed'
        : 'Pending';
    kv(`${step.step}. ${step.label}`, statusText, {
      valueBold: true,
      valueColor: step.optional ? [79, 70, 229] : step.done ? [5, 150, 105] : [180, 83, 9],
    });
  });
  kv('Applicant Signature', app.fullName);
  kv('Verification Hash', `SIG-APP-${app.id}`, { valueColor: [5, 150, 105] });

  applySaccoDocumentFooters(doc, { verificationCode: `SIG-APP-${app.id}` });
  doc.save(`Membership_Application_${app.id}_${(app.fullName || 'Applicant').replace(/\s+/g, '_')}.pdf`);
}

export function downloadLoanApplicationPdf(loan: Loan, isProcessingForm = false, membersList: Member[] = []) {
  const doc = new jsPDF();
  const subtitle = isProcessingForm ? 'Official Loan Processing Form' : 'Official Loan Application Form';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: loan.id,
    issueDate: loan.applicationDate,
    badgeText: isProcessingForm ? 'LOAN PROCESSING' : 'LOAN APPLICATION',
  });

  const matchedMember = loan.borrowerId ? membersList.find((m) => m.id === loan.borrowerId) : undefined;
  const loanPassportPhoto =
    loan.passportPhotoUrl ||
    loan.attachments?.find((a) => a.category === 'Passport Photo' && a.dataUrl?.startsWith('data:image/'))?.dataUrl ||
    matchedMember?.avatarUrl;

  y = drawSaccoSectionTitle(doc, y, isProcessingForm ? '1. Loan Processing Summary' : '1. Application & Borrower Details');
  const photoTopY = y - 1;
  drawPassportPhotoBox(doc, 162, photoTopY, 32, 38, loanPassportPhoto);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Applicant Passport Photo', 178, photoTopY + 41.5, { align: 'center' });
  doc.setTextColor(15, 23, 42);

  const metaRows: [string, string][] = [
    ['Loan Reference', loan.id],
    ['Application Date', loan.applicationDate],
    ['Borrower Name', loan.borrowerName],
    ['Loan Category', `${loan.borrowerType} (${loan.interestRateMonthly}%/mo)`],
    ['Workflow Stage', (loan.workflowStage || 'Submitted').replace(/_/g, ' ')],
  ];
  if (loan.decisionBy && loan.decisionComment) {
    metaRows.push(['Decision Remark', `${loan.decisionBy}: ${loan.decisionComment}`]);
  }
  metaRows.forEach(([lbl, val], idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(71, 85, 105);
    doc.text(`${lbl}:`, 16.5, y);
    doc.setFont('helvetica', idx === 0 || idx === 2 ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(val || '-', 96);
    doc.text(wrapped, 58, y);
    const step = Math.max(6, wrapped.length * 4.3 + 1.4);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(14, y - 3.6 + step, 158, y - 3.6 + step);
    y += step;
  });
  y = Math.max(y + 3, photoTopY + 45);

  const totals = getLoanTotals(loan);
  const totalInterest = totals.totalInterest;
  const totalRepayable = totals.totalRepayableBase;

  y = ensurePageSpace(doc, y, 24, subtitle);
  y = addHighlightSummaryCards(doc, y, [
    { label: 'Requested Principal', value: `UGX ${loan.amountRequested.toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Interest Rate & Term', value: `${loan.interestRateMonthly}%/mo (Red. Bal.) • ${loan.repaymentPeriodMonths}m`, accentColor: [59, 130, 246] },
    { label: 'Total Repayable', value: `UGX ${Math.round(totalRepayable).toLocaleString()}`, accentColor: [16, 185, 129] },
  ]);

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = ensurePageSpace(doc, y, 45, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Loan Request & Repayment Terms');
  kv('Requested Amount', `UGX ${loan.amountRequested.toLocaleString()}`, { valueBold: true });
  kv('Repayment Period', `${loan.repaymentPeriodMonths} Months`);
  kv('Interest Rate', `${loan.interestRateMonthly}% per month (Reducing Balance)`);
  kv('Total Interest', `UGX ${Math.round(totalInterest).toLocaleString()}`);
  kv('Total Amount to Repay', `UGX ${Math.round(totalRepayable).toLocaleString()}`, { valueBold: true, valueColor: [5, 150, 105] });
  kv('Maturity / Due Date', loan.dueDate);
  kv('Purpose of Loan', loan.purpose);

  y += 3;
  y = ensurePageSpace(doc, y, 36, subtitle);
  y = drawSaccoSectionTitle(doc, y, '3. Guarantor Details');
  rowIdx = 0;
  kv(
    'Guarantor Name',
    `${loan.guarantorName || 'N/A'}${loan.guarantorId ? ` (${loan.guarantorId}` : ''}${loan.guarantorRole ? ` · ${loan.guarantorRole})` : loan.guarantorId ? ')' : ''}`
  );
  if (loan.guarantorAdmissionNo) kv('Guarantor Adm No.', loan.guarantorAdmissionNo);
  kv('Guarantor Contact', loan.guarantorContact || 'N/A');
  if (loan.guarantorEmail) kv('Guarantor Email', loan.guarantorEmail);

  y += 3;
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '4. Official Digital Verification & Approvals');
  rowIdx = 0;
  const loanSteps = buildLoanPipelineSteps(loan, membersList);
  loanSteps.forEach((step) => {
    const statusText = step.optional
      ? 'Auto-Skipped (Applicant Recused)'
      : step.done
        ? 'Approved / Completed'
        : 'Pending';
    kv(`${step.step}. ${step.label}`, statusText, {
      valueBold: true,
      valueColor: step.optional ? [79, 70, 229] : step.done ? [5, 150, 105] : [180, 83, 9],
    });
  });
  kv(
    `${loanSteps.length + 1}. Loan Issuance`,
    loan.workflowStage === 'Processing_Form_Issued' || loan.workflowStage === 'Completed'
      ? 'Issued'
      : 'Pending Issuance'
  );
  kv('Borrower Signature', loan.borrowerName);
  kv('Verification Hash', `SIG-LOAN-${loan.id}`, { valueColor: [5, 150, 105] });

  applySaccoDocumentFooters(doc, { verificationCode: `SIG-LOAN-${loan.id}` });
  const prefix = isProcessingForm ? 'Loan_Processing_Form' : 'Loan_Application';
  doc.save(`${prefix}_${loan.id}_${(loan.borrowerName || 'Borrower').replace(/\s+/g, '_')}.pdf`);
}

export function resolveVoucherSourceCategory(v: Contribution): VoucherSourceCategory {
  if (v.voucherCategory) return v.voucherCategory;
  const rcpt = (v.receiptNumber || '').toUpperCase();
  if (rcpt.startsWith('RET-') || rcpt.startsWith('RCPT-RET') || v.retainerYear) return 'Annual Retainer Fee';
  if (rcpt.startsWith('REG-') || rcpt.startsWith('RCPT-REG')) return 'Registration Fee';
  if (rcpt.startsWith('LPF-') || rcpt.startsWith('PROC-')) return 'Loan Processing Fee';
  if (rcpt.startsWith('FINE-')) return 'Meeting & Late Fine';
  if (rcpt.startsWith('LREP-') || v.loanId) return 'Loan Repayment';
  if ((v.shareAmount || 0) > 0 && (v.insuranceAmount || 0) > 0) return 'Share & Insurance';
  if ((v.insuranceAmount || 0) > 0 && (v.shareAmount || 0) === 0) return 'Insurance Fund';
  if ((v.shareAmount || 0) === 0 && (v.insuranceAmount || 0) === 0) return 'Other Payment';
  return 'Share Contribution';
}

export function downloadPaymentVoucherPdf(
  v: Contribution,
  opts?: { members?: Member[]; treasurerName?: string }
) {
  const doc = new jsPDF();
  const category = resolveVoucherSourceCategory(v);
  const subtitle = `Official SACCO Payment Voucher — ${category}`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: v.receiptNumber,
    issueDate: v.date,
    badgeText: category.toUpperCase(),
  });

  const matchedMember = opts?.members?.find((m) => m.id === v.memberId);
  const resolvedTreasurer =
    opts?.treasurerName ||
    opts?.members?.find((m) => m.role === 'Treasurer')?.name ||
    'SACCO Treasurer (Digital Verified)';
  const depositingAccountName = v.depositingAccountName || v.memberName;
  const bankName =
    v.bankName ||
    (v.paymentMode === 'Bank Transfer' ? 'SACCO Designated Bank' : v.paymentMode);
  const phoneNumber = v.phoneNumber || matchedMember?.phone || 'N/A';
  const receiverName = v.receiverName || resolvedTreasurer;

  const total = v.amountPaid ?? (v.shareAmount + v.insuranceAmount + v.penaltyAmount);
  y = addHighlightSummaryCards(doc, y, [
    { label: 'Source Category', value: category, accentColor: [245, 158, 11] },
    { label: 'Payment Channel', value: v.paymentMode, accentColor: [59, 130, 246] },
    { label: 'Total Amount Paid', value: `UGX ${total.toLocaleString()}`, accentColor: [16, 185, 129] },
  ]);

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Voucher & Payer Details');
  kv('Voucher / Receipt No.', v.receiptNumber, { valueBold: true });
  kv('Voucher Source Category', category, { valueBold: true, valueColor: [180, 83, 9] });
  if (v.retainerYear) {
    kv('Retainer Financial Year', `FY ${v.retainerYear}`, { valueBold: true });
  }
  if (v.paymentDescription) {
    kv('Payment Purpose / Notes', v.paymentDescription);
  }
  if (v.loanId) {
    kv('Loan Reference ID', v.loanId, { valueBold: true });
  }
  kv('Payment Date & Time', v.paymentTime ? `${v.date} at ${v.paymentTime}` : v.date);
  if (v.expectedPayDate) {
    kv('Expected Weekly Pay Date', v.expectedPayDate);
  }
  kv('Member ID', v.memberId);
  kv('Member Name', v.memberName, { valueBold: true });
  kv('Depositing Account Name', depositingAccountName, { valueBold: true });
  kv('Payment Channel', v.paymentMode);
  kv('Bank Name', bankName);
  kv('Phone Number', phoneNumber);
  kv('Receiver Name', receiverName, { valueBold: true });
  kv('Transaction ID', v.transactionId || 'N/A');
  kv(
    'Proof Tally Check',
    v.proofTallied
      ? `Tallied with Proof (${v.proofPaymentDate || v.date}${v.proofPaymentTime || v.paymentTime ? ` at ${v.proofPaymentTime || v.paymentTime}` : ''})`
      : category === 'Loan Repayment'
        ? 'Verified Loan Repayment Ledger'
        : 'Attached Proof Recorded'
  );
  kv('Verification Status', v.status, {
    valueBold: true,
    valueColor: v.status === 'Verified' ? [5, 150, 105] : v.status === 'Late' ? [220, 38, 38] : [180, 83, 9],
  });

  y += 3;
  y = drawSaccoSectionTitle(doc, y, '2. Payment Allocation Breakdown');
  rowIdx = 0;
  if (category === 'Loan Repayment') {
    kv('Loan Reference', v.loanId || 'Approved SACCO Loan', { valueBold: true });
    kv('Loan Principal & Interest Repaid', `UGX ${total.toLocaleString()}`);
  } else if (category === 'Annual Retainer Fee') {
    kv(`Annual Retainer Fee (FY ${v.retainerYear || new Date().getFullYear()})`, `UGX ${total.toLocaleString()}`, { valueBold: true });
    if (v.paymentDescription) kv('Particulars', v.paymentDescription);
  } else if (category === 'Registration Fee') {
    const regFeeAmount = v.shareAmount > 0 ? v.shareAmount : total;
    kv('Registration & Onboarding Fee', `UGX ${regFeeAmount.toLocaleString()}`);
    if (v.insuranceAmount > 0) {
      kv('Mandatory Insurance Fund', `UGX ${v.insuranceAmount.toLocaleString()}`);
    }
  } else if (category === 'Loan Processing Fee') {
    kv('Non-Refundable Loan Processing Fee', `UGX ${total.toLocaleString()}`, { valueBold: true });
    if (v.paymentDescription) kv('Loan Particulars', v.paymentDescription);
  } else if (category === 'Meeting & Late Fine') {
    kv('Meeting / Compliance Fine Paid', `UGX ${total.toLocaleString()}`, { valueBold: true });
    if (v.paymentDescription) kv('Fine Particulars', v.paymentDescription);
  } else if (category === 'Other Payment') {
    kv(v.paymentDescription || 'Other Approved SACCO Payment', `UGX ${total.toLocaleString()}`, { valueBold: true });
  } else {
    kv('Share Capital Contribution', `UGX ${v.shareAmount.toLocaleString()}`);
    kv('Mandatory Insurance Fund', `UGX ${v.insuranceAmount.toLocaleString()}`);
    kv('Late Penalty (10%)', `UGX ${v.penaltyAmount.toLocaleString()}`);
  }
  kv('AMOUNT PAID TOTAL', `UGX ${total.toLocaleString()}`, { valueBold: true, valueColor: [5, 150, 105] });

  y += 4;
  y = drawSaccoSectionTitle(doc, y, '3. Official Treasury Sign-Off & Digital Signatures');
  rowIdx = 0;
  kv('Received & Verified By', receiverName);
  if (v.submittedByName && v.submittedById && v.submittedById !== v.memberId) {
    kv('Submitted On Behalf By', `${v.submittedByName} (${v.submittedByRole || 'Authorized Officer'})`, { valueBold: true });
  }
  kv('Official Stamp', `${SACCO_BRAND.name} — DIGITAL VERIFIED`, { valueBold: true, valueColor: [5, 150, 105] });
  y += 2;
  y = drawCommitteeDigitalSignatureBadgesPdf(
    doc,
    y,
    opts?.members && opts.members.length > 0 ? opts.members : getActiveSaccoMembers(),
    {
      roles: ['Treasurer', 'Secretary', 'Coordinator'],
      subtitle,
      attestationDate: v.date,
      sealSerialSeed: v.receiptNumber,
    }
  );

  applySaccoDocumentFooters(doc, { verificationCode: `VOUCH-${v.receiptNumber}` });
  doc.save(`Payment_Voucher_${v.receiptNumber}_${v.memberName.replace(/\s+/g, '_')}.pdf`);
}

export interface PersonalStatementPdfMetrics {
  lastPayDate?: string;
  paymentCompliance?: number;
  totalFines?: number;
  insurancePayoutDate?: string;
  expectedInsurancePayout?: number;
  sharesPayoutDate?: string;
  expectedSharesPayout?: number;
  balanceCarriedForward?: number;
  weeklySavings?: number;
  sharedInvestmentProfits?: number;
  individualWalletTotal?: number;
  insurancePoolBalance?: number;
  registrationFeePaid?: number;
  saccoPoolTotalRemitted?: number;
}

export function downloadPersonalReportPdf(
  member: Member,
  memberContributions: Contribution[],
  memberLoans: Loan[],
  projectedDividend: number,
  metrics?: PersonalStatementPdfMetrics
) {
  const doc = new jsPDF();
  const subtitle = `Personal Member Account Statement (${member.id})`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `STMT-${member.id}`,
    badgeText: `${member.tier} TIER`,
  });

  const schedule = getSaccoFinancialYearSchedule();
  const latestContrib = getLatestContributionEntry(memberContributions);
  const resolvedLastPayDate =
    metrics?.lastPayDate ||
    (latestContrib
      ? latestContrib.paymentTime
        ? `${latestContrib.date} at ${latestContrib.paymentTime}`
        : latestContrib.date
      : 'No contributions yet');
  const resolvedCompliance =
    metrics?.paymentCompliance ??
    (memberContributions.length > 0
      ? Math.round((memberContributions.filter((c) => c.status !== 'Late').length / memberContributions.length) * 1000) / 10
      : 0);
  const wallet = computeMemberWalletBreakdown({
    member,
    contributions: memberContributions,
    loans: memberLoans,
  });
  const weeklySavings = metrics?.weeklySavings ?? wallet.weeklySavings;
  const sharedInvestmentProfits = metrics?.sharedInvestmentProfits ?? wallet.sharedInvestmentProfitsTotal;
  const individualWalletTotal = metrics?.individualWalletTotal ?? wallet.individualWalletTotal;
  const insurancePoolBalance = metrics?.insurancePoolBalance ?? wallet.insurancePoolBalance;
  const regFeePaid = metrics?.registrationFeePaid ?? wallet.registrationFeePaid;
  const resolvedFines = metrics?.totalFines ?? wallet.finesPaid;
  const saccoPoolRemitted = metrics?.saccoPoolTotalRemitted ?? wallet.saccoPoolTotalRemitted;
  const resolvedInsuranceDate = metrics?.insurancePayoutDate || schedule.insurancePayoutDate;
  const resolvedExpectedInsurance = metrics?.expectedInsurancePayout ?? insurancePoolBalance;
  const resolvedSharesDate = metrics?.sharesPayoutDate || schedule.sharesPayoutDate;
  const resolvedExpectedShares = metrics?.expectedSharesPayout ?? individualWalletTotal + Math.round(projectedDividend);
  const resolvedBalanceCarriedForward =
    metrics?.balanceCarriedForward ?? resolvedExpectedShares + resolvedExpectedInsurance;

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Individual Wallet', value: `UGX ${Math.round(individualWalletTotal).toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Specific Insurance Pool', value: `UGX ${Math.round(insurancePoolBalance).toLocaleString()}`, accentColor: [59, 130, 246] },
    { label: 'SACCO Pool Remitted', value: `UGX ${Math.round(saccoPoolRemitted).toLocaleString()}`, accentColor: [139, 92, 246] },
    { label: 'Est. FY Dividend', value: `UGX ${Math.round(projectedDividend).toLocaleString()}`, accentColor: [16, 185, 129] },
  ]);

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      labelWidth: 66,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Member Profile');
  kv('Member Name', member.name, { valueBold: true });
  kv('Member ID', member.id);
  kv('Role & Share Tier', `${member.role} (${member.tier})`);
  kv('Status', member.status, { valueBold: true, valueColor: member.status === 'Active' ? [5, 150, 105] : [180, 83, 9] });
  kv('Joined Date', member.joinedDate);
  kv('Phone', member.phone);
  kv('Next of Kin', `${member.nextOfKinName} (${member.nextOfKinRelation})`);

  y += 3;
  y = ensurePageSpace(doc, y, 56, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Three-Pool Financial & Payout Summary');
  rowIdx = 0;
  kv('Individual Wallet Total (Savings + Inv. Profits)', `UGX ${Math.round(individualWalletTotal).toLocaleString()}`, { valueBold: true, valueColor: [5, 150, 105] });
  kv('  - Weekly Share Savings (Strict)', `UGX ${Math.round(weeklySavings).toLocaleString()}`);
  kv('  - Shared Investment Profits Credited', `UGX ${Math.round(sharedInvestmentProfits).toLocaleString()}`);
  kv('Specific Insurance Pool (Dedicated Pool)', `UGX ${Math.round(insurancePoolBalance).toLocaleString()}`, { valueBold: true, valueColor: [37, 99, 235] });
  kv('Registration Fee Paid (To SACCO Pool)', `UGX ${Math.round(regFeePaid).toLocaleString()}`);
  kv('Fines & Penalties Paid (To SACCO Pool)', `UGX ${Math.round(resolvedFines).toLocaleString()}`);
  kv('Total Remitted to SACCO Pool (Non-Savings)', `UGX ${Math.round(saccoPoolRemitted).toLocaleString()}`, { valueBold: true });
  kv('Last Pay Date', resolvedLastPayDate);
  kv('Payment Compliance', `${resolvedCompliance}%`);
  kv('Projected Year-End Dividend Share', `UGX ${Math.round(projectedDividend).toLocaleString()}`, { valueColor: [5, 150, 105] });
  kv('Insurance Pool Payout Date (2 wks pre-FY)', resolvedInsuranceDate);
  kv('Expected Insurance Pool Payout', `UGX ${Math.round(resolvedExpectedInsurance).toLocaleString()}`);
  kv('Individual Wallet Payout Date (FY End)', resolvedSharesDate);
  kv('Expected Individual Wallet Payout', `UGX ${Math.round(resolvedExpectedShares).toLocaleString()}`, { valueBold: true });
  kv('Combined Year-End Entitlement (Wallet + Ins. Pool)', `UGX ${Math.round(resolvedBalanceCarriedForward).toLocaleString()}`, {
    valueBold: true,
    valueColor: [5, 150, 105],
  });

  y += 3;
  y = ensurePageSpace(doc, y, 28, subtitle);
  y = drawSaccoSectionTitle(doc, y, `3. Recent Contributions (${memberContributions.length})`);
  const sortedContribs = [...memberContributions].sort((a, b) => {
    const kA = `${a.date}T${a.paymentTime || '00:00'}`;
    const kB = `${b.date}T${b.paymentTime || '00:00'}`;
    return kB.localeCompare(kA);
  });

  if (sortedContribs.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No contributions recorded yet.', 16, y);
    y += 7;
  } else {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y - 3.5, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('DATE & TIME', 16, y + 0.5);
    doc.text('RECEIPT REF', 49, y + 0.5);
    doc.text('SHARES', 88, y + 0.5);
    doc.text('INSURANCE', 118, y + 0.5);
    doc.text('CHANNEL', 148, y + 0.5);
    doc.text('TOTAL PAID', 194, y + 0.5, { align: 'right' });
    y += 6.5;

    sortedContribs.slice(0, 15).forEach((c, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.8, 'F');
      }
      const totalC = (c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(c.paymentTime ? `${c.date} ${c.paymentTime}` : c.date, 16, y);
      doc.text(c.receiptNumber || c.id, 49, y);
      doc.text(`UGX ${c.shareAmount.toLocaleString()}`, 88, y);
      doc.text(`UGX ${c.insuranceAmount.toLocaleString()}`, 118, y);
      doc.text(c.paymentMode, 148, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(`UGX ${totalC.toLocaleString()}`, 194, y, { align: 'right' });
      y += 5.8;
    });
  }

  y += 3;
  y = ensurePageSpace(doc, y, 22, subtitle);
  y = drawSaccoSectionTitle(doc, y, `4. Loans Portfolio (${memberLoans.length})`);
  if (memberLoans.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No active or past loans recorded.', 16, y);
  } else {
    memberLoans.forEach((l, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.8, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${l.id}  |  Principal: UGX ${l.amountRequested.toLocaleString()} (${l.repaymentPeriodMonths}m @ ${l.interestRateMonthly}%/mo)  |  Repaid: UGX ${l.totalRepaid.toLocaleString()}  |  Stage: ${(l.workflowStage || 'Submitted').replace(/_/g, ' ')}`,
        16,
        y
      );
      y += 5.8;
    });
  }

  y += 5;
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '5. Required Digital Signatures & Verification');
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Treasurer', 'Secretary', 'Chairperson'],
    subtitle,
    sealSerialSeed: `STMT-${member.id}`,
  });

  applySaccoDocumentFooters(doc, { verificationCode: `STMT-${member.id}-VERIFIED` });
  doc.save(`Personal_Report_${member.id}_${member.name.replace(/\s+/g, '_')}.pdf`);
}

export function downloadFullSaccoStatementPdf(summary: SaccoStatementSummary) {
  const doc = new jsPDF();
  const subtitle = `Full SACCO Financial Statement (FY ${summary.financialYear})`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `FIN-FY-${summary.financialYear}`,
    issueDate: summary.statusAsAtDate,
    badgeText: 'AUDITED STATEMENT',
  });

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();
  const lastSaccoPayLabel = summary.lastSaccoPayTime
    ? `${summary.lastSaccoPayDate} at ${summary.lastSaccoPayTime}`
    : summary.lastSaccoPayDate;

  const resolvedSaccoPoolTotal =
    summary.saccoPoolTotal ??
    ((summary.totalRegistrationFees || 0) +
      (summary.totalFines || 0) +
      (summary.totalAnnualRetainerFees || 0) +
      (summary.totalLoanProcessingFees || 0) +
      (summary.totalOtherSaccoFees || 0));

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Member Wallets Pool', value: formatUGX(summary.totalSaccoShares), accentColor: [245, 158, 11] },
    { label: 'Specific Insurance Pool', value: formatUGX(summary.netInsurancePool), accentColor: [59, 130, 246] },
    { label: 'SACCO Pool (Fees/Fines)', value: formatUGX(resolvedSaccoPoolTotal), accentColor: [139, 92, 246] },
    { label: 'Total Profits', value: formatUGX(summary.totalProfits), accentColor: [16, 185, 129] },
  ]);

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      labelWidth: 74,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Executive Summary & Three-Pool Ledger Totals');
  kv('Status as at Date', summary.statusAsAtDate);
  kv('SACCO Financial Year', `${summary.fyStartDate} to ${summary.fyEndDate}`);
  kv('Registered Active Members', `${summary.totalMembersCount} Members (${summary.paidRegistrationCount} Registration Paid)`);
  kv('1. Member Individual Wallets Pool (Savings + Profits)', formatUGX(summary.totalSaccoShares), { valueBold: true });
  kv('  - Weekly Share Savings (Strict)', formatUGX(summary.totalWeeklyMemberSavings ?? summary.totalSaccoShares));
  kv('  - Shared Investment Profits in Member Wallets', formatUGX(summary.totalSharedInvestmentProfits || 0));
  kv('2. Specific Insurance Pool (Gross Collected)', formatUGX(summary.totalSaccoInsurance), { valueBold: true, valueColor: [37, 99, 235] });
  kv('  - Welfare Claims Disbursed from Insurance Pool', formatUGX(summary.totalWelfareDisbursed));
  kv('  - Net Specific Insurance Pool (Distributable)', formatUGX(summary.netInsurancePool), { valueBold: true });
  kv('3. SACCO Pool (Reg Fees, Fines, Retainers & Fees)', formatUGX(resolvedSaccoPoolTotal), { valueBold: true });
  kv('  - Registration Fees Collected (SACCO Pool)', formatUGX(summary.totalRegistrationFees));
  kv('  - Fines & Loan Penalties (SACCO Pool)', formatUGX(summary.totalFines));
  kv('Last SACCO Contribution Date', lastSaccoPayLabel);
  kv('Overall On-Time Compliance', `${summary.saccoCompliance}%`, { valueColor: [5, 150, 105] });
  kv('Total Investment Portfolio Returns', formatUGX(summary.totalInvestmentProfit));
  kv('Loan Portfolio Interest Yield', formatUGX(summary.totalLoanInterestEarned));
  kv('Total SACCO Profits (Investments + Loans)', formatUGX(summary.totalProfits), { valueBold: true, valueColor: [5, 150, 105] });
  kv('Insurance Payout Date (2 wks pre-FY)', summary.insurancePayoutDate);
  kv('Expected Insurance Fund Payout', formatUGX(summary.expectedInsurancePayoutTotal));
  kv('Shares & Dividend Payout Date (FY End)', summary.sharesPayoutDate);
  kv('Expected Shares & Investment Payout', formatUGX(summary.expectedSharesPayoutTotal));
  kv('Total Loans Disbursed', formatUGX(summary.totalLoanPortfolio));
  kv('Total Loan Repayments Received', formatUGX(summary.totalRepaidLoans));
  kv('Total Outstanding Loans (Incl. Interest)', formatUGX(summary.totalOutstandingLoans));
  kv('Investable Capital Pool', formatUGX(summary.investableCapital));
  kv('Total SACCO Balance Carried Forward', formatUGX(summary.totalBalanceCarriedForward), {
    valueBold: true,
    valueColor: [5, 150, 105],
  });

  y += 4;
  y = ensurePageSpace(doc, y, 44, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Certified Executive Sign-Off & Digital Signatures');
  rowIdx = 0;
  kv('Chairperson', `${summary.chairName} (Digital Verified)`, { valueBold: true });
  kv('Secretary', `${summary.secName} (Digital Verified)`, { valueBold: true });
  kv('Treasurer', `${summary.treasName} (Digital Verified)`, { valueBold: true });
  kv('Verification Hash', `SIG-SACCO-STATEMENT-${summary.financialYear}-FINAL`, { valueColor: [5, 150, 105] });
  y += 2;
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Chairperson', 'Secretary', 'Treasurer'],
    subtitle,
    attestationDate: summary.statusAsAtDate,
    sealSerialSeed: `FIN-FY-${summary.financialYear}`,
  });

  applySaccoDocumentFooters(doc, { verificationCode: `SIG-SACCO-${summary.financialYear}-FINAL` });
  doc.save(`Full_SACCO_Financial_Statement_${summary.statusAsAtDate}.pdf`);
}

export function downloadWelfareClaimPdf(claim: WelfareClaim, membersList: Member[] = []) {
  const doc = new jsPDF();
  const subtitle = 'Official Welfare Support Claim Dossier';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: claim.id,
    issueDate: claim.submissionDate,
    badgeText: 'WELFARE CLAIM',
  });

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Welfare Claim Summary');
  kv('Claim ID', claim.id, { valueBold: true });
  kv('Member Name', `${claim.memberName} (${claim.memberId})`);
  kv('Event Type', claim.eventType);
  kv('Occurrence Date', claim.occurrenceDate);
  kv('Submission Date', claim.submissionDate);
  kv('Preferred Mode', claim.preferredMode);
  kv('Amount Requested', `UGX ${(claim.amountRequested || claim.amountApproved).toLocaleString()}`, {
    valueBold: true,
    valueColor: [5, 150, 105],
  });
  kv('Supporting Details', claim.proofDetails);

  y += 3;
  y = ensurePageSpace(doc, y, 36, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Digital Workflow Approvals');
  rowIdx = 0;
  const welfareSteps = buildWelfarePipelineSteps(claim, membersList);
  welfareSteps.forEach((step) => {
    const statusText = step.optional
      ? 'Auto-Skipped (Applicant Recused)'
      : step.done
        ? 'Approved / Completed'
        : 'Pending';
    kv(`${step.step}. ${step.label}`, statusText, {
      valueBold: true,
      valueColor: step.optional ? [79, 70, 229] : step.done ? [5, 150, 105] : [180, 83, 9],
    });
  });

  y += 4;
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '3. Required Digital Signatures & Verification');
  y = drawCommitteeDigitalSignatureBadgesPdf(
    doc,
    y,
    membersList.length > 0 ? membersList : getActiveSaccoMembers(),
    {
      roles: ['Coordinator', 'Treasurer', 'Chairperson'],
      subtitle,
      attestationDate: claim.submissionDate,
      approvalMap: {
        Coordinator: Boolean(claim.coordinatorReviewed),
        Treasurer: Boolean(claim.treasurerValidated),
        Chairperson: Boolean(claim.chairpersonApproved),
      },
      sealSerialSeed: `WELFARE-${claim.id}`,
    }
  );

  applySaccoDocumentFooters(doc, { verificationCode: `SIG-WELFARE-${claim.id}` });
  doc.save(`Welfare_Claim_${claim.id}_${claim.memberName.replace(/\s+/g, '_')}.pdf`);
}

export async function downloadCr80IdCardPdf(params: {
  name: string;
  memberId: string;
  admissionNo: string;
  tier: string;
  role: string;
  status?: string;
  joinedDate: string;
  photoDataUrl?: string;
  digitalSignature?: string;
  digitalSignatureHash?: string;
}) {
  // Exact CR80 Dimensions: 85.6mm x 53.98mm (landscape)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.6, 53.98] });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 85.6, 53.98, 'F');

  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.5);
  doc.rect(1.5, 1.5, 82.6, 50.98);

  // Official Crest Emblem
  drawSaccoLogoEmblem(doc, 3.5, 3.2, 7.6);

  doc.setTextColor(253, 230, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.text(SACCO_BRAND.name, 12.2, 6);
  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(4.6);
  doc.text(`"${SACCO_BRAND.motto}"  •  ${SACCO_BRAND.location}`, 12.2, 8.7);

  // Status & Tier indicator
  const memberStatus = params.status || 'Active';
  const statusRgb: [number, number, number] =
    memberStatus === 'Active'
      ? [16, 185, 129]
      : memberStatus === 'Suspended'
        ? [245, 158, 11]
        : [239, 68, 68];

  doc.setFillColor(statusRgb[0], statusRgb[1], statusRgb[2]);
  doc.roundedRect(62, 3.8, 19.5, 4.2, 0.8, 0.8, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text(`${memberStatus.toUpperCase()} · ${params.tier}`, 63, 6.6);

  // Photo box
  doc.setFillColor(51, 65, 85);
  doc.rect(4, 12.5, 14, 17, 'F');
  if (params.photoDataUrl && params.photoDataUrl.startsWith('data:image/')) {
    try {
      const fmt = params.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(params.photoDataUrl, fmt, 4, 12.5, 14, 17);
    } catch {
      doc.setTextColor(148, 163, 184);
      doc.setFontSize(5);
      doc.text('PHOTO', 7.5, 21.5);
    }
  } else {
    doc.setTextColor(148, 163, 184);
    doc.setFontSize(5);
    doc.text('PHOTO', 7.5, 21.5);
  }

  // Member details (leaving right edge cleanly open for high-contrast QR Code)
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(doc.splitTextToSize(params.name, 42)[0] || params.name, 20, 15.6);

  doc.setFont('courier', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(252, 211, 77);
  doc.text(`ID: ${params.memberId}`, 20, 19.6);
  doc.setFont('courier', 'normal');
  doc.setTextColor(226, 232, 240);
  doc.text(`Role: ${params.role}`, 20, 23.2);
  doc.text(`Adm: ${params.admissionNo} · ${params.joinedDate}`, 20, 26.8);

  // Printable High-Contrast QR Code (Encodes Member ID for Mobile Camera Check-In)
  try {
    const qrDataUrl = await generateMemberQrDataUrl(params.memberId, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(64.5, 10.2, 17, 19.2, 0.8, 0.8, 'F');
    doc.addImage(qrDataUrl, 'PNG', 65.5, 10.8, 15, 15);
    doc.setTextColor(0, 0, 0);
    doc.setFont('courier', 'bold');
    doc.setFontSize(3.6);
    doc.text('SCAN QR ID', 73, 28.2, { align: 'center' });
  } catch {
    // Fallback if QR rendering unavailable
  }

  // Auto-generated Digital Signature strip
  const sigText = params.digitalSignature || params.name;
  const sigHash = params.digitalSignatureHash || `SIG-${params.memberId.replace(/[^A-Z0-9]/gi, '')}`;
  doc.setFont('times', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(253, 230, 138);
  doc.text(sigText, 4, 33.2);
  doc.setFont('courier', 'normal');
  doc.setFontSize(4.5);
  doc.setTextColor(52, 211, 153);
  doc.text(`SIG: ${sigHash}`, 42, 33.2);

  // Scannable White-Backed Status Barcode Strip
  const barcodeVal = buildMemberStatusBarcodeValue(params.memberId, memberStatus);
  const { totalUnits, bars, encodedText } = generateCode39Bars(barcodeVal);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(4, 35.2, 77.6, 13.2, 0.8, 0.8, 'F');

  const barAreaX = 7;
  const barAreaW = 71.6;
  const barAreaY = 36.4;
  const barAreaH = 7.4;
  const scale = barAreaW / totalUnits;

  doc.setFillColor(15, 23, 42);
  for (const b of bars) {
    doc.rect(barAreaX + b.x * scale, barAreaY, b.width * scale, barAreaH, 'F');
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  doc.setFontSize(4.8);
  doc.text(`*${encodedText}*`, 42.8, 47.2, { align: 'center' });

  // Footer with official SACCO location & contacts
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.1);
  doc.text(`${SACCO_BRAND.location}  •  +256 700 123456  •  ${SACCO_BRAND.email}`, 42.8, 51.1, {
    align: 'center',
  });

  doc.save(`GRCH_ID_Card_${params.memberId}_${params.name.replace(/\s+/g, '_')}.pdf`);
}

export function downloadAttachmentDocument(params: {
  title: string;
  type: string;
  applicantName: string;
  date: string;
  attachment?: AttachmentFile;
}) {
  if (params.attachment?.dataUrl) {
    triggerDataUrlDownload(params.attachment.dataUrl, params.attachment.name);
    return;
  }

  const doc = new jsPDF();
  const subtitle = `Verified Document Record: ${params.type}`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    issueDate: params.date,
    badgeText: 'VAULT RECORD',
  });

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, 'Attached Document Verification Record');
  kv('Document Title', params.title, { valueBold: true });
  kv('Document Category', params.type);
  kv('Applicant / Member', params.applicantName);
  kv('Submission Date', params.date);
  kv('File Name', params.attachment?.name || `${params.title.replace(/\s+/g, '_')}.pdf`);
  kv('Verification Status', `Authenticated & Archived by ${SACCO_BRAND.name}`, {
    valueBold: true,
    valueColor: [5, 150, 105],
  });

  applySaccoDocumentFooters(doc);
  const safeName = (params.attachment?.name || `${params.title}_${params.applicantName}`).replace(/[^a-zA-Z0-9_.-]/g, '_');
  const finalName = safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  doc.save(finalName);
}

export function downloadRepaymentSchedulePdf(loan: Loan, rows: RepaymentInstallment[]) {
  const doc = new jsPDF();
  const subtitle = `Approved Loan Repayment Schedule (${loan.id})`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: loan.id,
    issueDate: loan.applicationDate,
    badgeText: 'REPAYMENT SCHEDULE',
  });

  const totals = getLoanTotals(loan);
  const totalInterest = totals.totalInterest;
  const penaltiesAccrued = totals.penaltiesAccrued;
  const totalRepayable = totals.totalRepayableWithPenalties;
  const remainingTotal = totals.outstandingBalance;

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Principal Approved', value: `UGX ${loan.amountRequested.toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Total Repayable', value: `UGX ${Math.round(totalRepayable).toLocaleString()}`, accentColor: [59, 130, 246] },
    { label: 'Repaid to Date', value: `UGX ${Math.round(loan.totalRepaid).toLocaleString()}`, accentColor: [16, 185, 129] },
    { label: 'Outstanding', value: `UGX ${Math.round(remainingTotal).toLocaleString()}`, accentColor: [244, 63, 94] },
  ]);

  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Approved Loan Overview');
  kv('Loan Reference', loan.id, { valueBold: true });
  kv('Borrower', `${loan.borrowerName} (${loan.borrowerType})`);
  kv('Principal Approved', `UGX ${loan.amountRequested.toLocaleString()}`);
  kv('Interest Rate', `${loan.interestRateMonthly}% per month on reducing balance (${loan.repaymentPeriodMonths} months)`);
  kv('Total Interest Accrual', `UGX ${Math.round(totalInterest).toLocaleString()}`);
  kv('Accrued Late Penalties', `UGX ${Math.round(penaltiesAccrued).toLocaleString()}`);
  kv('Total Repayable Obligation', `UGX ${Math.round(totalRepayable).toLocaleString()}`, { valueBold: true });
  kv('Repaid to Date', `UGX ${Math.round(loan.totalRepaid).toLocaleString()}`, { valueColor: [5, 150, 105] });
  kv('Outstanding Debt Balance', `UGX ${Math.round(remainingTotal).toLocaleString()}`, {
    valueBold: true,
    valueColor: remainingTotal > 0 ? [220, 38, 38] : [5, 150, 105],
  });

  y += 4;
  y = ensurePageSpace(doc, y, 22, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Installment Breakdown & Interest Accrual');

  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('#', 16, y + 4.8);
  doc.text('Due Date', 24, y + 4.8);
  doc.text('Principal', 48, y + 4.8);
  doc.text('Interest', 76, y + 4.8);
  doc.text('Cum. Int.', 102, y + 4.8);
  doc.text('Installment', 128, y + 4.8);
  doc.text('Bal. After', 156, y + 4.8);
  doc.text('Status', 180, y + 4.8);
  y += 9;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  rows.forEach((row, idx) => {
    y = ensurePageSpace(doc, y, 7, subtitle);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 3.8, 182, 5.8, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.text(String(row.installmentNumber), 16, y);
    doc.text(row.expectedDate, 24, y);
    doc.text(Math.round(row.principalDue).toLocaleString(), 48, y);
    doc.text(Math.round(row.monthlyInterest).toLocaleString(), 76, y);
    doc.text(Math.round(row.cumulativeInterest).toLocaleString(), 102, y);
    doc.text(Math.round(row.totalInstallment).toLocaleString(), 128, y);
    doc.text(Math.round(row.remainingBalance).toLocaleString(), 156, y);
    doc.text(row.status, 180, y);
    y += 6;
  });

  applySaccoDocumentFooters(doc, { verificationCode: `SCHED-${loan.id}` });
  doc.save(`Repayment_Schedule_${loan.id}_${loan.borrowerName.replace(/\s+/g, '_')}.pdf`);
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  // Neutralize spreadsheet formula prefixes (CWE-1236)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportMembersRegisterCsv(
  members: Member[],
  loyaltyByMemberId?: Map<string, MemberLoyaltyProfile>
): number {
  const headers = [
    'Member ID',
    'Admission No',
    'First Name',
    'Middle Name',
    'Surname',
    'Role',
    'Share Tier',
    'Status',
    'Total Shares (UGX)',
    'Insurance Fund (UGX)',
    'Loyalty Standing',
    'Loyalty Points',
    'Registration Fee Paid',
    'Phone Number',
    'Primary Email',
    'Secondary Email',
    'Gender',
    'Date of Birth',
    'National ID (NIN)',
    'Residential Address',
    'Occupation',
    'Marital Status',
    'Payment Method',
    'Recommender Name',
    'Purpose for Joining',
    'Next of Kin Name',
    'Next of Kin Relation',
    'Next of Kin Phone',
    'Next of Kin Address',
    'Joined Date',
    'Digital Signature',
    'Signature Verification Hash',
  ];

  const rows = members.map((m) => {
    const lp = loyaltyByMemberId?.get(m.id);
    const nameParts = resolveNameParts(m);
    return [
      m.id,
      m.admissionNo || '',
      nameParts.firstName,
      nameParts.middleName,
      nameParts.surname,
      m.role,
      m.tier,
      m.status,
      m.sharesTotal,
      m.insuranceFundTotal,
      lp?.loyaltyRank || 'Rising Saver',
      lp?.loyaltyPoints ?? 0,
      m.registrationPaid ? 'Paid' : 'Pending',
      m.phone,
      m.email,
      m.secondaryEmail || '',
      m.gender || '',
      m.dateOfBirth || '',
      m.nin || '',
      m.address || '',
      m.occupation || '',
      m.maritalStatus || '',
      m.paymentMethod || '',
      m.recommenderName || '',
      m.purposeForJoining || '',
      m.nextOfKinName,
      m.nextOfKinRelation,
      m.nextOfKinPhone,
      m.nextOfKinAddress || '',
      m.joinedDate,
      m.digitalSignature || m.name,
      m.digitalSignatureHash || '',
    ];
  });

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const today = new Date().toISOString().split('T')[0];
  triggerBlobDownload(
    new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
    `Golden_Ray_Members_Register_${today}.csv`
  );
  return members.length;
}

export function exportMembersRegisterExcel(
  members: Member[],
  loyaltyByMemberId?: Map<string, MemberLoyaltyProfile>
): number {
  const headers = [
    'Member ID',
    'Admission No',
    'First Name',
    'Middle Name',
    'Surname',
    'Role',
    'Share Tier',
    'Status',
    'Total Shares (UGX)',
    'Insurance Fund (UGX)',
    'Loyalty Standing',
    'Loyalty Points',
    'Registration Fee Paid',
    'Phone Number',
    'Primary Email',
    'Secondary Email',
    'Gender',
    'Date of Birth',
    'National ID (NIN)',
    'Residential Address',
    'Occupation',
    'Marital Status',
    'Payment Method',
    'Recommender Name',
    'Purpose for Joining',
    'Next of Kin Name',
    'Next of Kin Relation',
    'Next of Kin Phone',
    'Next of Kin Address',
    'Joined Date',
    'Digital Signature',
    'Signature Verification Hash',
  ];

  const rows: (string | number)[][] = members.map((m) => {
    const lp = loyaltyByMemberId?.get(m.id);
    const nameParts = resolveNameParts(m);
    return [
      m.id,
      m.admissionNo || '',
      nameParts.firstName,
      nameParts.middleName,
      nameParts.surname,
      m.role,
      m.tier,
      m.status,
      Number(m.sharesTotal) || 0,
      Number(m.insuranceFundTotal) || 0,
      lp?.loyaltyRank || 'Rising Saver',
      Number(lp?.loyaltyPoints ?? 0),
      m.registrationPaid ? 'Paid' : 'Pending',
      m.phone,
      m.email,
      m.secondaryEmail || '',
      m.gender || '',
      m.dateOfBirth || '',
      m.nin || '',
      m.address || '',
      m.occupation || '',
      m.maritalStatus || '',
      m.paymentMethod || '',
      m.recommenderName || '',
      m.purposeForJoining || '',
      m.nextOfKinName,
      m.nextOfKinRelation,
      m.nextOfKinPhone,
      m.nextOfKinAddress || '',
      m.joinedDate,
      m.digitalSignature || m.name,
      m.digitalSignatureHash || '',
    ];
  });

  const totalShares = members.reduce((sum, m) => sum + (Number(m.sharesTotal) || 0), 0);
  const totalInsurance = members.reduce((sum, m) => sum + (Number(m.insuranceFundTotal) || 0), 0);
  const summaryRow: (string | number)[] = headers.map((_, idx) => {
    if (idx === 0) return 'TOTAL';
    if (idx === 2) return `${members.length} Member${members.length === 1 ? '' : 's'}`;
    if (idx === 8) return totalShares;
    if (idx === 9) return totalInsurance;
    return '';
  });

  const aoa = [headers, ...rows, summaryRow];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  // Format numeric currency & points columns
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  for (let r = 1; r <= range.e.r; r++) {
    for (const c of [8, 9, 11]) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[cellRef];
      if (cell && cell.t === 'n') {
        cell.z = '#,##0';
      }
    }
  }

  // Auto-fit column widths reasonably
  worksheet['!cols'] = headers.map((h, c) => {
    let maxLen = h.length;
    for (let r = 0; r < aoa.length; r++) {
      const val = aoa[r][c];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 2, 12), 40) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Members Ledger');

  const today = new Date().toISOString().split('T')[0];
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Golden_Ray_Members_Ledger_${today}.xlsx`
  );
  return members.length;
}

export function downloadMembersRegisterPdf(
  members: Member[],
  contributions: Contribution[] = [],
  loans: Loan[] = [],
  loyaltyByMemberId?: Map<string, MemberLoyaltyProfile>,
  scopeLabel = 'All Registered Members'
): number {
  const doc = new jsPDF();
  const today = new Date().toISOString().split('T')[0];
  const subtitle = `Official Members Register & Member Statements (${scopeLabel})`;

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `REG-STMT-${today}`,
    issueDate: today,
    badgeText: `${members.length} MEMBER${members.length === 1 ? '' : 'S'}`,
  });

  const activeCount = members.filter((m) => m.status === 'Active').length;
  const totalShares = members.reduce((sum, m) => sum + (m.sharesTotal || 0), 0);
  const totalInsurance = members.reduce((sum, m) => sum + (m.insuranceFundTotal || 0), 0);
  const combinedEquity = totalShares + totalInsurance;

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Members Included', value: `${members.length} (${activeCount} Active)`, accentColor: [99, 102, 241] },
    { label: 'Total Share Capital', value: `UGX ${totalShares.toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Insurance Fund', value: `UGX ${totalInsurance.toLocaleString()}`, accentColor: [59, 130, 246] },
    { label: 'Combined Equity', value: `UGX ${combinedEquity.toLocaleString()}`, accentColor: [16, 185, 129] },
  ]);

  // Section 1: Consolidated Register Summary Table
  y = drawSaccoSectionTitle(doc, y, `1. Consolidated Members Register (${members.length})`);

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, topY - 3.5, 182, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('MEMBER ID & NAME', 16, topY + 0.5);
    doc.text('ROLE & TIER', 78, topY + 0.5);
    doc.text('STATUS', 114, topY + 0.5);
    doc.text('SHARES (UGX)', 152, topY + 0.5, { align: 'right' });
    doc.text('INSURANCE (UGX)', 176, topY + 0.5, { align: 'right' });
    doc.text('TOTAL EQUITY', 194, topY + 0.5, { align: 'right' });
    return topY + 6.5;
  };

  if (members.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No members match the selected export filter.', 16, y);
    y += 8;
  } else {
    y = drawTableHeader(y);

    members.forEach((m, idx) => {
      if (y + 7 > 274) {
        doc.addPage();
        y = drawSaccoContinuationHeader(doc, subtitle);
        y = drawTableHeader(y);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.8, 'F');
      }
      const memberEquity = (m.sharesTotal || 0) + (m.insuranceFundTotal || 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(15, 23, 42);
      const idName = doc.splitTextToSize(`${m.id} · ${m.name}`, 59)[0] || `${m.id} · ${m.name}`;
      doc.text(idName, 16, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      const roleTier = doc.splitTextToSize(`${m.role} (${m.tier})`, 33)[0] || m.tier;
      doc.text(roleTier, 78, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(m.status === 'Active' ? 5 : m.status === 'Suspended' ? 180 : 190, m.status === 'Active' ? 150 : m.status === 'Suspended' ? 83 : 18, m.status === 'Active' ? 105 : m.status === 'Suspended' ? 9 : 60);
      doc.text(m.status, 114, y);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text((m.sharesTotal || 0).toLocaleString(), 152, y, { align: 'right' });
      doc.text((m.insuranceFundTotal || 0).toLocaleString(), 176, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(memberEquity.toLocaleString(), 194, y, { align: 'right' });
      y += 5.8;
    });
  }

  // Section 2: Detailed Individual Member Statements
  y += 4;
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Individual Member Financial & Governance Statements');

  members.forEach((m, idx) => {
    y = ensurePageSpace(doc, y, 42, subtitle);

    const memberContribs = contributions.filter((c) => c.memberId === m.id);
    const memberLoans = loans.filter(
      (l) => l.borrowerId === m.id || l.borrowerName.toLowerCase() === m.name.toLowerCase()
    );
    const totalContributed = memberContribs.reduce(
      (sum, c) => sum + (c.shareAmount || 0) + (c.insuranceAmount || 0),
      0
    );
    const activeLoansCount = memberLoans.filter(
      (l) => l.chairpersonApproved && l.workflowStage !== 'Completed'
    ).length;
    const totalLoanPrincipal = memberLoans.reduce((sum, l) => sum + (l.amountRequested || 0), 0);
    const totalLoanRepaid = memberLoans.reduce((sum, l) => sum + (l.totalRepaid || 0), 0);
    const lp = loyaltyByMemberId?.get(m.id);
    const projectedDiv = Math.round((m.sharesTotal || 0) * 0.145);

    // Card header band for each member statement
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(14, y - 3.5, 182, 7.2, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(255, 255, 255);
    doc.text(`${idx + 1}. ${m.name} (${m.id})`, 17, y + 1.2);
    doc.setFontSize(7.4);
    doc.setTextColor(251, 191, 36);
    doc.text(`${m.role.toUpperCase()} • ${m.tier} TIER • ${m.status.toUpperCase()}`, 193, y + 1.2, {
      align: 'right',
    });
    y += 7;

    let rowIdx = 0;
    const kv = (
      label: string,
      value: string,
      opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}
    ) => {
      y = drawSaccoKeyValueRow(doc, y, label, value, {
        striped: rowIdx++ % 2 === 0,
        labelWidth: 58,
        continuationSubtitle: subtitle,
        ...opts,
      });
    };

    kv('Contact & Admission', `${m.phone || '-'} • ${m.email || '-'}${m.admissionNo ? ` • Adm: ${m.admissionNo}` : ''}`);
    kv('Joined & Next of Kin', `Joined ${m.joinedDate} • NOK: ${m.nextOfKinName} (${m.nextOfKinRelation}, ${m.nextOfKinPhone})`);
    kv(
      'Share Capital & Equity',
      `Shares: UGX ${(m.sharesTotal || 0).toLocaleString()} | Insurance: UGX ${(m.insuranceFundTotal || 0).toLocaleString()} | Est. Dividend: UGX ${projectedDiv.toLocaleString()}`,
      { valueBold: true, valueColor: [5, 150, 105] }
    );
    kv(
      'Ledger & Loans Activity',
      `${memberContribs.length} Contribution(s) (UGX ${totalContributed.toLocaleString()}) • ${memberLoans.length} Loan(s) (${activeLoansCount} active, Principal UGX ${totalLoanPrincipal.toLocaleString()}, Repaid UGX ${totalLoanRepaid.toLocaleString()})`
    );
    kv(
      'Standing & Verification',
      `${lp ? `${lp.loyaltyRank} (${lp.loyaltyPoints} pts)` : 'Active Standing'} • Sig Hash: ${m.digitalSignatureHash || `SIG-${m.id.replace(/[^A-Z0-9]/gi, '')}`}`
    );
    y += 3.5;
  });

  applySaccoDocumentFooters(doc, { verificationCode: `REG-STMT-${today}-VERIFIED` });
  doc.save(`Golden_Ray_Member_Statements_${today}.pdf`);
  return members.length;
}


export interface BallotPaperCandidate {
  id: string;
  candidateName: string;
  candidateId: string;
  nominator: string;
  seconder: string;
}

export interface BallotPaperPosition {
  position: string;
  candidates: BallotPaperCandidate[];
}

export function downloadBallotPaperPdf(params: {
  votingDate: string;
  startTime: string;
  closingTime: string;
  positions: BallotPaperPosition[];
}) {
  const doc = new jsPDF();
  const subtitle = 'Official Management Committee Election Ballot Paper';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `BALLOT-${params.votingDate}`,
    issueDate: params.votingDate,
    badgeText: 'SECRET BALLOT',
  });

  // Instructions & Guidelines Box
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, y, 182, 18, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(146, 64, 14);
  doc.text('OFFICIAL SECRET BALLOT — INSTRUCTIONS TO VOTERS', 18, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Polling Date: ${params.votingDate}  •  Hours: ${params.startTime} - ${params.closingTime}  •  Secret Ballot Enforced`,
    18,
    y + 10.5
  );
  doc.text(
    '1. Mark [X] in the box against ONLY ONE candidate for each position. 2. Multiple marks for one office invalidates that vote.',
    18,
    y + 15
  );
  y += 24;

  params.positions.forEach((pos) => {
    y = ensurePageSpace(doc, y, 36, subtitle);
    y = drawSaccoSectionTitle(doc, y, `Office: ${pos.position} (Vote for ONE only)`);

    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('MARK [X]', 17, y + 4.2);
    doc.text('CANDIDATE NAME & ID', 42, y + 4.2);
    doc.text('NOMINATOR', 105, y + 4.2);
    doc.text('SECONDER', 150, y + 4.2);
    y += 8.5;

    pos.candidates.forEach((cand) => {
      y = ensurePageSpace(doc, y, 11, subtitle);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.5);
      doc.rect(18, y - 3.5, 6, 6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(cand.candidateName, 42, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(`(${cand.candidateId})`, 42, y + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(cand.nominator, 40), 105, y);
      doc.text(doc.splitTextToSize(cand.seconder, 42), 150, y);

      y += 8.5;
    });
    y += 4;
  });

  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, 'Returning Officer Certification & Voter Receipt Slip');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('For physical paper ballot submissions: Submit this signed paper to the Returning Officer.', 16, y);
  y += 6;
  doc.text('Voter Member ID: ______________________      Voter Signature / Thumbprint: ______________________', 16, y);
  y += 7;
  doc.text('Certified By Returning Officer (SACCO Secretary)          Date & Time Received: ___________________', 16, y);

  applySaccoDocumentFooters(doc, { verificationCode: 'SIG-BALLOT-GRCH-2026' });
  doc.save(`GRCH_Official_Ballot_Paper_${params.votingDate}.pdf`);
}

export interface ElectionResultsPdfParams {
  electionDate: string;
  startTime: string;
  closingTime: string;
  totalEligible: number;
  digitalVotes: number;
  physicalVerified: number;
  spoiledCount: number;
  positions: {
    position: string;
    winnerName: string;
    totalVotes: number;
    candidates: {
      name: string;
      id: string;
      votes: number;
      percentage: number;
    }[];
  }[];
  returningOfficer: string;
  scrutineer: string;
}

export function downloadElectionResultsPdf(params: ElectionResultsPdfParams) {
  const doc = new jsPDF();
  const subtitle = 'Official Declaration & Certified Return of Election Results';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `ELECT-${params.electionDate}`,
    issueDate: params.electionDate,
    badgeText: 'CERTIFIED RETURN',
  });

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 182, 18, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`ELECTION CYCLE: ${params.electionDate} (Polling: ${params.startTime} - ${params.closingTime})`, 18, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Pursuant to Article 6 of ${SACCO_BRAND.name} Constitution & Tier 4 Cooperatives Societies Act`, 18, y + 11.5);
  doc.text(`Returning Officer: ${params.returningOfficer}  •  Independent Scrutineer: ${params.scrutineer}`, 18, y + 15.5);
  y += 23;

  y = drawSaccoSectionTitle(doc, y, 'Ballot Audit & Quorum Reconciliation');
  const validTotal = params.digitalVotes + params.physicalVerified;
  const quorumPct = Math.round(((validTotal + params.spoiledCount) / (params.totalEligible || 1)) * 100);

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Eligible Voters', value: `${params.totalEligible} Members`, accentColor: [59, 130, 246] },
    { label: 'Digital Votes', value: `${params.digitalVotes}`, accentColor: [16, 185, 129] },
    { label: 'Physical Verified', value: `${params.physicalVerified}`, accentColor: [245, 158, 11] },
    { label: 'Quorum Turnout', value: `${quorumPct}% (${params.spoiledCount} void)`, accentColor: [139, 92, 246] },
  ]);

  params.positions.forEach((pos) => {
    y = ensurePageSpace(doc, y, 30, subtitle);
    y = drawSaccoSectionTitle(doc, y, `Office: ${pos.position} (Elected: ${pos.winnerName})`);

    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('CANDIDATE NAME & ID', 18, y + 3.8);
    doc.text('VOTES COUNT', 120, y + 3.8);
    doc.text('PERCENTAGE SHARE', 155, y + 3.8);
    y += 7.5;

    pos.candidates.forEach((c) => {
      y = ensurePageSpace(doc, y, 8, subtitle);
      const isWinner = c.name === pos.winnerName;
      if (isWinner) {
        doc.setFillColor(254, 243, 199);
        doc.rect(14, y - 3, 182, 6.5, 'F');
      }

      doc.setFont('helvetica', isWinner ? 'bold' : 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`${c.name} (${c.id}) ${isWinner ? '★ ELECTED' : ''}`, 18, y + 1);
      doc.text(`${c.votes} votes`, 120, y + 1);
      doc.text(`${c.percentage}%`, 155, y + 1);
      y += 6.5;
    });
    y += 3;
  });

  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, 'Returning Officer Attestation & Official Return Seal');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'I hereby certify that this election was conducted under strict secret ballot and dual-scrutineer verification, and that the above represents the true and accurate return of all valid digital and physical paper ballots cast.',
    16,
    y,
    { maxWidth: 178 }
  );
  y += 12;

  y += 2;
  y = ensurePageSpace(doc, y, 40, subtitle);
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Chairperson', 'Treasurer', 'Secretary'],
    subtitle,
    attestationDate: params.electionDate,
    sealSerialSeed: `ELECT-${params.electionDate}`,
  });

  applySaccoDocumentFooters(doc, {
    verificationCode: 'SHA256-ELECT-CERT-' + params.electionDate.replace(/-/g, '') + '-FINAL',
  });
  doc.save(`GRCH_Certified_Election_Results_${params.electionDate}.pdf`);
}

export interface DividendSchedulePdfParams {
  financialYear: string;
  totalSurplus: number;
  reserveFund20: number;
  retainedEarnings10: number;
  distributableSurplus: number;
  shareDividendPool: number;
  patronageBonusPool: number;
  members: {
    id: string;
    name: string;
    tier: string;
    sharesTotal: number;
    shareDividend: number;
    patronageBonus: number;
    netDividend: number;
  }[];
}

export function downloadDividendSchedulePdf(params: DividendSchedulePdfParams) {
  const doc = new jsPDF();
  const subtitle = `Annual Dividend & Patronage Distribution Schedule (${params.financialYear})`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `DIV-${params.financialYear}`,
    badgeText: 'DIVIDEND SCHEDULE',
  });

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Audited Net Surplus', value: `UGX ${params.totalSurplus.toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Reserve Fund (20%)', value: `UGX ${params.reserveFund20.toLocaleString()}`, accentColor: [59, 130, 246] },
    { label: 'Distributable Surplus', value: `UGX ${params.distributableSurplus.toLocaleString()}`, accentColor: [16, 185, 129] },
  ]);

  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 182, 13, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Retained Surplus (10%): UGX ${params.retainedEarnings10.toLocaleString()}  •  Share Dividend Pool: UGX ${params.shareDividendPool.toLocaleString()}  •  Patronage Pool: UGX ${params.patronageBonusPool.toLocaleString()}`,
    18,
    y + 7.8
  );
  y += 18;

  y = drawSaccoSectionTitle(doc, y, 'Member Dividend & Bonus Allocation Schedule');
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('MEMBER NAME & ID', 17, y + 4.2);
  doc.text('TIER', 72, y + 4.2);
  doc.text('SHARES (UGX)', 92, y + 4.2);
  doc.text('DIVIDEND (UGX)', 125, y + 4.2);
  doc.text('PATRONAGE (UGX)', 155, y + 4.2);
  doc.text('NET PAYABLE', 194, y + 4.2, { align: 'right' });
  y += 8.5;

  params.members.forEach((m, idx) => {
    y = ensurePageSpace(doc, y, 7, subtitle);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 3.8, 182, 5.8, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${m.name} (${m.id})`, 17, y);
    doc.text(m.tier, 72, y);
    doc.text(m.sharesTotal.toLocaleString(), 92, y);
    doc.text(m.shareDividend.toLocaleString(), 125, y);
    doc.text(m.patronageBonus.toLocaleString(), 155, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(m.netDividend.toLocaleString(), 194, y, { align: 'right' });
    y += 6.2;
  });

  y = ensurePageSpace(doc, y, 44, subtitle);
  y += 3;
  y = drawSaccoSectionTitle(doc, y, 'Executive Committee Digital Signatures & Audit Seal');
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Treasurer', 'Secretary', 'Chairperson'],
    subtitle,
    attestationDate: `${params.financialYear}-12-31`,
    sealSerialSeed: `DIV-${params.financialYear}`,
  });

  applySaccoDocumentFooters(doc, { verificationCode: `DIV-GRCH-${params.financialYear}-APPROVED` });
  doc.save(`GRCH_Dividend_Schedule_${params.financialYear}.pdf`);
}

export function downloadMemberPassbookPdf(
  member: Member,
  contributions: Contribution[],
  loans: Loan[],
  equalProfitDistributions: EqualProfitDistribution[] = [],
  investmentReturns: InvestmentReturnEntry[] = []
) {
  const doc = new jsPDF();
  const subtitle = `Official Member Digital Passbook & Ledger (${member.id})`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: `PB-${member.id}`,
    badgeText: 'DIGITAL PASSBOOK',
  });

  // Member Identification Card
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, y, 182, 26, 1.5, 1.5, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(14, y, 3.8, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(member.name.toUpperCase(), 23, y + 7.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`Member ID: ${member.id}  •  Tier: ${member.tier}  •  Role: ${member.role}`, 23, y + 13.5);
  doc.text(`Phone: ${member.phone}  •  Status: ${member.status}  •  Joined: ${member.joinedDate}`, 23, y + 18.5);
  doc.setFont('courier', 'normal');
  doc.setTextColor(251, 191, 36);
  doc.text(`QR-PASSBOOK-TOKEN: GRCH-${member.id}-VERIFIED-ACCOUNT`, 23, y + 23.2);
  y += 31;

  // Account Balances Summary (3 Strict Pools)
  y = drawSaccoSectionTitle(doc, y, '1. Financial Account Balances (Three-Pool Separation)');
  const memberContribs = contributions.filter((c) => c.memberId === member.id);
  const wallet = computeMemberWalletBreakdown({
    member,
    contributions,
    loans,
    equalProfitDistributions,
    investmentReturns,
  });
  const activeLoans = loans.filter(
    (l) =>
      l.workflowStage !== 'Rejected' &&
      l.workflowStage !== 'Waived' &&
      (l.borrowerId === member.id || (l as unknown as { memberId?: string }).memberId === member.id)
  );
  const outstandingLoanBalance = activeLoans.reduce(
    (sum, l) => sum + getLoanTotals(l).outstandingBalance,
    0
  );

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Individual Wallet', value: `UGX ${Math.round(wallet.individualWalletTotal).toLocaleString()}`, accentColor: [245, 158, 11] },
    { label: 'Weekly Share Savings', value: `UGX ${Math.round(wallet.weeklySavings).toLocaleString()}`, accentColor: [16, 185, 129] },
    { label: 'Specific Insurance Pool', value: `UGX ${Math.round(wallet.insurancePoolBalance).toLocaleString()}`, accentColor: [59, 130, 246] },
    {
      label: 'Outstanding Loans',
      value: `UGX ${Math.round(outstandingLoanBalance).toLocaleString()}`,
      accentColor: outstandingLoanBalance > 0 ? [244, 63, 94] : [16, 185, 129],
    },
  ]);

  // Ledger Entries
  y = ensurePageSpace(doc, y, 24, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Historical Passbook Ledger (Recent 15 Transactions)');
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('DATE & TIME', 17, y + 4.2);
  doc.text('RECEIPT REF', 48, y + 4.2);
  doc.text('DESCRIPTION / TYPE', 84, y + 4.2);
  doc.text('CHANNEL', 137, y + 4.2);
  doc.text('TOTAL PAID (UGX)', 194, y + 4.2, { align: 'right' });
  y += 8.5;

  const sorted = [...memberContribs]
    .sort((a, b) => {
      const keyA = `${a.date}T${a.paymentTime || '00:00'}`;
      const keyB = `${b.date}T${b.paymentTime || '00:00'}`;
      return keyB.localeCompare(keyA);
    })
    .slice(0, 15);
  if (sorted.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No historical contribution transactions recorded yet.', 17, y);
    y += 8;
  } else {
    sorted.forEach((txn, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.8, 'F');
      }
      const txnTotal = (txn.shareAmount || 0) + (txn.insuranceAmount || 0) + (txn.penaltyAmount || 0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(txn.paymentTime ? `${txn.date} ${txn.paymentTime}` : txn.date, 17, y);
      doc.text(txn.receiptNumber || txn.id, 48, y);
      doc.text(`Share: ${txn.shareAmount?.toLocaleString()} | Ins: ${txn.insuranceAmount?.toLocaleString()}`, 84, y);
      doc.text(txn.paymentMode || 'Mobile Money', 137, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(`+UGX ${txnTotal.toLocaleString()}`, 194, y, { align: 'right' });
      y += 6.2;
    });
  }

  y = ensurePageSpace(doc, y, 46, subtitle);
  y += 3;
  y = drawSaccoSectionTitle(doc, y, '3. Official SACCO Ledger Attestation & Digital Signatures');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`This passbook is an authentic digital replica of the member's account registered under ${SACCO_BRAND.name}.`, 16, y);
  y += 5;
  doc.text(`Certified by SACCO Treasurer & Verified for Official Use  •  ${SACCO_BRAND.location}  •  ${SACCO_BRAND.phone}`, 16, y);
  y += 5;
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Treasurer', 'Secretary', 'Chairperson'],
    subtitle,
    sealSerialSeed: `PB-${member.id}`,
  });

  applySaccoDocumentFooters(doc, {
    verificationCode: `SECURE-PB-${member.id}-${new Date().toISOString().split('T')[0]}`,
  });
  doc.save(`GRCH_Passbook_${member.id}_${new Date().toISOString().split('T')[0]}.pdf`);
}

export function downloadYearEndReconciliationPdf(report: YearEndReconciliationReport) {
  const doc = new jsPDF();
  const subtitle = `Financial Year-End Reconciliation Report (FY ${report.financialYear} — Dec 31 Close)`;
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: report.id,
    issueDate: report.reportDate,
    badgeText: report.triggerType === 'Auto_Dec31_Service' ? 'DEC 31 AUTO RECON' : 'COMMITTEE RECON',
  });

  y = addHighlightSummaryCards(doc, y, [
    {
      label: 'Closing Equity',
      value: `UGX ${Math.round(report.closingTotalEquity).toLocaleString()}`,
      accentColor: [16, 185, 129],
    },
    {
      label: 'Net Equity Growth',
      value: `+UGX ${Math.round(report.netGrowthAmount).toLocaleString()} (${report.netGrowthPct}%)`,
      accentColor: [245, 158, 11],
    },
    {
      label: 'Total Profit Pool',
      value: `UGX ${Math.round(report.totalProfitPoolAvailable).toLocaleString()}`,
      accentColor: [59, 130, 246],
    },
    {
      label: 'Equal Profit / Member',
      value: `UGX ${Math.round(report.equalSharePerMemberTotal).toLocaleString()}`,
      accentColor: [139, 92, 246],
    },
  ]);

  y = drawSaccoSectionTitle(doc, y, '1. Financial Year Reconciliation & Net Growth Summary');
  y = drawSaccoKeyValueRow(doc, y, 'Report Reference & Trigger', `${report.id} (${report.triggerType.replace(/_/g, ' ')}) • Reconciliation Date: ${report.reportDate}`, { striped: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Financial Period & Generated At', `${report.fyStartDate} to ${report.reportDate} • Generated ${report.generatedAt.slice(0, 19).replace('T', ' ')}`, { continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Opening / Closing Share Capital', `UGX ${Math.round(report.openingShareCapital).toLocaleString()} -> UGX ${Math.round(report.closingShareCapital).toLocaleString()} (FY Additions: +UGX ${Math.round(report.fyShareAdditions).toLocaleString()})`, { striped: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Net Share Capital Growth', `+UGX ${Math.round(report.netShareGrowthAmount).toLocaleString()} (+${report.netShareGrowthPct}%)`, { valueBold: true, valueColor: [5, 150, 105], continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Opening / Closing Total Equity', `UGX ${Math.round(report.openingTotalEquity).toLocaleString()} -> UGX ${Math.round(report.closingTotalEquity).toLocaleString()} (+UGX ${Math.round(report.netGrowthAmount).toLocaleString()} / +${report.netGrowthPct}%)`, { striped: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Insurance Pool & Welfare Claims', `Collected UGX ${Math.round(report.closingInsurancePool).toLocaleString()} | Welfare Paid -UGX ${Math.round(report.totalWelfareDisbursed).toLocaleString()} | Net Pool UGX ${Math.round(report.netInsurancePool).toLocaleString()}`, { continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Loan Portfolio & Repayments', `Disbursed UGX ${Math.round(report.totalLoansDisbursed).toLocaleString()} | Repaid UGX ${Math.round(report.totalLoansRepaid).toLocaleString()} | Outstanding UGX ${Math.round(report.totalOutstandingLoans).toLocaleString()}`, { striped: true, continuationSubtitle: subtitle });
  y += 4;

  y = ensurePageSpace(doc, y, 52, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Profit Pool & Statutory Allocation Summary');
  y = drawSaccoKeyValueRow(doc, y, 'Investment ROI & Loan Interest', `ROI UGX ${Math.round(report.totalInvestmentProfit).toLocaleString()} + Loan Interest UGX ${Math.round(report.totalLoanInterestEarned).toLocaleString()}`, { striped: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Total Available Profit Pool', `UGX ${Math.round(report.totalProfitPoolAvailable).toLocaleString()} (Gross Revenue incl. Fines: UGX ${Math.round(report.grossRevenue).toLocaleString()})`, { valueBold: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Statutory Reserve (20%) & Retained (10%)', `Reserve: UGX ${Math.round(report.statutoryReserve20).toLocaleString()} | Retained: UGX ${Math.round(report.retainedEarnings10).toLocaleString()}`, { striped: true, continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Distributable Surplus Pool (70%)', `UGX ${Math.round(report.distributableSurplus70).toLocaleString()}`, { valueBold: true, valueColor: [5, 150, 105], continuationSubtitle: subtitle });
  y = drawSaccoKeyValueRow(doc, y, 'Equal Distributions Executed', `${report.equalDistributionsCount} cycle(s) totaling UGX ${Math.round(report.totalProfitsDistributedEqually).toLocaleString()} across ${report.activeMembersCount} active members`, { striped: true, continuationSubtitle: subtitle });
  y += 4;

  if (report.distributionRecords.length > 0) {
    y = ensurePageSpace(doc, y, 30, subtitle);
    y = drawSaccoSectionTitle(doc, y, '3. Equal Profit Distribution Cycle Summary');
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('DISTRIBUTION TITLE', 17, y + 4.2);
    doc.text('DATE', 95, y + 4.2);
    doc.text('MEMBERS', 120, y + 4.2);
    doc.text('TOTAL POOL', 155, y + 4.2, { align: 'right' });
    doc.text('PER MEMBER', 194, y + 4.2, { align: 'right' });
    y += 8.2;

    report.distributionRecords.forEach((dist, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.8, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(dist.title, 74)[0] || dist.title, 17, y);
      doc.text(dist.distributedAt.slice(0, 10), 95, y);
      doc.text(`${dist.eligibleMembersCount}`, 120, y);
      doc.text(`UGX ${Math.round(dist.totalProfitPool).toLocaleString()}`, 155, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(`UGX ${Math.round(dist.equalSharePerMember).toLocaleString()}`, 194, y, { align: 'right' });
      y += 6.2;
    });
    y += 4;
  }

  y = ensurePageSpace(doc, y, 36, subtitle);
  y = drawSaccoSectionTitle(doc, y, '4. Per-Member Year-End Reconciliation & Profit Summary');
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('MEMBER (ID)', 17, y + 4.2);
  doc.text('SHARES (UGX)', 84, y + 4.2, { align: 'right' });
  doc.text('NET INS (UGX)', 113, y + 4.2, { align: 'right' });
  doc.text('EQUAL PROFIT', 142, y + 4.2, { align: 'right' });
  doc.text('SURPLUS SHARE', 168, y + 4.2, { align: 'right' });
  doc.text('EST. PAYOUT', 194, y + 4.2, { align: 'right' });
  y += 8.2;

  report.memberProfitSummaries.forEach((m, idx) => {
    y = ensurePageSpace(doc, y, 7, subtitle);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 3.8, 182, 5.8, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`${m.memberName} (${m.memberId})`, 17, y);
    doc.text(Math.round(m.closingShares).toLocaleString(), 84, y, { align: 'right' });
    doc.text(Math.round(m.netInsuranceShare).toLocaleString(), 113, y, { align: 'right' });
    doc.text(Math.round(m.equalProfitsReceived).toLocaleString(), 142, y, { align: 'right' });
    doc.text(Math.round(m.shareDividendProjection).toLocaleString(), 168, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(Math.round(m.totalEstimatedPayout).toLocaleString(), 194, y, { align: 'right' });
    y += 6;
  });

  y = ensurePageSpace(doc, y, 44, subtitle);
  y += 4;
  y = drawSaccoSectionTitle(doc, y, '5. Committee Reconciliation Attestation & Digital Signatures');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Generated By: ${report.generatedBy}`, 16, y);
  doc.text(`FY Close Date: ${report.reportDate}`, 110, y);
  y += 5;
  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, getActiveSaccoMembers(), {
    roles: ['Chairperson', 'Secretary', 'Treasurer'],
    subtitle,
    attestationDate: report.reportDate,
    sealSerialSeed: `RECON-${report.id}`,
  });

  applySaccoDocumentFooters(doc, {
    verificationCode: `RECON-FY${report.financialYear}-${report.id}`,
  });
  doc.save(`GRCH_YearEnd_Reconciliation_FY${report.financialYear}.pdf`);
}

export function buildStandardSaccoLetterPdfDoc(
  draft: StandardSaccoDocumentDraft,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const brand = resolveSaccoBrand(contactInfo);
  const subtitle = draft.documentTitle || 'Official SACCO Correspondence';

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: draft.referenceNo,
    issueDate: draft.issueDate,
    badgeText: draft.badgeText || 'OFFICIAL LETTER',
    isConfidential: draft.isConfidential,
    contactInfo,
  });

  // Formal Correspondence Addressee & Reference Block
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, 182, 24, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('TO / ADDRESSEE', 18, y + 5.2);
  doc.text('CORRESPONDENCE METADATA', 124, y + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(draft.recipientName || 'Concerned Member', 98)[0] || '-', 18, y + 10.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    doc.splitTextToSize(draft.recipientDesignationOrId || 'Member / Applicant', 98)[0] || '-',
    18,
    y + 15.6
  );
  if (draft.recipientContact) {
    doc.text(doc.splitTextToSize(draft.recipientContact, 98)[0] || '', 18, y + 20.4);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Our Ref: ${draft.referenceNo || 'GRCH-LTR'}`, 124, y + 10.6);
  doc.setFont('helvetica', 'normal');
  doc.text(`Issue Date: ${draft.issueDate}`, 124, y + 15.6);
  doc.setTextColor(draft.isConfidential ? 190 : 5, draft.isConfidential ? 18 : 150, draft.isConfidential ? 60 : 105);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Classification: ${draft.isConfidential ? 'PRIVATE & CONFIDENTIAL' : 'OFFICIAL NOTICE'}`,
    124,
    y + 20.4
  );

  y += 31;

  // Salutation
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(draft.salutation || `Dear ${draft.recipientName || 'Member'},`, 14, y);
  y += 7;

  // Subject Line
  const subjectText = `RE: ${(draft.subjectLine || draft.documentTitle).toUpperCase()}`;
  const wrappedSubject = doc.splitTextToSize(subjectText, 178);
  y = ensurePageSpace(doc, y, wrappedSubject.length * 5 + 6, subtitle, contactInfo);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(wrappedSubject, 14, y);
  const subEndY = y + wrappedSubject.length * 4.8;
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.6);
  doc.line(14, subEndY - 2, 196, subEndY - 2);
  y = subEndY + 4;

  // Body Paragraphs
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  doc.setTextColor(30, 41, 59);
  (draft.bodyParagraphs || [])
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((paragraph) => {
      const wrapped = doc.splitTextToSize(paragraph, 182);
      y = ensurePageSpace(doc, y, wrapped.length * 4.7 + 4, subtitle, contactInfo);
      doc.text(wrapped, 14, y);
      y += wrapped.length * 4.7 + 3.5;
    });

  // Structured Key Terms / Resolutions Box
  const bullets = (draft.bulletPoints || []).map((b) => b.trim()).filter(Boolean);
  if (bullets.length > 0) {
    let totalLines = 0;
    const wrappedBullets = bullets.map((b) => {
      const lines = doc.splitTextToSize(`- ${b}`, 172);
      totalLines += lines.length;
      return lines;
    });
    const boxHeight = totalLines * 4.5 + 12;
    y = ensurePageSpace(doc, y, boxHeight + 4, subtitle, contactInfo);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, y, 182, boxHeight, 1.5, 1.5, 'FD');
    doc.setFillColor(30, 58, 95);
    doc.rect(14, y, 3, boxHeight, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 95);
    doc.text('KEY TERMS, SCHEDULES & CONSTITUTIONAL DIRECTIVES', 20, y + 5.8);

    let by = y + 11.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(15, 23, 42);
    wrappedBullets.forEach((lines) => {
      doc.text(lines, 20, by);
      by += lines.length * 4.5;
    });
    y += boxHeight + 6;
  }

  // Closing Note
  if (draft.closingNote && draft.closingNote.trim()) {
    const closingWrapped = doc.splitTextToSize(draft.closingNote.trim(), 182);
    y = ensurePageSpace(doc, y, closingWrapped.length * 4.7 + 6, subtitle, contactInfo);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.4);
    doc.setTextColor(30, 41, 59);
    doc.text(closingWrapped, 14, y);
    y += closingWrapped.length * 4.7 + 7;
  }

  // Signatory & Institutional Seal Section
  y = ensurePageSpace(doc, y, 38, subtitle, contactInfo);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Yours faithfully, for and on behalf of ${brand.name}:`, 14, y);
  y += 12;

  // Primary Signatory Line
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  doc.line(14, y, 88, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(draft.signatoryName || 'Authorized Executive Officer', 14, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(draft.signatoryTitle || 'Executive Committee Signatory', 14, y + 9.5);

  // Countersignatory if provided
  if (draft.countersignatoryName && draft.countersignatoryName.trim()) {
    doc.line(106, y, 178, y);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(draft.countersignatoryName.trim(), 106, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(draft.countersignatoryTitle?.trim() || 'Countersignatory', 106, y + 9.5);
  }

  // Official Gold & Navy Circular Seal Stamp on bottom right
  const stampCx = 184;
  const stampCy = y + 2;
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.5);
  doc.circle(stampCx, stampCy, 11, 'S');
  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(0.25);
  doc.circle(stampCx, stampCy, 9, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.2);
  doc.setTextColor(30, 58, 95);
  doc.text(brand.shortName.slice(0, 14), stampCx, stampCy - 2.5, { align: 'center' });
  doc.setTextColor(180, 83, 9);
  doc.text('OFFICIAL SEAL', stampCx, stampCy + 1, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.6);
  doc.setTextColor(71, 85, 105);
  doc.text(draft.issueDate, stampCx, stampCy + 4.5, { align: 'center' });

  applySaccoDocumentFooters(doc, {
    confidential: draft.isConfidential,
    verificationCode: draft.referenceNo || 'GRCH-OFFICIAL-LTR',
    contactInfo,
  });

  return doc;
}

export function getStandardSaccoLetterBlobUrl(
  draft: StandardSaccoDocumentDraft,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
): string {
  const doc = buildStandardSaccoLetterPdfDoc(draft, contactInfo);
  return URL.createObjectURL(doc.output('blob'));
}

export function downloadStandardSaccoLetterPdf(
  draft: StandardSaccoDocumentDraft,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
) {
  const doc = buildStandardSaccoLetterPdfDoc(draft, contactInfo);
  const safeTitle = (draft.documentTitle || 'SACCO_Official_Letter').replace(/[^\w.-]+/g, '_');
  const safeMember = (draft.recipientName || 'Member').replace(/[^\w.-]+/g, '_');
  doc.save(`${safeTitle}_${safeMember}.pdf`);
}

export function buildStandardSaccoLetterAttachment(
  draft: StandardSaccoDocumentDraft,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
): AttachmentFile {
  const doc = buildStandardSaccoLetterPdfDoc(draft, contactInfo);
  const dataUri = doc.output('datauristring');
  const safeTitle = (draft.documentTitle || 'SACCO_Official_Letter').replace(/[^\w.-]+/g, '_');
  const safeRef = (draft.referenceNo || 'LTR').replace(/[^\w.-]+/g, '_');
  const approxKb = Math.max(12, Math.round((dataUri.length * 0.75) / 1024));
  return {
    name: `${safeTitle}_${safeRef}.pdf`,
    mimeType: 'application/pdf',
    size: `${approxKb} KB`,
    dataUrl: dataUri,
    category: 'Official Letter',
  };
}

export interface ExecutiveSummaryPdfData {
  reportRef?: string;
  generatedBy?: string;
  issueDate?: string;
  financialYear?: string;
  fyStartDate?: string;
  fyEndDate?: string;
  insurancePayoutDate?: string;
  sharesPayoutDate?: string;
  metrics: {
    totalSharePool: number;
    totalInsurancePool: number;
    totalSaccoPool?: number;
    totalSavingsEquity?: number;
    activeMembersCount: number;
    totalDisbursedLoanVolume: number;
    totalRepaidLoanVolume: number;
    activeOutstandingLoans: number;
    totalWelfareClaimsDisbursed?: number;
    totalConvivialityExpenditures?: number;
    totalFinesCollected?: number;
    projectedDividendYieldPct?: number;
    projectedNetDividendPool?: number;
    loanRepaymentComplianceRate?: number;
    portfolioGrowthPct?: number;
    activeLoansCount?: number;
    completedLoansCount?: number;
  };
  tierDistribution?: {
    tier: string;
    count: number;
    weeklyRate: number;
    totalShares: number;
    pctOfTotal: number;
  }[];
  monthlyTrends?: {
    month: string;
    shareCapital: number;
    insuranceAndPenalties: number;
    totalContributions: number;
    disbursedPortfolio: number;
    repaidAmount?: number;
    activeOutstanding?: number;
  }[];
  recentKeyLoans?: {
    loanId: string;
    borrowerName: string;
    amountRequested: number;
    workflowStage: string;
    purpose?: string;
  }[];
  contactInfo?: SaccoContactInfo;
}

export function buildExecutiveSummaryPdfDoc(
  data: ExecutiveSummaryPdfData,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
): jsPDF {
  const doc = new jsPDF();
  const brand = resolveSaccoBrand(contactInfo);
  const subtitle = 'Executive Financial & Governance Summary Report';
  const reportRef = data.reportRef || `GRCH-EXEC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-RPT`;
  const issueDate = data.issueDate || new Date().toISOString().split('T')[0];

  // ============================================================================
  // PAGE 1: EXECUTIVE MACRO & CAPITAL RESERVES
  // ============================================================================
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: reportRef,
    badgeText: 'EXECUTIVE BRIEF',
    issueDate,
    contactInfo,
  });

  const totalSharePool = Math.round(data.metrics.totalSharePool);
  const totalInsurancePool = Math.round(data.metrics.totalInsurancePool);
  const totalSaccoPool = Math.round(data.metrics.totalSaccoPool ?? (data.metrics.totalFinesCollected || 0));
  const activeOutstanding = Math.round(data.metrics.activeOutstandingLoans);
  const activeMembers = data.metrics.activeMembersCount || 0;

  y = addHighlightSummaryCards(doc, y, [
    {
      label: 'Member Wallets Pool',
      value: `UGX ${totalSharePool.toLocaleString()}`,
      accentColor: [245, 158, 11],
    },
    {
      label: 'Specific Insurance Pool',
      value: `UGX ${totalInsurancePool.toLocaleString()}`,
      accentColor: [59, 130, 246],
    },
    {
      label: 'SACCO Pool (Fees/Fines)',
      value: `UGX ${totalSaccoPool.toLocaleString()}`,
      accentColor: [139, 92, 246],
    },
    {
      label: 'Active Membership',
      value: `${activeMembers} Members (100%)`,
      accentColor: [16, 185, 129],
    },
  ]);

  // Section 1: Executive Macro & Reporting Context
  y = drawSaccoSectionTitle(doc, y, '1. Executive Institutional & Reporting Context');
  let rowIdx = 0;
  const kv = (label: string, value: string, opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      labelWidth: 68,
      continuationSubtitle: subtitle,
      contactInfo,
      ...opts,
    });
  };

  const scheduleYear = data.financialYear || '2025/2026';
  const startStr = data.fyStartDate || '2025-01-01';
  const endStr = data.fyEndDate || '2025-12-31';

  kv('Report Reference', reportRef, { valueBold: true });
  kv('Signatory Officer', data.generatedBy || 'Executive Committee / System Administrator');
  kv('Financial Year & Term', `FY ${scheduleYear} · Active Cycle (${startStr} to ${endStr})`);
  kv('Insurance Payout Date', `${data.insurancePayoutDate || '14 days prior to FY end'} (Per Constitution Article 14.2)`);
  kv('Share Capital Payout Date', `${data.sharesPayoutDate || 'Financial Year End'} (Per Constitution Article 14.1)`);
  kv('Governing Statute', `Uganda Tier 4 Microfinance & Cooperatives Act · ${brand.displayTitle} Constitution`, { valueBold: true });

  y += 3;
  y = ensurePageSpace(doc, y, 62, subtitle, contactInfo);

  // Section 2: Macro Capital & Reserves Ledger Breakdown
  y = drawSaccoSectionTitle(doc, y, '2. Three-Pool Capital Reserves, Loan Portfolio & Dividend Projections');
  rowIdx = 0;
  kv('1. Member Individual Wallets Pool (Savings + Shared Profits)', `UGX ${totalSharePool.toLocaleString()}`, { valueBold: true, valueColor: [180, 83, 9] });
  kv('2. Specific Insurance Pool Reserve (Dedicated Pool)', `UGX ${totalInsurancePool.toLocaleString()}`, { valueBold: true, valueColor: [37, 99, 235] });
  kv('3. SACCO Pool (Reg Fees, Fines, Retainers & Loan Fees)', `UGX ${totalSaccoPool.toLocaleString()}`, { valueBold: true, valueColor: [109, 40, 217] });
  kv('Total Loan Volume Disbursed', `UGX ${Math.round(data.metrics.totalDisbursedLoanVolume).toLocaleString()}`);
  kv('Total Loan Principal & Interest Recovered', `UGX ${Math.round(data.metrics.totalRepaidLoanVolume).toLocaleString()}`);
  kv('Active Outstanding Loans in Field', `UGX ${activeOutstanding.toLocaleString()}`, { valueBold: true });
  
  if ((data.metrics.totalConvivialityExpenditures ?? 0) > 0 || (data.metrics.totalWelfareClaimsDisbursed ?? 0) > 0) {
    kv(
      'Welfare Claims & Conviviality Deductions',
      `Claims: UGX ${Math.round(data.metrics.totalWelfareClaimsDisbursed || 0).toLocaleString()} | Conviviality: UGX ${Math.round(data.metrics.totalConvivialityExpenditures || 0).toLocaleString()}`
    );
  }

  const projectedRate = data.metrics.projectedDividendYieldPct ?? 12.5;
  const projectedSurplus = data.metrics.projectedNetDividendPool ?? Math.round(totalSharePool * (projectedRate / 100));
  kv('Projected Net Dividend Yield', `${projectedRate}% Annualized Projected Surplus`, { valueBold: true });
  kv('Projected Net Dividend Allocation Pool', `UGX ${projectedSurplus.toLocaleString()}`, {
    valueBold: true,
    valueColor: [5, 150, 105],
  });

  // Section 3: Share Capital Mobilization by Membership Tier
  if (data.tierDistribution && data.tierDistribution.length > 0) {
    y += 3;
    y = ensurePageSpace(doc, y, 48, subtitle, contactInfo);
    y = drawSaccoSectionTitle(doc, y, '3. Share Capital Mobilization by Member Tier');

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y - 3.5, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('TIER LEVEL', 16, y + 0.5);
    doc.text('WEEKLY RATE', 60, y + 0.5);
    doc.text('MEMBERS', 98, y + 0.5, { align: 'right' });
    doc.text('TOTAL MOBILIZED', 148, y + 0.5, { align: 'right' });
    doc.text('POOL %', 194, y + 0.5, { align: 'right' });
    y += 4;

    data.tierDistribution.forEach((t, idx) => {
      if (y > 272) {
        doc.addPage();
        y = drawSaccoContinuationHeader(doc, subtitle, { contactInfo });
      }
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.2, 182, 5.2, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, y + 2, 196, y + 2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9);
      doc.text(t.tier, 16, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(`UGX ${t.weeklyRate.toLocaleString()}/wk`, 60, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`${t.count}`, 98, y, { align: 'right' });

      doc.text(`UGX ${Math.round(t.totalShares).toLocaleString()}`, 148, y, { align: 'right' });
      doc.text(`${t.pctOfTotal.toFixed(1)}%`, 194, y, { align: 'right' });

      y += 5.2;
    });
  }

  // ============================================================================
  // PAGE 2: 12-MONTH TRAJECTORY, CREDIT HEALTH & COMMITTEE RATIFICATION
  // ============================================================================
  doc.addPage();
  y = drawSaccoContinuationHeader(doc, subtitle, { contactInfo });

  // Section 4: 12-Month Contribution & Loan Trajectory
  if (data.monthlyTrends && data.monthlyTrends.length > 0) {
    y = drawSaccoSectionTitle(doc, y, '4. 12-Month Financial Trajectory (Contributions & Credit Expansion)');
    
    // Trajectory Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y - 3.5, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('MONTH', 16, y + 0.5);
    doc.text('SHARE CAPITAL', 62, y + 0.5, { align: 'right' });
    doc.text('INSURANCE/FEES', 104, y + 0.5, { align: 'right' });
    doc.text('TOTAL MOBILIZED', 148, y + 0.5, { align: 'right' });
    doc.text('DISBURSED LOANS', 194, y + 0.5, { align: 'right' });
    y += 4;

    data.monthlyTrends.forEach((m, idx) => {
      if (y > 268) {
        doc.addPage();
        y = drawSaccoContinuationHeader(doc, subtitle, { contactInfo });
      }
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.2, 182, 5.2, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, y + 2, 196, y + 2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(m.month, 16, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(`UGX ${Math.round(m.shareCapital).toLocaleString()}`, 62, y, { align: 'right' });
      doc.text(`UGX ${Math.round(m.insuranceAndPenalties).toLocaleString()}`, 104, y, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(`UGX ${Math.round(m.totalContributions).toLocaleString()}`, 148, y, { align: 'right' });

      doc.setTextColor(139, 92, 246);
      doc.text(`UGX ${Math.round(m.disbursedPortfolio).toLocaleString()}`, 194, y, { align: 'right' });

      y += 5.2;
    });
  }

  y += 4;
  y = ensurePageSpace(doc, y, 70, subtitle, contactInfo);

  // Section 5: Governance, Quorum & Risk Oversight Summary
  y = drawSaccoSectionTitle(doc, y, '5. Governance, Liquidity & Statutory Quorum Assessment');
  rowIdx = 0;
  const growthRate = data.metrics.portfolioGrowthPct ?? 0;
  kv('Portfolio Growth Trajectory', `+${growthRate}% over observed 12-month mobilization window`, {
    valueBold: true,
    valueColor: [5, 150, 105],
  });
  kv('Active Membership Quorum', `${activeMembers} Registered Members · 100% Active Attendance & Standing`, {
    valueBold: true,
  });
  kv('Statutory Reserve Liquidity Ratio', 'Fully Capitalized · All loan disbursements backed 100% by member savings', {
    valueBold: true,
  });
  kv('Constitution Compliance', 'All member weekly contributions and loan disbursements verified in immutable ledger', {
    valueBold: true,
  });

  y += 5;
  y = ensurePageSpace(doc, y, 50, subtitle, contactInfo);

  // Section 6: Committee Ratification & Executive Seal
  y = drawSaccoSectionTitle(doc, y, '6. Executive Committee Ratification & Official Seal');

  const boxW = 43;
  const boxH = 26;
  const gap = 3.3;
  const startX = 14;

  const signatories = [
    { role: 'CHAIRPERSON', title: 'Executive Oversight', desc: 'Policy & Assembly' },
    { role: 'GEN. SECRETARY', title: 'Registry Custodian', desc: 'Minutes & Records' },
    { role: 'SACCO TREASURER', title: 'Chief Financial Officer', desc: 'Ledger & Disbursal' },
    { role: 'SYSTEM AUDITOR', title: 'Digital Sovereign', desc: 'Compliance & Auth' },
  ];

  signatories.forEach((sig, sIdx) => {
    const sX = startX + sIdx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(sX, y, boxW, boxH, 1.2, 1.2, 'FD');

    // Accent line
    doc.setFillColor(245, 158, 11);
    doc.rect(sX, y, boxW, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(sig.role, sX + boxW / 2, y + 5.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text(sig.title, sX + boxW / 2, y + 9.5, { align: 'center' });

    // Signature line
    doc.setDrawColor(148, 163, 184);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(sX + 4, y + 18, sX + boxW - 4, y + 18);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(5, 150, 105);
    doc.text('ELECTRONICALLY VERIFIED', sX + boxW / 2, y + 22.5, { align: 'center' });
  });

  y += boxH + 6;

  // Bottom Security Verification Bar
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, 182, 9, 1, 1, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`DIGITAL SIGNATURE STAMP: [SHA256: ${reportRef}-VERIFIED-${issueDate}]`, 17, y + 5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 83, 9);
  doc.text('OFFICIAL RECORD · GOLDEN RAY CAPITAL HUB SACCO', 193, y + 5.5, { align: 'right' });

  // Apply Document Footers across all pages
  applySaccoDocumentFooters(doc, {
    confidential: false,
    verificationCode: reportRef,
    contactInfo,
  });

  return doc;
}

export function downloadExecutiveSummaryPdf(
  data: ExecutiveSummaryPdfData,
  contactInfo: SaccoContactInfo = SACCO_CONTACT_INFO
) {
  const doc = buildExecutiveSummaryPdfDoc(data, contactInfo);
  const safeDate = (data.issueDate || new Date().toISOString().split('T')[0]).replace(/-/g, '');
  const safeRef = (data.reportRef || 'GRCH-EXEC-SUMMARY').replace(/[^\w.-]+/g, '_');
  doc.save(`${safeRef}_${safeDate}.pdf`);
}

export function ugxAmountToWords(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n === 0) return 'Zero Uganda Shillings Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const scales = ['', 'Thousand', 'Million', 'Billion'];

  const chunkToWords = (num: number): string => {
    const parts: string[] = [];
    if (num >= 100) {
      parts.push(`${ones[Math.floor(num / 100)]} Hundred`);
      num %= 100;
    }
    if (num >= 20) {
      parts.push(tens[Math.floor(num / 10)] + (num % 10 ? `-${ones[num % 10]}` : ''));
    } else if (num > 0) {
      parts.push(ones[num]);
    }
    return parts.join(' ');
  };

  let rem = n;
  let scaleIdx = 0;
  const groups: string[] = [];
  while (rem > 0 && scaleIdx < scales.length) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      const w = chunkToWords(chunk);
      groups.unshift(scales[scaleIdx] ? `${w} ${scales[scaleIdx]}` : w);
    }
    rem = Math.floor(rem / 1000);
    scaleIdx += 1;
  }
  return `${groups.join(' ')} Uganda Shillings Only`;
}

export function downloadMembershipCertificatePdf(
  member: Member,
  opts?: {
    members?: Member[];
    variant?: 'membership' | 'share_capital';
    contactInfo?: SaccoContactInfo;
    sealConfig?: Partial<DigitalSealConfig>;
  }
) {
  const contactInfo = opts?.contactInfo || SACCO_CONTACT_INFO;
  const variant = opts?.variant || 'membership';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const issueDate = new Date().toISOString().split('T')[0];
  const certNo = `GRCH-CERT-${member.id}`;
  const admNo = member.admissionNo || member.id;
  const allMembers = opts?.members || [];
  const sealCfg: DigitalSealConfig = {
    ...DEFAULT_DIGITAL_SEAL_CONFIG,
    stampOverlayText:
      variant === 'share_capital' ? 'SHARE CAPITAL VERIFIED' : 'ADMITTED & REGISTERED',
    ...opts?.sealConfig,
  };
  const serialSeed = `CERT-${member.id}-${admNo}`;

  // Decorative institutional certificate border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.2);
  doc.rect(8, 8, 194, 281);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.5);
  doc.rect(11, 11, 188, 275);

  // Diagonal watermark & concentric SACCO seal crest (drawn behind foreground copy)
  drawCertificateWatermarkBackgroundPdf(doc, sealCfg, serialSeed);

  const subtitle =
    variant === 'share_capital'
      ? 'Official Certificate of Share Capital & Good Standing'
      : 'Official Certificate of Cooperative Membership';

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: certNo,
    issueDate,
    badgeText: variant === 'share_capital' ? 'SHARE CAPITAL' : 'ADMITTED MEMBER',
    contactInfo,
  });

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(
    variant === 'share_capital'
      ? 'SHARE CAPITAL & STANDING CERTIFICATE'
      : 'CERTIFICATE OF SACCO MEMBERSHIP',
    105,
    y,
    { align: 'center' }
  );

  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text('This official instrument certifies that', 105, y, { align: 'center' });

  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(180, 83, 9);
  doc.text(member.name.toUpperCase(), 105, y, { align: 'center' });

  y += 5;
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.4);
  doc.line(48, y, 162, y);

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const bodyCopy =
    variant === 'share_capital'
      ? `having Admission Number ${admNo} (Member ID: ${member.id}) is a verified equity shareholder of ${contactInfo.name} SACCO in the ${member.tier} tier, holding paid-up shares and insurance contributions in accordance with Articles 6 and 14 of the Constitution.`
      : `having satisfied all admission requirements under Articles 4 and 6 of the ${contactInfo.name} SACCO Constitution, is duly entered in the Official Members' Register as an ${member.status} ${member.role} with full constitutional rights and obligations.`;
  const wrapped = doc.splitTextToSize(bodyCopy, 166);
  doc.text(wrapped, 105, y, { align: 'center' });
  y += wrapped.length * 4.8 + 6;

  y = drawSaccoSectionTitle(doc, y, '1. Official Member Register Particulars');
  let rowIdx = 0;
  const kv = (label: string, value: string, bold = false) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      valueBold: bold,
      continuationSubtitle: subtitle,
      contactInfo,
    });
  };
  kv('Certificate Reference', certNo, true);
  kv('Member ID & Admission No.', `${member.id} · ${admNo}`, true);
  kv('Governance Role & Status', `${member.role} (${member.status})`, true);
  kv('Committed Share Tier', `${member.tier} Tier (UGX ${getShareTierAmount(member.tier).toLocaleString()} / week)`);
  kv('Date Admitted / Joined', member.joinedDate || issueDate);
  kv('National ID (NIN)', member.nin || 'Verified on SACCO File');
  kv('Next of Kin Recorded', `${member.nextOfKinName || 'On Record'} (${member.nextOfKinRelation || 'Beneficiary'})`);

  if (variant === 'share_capital') {
    y += 4;
    y = drawSaccoSectionTitle(doc, y, '2. Verified Equity & Insurance Standing');
    rowIdx = 0;
    kv('Verified Paid-Up Share Capital', `UGX ${(member.sharesTotal || 0).toLocaleString()}`, true);
    kv('Cumulative Insurance Fund', `UGX ${(member.insuranceFundTotal || 0).toLocaleString()}`);
    kv('Registration Fee Status', member.registrationPaid ? 'Paid & Verified' : 'Pending');
    kv('Credit Borrowing Eligibility (Up to 3x Shares)', `UGX ${((member.sharesTotal || 0) * 3).toLocaleString()}`, true);
  }

  y += 10;
  y = ensurePageSpace(doc, y, 64, subtitle, contactInfo);
  y = drawSaccoSectionTitle(
    doc,
    y,
    variant === 'share_capital'
      ? '3. Management Committee Digital Signature Verification & Seal'
      : '2. Management Committee Digital Signature Verification & Seal'
  );

  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, allMembers, {
    roles: ['Chairperson', 'Vice Chairperson', 'Secretary', 'Treasurer', 'Coordinator'],
    subtitle,
    contactInfo,
    attestationDate: issueDate,
    sealConfig: sealCfg,
    sealSerialSeed: serialSeed,
    sealVerified: true,
    includeCommonSealSlot: true,
  });

  applySaccoDocumentFooters(doc, {
    verificationCode: `${certNo}-${admNo}`,
    contactInfo,
  });
  doc.save(`Membership_Certificate_${member.id}_${member.name.replace(/\s+/g, '_')}.pdf`);
}

function drawCertificateWatermarkBackgroundPdf(
  doc: jsPDF,
  sealCfg: DigitalSealConfig,
  serialSeed: string
) {
  if (!sealCfg.includeWatermark) return;
  const palette = DIGITAL_SEAL_PALETTES[sealCfg.sealStyle];
  const serial = sealCfg.customSerial?.trim() || generateDeterministicSealSerial(serialSeed);
  const stampText = (sealCfg.stampOverlayText || 'VERIFIED & SEALED').toUpperCase();
  const angle = Math.max(5, Math.min(42, Math.abs(sealCfg.watermarkAngle ?? -24)));

  // Calibrated soft RGB tint so diagonal watermark never obstructs body text
  doc.setDrawColor(...palette.tintRgb);
  doc.setLineWidth(1.4);
  doc.circle(105, 168, 44, 'S');
  doc.setLineWidth(0.5);
  doc.circle(105, 168, 39, 'S');
  doc.circle(105, 168, 28, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...palette.tintRgb);
  doc.text(stampText, 105, 168, { align: 'center', angle });

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...palette.tintRgb);
  doc.text(`${(sealCfg.sealTextTop === 'GOLDEN RAY CAPITAL HUB SACCO' ? resolveSaccoBrand().name : sealCfg.sealTextTop || resolveSaccoBrand().name).toUpperCase()} · ${serial}`, 105, 178, {
    align: 'center',
    angle,
  });
}

function drawPdfCommonSealMedallion(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  sealCfg: DigitalSealConfig,
  serialSeed: string,
  issuedDate: string,
  verified: boolean
) {
  const palette = DIGITAL_SEAL_PALETTES[sealCfg.sealStyle];
  const primaryRgb: [number, number, number] = verified ? palette.primaryRgb : [100, 116, 139];
  const accentRgb: [number, number, number] = verified ? palette.accentRgb : [148, 163, 184];
  const fillRgb: [number, number, number] = verified ? palette.tintRgb : [248, 250, 252];
  const serial = sealCfg.customSerial?.trim() || generateDeterministicSealSerial(serialSeed);
  const stampText = (sealCfg.stampOverlayText || 'VERIFIED & SEALED').toUpperCase().slice(0, 20);
  const sealBrand = resolveSaccoBrand();

  doc.setFillColor(...fillRgb);
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.55);
  doc.roundedRect(x, y, w, h, 2, 2, 'FD');

  const cx = x + 13.5;
  const cy = y + h / 2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.6);
  doc.circle(cx, cy, 10.2, 'FD');
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.25);
  doc.circle(cx, cy, 8.2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.4);
  doc.setTextColor(...primaryRgb);
  doc.text(sealBrand.shortName.slice(0, 12), cx, cy - 3.6, { align: 'center' });
  doc.setFontSize(4.1);
  doc.text('COMMON', cx, cy + 0.5, { align: 'center' });
  doc.text('SEAL', cx, cy + 4.3, { align: 'center' });

  // Right-side Stamp Verdict Box & Serial
  const rx = x + 26;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.35);
  doc.roundedRect(rx, y + 3, w - 28.5, 6.5, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(...primaryRgb);
  doc.text(doc.splitTextToSize(stampText, w - 30)[0] || stampText, rx + (w - 28.5) / 2, y + 7.2, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.4);
  doc.setTextColor(15, 23, 42);
  doc.text(verified ? 'OFFICIAL DIGITAL SEAL' : 'SEAL PENDING', rx, y + 14.2);

  doc.setFont('courier', 'bold');
  doc.setFontSize(5.1);
  doc.setTextColor(...primaryRgb);
  doc.text(doc.splitTextToSize(serial, w - 28)[0] || serial, rx, y + 18.8);

  doc.setFont('courier', 'normal');
  doc.setFontSize(5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Issued: ${issuedDate}`, rx, y + 22.8);
}

function drawCommitteeDigitalSignatureBadgesPdf(
  doc: jsPDF,
  startY: number,
  allMembers: Member[],
  opts: {
    roles: MemberRole[];
    subtitle: string;
    contactInfo?: SaccoContactInfo;
    attestationDate?: string;
    approvalMap?: Partial<Record<MemberRole, boolean>>;
    sealConfig?: DigitalSealConfig;
    sealSerialSeed?: string;
    sealVerified?: boolean;
    includeCommonSealSlot?: boolean;
  }
): number {
  let y = startY;
  const cols = 3;
  const cardW = 57;
  const cardH = 26;
  const gapX = 4.5;
  const gapY = 4;
  const sealCfg = opts.sealConfig || DEFAULT_DIGITAL_SEAL_CONFIG;
  const sealPalette = DIGITAL_SEAL_PALETTES[sealCfg.sealStyle];

  const roleLabels: Record<MemberRole, string> = {
    Chairperson: 'Executive Chairperson',
    'Vice Chairperson': 'Vice Chairperson',
    Secretary: 'General Secretary',
    Treasurer: 'SACCO Treasurer',
    Coordinator: 'Coordinator/Publicity Officer',
    Member: 'SACCO Member',
  };

  for (let i = 0; i < opts.roles.length; i += cols) {
    y = ensurePageSpace(doc, y, cardH + 6, opts.subtitle, opts.contactInfo);
    const rowRoles = opts.roles.slice(i, i + cols);
    rowRoles.forEach((role, colIdx) => {
      const x = 15 + colIdx * (cardW + gapX);
      const officer =
        allMembers.find((m) => m.id !== 'SYSADMIN' && m.role === role && m.status !== 'Suspended') ||
        allMembers.find((m) => m.id !== 'SYSADMIN' && m.role === role);
      const approved = opts.approvalMap ? (opts.approvalMap[role] ?? true) : true;
      const isVerified = Boolean(officer) && approved;
      const officerName = officer?.name || roleLabels[role] || role;
      const memberId = officer?.id || 'PENDING';
      const cleanId = memberId.replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const sigText = officer?.digitalSignature || officerName;
      const sigHash =
        officer?.digitalSignatureHash ||
        (officer ? `SIG-${cleanId}-${role.slice(0, 3).toUpperCase()}` : `PENDING-${role.slice(0, 3).toUpperCase()}`);

      doc.setFillColor(isVerified ? 236 : 248, isVerified ? 253 : 250, isVerified ? 245 : 252);
      doc.setDrawColor(isVerified ? 16 : 203, isVerified ? 185 : 213, isVerified ? 129 : 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

      // Micro notary seal stamp ring in bottom-right of badge card
      if (sealCfg.includeSignatoryMicroStamp !== false) {
        const msx = x + cardW - 6.8;
        const msy = y + 14.5;
        doc.setDrawColor(...(isVerified ? sealPalette.tintRgb : [226, 232, 240] as [number, number, number]));
        doc.setLineWidth(0.45);
        doc.circle(msx, msy, 4.4, 'S');
        doc.setLineWidth(0.2);
        doc.circle(msx, msy, 3.2, 'S');
      }

      // Verification pill badge
      doc.setFillColor(isVerified ? 5 : 217, isVerified ? 150 : 119, isVerified ? 105 : 6);
      doc.roundedRect(x + 2.5, y + 2.2, 31, 4.2, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(255, 255, 255);
      doc.text(isVerified ? 'VERIFIED DIGITAL SIG' : 'SEAL PENDING', x + 4, y + 5.1);

      // Member ID on right
      if (officer) {
        doc.setFont('courier', 'bold');
        doc.setFontSize(5.8);
        doc.setTextColor(5, 150, 105);
        doc.text(memberId, x + cardW - 2.5, y + 5.1, { align: 'right' });
      }

      // Italic digital signature
      doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(sigText, cardW - 5)[0] || sigText, x + 2.5, y + 11.2);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.line(x + 2.5, y + 12.6, x + cardW - 2.5, y + 12.6);

      // Officer Name & Role
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(officerName, cardW - 5)[0] || officerName, x + 2.5, y + 16.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(71, 85, 105);
      doc.text(roleLabels[role] || role, x + 2.5, y + 19.8);

      // Hash strip
      doc.setFont('courier', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(isVerified ? 4 : 100, isVerified ? 120 : 116, isVerified ? 87 : 139);
      const hashLine = opts.attestationDate ? `${sigHash} · ${opts.attestationDate}` : sigHash;
      doc.text(doc.splitTextToSize(hashLine, cardW - 5)[0] || hashLine, x + 2.5, y + 23.6);
    });

    // If this row has 2 cards and includeCommonSealSlot is enabled, render the Official Common Seal in column 3
    if (opts.includeCommonSealSlot && rowRoles.length === 2) {
      const sealX = 15 + 2 * (cardW + gapX);
      drawPdfCommonSealMedallion(
        doc,
        sealX,
        y,
        cardW,
        cardH,
        sealCfg,
        opts.sealSerialSeed || 'GRCH-CERT',
        opts.attestationDate || new Date().toISOString().split('T')[0],
        opts.sealVerified ?? true
      );
    }

    y += cardH + gapY;
  }

  return y;
}

export function downloadLoanCertificatePdf(
  loan: Loan,
  opts?: {
    members?: Member[];
    borrower?: Member;
    contactInfo?: SaccoContactInfo;
    sealConfig?: Partial<DigitalSealConfig>;
  }
) {
  const contactInfo = opts?.contactInfo || SACCO_CONTACT_INFO;
  const allMembers = opts?.members || [];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const issueDate = loan.disbursementDate || loan.decisionDate || new Date().toISOString().split('T')[0];
  const certNo = `GRCH-LNCERT-${loan.id}`;
  const totals = getLoanTotals(loan);
  const isApprovedFacility = Boolean(
    loan.chairpersonApproved && loan.workflowStage !== 'Rejected' && loan.workflowStage !== 'Declined'
  );
  const sealCfg: DigitalSealConfig = {
    ...DEFAULT_DIGITAL_SEAL_CONFIG,
    sealStyle: 'emerald_notary',
    stampOverlayText:
      loan.workflowStage === 'Completed' ? 'LOAN SETTLED & CLEARED' : 'BOARD APPROVED LOAN',
    ...opts?.sealConfig,
  };
  const serialSeed = `LNCERT-${loan.id}`;

  // Institutional certificate border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.2);
  doc.rect(8, 8, 194, 281);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.5);
  doc.rect(11, 11, 188, 275);

  // Diagonal watermark & concentric SACCO seal crest (drawn behind foreground copy)
  drawCertificateWatermarkBackgroundPdf(doc, sealCfg, serialSeed);

  const subtitle = 'Official Approved Credit Facility & Loan Clearance Certificate';
  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: certNo,
    issueDate,
    badgeText: loan.workflowStage === 'Completed' ? 'LOAN SETTLED' : 'APPROVED LOAN',
    contactInfo,
  });

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.setTextColor(15, 23, 42);
  doc.text('CERTIFICATE OF APPROVED SACCO CREDIT FACILITY', 105, y, { align: 'center' });

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('This official instrument verifies that the Executive Committee has approved credit for', 105, y, {
    align: 'center',
  });

  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(180, 83, 9);
  doc.text(loan.borrowerName.toUpperCase(), 105, y, { align: 'center' });

  y += 4.5;
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.4);
  doc.line(48, y, 162, y);

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const bodyCopy = `under Loan Reference ${loan.id} (Borrower ID: ${
    loan.borrowerId || opts?.borrower?.id || 'MEMBER'
  }) for an approved principal of UGX ${loan.amountRequested.toLocaleString()} at ${
    loan.interestRateMonthly || 2.5
  }% monthly reducing balance over ${loan.repaymentPeriodMonths} month(s), vetted and countersigned in accordance with Article 10 of the ${
    contactInfo.name
  } SACCO Constitution.`;
  const wrapped = doc.splitTextToSize(bodyCopy, 166);
  doc.text(wrapped, 105, y, { align: 'center' });
  y += wrapped.length * 4.7 + 5;

  y = drawSaccoSectionTitle(doc, y, '1. Approved Credit Facility & Security Particulars');
  let rowIdx = 0;
  const kv = (label: string, value: string, bold = false) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      valueBold: bold,
      continuationSubtitle: subtitle,
      contactInfo,
    });
  };
  kv('Loan Certificate Reference', certNo, true);
  kv('Loan Application ID & Stage', `${loan.id} · ${loan.workflowStage.replace(/_/g, ' ')}`, true);
  kv('Borrower Name & Member ID', `${loan.borrowerName} (${loan.borrowerId || opts?.borrower?.id || 'Registered Member'})`, true);
  kv('Approved Loan Principal', `UGX ${loan.amountRequested.toLocaleString()}`, true);
  kv('Total Scheduled Interest & Repayable', `UGX ${totals.totalInterest.toLocaleString()} interest · UGX ${totals.totalRepayableWithPenalties.toLocaleString()} total`);
  kv('Tenor & Maturity Due Date', `${loan.repaymentPeriodMonths} Month(s) · Due ${loan.dueDate}`);
  kv('Vetted Member Guarantor', `${loan.guarantorName} (${loan.guarantorApproved ? 'Verified ✓' : 'Recorded'})`);
  kv('Repaid / Outstanding Balance', `UGX ${totals.totalRepaid.toLocaleString()} repaid · UGX ${totals.outstandingBalance.toLocaleString()} balance`);
  kv('Purpose of Facility', loan.purpose || 'SACCO Productive Credit');

  y += 8;
  y = ensurePageSpace(doc, y, 64, subtitle, contactInfo);
  y = drawSaccoSectionTitle(doc, y, '2. Management Committee Digital Signature Verification & Seal');

  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, allMembers, {
    roles: ['Chairperson', 'Vice Chairperson', 'Secretary', 'Treasurer', 'Coordinator'],
    subtitle,
    contactInfo,
    attestationDate: issueDate,
    approvalMap: {
      Chairperson: Boolean(loan.chairpersonApproved),
      'Vice Chairperson': Boolean(loan.chairpersonApproved || loan.viceChairpersonApproved),
      Secretary: Boolean(loan.chairpersonApproved),
      Treasurer: Boolean(loan.treasurerValidated),
      Coordinator: Boolean(loan.chairpersonApproved || loan.treasurerValidated),
    },
    sealConfig: sealCfg,
    sealSerialSeed: serialSeed,
    sealVerified: isApprovedFacility,
    includeCommonSealSlot: true,
  });

  applySaccoDocumentFooters(doc, {
    verificationCode: `${certNo}-${loan.id}`,
    contactInfo,
  });
  doc.save(`Loan_Certificate_${loan.id}_${loan.borrowerName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadAnnualContributionsReportPdf(
  report: AnnualContributionsReportData,
  options?: { generatedBy?: string }
) {
  const doc = new jsPDF();
  const isSacco = report.scope === 'sacco';
  const subtitle = isSacco
    ? `Whole SACCO Annual Contributions Report (FY ${report.year})`
    : `Annual Individual Contributions Report — FY ${report.year} (${report.memberName || 'Member'} · ${report.memberId || ''})`;

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: isSacco
      ? `ACR-SACCO-${report.year}`
      : `ACR-${report.memberId || 'MBR'}-${report.year}`,
    issueDate: report.generatedAt,
    badgeText: isSacco ? `TREASURER · FY ${report.year}` : `INDIVIDUAL · FY ${report.year}`,
  });

  const formatUGX = (amt: number) => `UGX ${Math.round(amt).toLocaleString()}`;

  y = addHighlightSummaryCards(doc, y, [
    { label: `FY ${report.year} Total Contributed`, value: formatUGX(report.grandTotalContributed), accentColor: [16, 185, 129] },
    { label: 'Share Capital', value: formatUGX(report.totalShareCapital), accentColor: [245, 158, 11] },
    { label: 'Insurance & Fines', value: formatUGX(report.totalInsuranceFund + report.totalPenalties), accentColor: [59, 130, 246] },
    { label: 'On-Time Compliance', value: `${report.compliancePct}%`, accentColor: [139, 92, 246] },
  ]);

  let rowIdx = 0;
  const kv = (
    label: string,
    value: string,
    opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}
  ) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      labelWidth: 68,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  y = drawSaccoSectionTitle(
    doc,
    y,
    isSacco
      ? `1. Whole SACCO Annual Contributions Summary (FY ${report.year})`
      : `1. Member Annual Contributions Summary (FY ${report.year})`
  );
  kv('Report Scope', isSacco ? 'Whole SACCO (Treasurer Consolidated Report)' : 'Annual Individual Contributions Report', {
    valueBold: true,
  });
  if (!isSacco && report.memberName) {
    kv('Member Account', `${report.memberName} (${report.memberId || '-'}) · ${report.memberTier || ''} Tier`, {
      valueBold: true,
    });
  } else {
    kv('Contributing Members', `${report.activeMembersContributing} Member(s) Recorded in FY ${report.year}`);
  }
  kv('Financial / Calendar Year', `January 1, ${report.year} – December 31, ${report.year}`);
  kv('Total Entries Logged', `${report.totalEntries} (${report.onTimeEntries} On-Time · ${report.lateEntries} Late)`);
  kv('Share Capital Contributed', formatUGX(report.totalShareCapital), { valueBold: true });
  kv('Insurance Fund Contributed', formatUGX(report.totalInsuranceFund));
  kv('Late Penalties Paid', formatUGX(report.totalPenalties));
  kv('Annual Retainer & Other Fees', formatUGX(report.totalAnnualRetainers + report.totalOtherFees));
  kv(`Total FY ${report.year} Contributions`, formatUGX(report.grandTotalContributed), {
    valueBold: true,
    valueColor: [5, 150, 105],
  });
  if (options?.generatedBy) {
    kv('Exported By', options.generatedBy);
  }

  y += 4;
  y = ensurePageSpace(doc, y, 36, subtitle);
  y = drawSaccoSectionTitle(doc, y, `2. Monthly Contributions Breakdown (Jan – Dec ${report.year})`);

  const drawMonthlyHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, topY - 3.5, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('MONTH', 16, topY + 0.5);
    doc.text('ENTRIES', 48, topY + 0.5, { align: 'right' });
    doc.text('SHARES (UGX)', 84, topY + 0.5, { align: 'right' });
    doc.text('INSURANCE', 114, topY + 0.5, { align: 'right' });
    doc.text('PENALTIES', 140, topY + 0.5, { align: 'right' });
    doc.text('RETAINER/OTHER', 168, topY + 0.5, { align: 'right' });
    doc.text('TOTAL (UGX)', 194, topY + 0.5, { align: 'right' });
    return topY + 6.4;
  };

  y = drawMonthlyHeader(y);
  report.monthlyBreakdown.forEach((m, idx) => {
    if (y + 6.5 > 274) {
      doc.addPage();
      y = drawSaccoContinuationHeader(doc, subtitle);
      y = drawMonthlyHeader(y);
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 3.8, 182, 5.6, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    doc.text(m.monthLabel, 16, y);

    doc.setFont('helvetica', 'normal');
    doc.text(String(m.entriesCount), 48, y, { align: 'right' });
    doc.text(m.shareCapital.toLocaleString(), 84, y, { align: 'right' });
    doc.text(m.insuranceFund.toLocaleString(), 114, y, { align: 'right' });
    doc.text(m.penalties.toLocaleString(), 140, y, { align: 'right' });
    doc.text((m.annualRetainers + m.otherFees).toLocaleString(), 168, y, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(m.totalAmount > 0 ? 5 : 100, m.totalAmount > 0 ? 150 : 116, m.totalAmount > 0 ? 105 : 139);
    doc.text(m.totalAmount.toLocaleString(), 194, y, { align: 'right' });
    y += 5.6;
  });

  if (isSacco && report.memberBreakdown.length > 0) {
    y += 4;
    y = ensurePageSpace(doc, y, 28, subtitle);
    y = drawSaccoSectionTitle(
      doc,
      y,
      `3. Whole SACCO Per-Member Annual Summary (${report.memberBreakdown.length} Members)`
    );
    const drawMemberHeader = (topY: number) => {
      doc.setFillColor(241, 245, 249);
      doc.rect(14, topY - 3.5, 182, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text('MEMBER', 16, topY + 0.5);
      doc.text('TIER', 76, topY + 0.5);
      doc.text('ENTRIES', 102, topY + 0.5, { align: 'right' });
      doc.text('SHARES (UGX)', 134, topY + 0.5, { align: 'right' });
      doc.text('INSURANCE', 162, topY + 0.5, { align: 'right' });
      doc.text('TOTAL FY', 194, topY + 0.5, { align: 'right' });
      return topY + 6.4;
    };
    y = drawMemberHeader(y);
    report.memberBreakdown.forEach((mb, idx) => {
      if (y + 6.5 > 274) {
        doc.addPage();
        y = drawSaccoContinuationHeader(doc, subtitle);
        y = drawMemberHeader(y);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.6, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      const label = doc.splitTextToSize(`${mb.memberName} (${mb.memberId})`, 56)[0] || mb.memberName;
      doc.text(label, 16, y);
      doc.setFont('helvetica', 'normal');
      doc.text(mb.tier, 76, y);
      doc.text(`${mb.entriesCount} (${mb.compliancePct}%)`, 102, y, { align: 'right' });
      doc.text(mb.shareCapital.toLocaleString(), 134, y, { align: 'right' });
      doc.text(mb.insuranceFund.toLocaleString(), 162, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(mb.totalAmount.toLocaleString(), 194, y, { align: 'right' });
      y += 5.6;
    });
  }

  y += 4;
  y = ensurePageSpace(doc, y, 26, subtitle);
  const txSectionNum = isSacco && report.memberBreakdown.length > 0 ? 4 : 3;
  y = drawSaccoSectionTitle(doc, y, `${txSectionNum}. FY ${report.year} Contribution Ledger (${report.transactions.length})`);

  if (report.transactions.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`No contributions recorded in FY ${report.year}.`, 16, y);
  } else {
    const drawTxHeader = (topY: number) => {
      doc.setFillColor(241, 245, 249);
      doc.rect(14, topY - 3.5, 182, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text('DATE', 16, topY + 0.5);
      doc.text('RECEIPT', 38, topY + 0.5);
      if (isSacco) {
        doc.text('MEMBER', 66, topY + 0.5);
      } else {
        doc.text('MODE', 66, topY + 0.5);
      }
      doc.text('SHARES', 124, topY + 0.5, { align: 'right' });
      doc.text('INSURANCE', 152, topY + 0.5, { align: 'right' });
      doc.text('STATUS', 170, topY + 0.5);
      doc.text('TOTAL', 194, topY + 0.5, { align: 'right' });
      return topY + 6.4;
    };
    y = drawTxHeader(y);
    report.transactions.forEach((tx, idx) => {
      if (y + 6.5 > 274) {
        doc.addPage();
        y = drawSaccoContinuationHeader(doc, subtitle);
        y = drawTxHeader(y);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.6, 'F');
      }
      const totalC =
        typeof tx.amountPaid === 'number'
          ? tx.amountPaid
          : (tx.shareAmount || 0) + (tx.insuranceAmount || 0) + (tx.penaltyAmount || 0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(tx.date, 16, y);
      doc.text((tx.receiptNumber || tx.id).slice(0, 15), 38, y);
      const midText = isSacco ? tx.memberName : tx.paymentMode;
      doc.text(doc.splitTextToSize(midText, 40)[0] || midText, 66, y);
      doc.text((tx.shareAmount || 0).toLocaleString(), 124, y, { align: 'right' });
      doc.text((tx.insuranceAmount || 0).toLocaleString(), 152, y, { align: 'right' });
      doc.text(tx.status, 170, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(totalC.toLocaleString(), 194, y, { align: 'right' });
      y += 5.6;
    });
  }

  applySaccoDocumentFooters(doc, {
    verificationCode: isSacco
      ? `ACR-SACCO-${report.year}-VERIFIED`
      : `ACR-${report.memberId || 'MBR'}-${report.year}-VERIFIED`,
  });

  const fileName = isSacco
    ? `Whole_SACCO_Annual_Contributions_${report.year}.pdf`
    : `Annual_Individual_Contributions_${report.year}_${report.memberId || 'Member'}_${(report.memberName || 'Report').replace(/\s+/g, '_')}.pdf`;
  doc.save(fileName);
}

export function exportAnnualContributionsCsv(report: AnnualContributionsReportData): number {
  const isSacco = report.scope === 'sacco';
  const lines: string[] = [];

  lines.push(
    [
      resolveSaccoBrand().displayTitle,
      isSacco ? `Whole SACCO Annual Contributions Report (FY ${report.year})` : `Annual Individual Contributions Report (FY ${report.year})`,
      isSacco ? 'Scope: Whole SACCO' : `Member: ${report.memberName || ''} (${report.memberId || ''})`,
      `Generated: ${report.generatedAt}`,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');

  lines.push('MONTHLY SUMMARY');
  lines.push(
    ['Month', 'Entries', 'On-Time', 'Late', 'Share Capital (UGX)', 'Insurance Fund (UGX)', 'Penalties (UGX)', 'Annual Retainers (UGX)', 'Other Fees (UGX)', 'Total (UGX)']
      .map(escapeCsvCell)
      .join(',')
  );
  for (const m of report.monthlyBreakdown) {
    lines.push(
      [
        m.monthLabel,
        m.entriesCount,
        m.onTimeCount,
        m.lateCount,
        m.shareCapital,
        m.insuranceFund,
        m.penalties,
        m.annualRetainers,
        m.otherFees,
        m.totalAmount,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push(
    [
      `FY ${report.year} TOTAL`,
      report.totalEntries,
      report.onTimeEntries,
      report.lateEntries,
      report.totalShareCapital,
      report.totalInsuranceFund,
      report.totalPenalties,
      report.totalAnnualRetainers,
      report.totalOtherFees,
      report.grandTotalContributed,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  if (isSacco && report.memberBreakdown.length > 0) {
    lines.push('');
    lines.push('PER-MEMBER ANNUAL SUMMARY');
    lines.push(
      ['Member ID', 'Member Name', 'Role', 'Tier', 'Entries', 'Compliance %', 'Share Capital (UGX)', 'Insurance Fund (UGX)', 'Penalties (UGX)', 'Annual Retainers (UGX)', 'Other Fees (UGX)', 'Total Contributed (UGX)', 'Latest Payment']
        .map(escapeCsvCell)
        .join(',')
    );
    for (const mb of report.memberBreakdown) {
      lines.push(
        [
          mb.memberId,
          mb.memberName,
          mb.role,
          mb.tier,
          mb.entriesCount,
          mb.compliancePct,
          mb.shareCapital,
          mb.insuranceFund,
          mb.penalties,
          mb.annualRetainers,
          mb.otherFees,
          mb.totalAmount,
          mb.latestContributionDate,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  lines.push('');
  lines.push('TRANSACTION LEDGER');
  lines.push(
    ['Receipt No', 'Date', 'Time', 'Member ID', 'Member Name', 'Category', 'Payment Mode', 'Share Amount (UGX)', 'Insurance (UGX)', 'Penalty (UGX)', 'Total Paid (UGX)', 'Status']
      .map(escapeCsvCell)
      .join(',')
  );
  for (const tx of report.transactions) {
    const total =
      typeof tx.amountPaid === 'number'
        ? tx.amountPaid
        : (tx.shareAmount || 0) + (tx.insuranceAmount || 0) + (tx.penaltyAmount || 0);
    lines.push(
      [
        tx.receiptNumber || tx.id,
        tx.date,
        tx.paymentTime || '',
        tx.memberId,
        tx.memberName,
        tx.voucherCategory || 'Share & Insurance',
        tx.paymentMode,
        tx.shareAmount || 0,
        tx.insuranceAmount || 0,
        tx.penaltyAmount || 0,
        total,
        tx.status,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const fileName = isSacco
    ? `Whole_SACCO_Annual_Contributions_${report.year}.csv`
    : `Annual_Individual_Contributions_${report.year}_${report.memberId || 'Member'}_${(report.memberName || 'Report').replace(/\s+/g, '_')}.csv`;

  triggerBlobDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), fileName);
  return report.transactions.length;
}

export function downloadApplicationStatusPdf(
  summary: ApplicationStatusSummary,
  opts?: {
    membershipApp?: MembershipApplication | null;
    loan?: Loan | null;
    welfareClaim?: WelfareClaim | null;
    members?: Member[];
  }
) {
  const doc = new jsPDF();
  const typeLabel =
    summary.applicationType === 'Welfare'
      ? 'Welfare Claim Status Report'
      : `${summary.applicationType} Application Status Report`;
  let y = drawSaccoLetterhead(doc, typeLabel, {
    documentRef: summary.id,
    issueDate: summary.submittedDate,
    badgeText: summary.stageLabel.toUpperCase(),
  });

  const membershipApp = opts?.membershipApp;
  const loan = opts?.loan;
  const welfareClaim = opts?.welfareClaim;

  const cards: { label: string; value: string; accentColor?: [number, number, number] }[] = [
    { label: 'Reference ID', value: summary.id, accentColor: [245, 158, 11] },
    {
      label: 'Current Stage',
      value: summary.stageLabel,
      accentColor: summary.isApproved ? [16, 185, 129] : summary.isRejected || summary.isVoided ? [225, 29, 72] : [59, 130, 246],
    },
  ];
  if (summary.applicationType === 'Membership') {
    cards.push({
      label: 'Share Tier',
      value: membershipApp?.shareTier || summary.shareTier || 'Standard',
      accentColor: [16, 185, 129],
    });
  } else {
    const amt =
      summary.amountRequested ??
      loan?.amountRequested ??
      welfareClaim?.amountApproved ??
      welfareClaim?.amountRequested ??
      0;
    cards.push({
      label: summary.applicationType === 'Loan' ? 'Requested Principal' : 'Claim Amount',
      value: `UGX ${Math.round(amt).toLocaleString()}`,
      accentColor: [16, 185, 129],
    });
  }
  y = addHighlightSummaryCards(doc, y, cards);

  let rowIdx = 0;
  const kv = (
    label: string,
    value: string,
    rowOpts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}
  ) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: typeLabel,
      ...rowOpts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Application Particulars');
  kv('Applicant / Beneficiary', summary.applicantName, { valueBold: true });
  kv('Application Type', summary.applicationType === 'Welfare' ? 'Welfare Support Claim' : `${summary.applicationType} Application`);
  kv('Submitted Date', summary.submittedDate);
  if (summary.submittedByName) kv('Submitted / Originated By', summary.submittedByName);
  if (summary.applicantRole) kv('Member Role', summary.applicantRole);
  if (summary.assignedMemberId) kv('Assigned Member ID', summary.assignedMemberId, { valueBold: true, valueColor: [5, 150, 105] });
  if (summary.admissionNo) kv('Admission No.', summary.admissionNo, { valueBold: true });

  if (summary.applicationType === 'Membership') {
    const tier = membershipApp?.shareTier || summary.shareTier;
    const regPaid = membershipApp?.registrationFeePaid ?? summary.registrationFeePaid;
    const payMode = membershipApp?.paymentMethod || summary.paymentMethod;
    const recName = membershipApp?.recommenderName || summary.recommenderName;
    if (tier) kv('Selected Share Tier', `${tier}${SHARE_TIERS[tier as keyof typeof SHARE_TIERS] ? ` (UGX ${SHARE_TIERS[tier as keyof typeof SHARE_TIERS].amount.toLocaleString()}/wk)` : ''}`);
    if (typeof regPaid === 'boolean') kv('Registration Fee (UGX 100,000)', regPaid ? 'Paid & Recorded' : 'Pending Settlement');
    if (payMode) kv('Payment Channel', payMode);
    if (recName) kv('Recommender Member', recName);
  } else if (summary.applicationType === 'Loan') {
    const principal = loan?.amountRequested ?? summary.amountRequested ?? 0;
    const months = loan?.repaymentPeriodMonths ?? summary.repaymentPeriodMonths ?? 0;
    const rate = loan?.interestRateMonthly ?? summary.interestRateMonthly ?? 2.5;
    kv('Loan Principal', `UGX ${Math.round(principal).toLocaleString()}`, { valueBold: true });
    if (months > 0) kv('Repayment Term & Rate', `${months} Months · ${rate}%/mo (Reducing Balance)`);
    if (loan) {
      const totals = getLoanTotals(loan);
      kv('Total Repayable (With Interest)', `UGX ${Math.round(totals.totalRepayableWithPenalties).toLocaleString()}`);
      kv('Total Repaid / Outstanding', `UGX ${Math.round(totals.totalRepaid).toLocaleString()} paid · UGX ${Math.round(totals.outstandingBalance).toLocaleString()} due`);
    }
    if (loan?.purpose || summary.purpose) kv('Purpose', loan?.purpose || summary.purpose || '');
  } else if (summary.applicationType === 'Welfare') {
    const evt = welfareClaim?.eventType || summary.eventType;
    const occDate = welfareClaim?.occurrenceDate || summary.occurrenceDate;
    const mode = welfareClaim?.preferredMode || summary.preferredMode;
    if (evt) kv('Welfare Event Category', evt);
    if (occDate) kv('Event Occurrence Date', occDate);
    if (mode) kv('Payout Channel', mode);
  }

  y += 3;
  y = ensurePageSpace(doc, y, 42, typeLabel);
  y = drawSaccoSectionTitle(doc, y, '2. Sequential Approval Pipeline Progress');
  rowIdx = 0;
  const steps =
    summary.steps && summary.steps.length > 0
      ? summary.steps
      : [
          { step: 1, label: summary.step1Label, done: summary.step1Done },
          { step: 2, label: summary.step2Label, done: summary.step2Done },
          { step: 3, label: summary.step3Label, done: summary.step3Done },
        ];
  steps.forEach((step) => {
    const stateLabel = step.optional
      ? 'Auto-Skipped (Applicant Recused)'
      : step.done
        ? 'Completed & Approved'
        : summary.isRejected || summary.isVoided
          ? 'Halted / Closed'
          : summary.isReturnedForCorrection
            ? 'Paused (Returned for Review)'
            : step.current
              ? 'Active Review Queue'
              : 'Pending Prior Stage';
    kv(`Step ${step.step}: ${step.label}`, stateLabel, {
      valueBold: true,
      valueColor: step.optional
        ? [79, 70, 229]
        : step.done
          ? [5, 150, 105]
          : summary.isRejected || summary.isVoided
            ? [220, 38, 38]
            : [180, 83, 9],
    });
  });

  if (summary.correctionComment || summary.decisionComment || summary.probationUntil) {
    y += 3;
    y = ensurePageSpace(doc, y, 30, typeLabel);
    y = drawSaccoSectionTitle(doc, y, '3. Governance Remarks & Decision Notes');
    rowIdx = 0;
    if (summary.probationUntil) kv('Probation Review Until', summary.probationUntil);
    if (summary.correctionComment) {
      kv(
        `Return Remark${summary.correctionRequestedBy ? ` (${summary.correctionRequestedBy})` : ''}`,
        summary.correctionComment
      );
    }
    if (summary.decisionComment) {
      kv(
        `Decision Note${summary.decisionBy ? ` (${summary.decisionBy})` : ''}`,
        summary.decisionComment
      );
    }
  }

  applySaccoDocumentFooters(doc, { verificationCode: `STAT-${summary.id}` });
  doc.save(`Application_Status_${summary.id}_${summary.applicantName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadApplicationReceiptPdf(
  summary: ApplicationStatusSummary,
  opts?: {
    membershipApp?: MembershipApplication | null;
    loan?: Loan | null;
    welfareClaim?: WelfareClaim | null;
    members?: Member[];
  }
) {
  const doc = new jsPDF();
  const treasurerName =
    opts?.members?.find((m) => m.role === 'Treasurer')?.name || 'SACCO Treasurer';
  const membershipApp = opts?.membershipApp;
  const loan = opts?.loan;
  const welfareClaim = opts?.welfareClaim;

  const receiptNo =
    summary.receiptNumber ||
    (summary.applicationType === 'Membership'
      ? `RCPT-REG-${summary.id}`
      : `RCPT-${summary.id}`);

  const isMembership = summary.applicationType === 'Membership';
  const isLoan = summary.applicationType === 'Loan';
  const subtitle = isMembership
    ? 'Official Membership Application & Registration Receipt'
    : isLoan
      ? 'Official Loan Application & Schedule Receipt'
      : 'Official Welfare Benefit Claim & Settlement Receipt';

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: receiptNo,
    issueDate: summary.submittedDate,
    badgeText: isMembership ? 'APPLICATION RECEIPT' : isLoan ? 'LOAN RECEIPT' : 'WELFARE RECEIPT',
  });

  const amount = isMembership
    ? 100000
    : isLoan
      ? loan?.amountRequested ?? summary.amountRequested ?? 0
      : welfareClaim?.amountApproved ?? welfareClaim?.amountRequested ?? summary.amountApproved ?? summary.amountRequested ?? 0;

  y = addHighlightSummaryCards(doc, y, [
    { label: 'Receipt Number', value: receiptNo, accentColor: [245, 158, 11] },
    { label: 'Application Ref', value: summary.id, accentColor: [59, 130, 246] },
    {
      label: isMembership ? 'Registration Fee' : isLoan ? 'Principal Amount' : 'Benefit Amount',
      value: `UGX ${Math.round(amount).toLocaleString()}`,
      accentColor: [16, 185, 129],
    },
  ]);

  let rowIdx = 0;
  const kv = (
    label: string,
    value: string,
    rowOpts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}
  ) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      continuationSubtitle: subtitle,
      ...rowOpts,
    });
  };

  y = drawSaccoSectionTitle(doc, y, '1. Receipt & Applicant Particulars');
  kv('Receipt Number', receiptNo, { valueBold: true });
  kv('Application Reference', summary.id, { valueBold: true });
  kv('Applicant / Beneficiary', summary.applicantName, { valueBold: true });
  kv('Submission Date', summary.submittedDate);
  kv('Workflow Status', summary.stageLabel);

  if (isMembership) {
    const isIssued = Boolean(
      (summary.receiptIssued || membershipApp?.receiptIssued) &&
        summary.step1Done &&
        summary.step2Done &&
        (summary.hasOnboardingFeePop ?? true) &&
        (summary.hasFirstWeeklyContributionPop ?? true)
    );
    if (!isIssued) {
      return;
    }
    const channel = membershipApp?.paymentMethod || summary.paymentMethod || 'Mobile Money';
    const payRef = membershipApp?.paymentReference || summary.paymentReference;
    const payDate = membershipApp?.paymentDate || summary.paymentDate;
    const tier = membershipApp?.shareTier || summary.shareTier || 'GOLD';
    const rec = membershipApp?.recommenderName || summary.recommenderName;
    kv('Share Tier Applied', tier, { valueBold: true });
    kv('Mode of Payment', channel);
    if (payRef) kv('Transaction / Slip Ref', payRef, { valueBold: true });
    if (payDate) kv('Payment Date', payDate);
    kv('Onboarding Fee POP', 'Attached & Treasurer Validated (UGX 100,000)', {
      valueBold: true,
      valueColor: [5, 150, 105],
    });
    kv('First Weekly Contribution POP', 'Attached & Verified with Onboarding Dossier', {
      valueBold: true,
      valueColor: [5, 150, 105],
    });
    if (rec) kv('Recommender Review & Copy', `${rec} (Reviewed · Copy Sent)`, { valueBold: true });
    if (summary.assignedMemberId) kv('Assigned Member ID', summary.assignedMemberId, { valueBold: true });
  } else if (isLoan) {
    const months = loan?.repaymentPeriodMonths ?? summary.repaymentPeriodMonths ?? 0;
    const rate = loan?.interestRateMonthly ?? summary.interestRateMonthly ?? 2.5;
    const totalRepaid = loan?.totalRepaid ?? summary.totalRepaid ?? 0;
    kv('Requested Principal', `UGX ${Math.round(amount).toLocaleString()}`, { valueBold: true });
    if (months > 0) kv('Term & Reducing Interest', `${months} Months at ${rate}%/mo`);
    kv('Total Repaid To Date', `UGX ${Math.round(totalRepaid).toLocaleString()}`);
    if (loan?.purpose || summary.purpose) kv('Purpose of Loan', loan?.purpose || summary.purpose || '');
  } else {
    const evt = welfareClaim?.eventType || summary.eventType || 'Welfare Benefit';
    const channel = welfareClaim?.preferredMode || summary.preferredMode || 'SACCO Disbursement';
    kv('Welfare Event', evt);
    kv('Payout Channel', channel);
    kv('Approved / Requested Amount', `UGX ${Math.round(amount).toLocaleString()}`, { valueBold: true });
  }

  kv('Amount In Words', ugxAmountToWords(amount));
  kv('Validated By / Receiving Officer', summary.receiptIssuedBy || treasurerName);

  applySaccoDocumentFooters(doc, { verificationCode: `RCP-${receiptNo}` });
  doc.save(`Official_Receipt_${receiptNo}_${summary.applicantName.replace(/\s+/g, '_')}.pdf`);
}

export interface AnnualAuditReportPdfParams {
  summary: SaccoStatementSummary;
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  welfareClaims?: WelfareClaim[];
  welfareExpenditures?: WelfareExpenditure[];
  investments?: Investment[];
  yearEndReport?: YearEndReconciliationReport | null;
  reportYear?: number;
  preparedBy?: string;
}

/**
 * Generates and downloads a comprehensive, multi-section Annual Audit Report & Financial Statements PDF
 * containing Statement of Financial Position (Balance Sheet), Income & Expenditure Statement,
 * Monthly Contributions Schedule, Loan & Investment Portfolio Schedules, Welfare Audit Trail,
 * Tier Distribution, Year-End Reconciliation, Independent Verification Attestation, and Digital Signatures.
 */
export function downloadAnnualAuditReportPdf(params: AnnualAuditReportPdfParams) {
  const {
    summary,
    members,
    contributions,
    loans,
    welfareClaims = [],
    welfareExpenditures = [],
    investments = [],
    yearEndReport = null,
    reportYear,
    preparedBy,
  } = params;

  const fyYear = reportYear || Number(summary.financialYear) || new Date().getFullYear();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const subtitle = `Complete Annual Audit Report & Financial Statements (FY ${fyYear})`;
  const auditRef = `AUDIT-FY${fyYear}-${String(summary.statusAsAtDate || '').replace(/\D/g, '').slice(0, 8) || 'FINAL'}`;

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: auditRef,
    issueDate: summary.statusAsAtDate,
    badgeText: 'ANNUAL AUDIT REPORT',
  });

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount || 0).toLocaleString();
  const activeMembers = members.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked
  );
  const annualContribReport = buildAnnualContributionsReport({
    scope: 'sacco',
    year: fyYear,
    contributions,
    members: activeMembers,
  });

  const saccoPoolTotalAudit =
    summary.saccoPoolTotal ??
    ((summary.totalRegistrationFees || 0) +
      (summary.totalFines || 0) +
      (summary.totalAnnualRetainerFees || 0) +
      (summary.totalLoanProcessingFees || 0) +
      (summary.totalOtherSaccoFees || 0));
  const totalInvDepreciation =
    summary.totalInvestmentDepreciation ??
    investments.reduce((s, inv) => s + (inv.depreciationAmount || 0), 0);
  const totalInvDamages =
    summary.totalInvestmentDamages ??
    investments.reduce((s, inv) => s + (inv.damagesLossAmount || 0), 0);
  const totalWelfareExp =
    summary.totalWelfareExpenditures ??
    welfareExpenditures.reduce((s, exp) => s + (exp.amount || 0), 0);
  const netDistributableSurplus =
    summary.netDistributableSurplusAfterExpenditures ??
    Math.max(0, (summary.totalProfits || 0) - totalWelfareExp);
  const statutoryReserve20 = yearEndReport?.statutoryReserve20 ?? Math.round(netDistributableSurplus * 0.2);
  const retainedEarnings10 = yearEndReport?.retainedEarnings10 ?? Math.round(netDistributableSurplus * 0.1);
  const distributableSurplus70 =
    yearEndReport?.distributableSurplus70 ?? Math.max(0, netDistributableSurplus - statutoryReserve20 - retainedEarnings10);

  // Executive KPI Cards (3 Strict Pools)
  y = addHighlightSummaryCards(doc, y, [
    { label: 'Member Wallets Pool', value: formatUGX(summary.totalSaccoShares), accentColor: [245, 158, 11] },
    { label: 'Net Insurance Pool', value: formatUGX(summary.netInsurancePool), accentColor: [59, 130, 246] },
    { label: 'SACCO Pool (Fees/Fines)', value: formatUGX(saccoPoolTotalAudit), accentColor: [139, 92, 246] },
    { label: 'Gross Surplus / Profits', value: formatUGX(summary.totalProfits), accentColor: [16, 185, 129] },
  ]);

  let rowIdx = 0;
  const kv = (
    label: string,
    value: string,
    opts: { valueBold?: boolean; valueColor?: [number, number, number] } = {}
  ) => {
    y = drawSaccoKeyValueRow(doc, y, label, value, {
      striped: rowIdx++ % 2 === 0,
      labelWidth: 82,
      continuationSubtitle: subtitle,
      ...opts,
    });
  };

  // Section 1: Audit Scope & Reporting Basis
  y = drawSaccoSectionTitle(doc, y, '1. Audit Scope, Governance & Reporting Period');
  kv('Reporting Entity', 'Golden Ray Capital Hub SACCO (Najjera, Kampala, Uganda)', { valueBold: true });
  kv('Audit Reference Number', auditRef, { valueColor: [5, 150, 105] });
  kv('Financial Year Period', `${summary.fyStartDate} to ${summary.fyEndDate} (FY ${fyYear})`);
  kv('Status As At Date', summary.statusAsAtDate);
  kv('Active Registered Members', `${summary.totalMembersCount} members (${summary.paidRegistrationCount} registration fees settled)`);
  kv('Contribution Compliance Rate', `${summary.saccoCompliance}% on-time deposits`, { valueColor: [5, 150, 105] });
  kv('Distribution Schedule', `Insurance: ${summary.insurancePayoutDate} · Shares/Dividends: ${summary.sharesPayoutDate}`);
  if (preparedBy) {
    kv('Prepared / Exported By', preparedBy);
  }
  y += 4;

  // Section 2: Statement of Financial Position (Balance Sheet)
  y = ensurePageSpace(doc, y, 70, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Statement of Financial Position (Balance Sheet)');
  rowIdx = 0;
  const totalInvCapital = investments.reduce((s, inv) => s + (inv.capital || 0), 0);
  const netInvCarryingValue = Math.max(0, totalInvCapital - totalInvDepreciation - totalInvDamages);
  const estimatedLiquidCash = Math.max(
    0,
    (summary.totalSaccoShares || 0) +
      (summary.netInsurancePool || 0) +
      (summary.totalRegistrationFees || 0) +
      (summary.totalFines || 0) +
      (summary.totalRepaidLoans || 0) -
      (summary.totalLoanPortfolio || 0) -
      totalInvCapital -
      totalWelfareExp
  );
  const totalAssets =
    estimatedLiquidCash + (summary.totalOutstandingLoans || 0) + netInvCarryingValue;

  kv('ASSETS — Estimated Liquid Cash & Bank Pool', formatUGX(estimatedLiquidCash));
  kv('ASSETS — Outstanding Loan Receivables (Incl. Interest)', formatUGX(summary.totalOutstandingLoans));
  kv('ASSETS — Net Investment Portfolio Carrying Value', formatUGX(netInvCarryingValue));
  kv('TOTAL REPORTED ASSETS', formatUGX(totalAssets), { valueBold: true, valueColor: [15, 23, 42] });
  kv('EQUITY — 1. Member Individual Wallets Pool (Savings + Profits)', formatUGX(summary.totalSaccoShares), { valueBold: true, valueColor: [5, 150, 105] });
  kv('EQUITY — 2. Specific Insurance Pool Reserve (Net)', formatUGX(summary.netInsurancePool), { valueBold: true, valueColor: [37, 99, 235] });
  kv('EQUITY — 3. SACCO Pool (Reg Fees, Fines, Retainers & Fees)', formatUGX(saccoPoolTotalAudit), { valueBold: true });
  kv('EQUITY — Statutory Reserve Allocation (20%)', formatUGX(statutoryReserve20));
  kv('EQUITY — Retained Earnings Allocation (10%)', formatUGX(retainedEarnings10));
  kv('EQUITY — Distributable Surplus Pool (70%)', formatUGX(distributableSurplus70), { valueColor: [5, 150, 105] });
  kv('EQUITY — Total Balance Carried Forward', formatUGX(summary.totalBalanceCarriedForward), {
    valueBold: true,
    valueColor: [5, 150, 105],
  });
  y += 4;

  // Section 3: Statement of Comprehensive Income & Expenditure
  y = ensurePageSpace(doc, y, 70, subtitle);
  y = drawSaccoSectionTitle(doc, y, '3. Statement of Comprehensive Income & Expenditure');
  rowIdx = 0;
  kv('INCOME — Net Investment Portfolio Returns', formatUGX(summary.totalInvestmentProfit));
  kv('INCOME — Loan Portfolio Interest Yield', formatUGX(summary.totalLoanInterestEarned));
  kv('INCOME — Fines & Default Penalties Collected', formatUGX(summary.totalFines));
  kv('INCOME — Registration Fees Collected', formatUGX(summary.totalRegistrationFees));
  kv('Gross Operational Profits (Investments + Loans)', formatUGX(summary.totalProfits), { valueBold: true });
  kv('EXPENDITURE — Welfare Claims Disbursed', `-${formatUGX(summary.totalWelfareDisbursed)}`, { valueColor: [220, 38, 38] });
  kv('EXPENDITURE — Management & Conviviality Offsets', `-${formatUGX(totalWelfareExp)}`, { valueColor: [220, 38, 38] });
  kv('IMPAIRMENT — Investment Depreciation & Damages', `-${formatUGX(totalInvDepreciation + totalInvDamages)}`, {
    valueColor: totalInvDepreciation + totalInvDamages > 0 ? [220, 38, 38] : [71, 85, 105],
  });
  kv('NET DISTRIBUTABLE SURPLUS AFTER OFFSETS', formatUGX(netDistributableSurplus), {
    valueBold: true,
    valueColor: [5, 150, 105],
  });
  kv('Projected Total Shares & Dividend Payout', formatUGX(summary.expectedSharesPayoutTotal));
  kv('Projected Net Insurance Fund Payout', formatUGX(summary.expectedInsurancePayoutTotal));
  y += 4;

  // Section 4: Annual Contributions Monthly Audit Schedule
  y = ensurePageSpace(doc, y, 50, subtitle);
  y = drawSaccoSectionTitle(doc, y, `4. Monthly Contributions Audit Schedule (FY ${fyYear})`);
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTH', 17, y + 4.2);
  doc.text('ENTRIES', 44, y + 4.2, { align: 'right' });
  doc.text('ON-TIME', 62, y + 4.2, { align: 'right' });
  doc.text('SHARE CAPITAL', 98, y + 4.2, { align: 'right' });
  doc.text('INSURANCE', 128, y + 4.2, { align: 'right' });
  doc.text('FEES / FINES', 158, y + 4.2, { align: 'right' });
  doc.text('TOTAL (UGX)', 194, y + 4.2, { align: 'right' });
  y += 8.2;

  annualContribReport.monthlyBreakdown.forEach((mRow, idx) => {
    y = ensurePageSpace(doc, y, 6.5, subtitle);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y - 3.8, 182, 5.6, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(15, 23, 42);
    doc.text(`${mRow.monthLabel} ${fyYear}`, 17, y);
    doc.text(String(mRow.entriesCount), 44, y, { align: 'right' });
    doc.text(String(mRow.onTimeCount), 62, y, { align: 'right' });
    doc.text(Math.round(mRow.shareCapital).toLocaleString(), 98, y, { align: 'right' });
    doc.text(Math.round(mRow.insuranceFund).toLocaleString(), 128, y, { align: 'right' });
    doc.text(Math.round(mRow.penalties + mRow.annualRetainers + mRow.otherFees).toLocaleString(), 158, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(Math.round(mRow.totalAmount).toLocaleString(), 194, y, { align: 'right' });
    y += 5.8;
  });

  // Totals row
  y = ensurePageSpace(doc, y, 8, subtitle);
  doc.setFillColor(254, 243, 199);
  doc.rect(14, y - 3.8, 182, 6.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`TOTAL FY ${fyYear}`, 17, y + 0.5);
  doc.text(String(annualContribReport.totalEntries), 44, y + 0.5, { align: 'right' });
  doc.text(String(annualContribReport.onTimeEntries), 62, y + 0.5, { align: 'right' });
  doc.text(Math.round(annualContribReport.totalShareCapital).toLocaleString(), 98, y + 0.5, { align: 'right' });
  doc.text(Math.round(annualContribReport.totalInsuranceFund).toLocaleString(), 128, y + 0.5, { align: 'right' });
  doc.text(
    Math.round(
      annualContribReport.totalPenalties +
        annualContribReport.totalAnnualRetainers +
        annualContribReport.totalOtherFees
    ).toLocaleString(),
    158,
    y + 0.5,
    { align: 'right' }
  );
  doc.setTextColor(5, 150, 105);
  doc.text(Math.round(annualContribReport.grandTotalContributed).toLocaleString(), 194, y + 0.5, { align: 'right' });
  y += 10;

  // Section 5: Loan Portfolio & Investment Schedule
  y = ensurePageSpace(doc, y, 42, subtitle);
  y = drawSaccoSectionTitle(doc, y, '5. Loan Portfolio & Investment Schedule Summary');
  const activeLoans = loans.filter(
    (l) => l.workflowStage !== 'Rejected' && l.workflowStage !== 'Waived' && l.workflowStage !== 'Declined' && l.workflowStage !== 'Voided'
  );
  const completedLoans = activeLoans.filter((l) => l.workflowStage === 'Completed').length;
  const defaultedLoans = activeLoans.filter((l) => l.defaultPenaltyApplied).length;
  const totalLoanRepayable = activeLoans.reduce((s, l) => s + getLoanTotals(l).totalRepayableWithPenalties, 0);

  rowIdx = 0;
  kv('Total Eligible Loan Facilities', `${activeLoans.length} (${completedLoans} completed · ${defaultedLoans} penalized)`);
  kv('Total Principal Disbursed', formatUGX(summary.totalLoanPortfolio));
  kv('Total Repayable Obligation (Incl. Interest/Penalties)', formatUGX(totalLoanRepayable));
  kv('Total Repayments Collected', formatUGX(summary.totalRepaidLoans), { valueColor: [5, 150, 105] });
  kv('Outstanding Loan Receivables', formatUGX(summary.totalOutstandingLoans), { valueBold: true });

  if (investments.length > 0) {
    y += 3;
    y = ensurePageSpace(doc, y, 24, subtitle);
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('INVESTMENT ASSET', 17, y + 4.2);
    doc.text('TYPE', 78, y + 4.2);
    doc.text('STATUS', 112, y + 4.2);
    doc.text('CAPITAL', 142, y + 4.2, { align: 'right' });
    doc.text('DEPR/DMG', 168, y + 4.2, { align: 'right' });
    doc.text('NET PROFIT', 194, y + 4.2, { align: 'right' });
    y += 8.2;

    investments.forEach((inv, idx) => {
      y = ensurePageSpace(doc, y, 6.5, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.6, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(inv.name, 58)[0] || inv.name, 17, y);
      doc.text(doc.splitTextToSize(String(inv.type), 30)[0] || String(inv.type), 78, y);
      doc.text(inv.status, 112, y);
      doc.text(Math.round(inv.capital || 0).toLocaleString(), 142, y, { align: 'right' });
      doc.text(Math.round((inv.depreciationAmount || 0) + (inv.damagesLossAmount || 0)).toLocaleString(), 168, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor((inv.profit || 0) >= 0 ? 5 : 220, (inv.profit || 0) >= 0 ? 150 : 38, (inv.profit || 0) >= 0 ? 105 : 38);
      doc.text(Math.round(inv.profit || 0).toLocaleString(), 194, y, { align: 'right' });
      y += 5.8;
    });
  }
  y += 4;

  // Section 6: Welfare Claims & Expenditure Audit Trail
  y = ensurePageSpace(doc, y, 36, subtitle);
  y = drawSaccoSectionTitle(doc, y, '6. Welfare Claims & Expenditure Audit Trail');
  rowIdx = 0;
  const paidClaims = welfareClaims.filter((c) => c.status === 'Paid' || c.status === 'Approved');
  kv('Welfare Claims Logged / Approved-Paid', `${welfareClaims.length} logged · ${paidClaims.length} approved/paid (${formatUGX(summary.totalWelfareDisbursed)})`);
  kv('Committee Expenditures Recorded', `${welfareExpenditures.length} item(s) totaling ${formatUGX(totalWelfareExp)}`);

  if (welfareExpenditures.length > 0) {
    y += 2;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('DATE', 17, y + 4.2);
    doc.text('EXPENDITURE ITEM', 40, y + 4.2);
    doc.text('CATEGORY', 112, y + 4.2);
    doc.text('RECEIPT', 152, y + 4.2);
    doc.text('AMOUNT (UGX)', 194, y + 4.2, { align: 'right' });
    y += 8.2;

    welfareExpenditures.slice(0, 20).forEach((exp, idx) => {
      y = ensurePageSpace(doc, y, 6.5, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.8, 182, 5.6, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(15, 23, 42);
      doc.text(exp.date || '-', 17, y);
      doc.text(doc.splitTextToSize(exp.title, 68)[0] || exp.title, 40, y);
      doc.text(doc.splitTextToSize(String(exp.category), 36)[0] || String(exp.category), 112, y);
      doc.text(exp.receiptAttachment || exp.receiptAttachmentUrl ? 'Attached' : 'Pending', 152, y);
      doc.setFont('helvetica', 'bold');
      doc.text(Math.round(exp.amount || 0).toLocaleString(), 194, y, { align: 'right' });
      y += 5.8;
    });
  }
  y += 4;

  // Section 7: Member Tier Distribution & Equity Register Summary
  y = ensurePageSpace(doc, y, 40, subtitle);
  y = drawSaccoSectionTitle(doc, y, '7. Member Standing Tier Distribution & Equity Snapshot');
  const tierCounts: Record<string, number> = { Bronze: 0, Silver: 0, Gold: 0, Platinum: 0 };
  const shareTierCounts: Record<string, number> = { BRONZE: 0, SILVER: 0, GOLD: 0, PLATINUM: 0, DIAMOND: 0 };
  activeMembers.forEach((m) => {
    const t = m.standingTier || computeMemberTierScore(m, contributions, loans).tier;
    tierCounts[t] = (tierCounts[t] || 0) + 1;
    const st = m.tier && m.tier !== '0' ? m.tier : 'BRONZE';
    shareTierCounts[st] = (shareTierCounts[st] || 0) + 1;
  });
  rowIdx = 0;
  kv(
    'Standing Tier Breakdown',
    `Bronze: ${tierCounts.Bronze} · Silver: ${tierCounts.Silver} · Gold: ${tierCounts.Gold} · Platinum: ${tierCounts.Platinum}`
  );
  kv(
    'Weekly Share Tier Breakdown',
    `Bronze: ${shareTierCounts.BRONZE} · Silver: ${shareTierCounts.SILVER} · Gold: ${shareTierCounts.GOLD} · Platinum: ${shareTierCounts.PLATINUM} · Diamond: ${shareTierCounts.DIAMOND}`
  );

  if (yearEndReport) {
    kv(
      `Year-End Reconciliation (FY ${yearEndReport.financialYear})`,
      `Equity Growth: +${formatUGX(yearEndReport.netGrowthAmount)} (+${yearEndReport.netGrowthPct}%) · Equal Profit/Member: ${formatUGX(yearEndReport.equalSharePerMemberTotal)}`,
      { valueBold: true, valueColor: [5, 150, 105] }
    );
  }

  if (activeMembers.length > 0) {
    y += 2;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text('MEMBER (ID)', 17, y + 4.2);
    doc.text('SHARE TIER', 80, y + 4.2);
    doc.text('STANDING', 106, y + 4.2);
    doc.text('SHARES (UGX)', 142, y + 4.2, { align: 'right' });
    doc.text('INSURANCE (UGX)', 170, y + 4.2, { align: 'right' });
    doc.text('TOTAL EQUITY', 194, y + 4.2, { align: 'right' });
    y += 8.0;

    activeMembers.forEach((m, idx) => {
      y = ensurePageSpace(doc, y, 6.2, subtitle);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 3.6, 182, 5.4, 'F');
      }
      const standing = m.standingTier || computeMemberTierScore(m, contributions, loans).tier;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(15, 23, 42);
      doc.text(doc.splitTextToSize(`${m.name} (${m.id})`, 60)[0] || m.id, 17, y);
      doc.text(String(m.tier || 'N/A'), 80, y);
      doc.text(standing, 106, y);
      doc.text(Math.round(m.sharesTotal || 0).toLocaleString(), 142, y, { align: 'right' });
      doc.text(Math.round(m.insuranceFundTotal || 0).toLocaleString(), 170, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(Math.round((m.sharesTotal || 0) + (m.insuranceFundTotal || 0)).toLocaleString(), 194, y, { align: 'right' });
      y += 5.5;
    });
  }
  y += 4;

  // Section 8: Audit Opinion & Certified Executive Digital Signatures
  y = ensurePageSpace(doc, y, 76, subtitle);
  y = drawSaccoSectionTitle(doc, y, '8. Audit Compliance Attestation & Committee Digital Signatures');
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, 182, 20, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  const opinionLines = doc.splitTextToSize(
    `We certify that these Annual Financial Statements and Audit Schedules for Financial Year ${fyYear} have been compiled directly from the immutable Golden Ray Capital Hub SACCO contribution ledger, loan repayment schedules, investment registers, and welfare expenditure logs as at ${summary.statusAsAtDate}. In our opinion, the statements fairly present the cooperative's financial position and surplus allocations in accordance with the SACCO Constitution.`,
    174
  );
  doc.text(opinionLines, 18, y + 5.5);
  y += 24;

  y = drawCommitteeDigitalSignatureBadgesPdf(doc, y, activeMembers.length > 0 ? activeMembers : getActiveSaccoMembers(), {
    roles: ['Chairperson', 'Secretary', 'Treasurer', 'Coordinator'],
    subtitle,
    attestationDate: summary.statusAsAtDate,
    sealSerialSeed: auditRef,
  });

  applySaccoDocumentFooters(doc, { verificationCode: `${auditRef}-CERTIFIED` });
  doc.save(`GRCH_Annual_Audit_Report_FY${fyYear}_${summary.statusAsAtDate}.pdf`);
}

export interface IndividualShareStatementPdfParams {
  member: Member;
  allMembers: Member[];
  contributions: Contribution[];
  equalProfitDistributions?: EqualProfitDistribution[];
  rangeLabel?: string;
}

export function downloadIndividualShareStatementPdf({
  member,
  allMembers,
  contributions,
  equalProfitDistributions = [],
  rangeLabel = 'All Time',
}: IndividualShareStatementPdfParams): void {
  const doc = new jsPDF();
  const brand = resolveSaccoBrand();
  const now = new Date();
  const issueDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const refCode = `GRCH-SH-${member.id.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase()}-${issueDate.replace(/-/g, '')}`;
  const subtitle = 'Official Individual Member Share Statement';

  let y = drawSaccoLetterhead(doc, subtitle, {
    documentRef: refCode,
    issueDate,
  });

  const nonShareCategories = new Set<VoucherSourceCategory>([
    'Registration Fee',
    'Loan Repayment',
    'Meeting & Late Fine',
    'Insurance Fund',
    'Annual Retainer Fee',
    'Loan Processing Fee',
    'Other Payment',
  ]);

  const memberShareContribs = contributions
    .filter((c) => {
      if (!c.date || (c.shareAmount || 0) <= 0) return false;
      if (c.voucherCategory && nonShareCategories.has(c.voucherCategory)) return false;
      return (
        c.memberId === member.id ||
        (!c.memberId && c.memberName.trim().toLowerCase() === member.name.trim().toLowerCase())
      );
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.paymentTime || '').localeCompare(b.paymentTime || ''));

  const totalLoggedShares = memberShareContribs.reduce((s, c) => s + (c.shareAmount || 0), 0);
  const currentShares = Math.max(0, Math.round(member.sharesTotal || totalLoggedShares));
  const openingBalance = Math.max(0, currentShares - totalLoggedShares);

  // Shared investment profits allocated to this member
  let creditedProfits = 0;
  let voucherProfits = 0;
  const monthlyProfitMap = new Map<string, number>();
  for (const dist of equalProfitDistributions) {
    const alloc = (dist.allocations || []).find((a) => a.memberId === member.id);
    if (!alloc || (alloc.equalAmount || 0) <= 0) continue;
    if (dist.creditMode === 'Credit_Member_Shares') {
      creditedProfits += alloc.equalAmount;
    } else {
      voucherProfits += alloc.equalAmount;
    }
    const dKey = (dist.distributedAt || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(dKey)) {
      monthlyProfitMap.set(dKey, (monthlyProfitMap.get(dKey) || 0) + alloc.equalAmount);
    }
  }
  const totalSharedProfits = Math.round(creditedProfits + voucherProfits);

  const realMembers = allMembers.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && !m.isConfidentialMasked
  );
  const totalPoolShares = realMembers.reduce((s, m) => s + Math.max(0, m.sharesTotal || 0), 0);
  const ownershipPct =
    member.id === 'SYSADMIN' || member.role === 'System Admin' || totalPoolShares <= 0
      ? '0.00%'
      : `${((currentShares / totalPoolShares) * 100).toFixed(2)}%`;

  // Highlight KPI Summary Cards
  y = addHighlightSummaryCards(doc, y, [
    {
      label: 'Accumulated Shares',
      value: `UGX ${currentShares.toLocaleString()}`,
      accentColor: [16, 185, 129],
    },
    {
      label: 'Logged Deposits',
      value: `UGX ${Math.round(totalLoggedShares).toLocaleString()}`,
      accentColor: [245, 158, 11],
    },
    {
      label: 'Shared Profits',
      value: `UGX ${totalSharedProfits.toLocaleString()}`,
      accentColor: [99, 102, 241],
    },
    {
      label: 'Pool Ownership',
      value: ownershipPct,
      accentColor: [15, 23, 42],
    },
  ]);

  // Section 1: Member Shareholding Profile
  y = drawSaccoSectionTitle(doc, y, '1. Member Account & Shareholding Profile');
  const tierAmt = member.tier === '0' ? 0 : getShareTierAmount(member.tier);
  const profileRows: Array<[string, string]> = [
    ['Member Name', member.name],
    ['Member ID / Adm No', `${member.id}${member.admissionNo ? `  |  Adm: ${member.admissionNo}` : ''}`],
    ['Role / Standing', `${member.role}  |  Status: ${member.status}`],
    ['Weekly Share Tier', member.tier === '0' ? 'Admin Preview Account' : `${member.tier} Tier (UGX ${tierAmt.toLocaleString()} / week)`],
    ['Joined Date / Period', `${member.joinedDate || 'N/A'}  |  Statement Scope: ${rangeLabel}`],
  ];
  profileRows.forEach(([lbl, val], idx) => {
    y = drawSaccoKeyValueRow(doc, y, lbl, val, {
      striped: idx % 2 === 0,
      valueBold: idx === 0 || idx === 3,
      continuationSubtitle: subtitle,
    });
  });
  y += 4;

  // Section 2: Three-Pool Separation & Reconciliation Note
  y = ensurePageSpace(doc, y, 28, subtitle);
  y = drawSaccoSectionTitle(doc, y, '2. Share Capital Reconciliation & Three-Pool Notice');
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, 182, 20, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  const reconLines = doc.splitTextToSize(
    `Opening Share Balance: UGX ${Math.round(openingBalance).toLocaleString()}  +  Verified Weekly Share Deposits: UGX ${Math.round(totalLoggedShares).toLocaleString()}  =  Current Share Capital: UGX ${currentShares.toLocaleString()}. ` +
      `Shared Investment Profits (${totalSharedProfits > 0 ? `UGX ${totalSharedProfits.toLocaleString()}` : 'None recorded'}) are shown separately (` +
      `Credited to Shares: UGX ${Math.round(creditedProfits).toLocaleString()}, Voucher Payout: UGX ${Math.round(voucherProfits).toLocaleString()}). ` +
      `Note: Registration fees, late fines, annual retainers, and mandatory weekly insurance fees are maintained in separate ${brand.name} SACCO and Insurance pools and are excluded from this share statement.`,
    174
  );
  doc.text(reconLines, 18, y + 5.2);
  y += 25;

  // Section 3: Monthly Share Growth Summary Table
  const monthlyShareMap = new Map<string, { amount: number; count: number }>();
  for (const c of memberShareContribs) {
    const mKey = c.date.slice(0, 7);
    const prev = monthlyShareMap.get(mKey) || { amount: 0, count: 0 };
    monthlyShareMap.set(mKey, {
      amount: prev.amount + (c.shareAmount || 0),
      count: prev.count + 1,
    });
  }
  const monthKeys = Array.from(
    new Set([...monthlyShareMap.keys(), ...monthlyProfitMap.keys()])
  ).sort();

  y = ensurePageSpace(doc, y, 28, subtitle);
  y = drawSaccoSectionTitle(doc, y, '3. Monthly Share Growth Summary');

  doc.setFillColor(226, 232, 240);
  doc.rect(14, y, 182, 6.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTH', 17, y + 4.7);
  doc.text('DEPOSITS', 62, y + 4.7, { align: 'right' });
  doc.text('MONTHLY SHARES (UGX)', 110, y + 4.7, { align: 'right' });
  doc.text('SHARED PROFITS (UGX)', 152, y + 4.7, { align: 'right' });
  doc.text('CUMULATIVE (UGX)', 193, y + 4.7, { align: 'right' });
  y += 7.4;

  if (monthKeys.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No monthly share deposit records found for this member yet.', 17, y + 4.5);
    y += 10;
  } else {
    let runningMonthly = openingBalance;
    monthKeys.forEach((mk, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      const entry = monthlyShareMap.get(mk) || { amount: 0, count: 0 };
      const profitAmt = monthlyProfitMap.get(mk) || 0;
      runningMonthly += entry.amount;
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 0.8, 182, 5.8, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(mk, 17, y + 3.4);
      doc.text(String(entry.count), 62, y + 3.4, { align: 'right' });
      doc.text(Math.round(entry.amount).toLocaleString(), 110, y + 3.4, { align: 'right' });
      doc.text(Math.round(profitAmt).toLocaleString(), 152, y + 3.4, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(Math.round(runningMonthly).toLocaleString(), 193, y + 3.4, { align: 'right' });
      y += 5.8;
    });
  }
  y += 5;

  // Section 4: Chronological Share Deposit Ledger
  y = ensurePageSpace(doc, y, 28, subtitle);
  y = drawSaccoSectionTitle(doc, y, `4. Detailed Weekly Share Deposit Ledger (${memberShareContribs.length} Entries)`);

  doc.setFillColor(226, 232, 240);
  doc.rect(14, y, 182, 6.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  doc.setTextColor(15, 23, 42);
  doc.text('DATE', 17, y + 4.7);
  doc.text('RECEIPT #', 44, y + 4.7);
  doc.text('MODE', 86, y + 4.7);
  doc.text('STATUS', 122, y + 4.7);
  doc.text('SHARE AMOUNT (UGX)', 160, y + 4.7, { align: 'right' });
  doc.text('RUNNING BAL (UGX)', 193, y + 4.7, { align: 'right' });
  y += 7.4;

  if (memberShareContribs.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No individual share contribution receipts posted yet.', 17, y + 4.5);
    y += 10;
  } else {
    let runningLedger = openingBalance;
    memberShareContribs.forEach((c, idx) => {
      y = ensurePageSpace(doc, y, 7, subtitle);
      const amt = c.shareAmount || 0;
      runningLedger += amt;
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 0.8, 182, 5.6, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(15, 23, 42);
      doc.text(c.date, 17, y + 3.2);
      doc.text(doc.splitTextToSize(c.receiptNumber || c.id, 38)[0] || '', 44, y + 3.2);
      doc.text(doc.splitTextToSize(c.paymentMode || 'Cash', 32)[0] || '', 86, y + 3.2);
      doc.text(c.status || 'Verified', 122, y + 3.2);
      doc.text(Math.round(amt).toLocaleString(), 160, y + 3.2, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(Math.round(runningLedger).toLocaleString(), 193, y + 3.2, { align: 'right' });
      y += 5.6;
    });
  }
  y += 6;

  // Section 5: Official Certification & Committee Signatures
  y = ensurePageSpace(doc, y, 60, subtitle);
  y = drawSaccoSectionTitle(doc, y, '5. Official Statement Certification');
  y = drawCommitteeDigitalSignatureBadgesPdf(
    doc,
    y,
    realMembers.length > 0 ? realMembers : getActiveSaccoMembers(),
    {
      roles: ['Treasurer', 'Chairperson'],
      subtitle,
      attestationDate: issueDate,
      sealSerialSeed: refCode,
    }
  );

  applySaccoDocumentFooters(doc, { verificationCode: `${refCode}-VERIFIED` });
  doc.save(`GRCH_Share_Statement_${member.id}_${issueDate}.pdf`);
}





