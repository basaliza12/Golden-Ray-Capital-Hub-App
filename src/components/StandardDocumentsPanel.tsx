import React, { useMemo, useState } from 'react';
import {
  AttachmentFile,
  DocumentCategory,
  Loan,
  MANDATORY_INSURANCE_FEE,
  Member,
  SHARE_TIERS,
  SaccoContactInfo,
  StandardSaccoDocType,
  StandardSaccoDocumentDraft,
} from '../types';
import { SACCO_CONTACT_INFO } from '../data/mockData';
import { getActiveSaccoContactInfo, resolveSaccoBrand } from '../utils/saccoLetterhead';
import {
  buildStandardSaccoLetterAttachment,
  downloadStandardSaccoLetterPdf,
  getStandardSaccoLetterBlobUrl,
} from '../utils/pdfExport';
import {
  CertificateWatermarkOverlay,
  CommitteeSignatureBadge,
  OfficialDigitalSeal,
  resolveCommitteeSignatory,
} from './CommitteeSignatureBadge';
import {
  FileText,
  Download,
  Eye,
  FolderPlus,
  RotateCcw,
  UserCheck,
  ShieldAlert,
  Ban,
  BadgeCheck,
  Award,
  CheckCircle2,
  X,
  Lock,
  Sparkles,
  ClipboardCheck,
  FileSignature,
  Receipt,
  Vote,
  Scale,
  GraduationCap,
  TrendingUp,
} from 'lucide-react';

interface StandardDocumentsPanelProps {
  members: Member[];
  loans?: Loan[];
  currentMember: Member;
  isCommittee: boolean;
  contactInfo?: SaccoContactInfo;
  onArchiveToVault?: (payload: {
    memberId: string;
    title: string;
    category: DocumentCategory;
    file: AttachmentFile;
    notes?: string;
  }) => Promise<boolean>;
}

interface TemplateDescriptor {
  type: StandardSaccoDocType;
  label: string;
  shortDesc: string;
  committeeOnly: boolean;
  badgeText: string;
  defaultConfidential: boolean;
}

const TEMPLATES: TemplateDescriptor[] = [
  {
    type: 'membership_appointment',
    label: 'Membership Appointment Letter',
    shortDesc: 'Formal admission, tier commitment, probation & activation notice',
    committeeOnly: true,
    badgeText: 'ADMISSION',
    defaultConfidential: false,
  },
  {
    type: 'loan_approval',
    label: 'Loan Approval & Disbursement Letter',
    shortDesc: 'Credit facility approval, rate schedule, guarantor & repayment terms',
    committeeOnly: true,
    badgeText: 'CREDIT APPROVAL',
    defaultConfidential: false,
  },
  {
    type: 'membership_suspension',
    label: 'Membership Suspension Letter',
    shortDesc: 'Disciplinary or arrears suspension notice under Article 17',
    committeeOnly: true,
    badgeText: 'DISCIPLINARY',
    defaultConfidential: true,
  },
  {
    type: 'membership_termination',
    label: 'Membership Termination Letter',
    shortDesc: 'Formal cessation of membership & net share settlement schedule',
    committeeOnly: true,
    badgeText: 'TERMINATION',
    defaultConfidential: true,
  },
  {
    type: 'membership_probation',
    label: 'Probationary Admission Notice',
    shortDesc: '3-month probation conditions & mandatory saving obligations',
    committeeOnly: true,
    badgeText: 'PROBATION',
    defaultConfidential: false,
  },
  {
    type: 'committee_appointment',
    label: 'Committee Officer Appointment Letter',
    shortDesc: 'Official appointment & fiduciary mandate under Article 12',
    committeeOnly: true,
    badgeText: 'APPOINTMENT',
    defaultConfidential: false,
  },
  {
    type: 'member_clearance',
    label: 'Member Clearance & Good Standing Certificate',
    shortDesc: 'Share capital & zero-arrears confirmation certificate',
    committeeOnly: false,
    badgeText: 'CLEARANCE',
    defaultConfidential: false,
  },
  {
    type: 'guarantor_notice',
    label: 'Guarantor Undertaking & Default Notice',
    shortDesc: 'Article 11 guarantor obligation & 14-day cure notice',
    committeeOnly: false,
    badgeText: 'GUARANTOR',
    defaultConfidential: true,
  },
  {
    type: 'loan_appraisal_checklist',
    label: 'Loan Appraisal Checklist (5 Cs of Credit)',
    shortDesc: 'Credit officer capacity, 20-30% savings cover, guarantor & fee appraisal',
    committeeOnly: true,
    badgeText: 'APPRAISAL',
    defaultConfidential: true,
  },
  {
    type: 'loan_agreement',
    label: 'SACCO Loan Facility Agreement',
    shortDesc: 'Formal member credit contract, 2.5%/mo schedule & default covenants',
    committeeOnly: true,
    badgeText: 'AGREEMENT',
    defaultConfidential: true,
  },
  {
    type: 'annual_retainer_notice',
    label: 'Annual Retainer Fee Notice (UGX 50,000)',
    shortDesc: 'Financial-year UGX 50,000 retainer assessment & payment notice',
    committeeOnly: false,
    badgeText: 'RETAINER FY',
    defaultConfidential: false,
  },
  {
    type: 'agm_resolution',
    label: 'AGM Resolution Certificate',
    shortDesc: 'Certified Annual General Meeting motion, quorum & poll adoption record',
    committeeOnly: true,
    badgeText: 'AGM RESOLUTION',
    defaultConfidential: false,
  },
  {
    type: 'guarantor_indemnity',
    label: 'Guarantor Indemnity Undertaking',
    shortDesc: 'Joint & several guarantor share-pledge & Article 11 indemnity deed',
    committeeOnly: false,
    badgeText: 'INDEMNITY',
    defaultConfidential: true,
  },
  {
    type: 'membership_induction',
    label: 'Membership Induction Certificate',
    shortDesc: 'Governance orientation completion & constitutional pledge certificate',
    committeeOnly: true,
    badgeText: 'INDUCTION',
    defaultConfidential: false,
  },
  {
    type: 'dividend_share_certificate',
    label: 'Share Capital & Dividend Certificate',
    shortDesc: 'Annual paid-up share capital statement & surplus distribution certificate',
    committeeOnly: false,
    badgeText: 'SHARE CERTIFICATE',
    defaultConfidential: false,
  },
  {
    type: 'custom_letter',
    label: 'Custom Official SACCO Letter',
    shortDesc: 'Blank standardized official SACCO letterhead',
    committeeOnly: false,
    badgeText: 'OFFICIAL LETTER',
    defaultConfidential: false,
  },
];

function buildDraftFromTemplate(
  docType: StandardSaccoDocType,
  member: Member,
  loan: Loan | undefined,
  issuer: Member,
  membersList: Member[],
  contactInfo?: SaccoContactInfo
): StandardSaccoDocumentDraft {
  const brand = resolveSaccoBrand(contactInfo || getActiveSaccoContactInfo());
  const saccoFullName = brand.name;
  const saccoDisplayTitle = brand.displayTitle;
  const saccoMotto = brand.motto;
  const today = new Date().toISOString().split('T')[0];
  const currentYear = new Date().getFullYear();
  const dateCompact = today.replace(/-/g, '');
  const tierInfo =
    member.tier === '0'
      ? { name: '0', amount: 0, color: '' }
      : SHARE_TIERS[member.tier] || SHARE_TIERS.BRONZE;
  const chair = membersList.find((m) => m.role === 'Chairperson');
  const viceChair = membersList.find((m) => m.role === 'Vice Chairperson');
  const sec = membersList.find((m) => m.role === 'Secretary');
  const treas = membersList.find((m) => m.role === 'Treasurer');
  const coord = membersList.find((m) => m.role === 'Coordinator');
  const admNo = member.admissionNo || member.id;
  const contactLine = [member.phone, member.email].filter(Boolean).join(' | ');
  const issuerName = issuer.name;
  const issuerTitle =
    issuer.role === 'System Admin' ? 'SACCO Operations Desk' : `${issuer.role}, Executive Committee`;

  const activeLoan = loan;
  const principalStr = activeLoan
    ? `UGX ${Math.round(activeLoan.amountRequested).toLocaleString()}`
    : 'UGX 1,000,000';
  const rateStr = activeLoan ? `${activeLoan.interestRateMonthly}%` : '2.5%';
  const monthsStr = activeLoan ? `${activeLoan.repaymentPeriodMonths} months` : '3 months';
  const dueStr = activeLoan ? activeLoan.dueDate : today;
  const guarantorStr = activeLoan?.guarantorName || 'Assigned Active Member Guarantor';

  switch (docType) {
    case 'membership_appointment':
      return {
        docType,
        documentTitle: 'Official Membership Appointment & Welcome Letter',
        badgeText: 'ADMISSION',
        isConfidential: false,
        referenceNo: `GRCH-ADM-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Admission No: ${admNo}`,
        recipientContact: contactLine,
        subjectLine: `LETTER OF MEMBERSHIP APPOINTMENT & ADMISSION (${member.tier} TIER)`,
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `On behalf of the Executive Committee and General Assembly of ${saccoFullName}, we are pleased to formally inform you that your application for membership has been approved and entered into the Official SACCO Register under Admission Number ${admNo}.`,
          `Under Article 4 and Article 5 of the SACCO Constitution, your membership is registered on the ${member.tier} Share Tier, carrying a mandatory weekly share commitment of UGX ${tierInfo.amount.toLocaleString()} and a weekly Insurance Fund contribution of UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()}.`,
          `Please uphold timely Friday contributions via MTN Mobile Money, Airtel Money, or approved bank transfer and log all payment receipts in the SACCO Portal for Treasurer verification.`,
        ],
        bulletPoints: [
          `Member ID / Admission Number: ${member.id} (${admNo})`,
          `Assigned Share Tier: ${member.tier} (UGX ${tierInfo.amount.toLocaleString()} / week)`,
          `Mandatory Weekly Insurance Fund: UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()} / week (Article 14)`,
          `Initial Probationary Period: Three (3) calendar months from ${member.joinedDate || today} (Article 5.3)`,
          `Registered Next of Kin: ${member.nextOfKinName} (${member.nextOfKinRelation})`,
        ],
        closingNote:
          `We warmly welcome you to ${saccoDisplayTitle} and look forward to building shared prosperity under our motto: ${saccoMotto}.`,
        signatoryName: chair?.name || issuerName,
        signatoryTitle: chair ? 'Chairperson, Executive Committee' : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary' : undefined,
      };

    case 'loan_approval':
      return {
        docType,
        documentTitle: 'Official Loan Approval & Disbursement Letter',
        badgeText: 'CREDIT APPROVAL',
        isConfidential: false,
        referenceNo: `GRCH-LN-${activeLoan?.id || member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Borrower ID: ${member.id}${activeLoan ? ` | Loan Ref: ${activeLoan.id}` : ''}`,
        recipientContact: contactLine,
        subjectLine: `APPROVAL OF SACCO CREDIT FACILITY - ${principalStr}`,
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Following due verification by your Guarantor, the SACCO Treasurer, and approval by the Executive Chairperson pursuant to Article 10 of the SACCO Constitution, we are pleased to confirm approval of your credit facility of ${principalStr}.`,
          `This facility attracts monthly interest at ${rateStr} on reducing/scheduled balance over an approved repayment tenor of ${monthsStr}${activeLoan ? ` for the stated purpose of "${activeLoan.purpose}"` : ''}. Disbursement proceeds once your signed loan voucher and National ID verification are filed in the Document Vault.`,
          `In accordance with Article 10.4, timely monthly installments must be remitted on or before each scheduled due date. Any installment overdue past the grace window attracts statutory late-repayment penalties.`,
        ],
        bulletPoints: [
          `Approved Loan Principal: ${principalStr}`,
          `Monthly Interest Rate & Tenor: ${rateStr} per month over ${monthsStr}`,
          `Final Maturity / Due Date: ${dueStr}`,
          `Vetted Member Guarantor: ${guarantorStr} (Article 11 Security Undertaking)`,
          `Borrower Paid-Up Share Capital Held: UGX ${member.sharesTotal.toLocaleString()}`,
        ],
        closingNote:
          'Please retain this approval letter for your financial records. Repayments should be logged immediately upon transfer via the Loans & Contributions Portal.',
        signatoryName: treas?.name || issuerName,
        signatoryTitle: treas ? 'Treasurer, Credit & Treasury' : issuerTitle,
        countersignatoryName: chair?.name,
        countersignatoryTitle: chair ? 'Chairperson, Executive Committee' : undefined,
      };

    case 'membership_suspension':
      return {
        docType,
        documentTitle: 'Official Notice of Membership Suspension',
        badgeText: 'DISCIPLINARY',
        isConfidential: true,
        referenceNo: `GRCH-SUSP-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Tier: ${member.tier}`,
        recipientContact: contactLine,
        subjectLine: 'FORMAL NOTICE OF TEMPORARY MEMBERSHIP SUSPENSION (ARTICLE 17)',
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Pursuant to Article 17 (Code of Conduct & Disciplinary Action) of the ${saccoFullName} Constitution, the Executive Committee hereby gives formal notice that your membership privileges are placed under TEMPORARY SUSPENSION effective ${today}.`,
          `This disciplinary action follows unresolved compliance arrears, missed mandatory contributions/repayments, or conduct warranting executive review. During suspension, new loan applications, acting as a guarantor, dividend bonus accrual, and voting privileges stand suspended until full remediation is verified.`,
          `You are invited to regularize all outstanding obligations or submit a written representation to the Secretary within fourteen (14) days of this notice for review at the next Executive Committee sitting.`,
        ],
        bulletPoints: [
          `Effective Suspension Date: ${today}`,
          `Current Share Capital Retained in Trust: UGX ${member.sharesTotal.toLocaleString()}`,
          `Review & Appeal Window: 14 Calendar Days from ${today} (Written Submission to Secretary)`,
          `Required Remediation: Full clearance of arrears, penalties, and attendance reconciliation`,
        ],
        closingNote:
          'Upon verified compliance and Committee resolution, full membership standing may be restored in writing.',
        signatoryName: sec?.name || issuerName,
        signatoryTitle: sec ? 'General Secretary, Executive Committee' : issuerTitle,
        countersignatoryName: chair?.name,
        countersignatoryTitle: chair ? 'Chairperson, Executive Committee' : undefined,
      };

    case 'membership_termination':
      return {
        docType,
        documentTitle: 'Official Notice of Membership Termination & Cessation',
        badgeText: 'TERMINATION',
        isConfidential: true,
        referenceNo: `GRCH-TERM-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Admission No: ${admNo}`,
        recipientContact: contactLine,
        subjectLine: 'NOTICE OF TERMINATION OF SACCO MEMBERSHIP & FINAL ACCOUNT SETTLEMENT',
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Pursuant to Article 6 (Voluntary Withdrawal, Cessation & Exit) and Article 17 of the ${saccoFullName} Constitution, please take formal notice that your membership with the Society is hereby TERMINATED effective ${today}.`,
          `In strict accordance with constitutional financial settlement rules, your recorded share capital of UGX ${member.sharesTotal.toLocaleString()} shall undergo final Treasury reconciliation against any unpaid loan principal, accrued interest, contribution fines, or guaranteed liabilities before net payout release.`,
          `Kindly return any SACCO institutional property or records in your custody and coordinate with the Treasurer to sign the Final Exit Settlement Voucher.`,
        ],
        bulletPoints: [
          `Termination Effective Date: ${today}`,
          `Gross Share Capital Subject to Audit: UGX ${member.sharesTotal.toLocaleString()}`,
          `Guarantor Release Check: Pending verification that no active co-signed loans remain in default`,
          `Net Settlement Timeline: Within 30–60 days upon Treasury audit completion (Article 6)`,
        ],
        closingNote:
          'This communication constitutes final official notice of cessation of membership rights and obligations save for any surviving debt recovery covenants.',
        signatoryName: chair?.name || issuerName,
        signatoryTitle: chair ? 'Chairperson, Executive Committee' : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary, Executive Committee' : undefined,
      };

    case 'membership_probation':
      return {
        docType,
        documentTitle: 'Official Notice of Probationary Membership Status',
        badgeText: 'PROBATION',
        isConfidential: false,
        referenceNo: `GRCH-PROB-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Tier: ${member.tier}`,
        recipientContact: contactLine,
        subjectLine: 'THREE-MONTH PROBATIONARY MEMBERSHIP CONFIRMATION & GUIDELINES',
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Following preliminary clearance of your membership application under Article 5.3 of the SACCO Constitution, your account is placed on a standard three (3) month probationary observation period prior to full voting and credit privileges.`,
          `During this probation period, consistent weekly share savings of UGX ${tierInfo.amount.toLocaleString()} and weekly Insurance Fund remittances of UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()}, together with attendance at scheduled SACCO meetings, are mandatory.`,
        ],
        bulletPoints: [
          `Share Tier Commitment: ${member.tier} (UGX ${tierInfo.amount.toLocaleString()} / week)`,
          `Insurance Contribution: UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()} / week`,
          `Credit Restriction: Eligibility for normal loans & guarantor endorsement unlocks after full confirmation`,
        ],
        closingNote:
          'Consistent savings discipline during probation ensures seamless transition to full active shareholder standing.',
        signatoryName: sec?.name || issuerName,
        signatoryTitle: sec ? 'General Secretary, Executive Committee' : issuerTitle,
      };

    case 'committee_appointment':
      return {
        docType,
        documentTitle: 'Executive Committee Officer Appointment Letter',
        badgeText: 'APPOINTMENT',
        isConfidential: false,
        referenceNo: `GRCH-EXEC-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Office: ${member.role} | Member ID: ${member.id}`,
        recipientContact: contactLine,
        subjectLine: `APPOINTMENT TO EXECUTIVE COMMITTEE OFFICE - ${member.role.toUpperCase()}`,
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Following democratic elections and ratification by the General Assembly under Article 12 and Article 20 of the SACCO Constitution, we formally confirm your appointment to serve in the Executive Committee office of ${member.role}.`,
          `You are entrusted with fiduciary stewardship, transparent portal approval workflows, safeguarding member deposits, and upholding constitutional compliance across all governance, financial, and welfare operations.`,
        ],
        bulletPoints: [
          `Appointed Governance Office: ${member.role}`,
          `Term of Mandate: Two (2) Financial Years, renewable in accordance with Article 12`,
          `Constitutional Sign-off Authority: Authorized Executive Ratification Signatory`,
        ],
        closingNote:
          'Accept our sincere congratulations as you execute this leadership mandate with integrity and diligence.',
        signatoryName: chair?.name || issuerName,
        signatoryTitle: chair ? 'Chairperson, Executive Committee' : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary' : undefined,
      };

    case 'member_clearance':
      return {
        docType,
        documentTitle: 'Member Clearance & Good Standing Certificate',
        badgeText: 'CLEARANCE',
        isConfidential: false,
        referenceNo: `GRCH-CLR-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Admission No: ${admNo}`,
        recipientContact: contactLine,
        subjectLine: `TO WHOM IT MAY CONCERN - CONFIRMATION OF GOOD STANDING (${member.name.toUpperCase()})`,
        salutation: 'To Whom It May Concern,',
        bodyParagraphs: [
          `This is to certify that ${member.name} (Member ID: ${member.id}, Admission No: ${admNo}) is a registered shareholder of ${saccoFullName} in ${member.status} standing since ${member.joinedDate || today}.`,
          `As of ${today}, the member holds total verified Share Capital of UGX ${member.sharesTotal.toLocaleString()} and Insurance Fund contributions of UGX ${member.insuranceFundTotal.toLocaleString()}, and complies with SACCO governance standards.`,
        ],
        bulletPoints: [
          `Account Standing: ${member.status} (${member.tier} Share Tier)`,
          `Verified Paid-Up Share Capital: UGX ${member.sharesTotal.toLocaleString()}`,
          `Verified Insurance Fund Ledger: UGX ${member.insuranceFundTotal.toLocaleString()}`,
          `Purpose: Institutional / Financial Verification & Clearance`,
        ],
        closingNote:
          'Issued upon verified SACCO Treasury records without alteration or erasure.',
        signatoryName: treas?.name || issuerName,
        signatoryTitle: treas ? `Treasurer, ${saccoDisplayTitle}` : issuerTitle,
        countersignatoryName: chair?.name,
        countersignatoryTitle: chair ? 'Chairperson' : undefined,
      };

    case 'guarantor_notice':
      return {
        docType,
        documentTitle: 'Guarantor Undertaking & Liability Notice',
        badgeText: 'GUARANTOR',
        isConfidential: true,
        referenceNo: `GRCH-GUAR-${activeLoan?.id || member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Guarantor Undertakings`,
        recipientContact: contactLine,
        subjectLine: 'NOTICE OF GUARANTOR COVENANT & REPAYMENT MONITORING (ARTICLE 11)',
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Under Article 11 of the SACCO Constitution, this notice documents your guarantor undertaking securing ${activeLoan ? `Loan Reference ${activeLoan.id} (${principalStr}) issued to ${activeLoan.borrowerName}` : 'a SACCO credit facility guaranteed by your member shareholding'}.`,
          `Should the primary borrower fail to remedy any overdue installment within fourteen (14) days of formal reminder, the Treasurer is empowered under Article 11.3 to apply recovery offsets against pledged guarantor share savings.`,
        ],
        bulletPoints: [
          `Referenced Credit Facility: ${activeLoan ? `${activeLoan.id} - ${principalStr}` : 'Active Guaranteed Facility'}`,
          `Guarantor Share Capital Held: UGX ${member.sharesTotal.toLocaleString()}`,
          `Constitutional Authority: Article 11 (Guarantor Covenants & Recovery)`,
        ],
        closingNote:
          'Kindly liaise with the borrower and Treasury Desk to ensure timely installment clearance.',
        signatoryName: treas?.name || issuerName,
        signatoryTitle: treas ? 'Treasurer, Credit & Risk Committee' : issuerTitle,
      };

    case 'loan_appraisal_checklist':
      return {
        docType,
        documentTitle: 'SACCO Loan Appraisal Checklist (5 Cs of Credit)',
        badgeText: 'APPRAISAL',
        isConfidential: true,
        referenceNo: `GRCH-APPR-${activeLoan?.id || member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id}${activeLoan ? ` | Loan Ref: ${activeLoan.id}` : ''}`,
        recipientContact: contactLine,
        subjectLine: `CREDIT OFFICER LOAN APPRAISAL REPORT — ${principalStr} (${member.name.toUpperCase()})`,
        salutation: 'To: The Loans / Credit Committee & Executive Board,',
        bodyParagraphs: [
          `In accordance with Article 10 of the ${saccoFullName} Constitution, a formal credit appraisal has been completed for active registered member ${member.name} (${member.id}) requesting ${principalStr} over ${monthsStr} at ${rateStr} monthly interest.`,
          `Eligibility screening confirms active membership standing, National ID verification, payment of the non-refundable UGX 20,000 loan processing fee, and share/savings adequacy assessment prior to Credit Committee & Board resolution.`,
        ],
        bulletPoints: [
          `Character & Standing: Member Status ${member.status} | Admission ${admNo} | Zero active default`,
          `Capacity to Repay: ${activeLoan ? activeLoan.purpose : 'Verified member income / business cashflow'}`,
          `Capital (20–30%+ Savings Cover): Paid-Up Shares UGX ${member.sharesTotal.toLocaleString()} (Max 3x Limit: UGX ${(member.sharesTotal * 3).toLocaleString()})`,
          `Collateral & Guarantees: Vetted Guarantor ${guarantorStr} + Supporting Collateral Documents`,
          `Processing Fee Status: UGX 20,000 Non-Refundable Application Fee Verified`,
        ],
        closingNote:
          'Recommended for formal Credit Committee deliberation and Executive Committee final ratification.',
        signatoryName: coord?.name || issuerName,
        signatoryTitle: coord ? 'Coordinator/Publicity Officer & Credit Screening' : issuerTitle,
        countersignatoryName: treas?.name,
        countersignatoryTitle: treas ? 'Treasurer / Compliance Validation' : undefined,
      };

    case 'loan_agreement':
      return {
        docType,
        documentTitle: 'Official SACCO Member Loan Facility Agreement',
        badgeText: 'AGREEMENT',
        isConfidential: true,
        referenceNo: `GRCH-AGR-${activeLoan?.id || member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Borrower ID: ${member.id} | NIN: ${member.nin || 'Verified on File'}`,
        recipientContact: contactLine,
        subjectLine: `MEMBER CREDIT FACILITY AGREEMENT — ${principalStr} AT ${rateStr}/MONTH`,
        salutation: `THIS AGREEMENT is made on ${today} between ${saccoFullName} ("Lender") and ${member.name} ("Borrower"):`,
        bodyParagraphs: [
          `1. FACILITY & INTEREST: The Lender agrees to advance to the Borrower (an active registered SACCO member) the principal sum of ${principalStr}, bearing member interest at ${rateStr} per month over a repayment period of ${monthsStr}, maturing on or before ${dueStr}.`,
          `2. SECURITY & GUARANTOR COVENANT: This facility is secured by the Borrower's paid-up Share Capital (UGX ${member.sharesTotal.toLocaleString()}) together with the irrevocable guarantee of ${guarantorStr} under Article 11 of the Constitution.`,
          `3. DEFAULT & RECOVERY: Failure to remit any scheduled installment by its due date attracts statutory late penalties and empowers the Treasurer to recover overdue sums from Borrower savings and pledged guarantor shares after formal 14-day notice.`,
        ],
        bulletPoints: [
          `Principal Facility Sum: ${principalStr} (Processing Fee UGX 20,000 settled)`,
          `Interest Rate & Repayment Term: ${rateStr} per month for ${monthsStr} (Due: ${dueStr})`,
          `Named Member Guarantor: ${guarantorStr}`,
          `Governing Law: ${saccoDisplayTitle} Constitution & Uganda Tier 4 Microfinance Act`,
        ],
        closingNote:
          'Executed by the Borrower and authorized Executive Committee officers upon disbursement authorization.',
        signatoryName: chair?.name || issuerName,
        signatoryTitle: chair ? 'Chairperson (For Lender SACCO)' : issuerTitle,
        countersignatoryName: member.name,
        countersignatoryTitle: 'Borrower Signature & Acceptance',
      };

    case 'annual_retainer_notice':
      return {
        docType,
        documentTitle: 'Annual Membership Retainer Fee Notice',
        badgeText: 'RETAINER FY',
        isConfidential: false,
        referenceNo: `GRCH-RET-${member.id}-${currentYear}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Tier: ${member.tier} (${admNo})`,
        recipientContact: contactLine,
        subjectLine: `FY ${currentYear} ANNUAL SACCO RETAINER FEE ASSESSMENT — UGX 50,000`,
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `Pursuant to the ratified ${saccoFullName} Constitution, all existing registered SACCO members are required to remit an Annual Retainer Fee of UGX 50,000 at the start of every new SACCO financial year to sustain administrative operations, member registry compliance, and portal governance services.`,
          `Kindly remit UGX 50,000 for Financial Year ${currentYear} via MTN Mobile Money, Airtel Money, or approved bank transfer and record your receipt under Contributions -> Record Payment / Contribution (selecting "Annual Retainer Fee") for Treasurer verification.`,
        ],
        bulletPoints: [
          `Financial Year Assessed: FY ${currentYear}`,
          `Statutory Annual Retainer Amount: UGX 50,000 (Existing Members)`,
          `Recorded Retainer Status: ${member.retainerPaidYear && Number(member.retainerPaidYear) >= currentYear ? `Paid for FY ${member.retainerPaidYear}` : `Pending Settlement for FY ${currentYear}`}`,
          `Payment Channels: SACCO Mobile Money / Bank Transfer -> Portal Payment Log`,
        ],
        closingNote:
          'Prompt settlement keeps your active voting, loan eligibility, and annual dividend standing current.',
        signatoryName: treas?.name || issuerName,
        signatoryTitle: treas ? `Treasurer, ${saccoDisplayTitle}` : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary' : undefined,
      };

    case 'agm_resolution':
      return {
        docType,
        documentTitle: 'Certified Annual General Meeting (AGM) Resolution',
        badgeText: 'AGM RESOLUTION',
        isConfidential: false,
        referenceNo: `GRCH-AGM-RES-${currentYear}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: 'ALL REGISTERED SACCO MEMBERS & STATUTORY ARCHIVE',
        recipientDesignationOrId: `Certified Copy Requested / Issued via: ${member.name} (${member.id})`,
        recipientContact: contactLine,
        subjectLine: `CERTIFIED RESOLUTION OF THE ${currentYear} ANNUAL GENERAL MEETING`,
        salutation: 'EXTRACT FROM THE OFFICIAL MINUTES & POLL REGISTER OF THE GENERAL ASSEMBLY:',
        bodyParagraphs: [
          `At a duly convened Annual General Meeting (AGM) of ${saccoFullName} held on ${today} with constitutional quorum satisfied (50% + 1 of active registered members present/voting), the General Assembly deliberated and voted on the proposed governance resolution.`,
          `BE IT RESOLVED that the motion ratified by majority vote in the live AGM Polling Register is hereby adopted as an official binding resolution of the Society and recorded in the SACCO Governance Archive.`,
        ],
        bulletPoints: [
          `General Assembly Session: FY ${currentYear} Annual General Meeting`,
          `Quorum Verification: Constitutional threshold (50% + 1 active members) confirmed`,
          `Recording Officers: General Secretary & Returning Officer / Scrutineer`,
          `Effective Implementation Date: ${today}`,
        ],
        closingNote:
          `Certified true extract of the ${saccoDisplayTitle} General Assembly Resolutions Register.`,
        signatoryName: chair?.name || issuerName,
        signatoryTitle: chair ? 'Chairperson, General Assembly' : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary (Minute Custodian)' : undefined,
      };

    case 'guarantor_indemnity':
      return {
        docType,
        documentTitle: 'Guarantor Joint & Several Indemnity Undertaking',
        badgeText: 'INDEMNITY',
        isConfidential: true,
        referenceNo: `GRCH-IND-${activeLoan?.id || member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Guarantor ID: ${member.id} | Shares Held: UGX ${member.sharesTotal.toLocaleString()}`,
        recipientContact: contactLine,
        subjectLine: `DEED OF MEMBER GUARANTOR INDEMNITY — ${activeLoan ? `${activeLoan.borrowerName.toUpperCase()} (${principalStr})` : 'SACCO CREDIT FACILITY'}`,
        salutation: `I, ${member.name} (Member ID: ${member.id}, Admission No: ${admNo}), hereby affirm and execute this Guarantor Indemnity:`,
        bodyParagraphs: [
          `In consideration of ${saccoFullName} advancing ${activeLoan ? `a credit facility of ${principalStr} to ${activeLoan.borrowerName} (Loan Ref: ${activeLoan.id})` : `a member credit facility of ${principalStr}`} under Article 10 and Article 11 of the Constitution, I unconditionally guarantee due and punctual repayment of principal, agreed monthly interest (${rateStr}), and lawful default charges.`,
          `I understand that my paid-up Share Capital of UGX ${member.sharesTotal.toLocaleString()} stands pledged up to the guaranteed exposure and cannot be withdrawn until the facility is fully repaid or replaced by another vetted guarantor approved by the Treasurer.`,
        ],
        bulletPoints: [
          `Guaranteed Loan Reference: ${activeLoan ? `${activeLoan.id} — ${activeLoan.borrowerName}` : 'Pending Facility Assignment'}`,
          `Guaranteed Principal Exposure: ${principalStr} (${monthsStr})`,
          `Pledged Guarantor Share Capital: UGX ${member.sharesTotal.toLocaleString()}`,
          `Constitutional Authority: Article 11 (Guarantor Joint & Several Recovery)`,
        ],
        closingNote:
          'Signed willingly after full verification of borrower capacity and repayment schedule.',
        signatoryName: member.name,
        signatoryTitle: `Active Member Guarantor (${member.id})`,
        countersignatoryName: treas?.name || viceChair?.name,
        countersignatoryTitle: treas ? 'Treasurer Verification' : 'Vice Chairperson Verification',
      };

    case 'membership_induction':
      return {
        docType,
        documentTitle: 'Membership Induction & Governance Orientation Certificate',
        badgeText: 'INDUCTION',
        isConfidential: false,
        referenceNo: `GRCH-INDCT-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Admission No: ${admNo}`,
        recipientContact: contactLine,
        subjectLine: 'CERTIFICATE OF COMPLETION — NEW MEMBER CONSTITUTIONAL INDUCTION',
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `This certifies that ${member.name} has successfully completed the mandatory ${saccoFullName} New Member Induction & Governance Orientation following formal Board admission and entry into the Official Members' Register.`,
          `Orientation covered constitutional rights and duties, Friday weekly savings and Insurance Fund discipline, the annual UGX 50,000 retainer fee policy, credit eligibility rules (2.5% monthly member rate), welfare fund procedures, and General Assembly voting.`,
        ],
        bulletPoints: [
          `Member Registered Details: ${member.name} (${member.id} / ${admNo})`,
          `Committed Share Tier: ${member.tier} (UGX ${tierInfo.amount.toLocaleString()} / week)`,
          `Induction Facilitators: Coordinator/Publicity Officer & General Secretary`,
          `Standing Upon Certification: Cleared for full member portal & assembly participation`,
        ],
        closingNote:
          `Presented in fellowship of our founding motto: ${saccoMotto}.`,
        signatoryName: coord?.name || issuerName,
        signatoryTitle: coord ? 'Coordinator/Publicity Officer, Membership & Induction' : issuerTitle,
        countersignatoryName: sec?.name,
        countersignatoryTitle: sec ? 'General Secretary' : undefined,
      };

    case 'dividend_share_certificate':
      return {
        docType,
        documentTitle: 'Official Share Capital & Annual Dividend Certificate',
        badgeText: 'SHARE CERTIFICATE',
        isConfidential: false,
        referenceNo: `GRCH-SHR-${member.id}-${currentYear}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Shareholder ID: ${member.id} | Admission No: ${admNo}`,
        recipientContact: contactLine,
        subjectLine: `SHARE CAPITAL HOLDINGS & FY ${currentYear} DIVIDEND STATEMENT`,
        salutation: `Dear Shareholder ${member.name},`,
        bodyParagraphs: [
          `This official certificate verifies the equity shareholding standing of ${member.name} in ${saccoFullName} as recorded in the audited Member Shares & Treasury Ledger as of ${today}.`,
          `Annual dividends and investment surplus distributions are declared strictly by General Assembly resolution following year-end reconciliation (70% Distributable Surplus, 20% Statutory Reserve, 10% Retained Earnings) in accordance with Article 15 of the Constitution.`,
        ],
        bulletPoints: [
          `Shareholder Tier & Status: ${member.tier} Tier — ${member.status}`,
          `Total Verified Paid-Up Share Capital: UGX ${member.sharesTotal.toLocaleString()}`,
          `Cumulative Insurance Fund Ledger: UGX ${member.insuranceFundTotal.toLocaleString()}`,
          `Borrowing Power Benchmark (Up to 3x Shares): UGX ${(member.sharesTotal * 3).toLocaleString()}`,
        ],
        closingNote:
          'This certificate is non-transferable except upon formal Board approval under Article 6 of the Constitution.',
        signatoryName: treas?.name || issuerName,
        signatoryTitle: treas ? `Treasurer, ${saccoDisplayTitle}` : issuerTitle,
        countersignatoryName: chair?.name,
        countersignatoryTitle: chair ? 'Chairperson, Executive Committee' : undefined,
      };

    default:
      return {
        docType: 'custom_letter',
        documentTitle: 'Official SACCO Correspondence',
        badgeText: 'OFFICIAL LETTER',
        isConfidential: false,
        referenceNo: `GRCH-LTR-${member.id}-${dateCompact}`,
        issueDate: today,
        recipientMemberId: member.id,
        recipientName: member.name,
        recipientDesignationOrId: `Member ID: ${member.id} | Tier: ${member.tier}`,
        recipientContact: contactLine,
        subjectLine: `OFFICIAL COMMUNICATION FROM ${saccoFullName}`,
        salutation: `Dear ${member.name},`,
        bodyParagraphs: [
          `This serves as an official communication from the Executive Committee of ${saccoFullName}.`,
          'Please replace this placeholder text with your specific directives, resolutions, or formal announcement details.',
        ],
        bulletPoints: [
          `Member Reference: ${member.id}`,
          `Share Tier: ${member.tier}`,
        ],
        closingNote:
          'Should you require any clarification, please contact the Secretary or Treasurer through the official SACCO Mailbox.',
        signatoryName: issuerName,
        signatoryTitle: issuerTitle,
      };
  }
}

export const StandardDocumentsPanel: React.FC<StandardDocumentsPanelProps> = ({
  members,
  loans = [],
  currentMember,
  isCommittee,
  contactInfo = SACCO_CONTACT_INFO,
  onArchiveToVault,
}) => {
  const availableTemplates = useMemo(
    () => (isCommittee ? TEMPLATES : TEMPLATES.filter((t) => !t.committeeOnly)),
    [isCommittee]
  );

  const selectableMembers = useMemo(() => {
    const visible = members.filter((m) => !m.isConfidentialMasked);
    if (isCommittee) return visible;
    return visible.filter((m) => m.id === currentMember.id);
  }, [members, isCommittee, currentMember.id]);

  const initialMember =
    selectableMembers[0] || currentMember;

  const brand = useMemo(() => resolveSaccoBrand(contactInfo), [contactInfo]);
  const [selectedDocType, setSelectedDocType] = useState<StandardSaccoDocType>(
    availableTemplates[0]?.type || 'member_clearance'
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>(initialMember.id);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [draft, setDraft] = useState<StandardSaccoDocumentDraft>(() =>
    buildDraftFromTemplate(
      availableTemplates[0]?.type || 'member_clearance',
      initialMember,
      loans.find((l) => l.borrowerId === initialMember.id),
      currentMember,
      members,
      contactInfo
    )
  );
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const memberLoans = useMemo(
    () => loans.filter((l) => l.borrowerId === selectedMemberId || l.guarantorId === selectedMemberId),
    [loans, selectedMemberId]
  );

  const applyTemplateAndAutofill = (
    docType: StandardSaccoDocType,
    memberId: string,
    loanId: string
  ) => {
    const targetMember =
      members.find((m) => m.id === memberId) || currentMember;
    const matchingLoans = loans.filter(
      (l) => l.borrowerId === targetMember.id || l.guarantorId === targetMember.id
    );
    const chosenLoan =
      matchingLoans.find((l) => l.id === loanId) || matchingLoans[0];
    setDraft(
      buildDraftFromTemplate(docType, targetMember, chosenLoan, currentMember, members, contactInfo)
    );
  };

  const handleSelectTemplate = (docType: StandardSaccoDocType) => {
    setSelectedDocType(docType);
    applyTemplateAndAutofill(docType, selectedMemberId, selectedLoanId);
  };

  const handleSelectMember = (memberId: string) => {
    setSelectedMemberId(memberId);
    const firstLoan = loans.find((l) => l.borrowerId === memberId)?.id || '';
    setSelectedLoanId(firstLoan);
    applyTemplateAndAutofill(selectedDocType, memberId, firstLoan);
  };

  const handleSelectLoan = (loanId: string) => {
    setSelectedLoanId(loanId);
    applyTemplateAndAutofill(selectedDocType, selectedMemberId, loanId);
  };

  const handleOpenPreview = () => {
    const url = getStandardSaccoLetterBlobUrl(draft, contactInfo);
    setPdfPreviewUrl(url);
  };

  const handleClosePreview = () => {
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    setPdfPreviewUrl(null);
  };

  const handleDownloadPdf = () => {
    downloadStandardSaccoLetterPdf(draft, contactInfo);
    setStatusBanner(`Downloaded "${draft.documentTitle}" PDF with standardized SACCO letterhead.`);
    setTimeout(() => setStatusBanner(null), 4000);
  };

  const handleArchiveCopy = async () => {
    if (!onArchiveToVault) return;
    setIsArchiving(true);
    try {
      const targetId =
        draft.recipientMemberId && members.some((m) => m.id === draft.recipientMemberId)
          ? draft.recipientMemberId
          : currentMember.id === 'SYSADMIN'
            ? selectableMembers[0]?.id || currentMember.id
            : currentMember.id;
      const attachment = buildStandardSaccoLetterAttachment(draft, contactInfo);
      const ok = await onArchiveToVault({
        memberId: targetId,
        title: `${draft.documentTitle} (${draft.referenceNo})`,
        category: 'Official Letter',
        file: attachment,
        notes: `Issued to ${draft.recipientName} on ${draft.issueDate} | Subject: ${draft.subjectLine}`,
      });
      if (ok) {
        setStatusBanner('Official PDF letter generated and archived to the Member Document Vault.');
        setTimeout(() => setStatusBanner(null), 4500);
      }
    } finally {
      setIsArchiving(false);
    }
  };

  const getTemplateIcon = (type: StandardSaccoDocType) => {
    switch (type) {
      case 'membership_appointment':
        return UserCheck;
      case 'loan_approval':
        return BadgeCheck;
      case 'loan_appraisal_checklist':
        return ClipboardCheck;
      case 'loan_agreement':
        return FileSignature;
      case 'annual_retainer_notice':
        return Receipt;
      case 'agm_resolution':
        return Vote;
      case 'guarantor_indemnity':
        return Scale;
      case 'membership_induction':
        return GraduationCap;
      case 'dividend_share_certificate':
        return TrendingUp;
      case 'membership_suspension':
        return ShieldAlert;
      case 'membership_termination':
        return Ban;
      case 'committee_appointment':
        return Award;
      default:
        return FileText;
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Info Banner */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <Sparkles className="w-5 h-5 text-amber-400 flex-shrink-0" />
          <span>
            <strong className="text-white">Standard SACCO Correspondence &amp; Letters Studio:</strong>{' '}
            Select any official SACCO template, auto-fill from member &amp; loan records, edit text live, and export standardized PDFs with official {brand.displayTitle} headers, seal, and footers.
          </span>
        </div>
        {!isCommittee && (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-800 text-amber-300 border border-slate-700 text-[11px] font-semibold whitespace-nowrap">
            <Lock className="w-3 h-3" />
            <span>Disciplinary &amp; Approval Letters Restricted to Committee</span>
          </span>
        )}
      </div>

      {statusBanner && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold px-4 py-3 rounded-xl flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Template Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {availableTemplates.map((tpl) => {
          const Icon = getTemplateIcon(tpl.type);
          const isSelected = selectedDocType === tpl.type;
          return (
            <button
              key={tpl.type}
              type="button"
              onClick={() => handleSelectTemplate(tpl.type)}
              className={`text-left p-3.5 rounded-2xl border transition flex items-start space-x-3 ${
                isSelected
                  ? 'bg-amber-500/15 border-amber-500 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-amber-500/40'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950'
                    : tpl.defaultConfidential
                      ? 'bg-rose-500/10 text-rose-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-amber-500'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {tpl.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                  {tpl.shortDesc}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Editor + Live Letterhead Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Editable Document Form */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
              1. Autofill &amp; Customize Letter Content
            </h3>
            <button
              type="button"
              onClick={() => applyTemplateAndAutofill(selectedDocType, selectedMemberId, selectedLoanId)}
              className="text-xs font-bold text-amber-500 hover:text-amber-400 flex items-center space-x-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Template</span>
            </button>
          </div>

          {/* Autofill Pickers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Auto-Fill From Member
              </label>
              <select
                value={selectedMemberId}
                onChange={(e) => handleSelectMember(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
              >
                {selectableMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id} - {m.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Linked Loan Facility (Optional)
              </label>
              <select
                value={selectedLoanId}
                onChange={(e) => handleSelectLoan(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
              >
                <option value="">
                  {memberLoans.length > 0 ? 'Auto-pick latest loan' : 'No member loan linked'}
                </option>
                {memberLoans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.id} - UGX {l.amountRequested.toLocaleString()} ({l.workflowStage.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Document Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Document Header Title *
              </label>
              <input
                type="text"
                value={draft.documentTitle}
                onChange={(e) => setDraft({ ...draft, documentTitle: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Header Badge
              </label>
              <input
                type="text"
                value={draft.badgeText}
                onChange={(e) => setDraft({ ...draft, badgeText: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl uppercase font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reference No.
              </label>
              <input
                type="text"
                value={draft.referenceNo}
                onChange={(e) => setDraft({ ...draft, referenceNo: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Issue Date
              </label>
              <input
                type="date"
                value={draft.issueDate}
                onChange={(e) => setDraft({ ...draft, issueDate: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center space-x-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.isConfidential}
                  onChange={(e) => setDraft({ ...draft, isConfidential: e.target.checked })}
                  className="rounded border-slate-400 text-rose-600 focus:ring-rose-500"
                />
                <span>Mark Restricted / Confidential</span>
              </label>
            </div>
          </div>

          {/* Addressee Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Recipient Full Name
              </label>
              <input
                type="text"
                value={draft.recipientName}
                onChange={(e) => setDraft({ ...draft, recipientName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Member ID / Designation
              </label>
              <input
                type="text"
                value={draft.recipientDesignationOrId}
                onChange={(e) => setDraft({ ...draft, recipientDesignationOrId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Recipient Contact
              </label>
              <input
                type="text"
                value={draft.recipientContact}
                onChange={(e) => setDraft({ ...draft, recipientContact: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>

          {/* Salutation & Subject */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Salutation
              </label>
              <input
                type="text"
                value={draft.salutation}
                onChange={(e) => setDraft({ ...draft, salutation: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                RE: Subject Line
              </label>
              <input
                type="text"
                value={draft.subjectLine}
                onChange={(e) => setDraft({ ...draft, subjectLine: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
              />
            </div>
          </div>

          {/* Body Paragraphs */}
          <div className="text-xs">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Letter Body Paragraphs (Separate paragraphs with a blank line)
            </label>
            <textarea
              rows={7}
              value={draft.bodyParagraphs.join('\n\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  bodyParagraphs: e.target.value.split(/\n\s*\n/),
                })
              }
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl leading-relaxed"
            />
          </div>

          {/* Key Directives / Bullet Points */}
          <div className="text-xs">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Key Terms / Schedule Bullets (One item per line)
            </label>
            <textarea
              rows={4}
              value={draft.bulletPoints.join('\n')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  bulletPoints: e.target.value.split('\n'),
                })
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-[11px]"
            />
          </div>

          {/* Closing & Signatories */}
          <div className="text-xs">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Closing Remark
            </label>
            <input
              type="text"
              value={draft.closingNote}
              onChange={(e) => setDraft({ ...draft, closingNote: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Primary Signatory Name
              </label>
              <input
                type="text"
                value={draft.signatoryName}
                onChange={(e) => setDraft({ ...draft, signatoryName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Primary Signatory Office Title
              </label>
              <input
                type="text"
                value={draft.signatoryTitle}
                onChange={(e) => setDraft({ ...draft, signatoryTitle: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Countersignatory Name (Optional)
              </label>
              <input
                type="text"
                value={draft.countersignatoryName || ''}
                onChange={(e) => setDraft({ ...draft, countersignatoryName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Countersignatory Office Title
              </label>
              <input
                type="text"
                value={draft.countersignatoryTitle || ''}
                onChange={(e) => setDraft({ ...draft, countersignatoryTitle: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleOpenPreview}
              className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Official PDF</span>
            </button>
            {onArchiveToVault && (
              <button
                type="button"
                disabled={isArchiving}
                onClick={handleArchiveCopy}
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5 transition disabled:opacity-60"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{isArchiving ? 'Saving...' : 'Save Copy to Document Vault'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Live Formatted Letterhead Sheet */}
        <div className="xl:col-span-6 bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
          {/* Standardized Dark Navy + Gold SACCO Letterhead Banner */}
          <div className="bg-slate-900 text-white p-5 border-b-4 border-amber-500 flex items-start justify-between gap-4">
            <div className="flex items-start space-x-3.5">
              <div className="w-12 h-12 rounded-xl bg-slate-900 border-2 border-amber-500 flex items-center justify-center flex-shrink-0">
                <span className="bg-amber-500 text-slate-950 font-black text-sm px-2 py-1 rounded-md">
                  GR
                </span>
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-black tracking-wide uppercase">
                  {contactInfo.name.toUpperCase()} SACCO
                </h4>
                <p className="text-[11px] font-bold italic text-amber-400">
                  Motto: &ldquo;{contactInfo.motto}&rdquo; | Tier 4 Cooperative Society
                </p>
                <p className="text-[10px] text-slate-300 mt-1">
                  {contactInfo.location} | Tel: {contactInfo.phone}
                </p>
                <p className="text-[10px] text-slate-400">
                  {contactInfo.email} | {contactInfo.website}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded text-[10px] font-extrabold tracking-wider border ${
                draft.isConfidential
                  ? 'bg-rose-700 text-rose-100 border-rose-400'
                  : 'bg-slate-800 text-amber-300 border-amber-500/60'
              }`}
            >
              {draft.isConfidential ? 'RESTRICTED' : (draft.badgeText || 'OFFICIAL').toUpperCase()}
            </span>
          </div>

          {/* Subtitle Strip */}
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase text-slate-900">
              {draft.documentTitle}
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              Ref: {draft.referenceNo} | {draft.issueDate}
            </span>
          </div>

          {/* Live Letter Body */}
          <div className="relative overflow-hidden p-6 space-y-4 text-xs leading-relaxed text-slate-800">
            {(['membership_welcome', 'dividend_share_certificate', 'loan_approval'] as StandardSaccoDocType[]).includes(
              draft.docType
            ) && (
              <CertificateWatermarkOverlay
                config={{
                  sealStyle: draft.docType === 'loan_approval' ? 'emerald_notary' : 'gold_seal',
                  stampOverlayText:
                    draft.docType === 'loan_approval'
                      ? 'BOARD APPROVED LOAN'
                      : draft.docType === 'dividend_share_certificate'
                        ? 'SHARE CAPITAL VERIFIED'
                        : 'ADMITTED & REGISTERED',
                  watermarkOpacity: 0.07,
                }}
                serialSeed={draft.referenceNo || 'GRCH-DOC'}
                secondaryCode={draft.referenceNo}
              />
            )}
            <div className="relative z-10 space-y-4">
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">To / Addressee</p>
                <p className="font-extrabold text-sm text-slate-900">{draft.recipientName || '-'}</p>
                <p className="text-[11px] text-slate-600">{draft.recipientDesignationOrId}</p>
                {draft.recipientContact && (
                  <p className="text-[11px] text-slate-500">{draft.recipientContact}</p>
                )}
              </div>
              <div className="sm:text-right">
                <p className="text-[10px] font-bold uppercase text-slate-400">Classification</p>
                <p
                  className={`font-bold text-[11px] ${
                    draft.isConfidential ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {draft.isConfidential ? 'PRIVATE & CONFIDENTIAL' : 'OFFICIAL NOTICE'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">Issued: {draft.issueDate}</p>
              </div>
            </div>

            <p className="font-medium text-slate-900">{draft.salutation}</p>

            <h5 className="font-extrabold text-sm uppercase text-slate-900 pb-1.5 border-b-2 border-amber-500">
              RE: {draft.subjectLine}
            </h5>

            <div className="space-y-3 text-slate-700">
              {draft.bodyParagraphs
                .map((p) => p.trim())
                .filter(Boolean)
                .map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
            </div>

            {draft.bulletPoints.map((b) => b.trim()).filter(Boolean).length > 0 && (
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-900">
                  Key Terms, Schedules &amp; Constitutional Directives
                </p>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-700">
                  {draft.bulletPoints
                    .map((b) => b.trim())
                    .filter(Boolean)
                    .map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                </ul>
              </div>
            )}

            {draft.closingNote.trim() && (
              <p className="text-slate-700">{draft.closingNote}</p>
            )}

            <div className="pt-4 border-t border-slate-200 space-y-3">
              {(['membership_welcome', 'dividend_share_certificate', 'loan_approval'] as StandardSaccoDocType[]).includes(
                draft.docType
              ) ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
                  <CommitteeSignatureBadge
                    signatory={resolveCommitteeSignatory('Chairperson', members)}
                    attestationDate={draft.issueDate}
                    compact
                  />
                  <CommitteeSignatureBadge
                    signatory={resolveCommitteeSignatory(
                      draft.docType === 'loan_approval' ? 'Treasurer' : 'Secretary',
                      members
                    )}
                    attestationDate={draft.issueDate}
                    compact
                  />
                  <OfficialDigitalSeal
                    config={{
                      sealStyle: draft.docType === 'loan_approval' ? 'emerald_notary' : 'gold_seal',
                      stampOverlayText:
                        draft.docType === 'loan_approval'
                          ? 'BOARD APPROVED LOAN'
                          : draft.docType === 'dividend_share_certificate'
                            ? 'SHARE CAPITAL VERIFIED'
                            : 'ADMITTED & REGISTERED',
                    }}
                    serialSeed={draft.referenceNo || 'GRCH-DOC'}
                    issuedDate={draft.issueDate}
                    verified
                    compact
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-wrap gap-8">
                    <div>
                      <div className="w-36 border-b border-slate-400 mb-1.5 pt-4" />
                      <p className="font-bold text-slate-900">{draft.signatoryName || 'Authorized Signatory'}</p>
                      <p className="text-[10px] text-slate-500">{draft.signatoryTitle}</p>
                    </div>
                    {draft.countersignatoryName && (
                      <div>
                        <div className="w-36 border-b border-slate-400 mb-1.5 pt-4" />
                        <p className="font-bold text-slate-900">{draft.countersignatoryName}</p>
                        <p className="text-[10px] text-slate-500">
                          {draft.countersignatoryTitle || 'Countersignatory'}
                        </p>
                      </div>
                    )}
                  </div>

                  <OfficialDigitalSeal
                    config={{
                      sealStyle: 'navy_executive',
                      stampOverlayText: draft.isConfidential ? 'RESTRICTED OFFICIAL' : 'VERIFIED NOTICE',
                    }}
                    serialSeed={draft.referenceNo || 'GRCH-LTR'}
                    issuedDate={draft.issueDate}
                    verified
                    compact
                    showCardFrame={false}
                  />
                </div>
              )}
            </div>
            </div>
          </div>
        </div>
      </div>

      {/* Standard Document PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {draft.documentTitle} (Official PDF Preview)
                </h3>
                <p className="text-xs text-slate-500">
                  Ref: {draft.referenceNo} • Standardized {brand.displayTitle} Letterhead
                </p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-1.5 rounded-xl text-xs flex items-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title={draft.documentTitle}
              className="w-full h-[70vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
