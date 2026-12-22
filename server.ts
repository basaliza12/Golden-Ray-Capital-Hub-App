import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
} from '@simplewebauthn/server';

import type {
  Member,
  Contribution,
  Loan,
  WelfareClaim,
  WelfareExpenditure,
  Meeting,
  CalendarCustomEvent,
  ConstitutionArticle,
  ConstitutionSignature,
  SaccoContactInfo,
  MembershipApplication,
  MonthlySavingsMandate,
  Investment,
  InternalMessage,
  AuthUser,
  PortalRole,
  ShareTier,
  SACCONotification,
  MemberDocument,
  MeetingEmailDispatchLog,
  SmsDispatchLog,
  LoanPenaltyPolicy,
  LoanPenaltyRecord,
  LoanRepaymentRecord,
  GovernanceAuditLogEntry,
  GovernanceAuditActionType,
  MemberPresenceStatus,
  MonthlyContributionTrendPoint,
  MonthlyLoanTrendPoint,
  BirthdayCelebrant,
  BirthdayEmailLog,
  DirectoryMemberEntry,
  SaccoStatementSummary,
  InvestmentReturnEntry,
  EqualProfitDistribution,
  CustomLoyaltyAward,
  MemberLoyaltyProfile,
  MemberRightsRecord,
  YearEndReconciliationReport,
  NoticeBoardPost,
  NoticeBoardReply,
  AdminViewContext,
  AccountModeContext,
  PortalAccountMode,
  AttachmentFile,
  ApplicationStatusSummary,
  DocumentCategory,
  MemberRole,
  ComplianceDocumentType,
  ComplianceSigningContext,
  MemberComplianceSignature,
  ConstitutionRatificationCycle,
  ConstitutionRatificationTrigger,
} from './src/types.ts';
import {
  COMMITTEE_ROLES,
  CONSTITUTION_RATIFICATION_ORDER,
  getNextFoundingCommitteeRole,
  REGISTRATION_FEE,
  MANDATORY_INSURANCE_FEE,
  getShareTierAmount,
} from './src/types.ts';
import {
  CODE_OF_CONDUCT_DOCUMENT,
  CONFLICT_OF_INTEREST_DOCUMENT,
  COMPLIANCE_DOCUMENTS_BY_TYPE,
  buildComplianceDocuments,
} from './src/data/complianceDocs.ts';
import {
  resolveSaccoBrand,
  setActiveSaccoContactInfo,
} from './src/utils/saccoLetterhead.ts';

import {
  INITIAL_MEMBERS,
  INITIAL_CONTRIBUTIONS,
  INITIAL_LOANS,
  INITIAL_MEMBERSHIP_APPS,
  INITIAL_WELFARE_CLAIMS,
  INITIAL_WELFARE_EXPENDITURES,
  INITIAL_MEETINGS,
  INITIAL_SAVINGS_MANDATES,
  INITIAL_INVESTMENTS,
  INITIAL_MESSAGES,
  CONSTITUTION_ARTICLES,
  SACCO_CONTACT_INFO,
} from './src/data/mockData.ts';

import {
  resolveEffectiveMemberRights,
  BASE_MEMBER_RIGHTS,
  FULL_RIGHTS_TRUE,
  isDocumentVaultAuthorizedRole,
  isComplianceValidatorRole,
} from './src/utils/memberRights.ts';

import { computeSaccoStatementSummary } from './src/utils/financialYear.ts';
import { buildYearEndReconciliationReport } from './src/utils/yearEndReconciliation.ts';
import { evaluateMandateProgress } from './src/utils/savingsMandates.ts';
import { getLoanTotals } from './src/utils/loanSchedule.ts';
import {
  buildLoanPipelineSteps,
  buildMembershipPipelineSteps,
  buildWelfarePipelineSteps,
} from './src/utils/approvalRouting.ts';
import {
  evaluateMemberLoginStatus,
  formatStatusDateHuman,
  formatStatusDateTimeHuman,
  toLocalDateInputValue,
  toLocalDateTimeInputValue,
} from './src/utils/memberStatus.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// -------------------------------------------------------------
// Constants & In-Memory Stores
// -------------------------------------------------------------
const SYSTEM_ADMIN_ID = 'SYSADMIN';

let adminPassword = 'GoldenRay@2026';
const adminPasswordConfigured = true;

const memberPasswords = new Map<string, string>();
const mustChangePasswordIds = new Set<string>();
const tempPasswordPlainMap = new Map<string, string>();
const passwordResetRequests = new Map<
  string,
  { memberId: string; memberName: string; requestedAt: string; note?: string }
>();
const activationCodes = new Map<string, { code: string; expiresAt: number }>();
const activeSessions = new Map<string, { user: AuthUser; createdAt: number }>();

function generateTemporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(8);
  let out = 'GR-';
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

// Seed default passwords for initial members
INITIAL_MEMBERS.forEach((m) => {
  memberPasswords.set(m.id, 'GoldenRay@2026');
});

let members: Member[] = JSON.parse(JSON.stringify(INITIAL_MEMBERS));
let contributions: Contribution[] = JSON.parse(JSON.stringify(INITIAL_CONTRIBUTIONS));
let loans: Loan[] = JSON.parse(JSON.stringify(INITIAL_LOANS));
let welfareClaims: WelfareClaim[] = JSON.parse(JSON.stringify(INITIAL_WELFARE_CLAIMS));
let welfareExpenditures: WelfareExpenditure[] = JSON.parse(JSON.stringify(INITIAL_WELFARE_EXPENDITURES));
let membershipApps: MembershipApplication[] = JSON.parse(JSON.stringify(INITIAL_MEMBERSHIP_APPS));
let meetings: Meeting[] = JSON.parse(JSON.stringify(INITIAL_MEETINGS));
let calendarEvents: CalendarCustomEvent[] = [];
let dismissedCalendarEventIds: string[] = [];
let savingsMandates: MonthlySavingsMandate[] = JSON.parse(JSON.stringify(INITIAL_SAVINGS_MANDATES));
let investments: Investment[] = JSON.parse(JSON.stringify(INITIAL_INVESTMENTS));
let investmentReturns: InvestmentReturnEntry[] = [];
let equalProfitDistributions: EqualProfitDistribution[] = [];
let messages: InternalMessage[] = JSON.parse(JSON.stringify(INITIAL_MESSAGES));

let notifications: SACCONotification[] = [];

let memberDocuments: MemberDocument[] = [];
const meetingEmailLogs: MeetingEmailDispatchLog[] = [];
let smsLogs: SmsDispatchLog[] = [];

let loanPenaltyPolicy: LoanPenaltyPolicy = {
  enabled: true,
  mode: 'Flat',
  percentageRate: 0,
  flatFeeAmount: 50000,
  gracePeriodDays: 5,
  lastScanAt: new Date().toISOString().split('T')[0],
};

const loanPenaltyLogs: LoanPenaltyRecord[] = [];
let governanceAuditLogs: GovernanceAuditLogEntry[] = [];

let customLoyaltyAwards: CustomLoyaltyAward[] = [];
const loyaltyProfiles: MemberLoyaltyProfile[] = [];
const memberRights: MemberRightsRecord[] = [];
let yearEndReconciliationReports: YearEndReconciliationReport[] = [];

let noticeBoardPosts: NoticeBoardPost[] = [];

let constitutionArticles: ConstitutionArticle[] = JSON.parse(JSON.stringify(CONSTITUTION_ARTICLES));
let constitutionContactInfo: SaccoContactInfo = { ...SACCO_CONTACT_INFO };
setActiveSaccoContactInfo(constitutionContactInfo);
let constitutionVersion = '2026.1';
let constitutionLastAmendedAt = '2026-01-01';
let constitutionSignatures: ConstitutionSignature[] = [];
let constitutionRatificationCycles: ConstitutionRatificationCycle[] = [
  {
    id: 'RATIFY-FOUNDING-2026',
    title: 'SACCO Founding Constitution Ratification',
    triggerType: 'SACCO_Start',
    charterVersion: constitutionVersion,
    initiatedAt: '2026-01-01T09:00:00.000Z',
    initiatedById: SYSTEM_ADMIN_ID,
    initiatedByName: 'System Administrator',
    status: 'Pending_Ratification',
    requiredOrder: [...CONSTITUTION_RATIFICATION_ORDER],
    signatures: [],
  },
];
let memberComplianceSignatures: MemberComplianceSignature[] = [];

const birthdayEmailLogs: BirthdayEmailLog[] = [];

// Voting & Election in-memory stores
interface CandidateSeconder {
  memberId: string;
  memberName: string;
  secondedAt: string;
}

interface Candidate {
  id: string;
  position: 'Chairperson' | 'Vice Chairperson' | 'Secretary' | 'Treasurer' | 'Coordinator';
  candidateName: string;
  candidateId: string;
  nominator: string;
  nominatorId?: string;
  seconder: string;
  seconders?: CandidateSeconder[];
  status?: 'Pending Seconding' | 'Confirmed' | 'Disqualified';
  manifesto: string;
  votesCount: number;
}

let votingConfig = {
  votingDate: new Date().toISOString().split('T')[0],
  startTime: '08:00',
  closingTime: '18:00',
};

let candidates: Candidate[] = [];

let turnoutMemberIds: string[] = [];
function getConstitutionalElectoralCommission(): Array<{
  memberId: string;
  name: string;
  role: 'Returning Officer' | 'Secretary' | 'Scrutineer' | 'Member';
  appointedAt: string;
  appointedBy: string;
  phone?: string;
  email?: string;
}> {
  const today = '2026-01-01';
  const chair = members.find((m) => m.role === 'Chairperson' && m.status === 'Active') || members.find((m) => m.role === 'Chairperson');
  const sec = members.find((m) => m.role === 'Secretary' && m.status === 'Active') || members.find((m) => m.role === 'Secretary');
  const treas = members.find((m) => m.role === 'Treasurer' && m.status === 'Active') || members.find((m) => m.role === 'Treasurer');
  const coord = members.find((m) => m.role === 'Coordinator' && m.status === 'Active') || members.find((m) => m.role === 'Coordinator');

  const commission: Array<{
    memberId: string;
    name: string;
    role: 'Returning Officer' | 'Secretary' | 'Scrutineer' | 'Member';
    appointedAt: string;
    appointedBy: string;
    phone?: string;
    email?: string;
  }> = [];

  if (chair) {
    commission.push({
      memberId: chair.id,
      name: `${chair.name} (Chairperson)`,
      role: 'Returning Officer',
      appointedAt: today,
      appointedBy: 'SACCO Constitution (Ex-Officio Returning Officer)',
      phone: chair.phone,
      email: chair.email,
    });
  }

  if (sec) {
    commission.push({
      memberId: sec.id,
      name: `${sec.name} (Secretary)`,
      role: 'Secretary',
      appointedAt: today,
      appointedBy: 'SACCO Constitution (Ex-Officio Committee Secretary)',
      phone: sec.phone,
      email: sec.email,
    });
  }

  if (treas) {
    commission.push({
      memberId: treas.id,
      name: `${treas.name} (Treasurer)`,
      role: 'Scrutineer',
      appointedAt: today,
      appointedBy: 'SACCO Constitution (Ex-Officio Independent Scrutineer)',
      phone: treas.phone,
      email: treas.email,
    });
  }

  if (coord) {
    commission.push({
      memberId: coord.id,
      name: `${coord.name} (Coordinator)`,
      role: 'Member',
      appointedAt: today,
      appointedBy: 'SACCO Constitution (Ex-Officio Electoral Committee Member)',
      phone: coord.phone,
      email: coord.email,
    });
  }

  return commission;
}

let electoralCommittee: Array<{
  memberId: string;
  name?: string;
  role: string;
  appointedAt?: string;
  appointedBy?: string;
  phone?: string;
  email?: string;
}> = getConstitutionalElectoralCommission();
const validatedUploadedBallotIds: string[] = [];
const uploadedFileHashes = new Set<string>();
const digitalVotedPositionKeys = new Set<string>();
const manualVotedMemberIds = new Set<string>();
const digitalVotesByPosition: Record<string, number> = {};
const manualVotesByPosition: Record<string, number> = {};

interface StoredPhysicalBallotUpload {
  id: string;
  ballotSerial: string;
  memberId: string;
  memberName: string;
  fileName: string;
  fileMimeType?: string;
  fileDataUrl?: string;
  fileSha256: string;
  uploadedAt: string;
  verifiedBy: string;
  uploadedById?: string;
  physicalStampAt?: string;
  intakeNote?: string;
  status: 'Pending Scrutiny' | 'Verified & Tallied' | 'Rejected / Void';
  scrutineerName?: string;
  inspectedAt?: string;
  rejectionReason?: string;
  officesTalliedCount?: number;
  receiptCode?: string;
  chainHash?: string;
  // Note: voter-to-candidate choices are NEVER persisted after tallying to protect secret ballots.
}

let physicalBallotUploads: StoredPhysicalBallotUpload[] = [];

interface AnonymizedBallotChainEntry {
  index: number;
  receiptCode: string;
  ballotRef: string;
  channel: 'Digital Secret Ballot' | 'Uploaded Physical Ballot' | 'Manual Audit Entry';
  status: 'Tallied' | 'Void / Spoiled';
  timestamp: string;
  officesCount: number;
  fileSha256?: string;
  returningOfficer?: string;
  scrutineerName?: string;
  voidReason?: string;
  prevHash: string;
  entryHash: string;
}

let ballotChainLedger: AnonymizedBallotChainEntry[] = [];
const BALLOT_CHAIN_GENESIS = '0'.repeat(64);
const BALLOT_PRIVACY_SALT = crypto.randomBytes(16).toString('hex');

const computeEntryHash = (
  entry: Omit<AnonymizedBallotChainEntry, 'entryHash'>
): string => {
  const payload = JSON.stringify({
    index: entry.index,
    receiptCode: entry.receiptCode,
    ballotRef: entry.ballotRef,
    channel: entry.channel,
    status: entry.status,
    timestamp: entry.timestamp,
    officesCount: entry.officesCount,
    fileSha256: entry.fileSha256 || '',
    returningOfficer: entry.returningOfficer || '',
    scrutineerName: entry.scrutineerName || '',
    voidReason: entry.voidReason || '',
    prevHash: entry.prevHash,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
};

const appendBallotChainEntry = (
  data: Omit<AnonymizedBallotChainEntry, 'index' | 'prevHash' | 'entryHash'>
): AnonymizedBallotChainEntry => {
  const prevHash =
    ballotChainLedger.length > 0
      ? ballotChainLedger[ballotChainLedger.length - 1].entryHash
      : BALLOT_CHAIN_GENESIS;
  const base: Omit<AnonymizedBallotChainEntry, 'entryHash'> = {
    index: ballotChainLedger.length + 1,
    prevHash,
    ...data,
  };
  const sealed: AnonymizedBallotChainEntry = {
    ...base,
    entryHash: computeEntryHash(base),
  };
  ballotChainLedger = [...ballotChainLedger, sealed];
  return sealed;
};

const verifyBallotChainIntegrity = (): { valid: boolean; brokenAtIndex: number | null } => {
  let expectedPrev = BALLOT_CHAIN_GENESIS;
  for (const entry of ballotChainLedger) {
    if (entry.prevHash !== expectedPrev) {
      return { valid: false, brokenAtIndex: entry.index };
    }
    const { entryHash, ...rest } = entry;
    if (computeEntryHash(rest) !== entryHash) {
      return { valid: false, brokenAtIndex: entry.index };
    }
    expectedPrev = entryHash;
  }
  return { valid: true, brokenAtIndex: null };
};

const makeBallotPrivacyKey = (memberId: string, position: string) =>
  crypto
    .createHash('sha256')
    .update(`${BALLOT_PRIVACY_SALT}:${memberId.toUpperCase()}:${position.toUpperCase()}`)
    .digest('hex');

const generateBallotReceiptCode = () =>
  `GRCH-BR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const isElectoralOfficer = (req: AuthenticatedRequest): boolean => {
  if (!req.user) return false;
  if (isSystemAdmin(req)) return true;
  if (COMMITTEE_ROLES.includes(req.user.role as MemberRole)) return true;
  return electoralCommittee.some((o) => o.memberId === req.user?.id);
};

const isWithinVotingWindow = (timestampIso?: string): boolean => {
  const target = timestampIso ? new Date(timestampIso) : new Date();
  if (Number.isNaN(target.getTime())) return false;
  const dateStr = target.toISOString().split('T')[0];
  if (dateStr !== votingConfig.votingDate) return false;
  const hhmm = `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
  return hhmm >= votingConfig.startTime && hhmm <= votingConfig.closingTime;
};

const buildVotingTransparencySummary = () => {
  const activeEligible = members.filter(
    (m) => m.id !== SYSTEM_ADMIN_ID && m.role !== 'System Admin' && m.status === 'Active'
  ).length;
  const chainCheck = verifyBallotChainIntegrity();
  const manualPendingScrutiny = physicalBallotUploads.filter((b) => b.status === 'Pending Scrutiny').length;
  const manualVerifiedTallied = physicalBallotUploads.filter((b) => b.status === 'Verified & Tallied').length;
  const manualVoidCount = physicalBallotUploads.filter((b) => b.status === 'Rejected / Void').length;
  const manualAuditVerified = ballotChainLedger.filter(
    (e) => e.channel === 'Manual Audit Entry' && e.status === 'Tallied'
  ).length;
  const digitalBallotsCast = ballotChainLedger.filter(
    (e) => e.channel === 'Digital Secret Ballot'
  ).length;
  const uniqueVotersCount = turnoutMemberIds.length;
  const digitalVotesTotal = Object.values(digitalVotesByPosition).reduce((s, n) => s + n, 0);
  const manualVotesTotal = Object.values(manualVotesByPosition).reduce((s, n) => s + n, 0);
  const candidateVotesTotal = candidates.reduce((s, c) => s + c.votesCount, 0);
  const reconciliationDelta = candidateVotesTotal - (digitalVotesTotal + manualVotesTotal);

  return {
    eligibleMembersCount: activeEligible,
    totalTurnoutCount: uniqueVotersCount,
    digitalBallotsCast,
    manualUploadedCount: physicalBallotUploads.length,
    manualPendingScrutiny,
    manualVerifiedTallied,
    manualVoidCount,
    manualAuditVerified,
    digitalVotesByPosition: { ...digitalVotesByPosition },
    manualVotesByPosition: { ...manualVotesByPosition },
    digitalVotesTotal,
    manualVotesTotal,
    candidateVotesTotal,
    reconciliationDelta,
    chainLength: ballotChainLedger.length,
    latestChainHash:
      ballotChainLedger.length > 0
        ? ballotChainLedger[ballotChainLedger.length - 1].entryHash
        : BALLOT_CHAIN_GENESIS,
    chainValid: chainCheck.valid,
  };
};

interface IntegrityAnomaly {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  type:
    | 'DUPLICATE_BALLOT_ID'
    | 'DUPLICATE_VOTER_HASH'
    | 'OUTSIDE_VOTING_WINDOW'
    | 'TALLY_RECONCILIATION_MISMATCH'
    | 'DUPLICATE_FILE_HASH'
    | 'HASH_CHAIN_TAMPERED';
  ballotId: string;
  timestamp: string;
  description: string;
}

interface SystemIntegrityReport {
  reportId: string;
  runAt: string;
  nextScheduledRunAt: string;
  triggerType: 'Scheduled_Daily_24h' | 'Manual_Admin_Scan';
  electionDate: string;
  votingStartTime: string;
  votingClosingTime: string;
  totalRecordsScanned: number;
  validRecordsCount: number;
  anomaliesCount: number;
  integrityStatus: 'PASS' | 'WARNING' | 'CRITICAL';
  duplicateBallotIdsCount: number;
  outOfWindowVotesCount: number;
  reconciliationDelta: number;
  chainValid: boolean;
  latestChainHash: string;
  anomalies: IntegrityAnomaly[];
  summary: string;
}

let integrityHistory: SystemIntegrityReport[] = [];

// WebAuthn biometrics storage
interface StoredPasskeyCredential {
  id: string;
  userId: string;
  deviceName: string;
  publicKey: string;
  counter: number;
  createdAt: string;
}
const webAuthnCredentials: StoredPasskeyCredential[] = [];
const webAuthnChallenges = new Map<string, { challenge: string; userId?: string; expiresAt: number }>();

// Real-Time Presence Store
const activePresence = new Map<string, { memberId: string; name: string; role: PortalRole; lastSeen: number }>();

function getPresenceList(): MemberPresenceStatus[] {
  const now = Date.now();
  const cutoff = now - 90000;
  const list: MemberPresenceStatus[] = [];
  for (const [, info] of activePresence.entries()) {
    if (info.lastSeen >= cutoff) {
      list.push({
        memberId: info.memberId,
        isOnline: true,
        lastSeenAt: new Date(info.lastSeen).toISOString(),
      });
    }
  }
  return list;
}

// -------------------------------------------------------------
// Gemini AI Initialization
// -------------------------------------------------------------
let geminiClient: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  try {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  } catch (err) {
    console.error('Failed to initialize GoogleGenAI client:', err);
  }
}

// -------------------------------------------------------------
// Helper Functions
// -------------------------------------------------------------
interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  trueUser?: AuthUser;
  viewAsMemberId?: string | null;
  accountMode?: PortalAccountMode;
  committeeAccount?: boolean;
}

function isSystemAdmin(req: AuthenticatedRequest): boolean {
  return (
    req.trueUser?.role === 'System Admin' ||
    req.trueUser?.id === SYSTEM_ADMIN_ID ||
    req.user?.role === 'System Admin' ||
    req.user?.id === SYSTEM_ADMIN_ID
  );
}

function isEffectiveSystemAdmin(req: AuthenticatedRequest): boolean {
  if (req.viewAsMemberId && req.viewAsMemberId !== SYSTEM_ADMIN_ID) {
    return false;
  }
  return req.user?.role === 'System Admin' || req.user?.id === SYSTEM_ADMIN_ID;
}

function canAccessDocumentVaultRequest(req: AuthenticatedRequest): boolean {
  if (isEffectiveSystemAdmin(req)) return true;
  if (req.accountMode === 'member') return false;
  const role = req.user?.role;
  if (!isDocumentVaultAuthorizedRole(role)) return false;
  const resolved = resolveEffectiveMemberRights(role!, req.user?.effectiveRights);
  return Boolean(resolved.accessDocumentVault);
}

function canValidateComplianceRequest(req: AuthenticatedRequest): boolean {
  if (isEffectiveSystemAdmin(req)) return true;
  if (req.accountMode === 'member') return false;
  return isComplianceValidatorRole(req.user?.role);
}

const PREVIEWABLE_ROLES: PortalRole[] = [
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
  'Coordinator',
  'Member',
];

function resolveViewAsImpersonation(viewAsHeader?: string | null): {
  user: AuthUser;
  viewAsId: string;
} | null {
  if (!viewAsHeader || viewAsHeader === SYSTEM_ADMIN_ID) return null;
  if (viewAsHeader.startsWith('ROLE:')) {
    const requestedRole = viewAsHeader.slice(5).trim() as PortalRole;
    if (!PREVIEWABLE_ROLES.includes(requestedRole)) return null;
    const previewId = `PREVIEW-${requestedRole.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
    return {
      viewAsId: viewAsHeader,
      user: {
        id: previewId,
        name: `${requestedRole} Preview`,
        email: `preview.${requestedRole.toLowerCase().replace(/[^a-z0-9]+/g, '')}@goldenray.com`,
        role: requestedRole,
        isCommittee: requestedRole !== 'Member',
        effectiveRights: resolveEffectiveMemberRights(requestedRole, null),
      },
    };
  }
  const targetMember = members.find((m) => m.id === viewAsHeader);
  if (!targetMember) return null;
  return {
    viewAsId: targetMember.id,
    user: {
      id: targetMember.id,
      name: targetMember.name,
      email: targetMember.email,
      role: targetMember.role,
      isCommittee: targetMember.role !== 'Member',
      effectiveRights: resolveEffectiveMemberRights(targetMember.role, targetMember.effectiveRights),
    },
  };
}

function isManagementCommittee(req: AuthenticatedRequest): boolean {
  if (isEffectiveSystemAdmin(req)) return true;
  const role = req.user?.role;
  return Boolean(role && (COMMITTEE_ROLES as readonly string[]).includes(role));
}

function isManagementAccountRequest(req: AuthenticatedRequest): boolean {
  if (isEffectiveSystemAdmin(req)) return false;
  const role = req.user?.role;
  const isCommitteeRole = Boolean(role && (COMMITTEE_ROLES as readonly string[]).includes(role));
  return isCommitteeRole && req.accountMode !== 'member';
}

function getSaccoBrand() {
  setActiveSaccoContactInfo(constitutionContactInfo);
  return resolveSaccoBrand(constitutionContactInfo);
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceTextTokens(text: string, pairs: Array<[string, string]>): string {
  let out = text;
  for (const [fromRaw, toRaw] of pairs) {
    const from = fromRaw.trim();
    const to = toRaw.trim();
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
    const regex = new RegExp(escapeRegExpLiteral(from), 'gi');
    out = out.replace(regex, to);
  }
  return out;
}

function extractContactUpdatesFromArticles(
  articles: ConstitutionArticle[],
  currentContact: SaccoContactInfo
): SaccoContactInfo {
  const art1 = articles.find((a) => Number(a.number) === 1);
  if (!art1) return currentContact;
  const next = { ...currentContact };
  const sub11 = art1.subsections?.find((s) => s.subtitle.includes('1.1'));
  if (sub11) {
    for (const line of sub11.text) {
      const nameMatch = line.match(/shall be known as\s+(.+?)\.?$/i);
      if (nameMatch?.[1]) {
        const extracted = nameMatch[1].replace(/\s+SACCO$/i, '').trim();
        if (extracted) next.name = extracted.toUpperCase();
      }
      const mottoMatch = line.match(/^Motto:\s*(.+?)\.?$/i);
      if (mottoMatch?.[1]) {
        next.motto = mottoMatch[1].trim();
      }
    }
  }
  const sub12 = art1.subsections?.find((s) => s.subtitle.includes('1.2'));
  if (sub12) {
    for (const line of sub12.text) {
      const locMatch = line.match(/principal registered office at\s+(.+?)(?:,\s*or at|\.|$)/i);
      if (locMatch?.[1]) {
        next.location = locMatch[1].trim();
      }
    }
  }
  return next;
}

function propagateConstitutionAmendments(
  prevContact: SaccoContactInfo,
  nextContact: SaccoContactInfo,
  sourceArticles: ConstitutionArticle[]
): { articles: ConstitutionArticle[]; contactInfo: SaccoContactInfo } {
  const mergedContact: SaccoContactInfo = {
    ...prevContact,
    ...nextContact,
    name: (nextContact.name || prevContact.name).trim(),
    location: (nextContact.location || prevContact.location).trim(),
    motto: (nextContact.motto || prevContact.motto).trim(),
    phone: (nextContact.phone || prevContact.phone).trim(),
    whatsapp: (nextContact.whatsapp || prevContact.whatsapp || prevContact.phone).trim(),
    email: (nextContact.email || prevContact.email).trim(),
    website: (nextContact.website || prevContact.website).trim(),
  };

  const prevBrand = resolveSaccoBrand(prevContact);
  const nextBrand = resolveSaccoBrand(mergedContact);

  const pairs: Array<[string, string]> = [
    [prevBrand.name, nextBrand.name],
    [`${prevBrand.shortName} SACCO`, nextBrand.name],
    [prevBrand.displayTitle, nextBrand.displayTitle],
    [prevBrand.shortName, nextBrand.shortName],
    [prevBrand.motto, nextBrand.motto],
    [prevBrand.location, nextBrand.location],
    [prevBrand.email, nextBrand.email],
    [prevBrand.website, nextBrand.website],
    [prevBrand.phone, nextBrand.phone],
  ];

  // Replace longest tokens first so full phrases match before substrings
  pairs.sort((a, b) => b[0].length - a[0].length);

  const updatedArticles = sourceArticles.map((art) => {
    let nextContent = (art.content || []).map((line) => replaceTextTokens(line, pairs));
    let nextSubs = art.subsections?.map((sub) => ({
      ...sub,
      text: sub.text.map((line) => replaceTextTokens(line, pairs)),
    }));

    // Ensure Article 1 explicitly reflects the official amended name, motto & registered location
    if (Number(art.number) === 1 && nextSubs) {
      nextSubs = nextSubs.map((sub) => {
        if (sub.subtitle.includes('1.1')) {
          return {
            ...sub,
            text: [
              `The cooperative society shall be known as ${nextBrand.name}.`,
              `Motto: ${nextBrand.motto}.`,
            ],
          };
        }
        if (sub.subtitle.includes('1.2')) {
          return {
            ...sub,
            text: [
              `The SACCO shall maintain its principal registered office at ${nextBrand.location}, or at such other location within Uganda as may be approved by members at a duly convened General Meeting.`,
            ],
          };
        }
        return sub;
      });
    }

    // Propagate optional amended constitutional fee/rate figures if explicitly updated in charter header
    if (Number(art.number) === 4 && nextSubs) {
      nextSubs = nextSubs.map((sub) => {
        if (sub.subtitle.includes('4.2')) {
          return {
            ...sub,
            text: sub.text.map((line) => {
              let l = line;
              if (typeof mergedContact.registrationFee === 'number' && mergedContact.registrationFee > 0 && /Registration Fee/i.test(l)) {
                l = `Registration Fee: Every new applicant pays a non-refundable Membership Registration Fee of UGX ${mergedContact.registrationFee.toLocaleString()}/= upon admission. Existing active members do not re-apply.`;
              }
              if (typeof mergedContact.annualRetainerFee === 'number' && mergedContact.annualRetainerFee > 0 && /Annual Retainer Fee/i.test(l)) {
                l = `Annual Retainer Fee: Every existing member shall pay a mandatory Annual Retainer Fee of UGX ${mergedContact.annualRetainerFee.toLocaleString()}/= at the start of every Financial Year (January 1st) to sustain active standing, voting eligibility, and cooperative administration.`;
              }
              return l;
            }),
          };
        }
        if (sub.subtitle.includes('4.4') && typeof mergedContact.weeklyInsuranceFee === 'number' && mergedContact.weeklyInsuranceFee > 0) {
          return {
            ...sub,
            text: sub.text.map((line) =>
              /Mandatory Weekly Insurance Fund/i.test(line)
                ? `Mandatory Weekly Insurance Fund: Every active member contributes UGX ${mergedContact.weeklyInsuranceFee!.toLocaleString()}/= weekly alongside their share contribution to sustain the mutual welfare and insurance pool.`
                : line
            ),
          };
        }
        return sub;
      });
    }

    if (Number(art.number) === 7 && nextSubs && typeof mergedContact.meetingAbsenceFine === 'number' && mergedContact.meetingAbsenceFine >= 0) {
      nextSubs = nextSubs.map((sub) =>
        sub.subtitle.includes('7.4')
          ? {
              ...sub,
              text: sub.text.map((line) =>
                /absence.*fine of UGX/i.test(line)
                  ? `Members shall be reminded at least twenty-four (24) hours before scheduled meetings. Unexcused absence from a scheduled weekly meeting without prior apology attracts a fine of UGX ${mergedContact.meetingAbsenceFine!.toLocaleString()}/=.`
                  : line
              ),
            }
          : sub
      );
    }

    if (Number(art.number) === 9 && nextSubs) {
      nextSubs = nextSubs.map((sub) =>
        sub.subtitle.includes('9.1')
          ? {
              ...sub,
              text: sub.text.map((line) => {
                let l = line;
                if (typeof mergedContact.loanProcessingFee === 'number' && mergedContact.loanProcessingFee > 0) {
                  l = l.replace(/UGX\s+[\d,]+\/=\s+Loan Processing Fee/i, `UGX ${mergedContact.loanProcessingFee.toLocaleString()}/= Loan Processing Fee`);
                }
                if (typeof mergedContact.loanInterestRatePct === 'number' && mergedContact.loanInterestRatePct > 0) {
                  l = l.replace(/interest at\s+[\d.]+%\s+per month/i, `interest at ${mergedContact.loanInterestRatePct}% per month`);
                }
                return l;
              }),
            }
          : sub
      );
    }

    if (Number(art.number) === 11) {
      nextContent = nextContent.map((line) => {
        let l = line;
        if (typeof mergedContact.registrationFee === 'number' && mergedContact.registrationFee > 0) {
          l = l.replace(/Membership Registration Fees \(UGX\s+[\d,]+\/=\)/i, `Membership Registration Fees (UGX ${mergedContact.registrationFee.toLocaleString()}/=)`);
        }
        if (typeof mergedContact.annualRetainerFee === 'number' && mergedContact.annualRetainerFee > 0) {
          l = l.replace(/Annual Retainer Fees \(UGX\s+[\d,]+\/=\)/i, `Annual Retainer Fees (UGX ${mergedContact.annualRetainerFee.toLocaleString()}/=)`);
        }
        if (typeof mergedContact.loanProcessingFee === 'number' && mergedContact.loanProcessingFee > 0) {
          l = l.replace(/Loan Processing Fees \(UGX\s+[\d,]+\/=\)/i, `Loan Processing Fees (UGX ${mergedContact.loanProcessingFee.toLocaleString()}/=)`);
        }
        if (typeof mergedContact.weeklyInsuranceFee === 'number' && mergedContact.weeklyInsuranceFee > 0) {
          l = l.replace(/Weekly Insurance Fund Contributions \(UGX\s+[\d,]+\/=\)/i, `Weekly Insurance Fund Contributions (UGX ${mergedContact.weeklyInsuranceFee.toLocaleString()}/=)`);
        }
        if (typeof mergedContact.loanInterestRatePct === 'number' && mergedContact.loanInterestRatePct > 0) {
          l = l.replace(/Interest on Member Loans \([\d.]+%\s+per month\)/i, `Interest on Member Loans (${mergedContact.loanInterestRatePct}% per month)`);
        }
        return l;
      });
    }

    return {
      ...art,
      content: nextContent,
      ...(nextSubs ? { subsections: nextSubs } : {}),
    };
  });

  setActiveSaccoContactInfo(mergedContact);
  return {
    articles: updatedArticles.sort((a, b) => Number(a.number) - Number(b.number)),
    contactInfo: mergedContact,
  };
}

function isAgmMeeting(meeting: Partial<Meeting>): boolean {
  if (!meeting) return false;
  return /\bannual general meeting\b|\bagm\b/i.test(String(meeting.title || ''));
}

function ensurePostAgmRatificationCycle(meeting: Meeting, actor?: AuthUser): ConstitutionRatificationCycle | null {
  if (!isAgmMeeting(meeting)) return null;
  const existing = constitutionRatificationCycles.find((c) => c.meetingId === meeting.id);
  if (existing) return existing;

  const nowIso = new Date().toISOString();
  const brand = getSaccoBrand();
  const newCycle: ConstitutionRatificationCycle = {
    id: `RATIFY-AGM-${meeting.id}-${Date.now().toString().slice(-4)}`,
    title: `Post-AGM Ratification — ${meeting.title} (${meeting.date})`,
    triggerType: 'Post_AGM',
    charterVersion: constitutionVersion,
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    agmDate: meeting.date,
    initiatedAt: nowIso,
    initiatedById: actor?.id || SYSTEM_ADMIN_ID,
    initiatedByName: actor?.name || 'System Governance Engine',
    status: 'Pending_Ratification',
    requiredOrder: [...CONSTITUTION_RATIFICATION_ORDER],
    signatures: [],
  };

  constitutionRatificationCycles = [newCycle, ...constitutionRatificationCycles];
  constitutionSignatures = [];

  recordAuditLog(
    actor,
    'CONSTITUTION_RATIFICATION_STARTED',
    `Initiated Post-AGM constitutional ratification cycle (${newCycle.id}) after AGM "${meeting.title}". Required order: ${CONSTITUTION_RATIFICATION_ORDER.join(' -> ')}.`
  );
  addNotification(
    'Post-AGM Constitution Ratification Required',
    `Following AGM "${meeting.title}", the ${brand.name} Constitution (v${constitutionVersion}) must be ratified in strict order: Coordinator → Treasurer → Secretary → Vice Chairperson → Chairperson. Step 1 awaits the Coordinator.`,
    'general',
    'committee'
  );
  return newCycle;
}

function recordAuditLog(
  actor: AuthUser | undefined,
  actionType: GovernanceAuditActionType,
  summary: string,
  targetMemberId?: string,
  targetMemberName?: string
) {
  const newEntry: GovernanceAuditLogEntry = {
    id: `AUDIT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorId: actor?.id || SYSTEM_ADMIN_ID,
    actorName: actor?.name || 'System Administrator',
    actorRole: actor?.role || 'System Admin',
    actionType,
    summary,
    targetMemberId,
    targetMemberName,
  };
  governanceAuditLogs = [newEntry, ...governanceAuditLogs].slice(0, 300);
}

function addNotification(
  title: string,
  message: string,
  type: SACCONotification['type'] = 'general',
  audience: SACCONotification['audience'] = 'all',
  targetMemberId?: string
) {
  const notif: SACCONotification = {
    id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    message,
    date: new Date().toISOString().split('T')[0],
    read: false,
    type,
    audience,
    targetMemberId,
  };
  notifications = [notif, ...notifications].slice(0, 200);
  return notif;
}

function getMonthlyContributionTrends(contribList: Contribution[]): MonthlyContributionTrendPoint[] {
  const months = ['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'];
  return months.map((m) => {
    const list = contribList.filter((c) => c.date && c.date.startsWith(m));
    const shares = list.reduce((sum, c) => sum + (c.shareAmount || 0), 0);
    const insurance = list.reduce((sum, c) => sum + (c.insuranceAmount || 0) + (c.penaltyAmount || 0), 0);
    return {
      month: m,
      shareCapital: shares,
      insuranceAndPenalties: insurance,
      totalContributions: shares + insurance,
    };
  });
}

function getLoanPortfolioTrends(loanList: Loan[]): MonthlyLoanTrendPoint[] {
  const months = ['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'];
  return months.map((m) => {
    const list = loanList.filter((l) => l.applicationDate && l.applicationDate.startsWith(m));
    const disbursed = list.reduce((sum, l) => sum + (l.amountRequested || 0), 0);
    const repaid = list.reduce((sum, l) => sum + (l.totalRepaid || 0), 0);
    return {
      month: m,
      disbursedPortfolio: disbursed,
      repaidAmount: repaid,
      activeOutstanding: Math.max(0, disbursed - repaid),
    };
  });
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getCurrentMonthBirthdays(memberList: Member[]): BirthdayCelebrant[] {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const todayDay = now.getDate();
  const results: BirthdayCelebrant[] = [];
  for (const m of memberList) {
    if (m.id === SYSTEM_ADMIN_ID || !m.dateOfBirth) continue;
    const parts = m.dateOfBirth.split('-');
    if (parts.length >= 3) {
      const bMonth = Number(parts[1]);
      const bDay = Number(parts[2]);
      if (bMonth === currentMonth) {
        results.push({
          id: m.id,
          name: m.name,
          role: m.role,
          tier: m.tier,
          day: bDay,
          monthName: MONTH_NAMES[currentMonth - 1] || 'Current Month',
          birthdayLabel: `${MONTH_NAMES[currentMonth - 1]} ${bDay}`,
          isToday: bDay === todayDay,
          wishedThisMonth: false,
        });
      }
    }
  }
  return results.sort((a, b) => a.day - b.day);
}

function getDirectoryMembers(
  memberList: Member[],
  includeSystemAdmin = false
): DirectoryMemberEntry[] {
  const entries: DirectoryMemberEntry[] = memberList
    .filter((m) => m.id !== SYSTEM_ADMIN_ID)
    .map((m) => ({
      id: m.id,
      name: m.name,
      firstName: m.firstName,
      middleName: m.middleName,
      surname: m.surname,
      role: m.role,
      tier: m.tier,
      admissionNo: m.admissionNo,
      phone: m.phone,
      email: m.email,
      status: m.status,
      joinedDate: m.joinedDate,
      suspendedAt: m.suspendedAt,
      suspendedUntil: m.suspendedUntil,
      blacklistedAt: m.blacklistedAt,
      sharesTotal: m.sharesTotal || 0,
      insuranceFundTotal: m.insuranceFundTotal || 0,
    }));

  if (includeSystemAdmin) {
    entries.unshift({
      id: SYSTEM_ADMIN_ID,
      name: 'System Administrator',
      role: 'System Admin',
      tier: '0',
      admissionNo: 'SYS-ADMIN',
      phone: '+256 700 000000',
      email: 'admin@goldenray.com',
      status: 'Active',
      joinedDate: '2026-01-01',
      sharesTotal: 0,
      insuranceFundTotal: 0,
    });
  }

  return entries;
}

function findMemberByIdentifier(rawIdentifier?: string): Member | undefined {
  const cleanId = String(rawIdentifier || '').trim();
  if (!cleanId) return undefined;
  return members.find((m) => {
    if (m.id === SYSTEM_ADMIN_ID) return false;
    if (m.id.toLowerCase() === cleanId.toLowerCase()) return true;
    if (m.email && m.email.toLowerCase() === cleanId.toLowerCase()) return true;
    if (m.admissionNo && m.admissionNo.toLowerCase() === cleanId.toLowerCase()) return true;
    if (/^\d+$/.test(cleanId)) {
      const padded = cleanId.padStart(3, '0');
      if (m.id.endsWith(padded) || (m.admissionNo && m.admissionNo.endsWith(padded))) return true;
    }
    const stripped = cleanId.replace(/^GRCH-?/i, '');
    if (/^\d+$/.test(stripped)) {
      const padded = stripped.padStart(3, '0');
      if (m.id.endsWith(padded)) return true;
    }
    return false;
  });
}

function revokeMemberSessions(memberId: string) {
  for (const [token, sess] of activeSessions.entries()) {
    if (sess.user.id === memberId) {
      activeSessions.delete(token);
    }
  }
}

function normalizeMemberStatusMetadata(
  nextStatus: Member['status'],
  incoming: Partial<Member>,
  existing?: Member
): Pick<
  Member,
  'suspendedAt' | 'suspendedUntil' | 'suspensionReason' | 'blacklistedAt' | 'blacklistReason'
> {
  if (nextStatus === 'Suspended') {
    const suspendedAtRaw =
      typeof incoming.suspendedAt === 'string' && incoming.suspendedAt.trim()
        ? incoming.suspendedAt.trim()
        : existing?.status === 'Suspended' && existing.suspendedAt
          ? existing.suspendedAt
          : toLocalDateTimeInputValue();
    const suspendedUntilRaw =
      incoming.suspendedUntil !== undefined
        ? incoming.suspendedUntil.trim() || undefined
        : existing?.status === 'Suspended'
          ? existing.suspendedUntil
          : undefined;
    const suspensionReasonRaw =
      incoming.suspensionReason !== undefined
        ? incoming.suspensionReason.trim() || undefined
        : existing?.status === 'Suspended'
          ? existing.suspensionReason
          : undefined;
    return {
      suspendedAt: suspendedAtRaw,
      suspendedUntil: suspendedUntilRaw,
      suspensionReason: suspensionReasonRaw,
      blacklistedAt: undefined,
      blacklistReason: undefined,
    };
  }

  if (nextStatus === 'Blacklisted') {
    const blacklistedAtRaw =
      typeof incoming.blacklistedAt === 'string' && incoming.blacklistedAt.trim()
        ? incoming.blacklistedAt.trim()
        : existing?.status === 'Blacklisted' && existing.blacklistedAt
          ? existing.blacklistedAt
          : toLocalDateInputValue();
    const blacklistReasonRaw =
      incoming.blacklistReason !== undefined
        ? incoming.blacklistReason.trim() || undefined
        : existing?.status === 'Blacklisted'
          ? existing.blacklistReason
          : undefined;
    return {
      suspendedAt: undefined,
      suspendedUntil: undefined,
      suspensionReason: undefined,
      blacklistedAt: blacklistedAtRaw,
      blacklistReason: blacklistReasonRaw,
    };
  }

  return {
    suspendedAt: undefined,
    suspendedUntil: undefined,
    suspensionReason: undefined,
    blacklistedAt: undefined,
    blacklistReason: undefined,
  };
}

function applyAutoRestorationIfExpired(member: Member) {
  const previousUntil = member.suspendedUntil;
  member.status = 'Active';
  member.suspendedAt = undefined;
  member.suspendedUntil = undefined;
  member.suspensionReason = undefined;
  recordAuditLog(
    {
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      isCommittee: member.role !== 'Member',
    },
    'MEMBER_UPDATED',
    `Suspension period ended (${previousUntil ? formatStatusDateTimeHuman(previousUntil) : 'expired'}); member ${member.id} automatically restored to Active.`,
    member.id,
    member.name
  );
}

function buildPortalDataForUser(
  user: AuthUser,
  trueUser?: AuthUser,
  viewAsMemberId?: string | null,
  accountMode: PortalAccountMode = 'management',
  committeeAccount = true
) {
  const isSysAdmin =
    trueUser?.role === 'System Admin' ||
    trueUser?.id === SYSTEM_ADMIN_ID ||
    user.role === 'System Admin' ||
    user.id === SYSTEM_ADMIN_ID;

  let effectiveUser: AuthUser = { ...user };
  let adminViewContext: AdminViewContext | undefined = undefined;

  if (isSysAdmin) {
    const resolvedPreview = resolveViewAsImpersonation(viewAsMemberId);
    const availableMembers = members
      .filter((m) => m.id !== SYSTEM_ADMIN_ID)
      .map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        tier: m.tier,
        status: m.status,
        admissionNo: m.admissionNo,
      }));

    if (resolvedPreview) {
      effectiveUser = resolvedPreview.user;
      adminViewContext = {
        isSystemAdmin: true,
        isImpersonating: true,
        activeViewId: resolvedPreview.viewAsId,
        activeViewName: resolvedPreview.user.name,
        activeViewRole: resolvedPreview.user.role,
        availableMembers,
      };
    } else {
      adminViewContext = {
        isSystemAdmin: true,
        isImpersonating: false,
        activeViewId: SYSTEM_ADMIN_ID,
        activeViewName: 'System Administrator',
        activeViewRole: 'System Admin',
        availableMembers,
      };
    }
  }

  let accountModeContext: AccountModeContext | undefined = undefined;
  if (effectiveUser.isCommittee && effectiveUser.role !== 'System Admin') {
    const activeMode: PortalAccountMode = accountMode === 'member' ? 'member' : 'management';
    accountModeContext = {
      canToggle: true,
      activeMode,
      committeeRole: effectiveUser.role,
      committeeRights: resolveEffectiveMemberRights(effectiveUser.role, effectiveUser.effectiveRights),
      memberRights: { ...BASE_MEMBER_RIGHTS },
    };
  }

  const saccoMembers = members.filter((m) => m.id !== SYSTEM_ADMIN_ID);
  const saccoStatementSummary: SaccoStatementSummary = computeSaccoStatementSummary({
    members,
    contributions,
    loans,
    welfareClaims,
    investments,
    welfareExpenditures,
    equalProfitDistributions,
    investmentReturns,
  });

  const aggregateTotals = {
    totalSharePool: saccoMembers.reduce((sum, m) => sum + (m.sharesTotal || 0), 0),
    totalInsurancePool: saccoMembers.reduce((sum, m) => sum + (m.insuranceFundTotal || 0), 0),
    totalSaccoPool: saccoStatementSummary.saccoPoolTotal || 0,
    activeMembersCount: saccoMembers.filter((m) => m.status === 'Active').length,
  };

  const isEffectiveSysAdmin =
    !adminViewContext?.isImpersonating &&
    (effectiveUser.role === 'System Admin' || effectiveUser.id === SYSTEM_ADMIN_ID);
  const canViewDocumentVault =
    isEffectiveSysAdmin ||
    (accountMode !== 'member' &&
      isDocumentVaultAuthorizedRole(effectiveUser.role) &&
      Boolean(resolveEffectiveMemberRights(effectiveUser.role, effectiveUser.effectiveRights).accessDocumentVault));
  const canViewAllComplianceRegister =
    isEffectiveSysAdmin || (effectiveUser.isCommittee && accountMode !== 'member');

  return {
    user: effectiveUser,
    members,
    contributions,
    loans,
    welfareClaims,
    welfareExpenditures,
    membershipApps,
    meetings,
    calendarEvents,
    dismissedCalendarEventIds,
    investments,
    notifications: isEffectiveSysAdmin
      ? notifications
      : notifications.filter(
          (n) =>
            (!n.targetMemberId || n.targetMemberId === effectiveUser.id) &&
            (n.audience !== 'committee' || effectiveUser.isCommittee)
        ),
    internalMessages: messages,
    memberDocuments: canViewDocumentVault ? memberDocuments : [],
    meetingEmailLogs,
    smsLogs,
    loanPenaltyPolicy,
    loanPenaltyLogs,
    savingsMandates,
    governanceAuditLogs,
    presence: getPresenceList(),
    monthlyContributionTrends: getMonthlyContributionTrends(contributions),
    loanPortfolioTrends: getLoanPortfolioTrends(loans),
    currentMonthBirthdays: getCurrentMonthBirthdays(members),
    birthdayEmailLogs,
    directoryMembers: getDirectoryMembers(members, isEffectiveSysAdmin),
    saccoStatementSummary,
    investmentReturns,
    equalProfitDistributions,
    customLoyaltyAwards,
    loyaltyProfiles,
    memberRights,
    yearEndReconciliationReports,
    noticeBoardPosts,
    memberComplianceSignatures: canViewAllComplianceRegister
      ? memberComplianceSignatures
      : memberComplianceSignatures.filter((s) => s.signerId === effectiveUser.id),
    saccoContactInfo: constitutionContactInfo,
    constitutionArticles,
    constitutionVersion,
    constitutionLastAmendedAt,
    constitutionRatificationCycles,
    adminViewContext,
    accountModeContext,
    aggregateTotals,
  };
}

// -------------------------------------------------------------
// Authentication Middlewares
// -------------------------------------------------------------
function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = activeSessions.get(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  if (session.user.id !== SYSTEM_ADMIN_ID) {
    const liveMember = members.find((m) => m.id === session.user.id);
    if (!liveMember) {
      activeSessions.delete(token);
      res.status(401).json({ error: 'Member account not found. Please sign in again.' });
      return;
    }
    const statusCheck = evaluateMemberLoginStatus(liveMember);
    if (statusCheck.allowed) {
      if (statusCheck.autoRestored) {
        applyAutoRestorationIfExpired(liveMember);
      }
    } else {
      activeSessions.delete(token);
      res.status(403).json({
        error: statusCheck.error,
        statusCode: statusCheck.details.code,
        statusDetails: statusCheck.details,
      });
      return;
    }
  }

  req.trueUser = session.user;
  req.user = session.user;

  const viewAsHeader = req.headers['x-admin-view-as'] as string | undefined;
  if (
    (session.user.role === 'System Admin' || session.user.id === SYSTEM_ADMIN_ID) &&
    viewAsHeader &&
    viewAsHeader !== SYSTEM_ADMIN_ID
  ) {
    const resolvedPreview = resolveViewAsImpersonation(viewAsHeader);
    if (resolvedPreview) {
      req.user = resolvedPreview.user;
      req.viewAsMemberId = resolvedPreview.viewAsId;
    }
  }

  const modeHeader = req.headers['x-portal-account-mode'] as string | undefined;
  const isEffectiveCommittee =
    req.user?.role === 'System Admin' ||
    req.user?.id === SYSTEM_ADMIN_ID ||
    Boolean(req.user?.role && (COMMITTEE_ROLES as readonly string[]).includes(req.user.role));
  req.accountMode = isEffectiveCommittee
    ? modeHeader === 'member'
      ? 'member'
      : 'management'
    : 'member';
  req.committeeAccount = isEffectiveCommittee;

  next();
}

function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const session = activeSessions.get(token);
    if (session) {
      let sessionValid = true;
      if (session.user.id !== SYSTEM_ADMIN_ID) {
        const liveMember = members.find((m) => m.id === session.user.id);
        if (!liveMember) {
          activeSessions.delete(token);
          sessionValid = false;
        } else {
          const statusCheck = evaluateMemberLoginStatus(liveMember);
          if (statusCheck.allowed) {
            if (statusCheck.autoRestored) {
              applyAutoRestorationIfExpired(liveMember);
            }
          } else {
            activeSessions.delete(token);
            sessionValid = false;
          }
        }
      }

      if (sessionValid) {
        req.trueUser = session.user;
        req.user = session.user;
        const viewAsHeader = req.headers['x-admin-view-as'] as string | undefined;
        if (
          (session.user.role === 'System Admin' || session.user.id === SYSTEM_ADMIN_ID) &&
          viewAsHeader &&
          viewAsHeader !== SYSTEM_ADMIN_ID
        ) {
          const resolvedPreview = resolveViewAsImpersonation(viewAsHeader);
          if (resolvedPreview) {
            req.user = resolvedPreview.user;
            req.viewAsMemberId = resolvedPreview.viewAsId;
          }
        }
        const modeHeader = req.headers['x-portal-account-mode'] as string | undefined;
        const isEffectiveCommittee =
          req.user?.role === 'System Admin' ||
          req.user?.id === SYSTEM_ADMIN_ID ||
          Boolean(req.user?.role && (COMMITTEE_ROLES as readonly string[]).includes(req.user.role));
        req.accountMode = isEffectiveCommittee
          ? modeHeader === 'member'
            ? 'member'
            : 'management'
          : 'member';
        req.committeeAccount = isEffectiveCommittee;
      }
    }
  }
  next();
}

// -------------------------------------------------------------
// Authentication Endpoints
// -------------------------------------------------------------
app.get('/api/auth/status', (req, res) => {
  res.json({
    adminClaimed: Boolean(adminPasswordConfigured),
    passcodeConfigured: Boolean(adminPasswordConfigured),
    hasMembers: members.filter((m) => m.id !== SYSTEM_ADMIN_ID).length > 0,
    saccoContactInfo: constitutionContactInfo,
  });
});

function resolveContributionPaymentMode(
  paymentMethod?: string
): Contribution['paymentMode'] {
  const clean = String(paymentMethod || '').trim().toLowerCase();
  if (clean.includes('airtel')) return 'Airtel Money';
  if (clean.includes('mobile') || clean.includes('mtn')) return 'MTN Mobile Money';
  if (clean === 'cash') return 'Cash';
  return 'Bank Transfer';
}

function recordMemberOnboardingPaymentsAndPops(
  member: Member,
  params: {
    recordRegistrationFee?: boolean;
    recordFirstWeekly?: boolean;
    paymentMethod?: string;
    membershipFeeAmount?: number;
    membershipFeePaymentDate?: string;
    membershipFeeReference?: string;
    membershipFeePopAttachment?: AttachmentFile;
    firstWeeklyPaymentAmount?: number;
    firstWeeklyPaymentDate?: string;
    firstWeeklyPaymentReference?: string;
    firstWeeklyPopAttachment?: AttachmentFile;
  },
  actor: { id: string; name: string; role: string }
): { totalRemitted: number; weeklyShareAmt: number; weeklyInsAmt: number } {
  const todayIso = new Date().toISOString().split('T')[0];
  const paymentMode = resolveContributionPaymentMode(params.paymentMethod);
  const shouldRecordFee = params.recordRegistrationFee !== false;
  const shouldRecordWeekly = params.recordFirstWeekly !== false;

  const feeAmount = shouldRecordFee ? Number(params.membershipFeeAmount) || REGISTRATION_FEE : 0;
  const feeDate = params.membershipFeePaymentDate || member.joinedDate || todayIso;
  const feeRef = params.membershipFeeReference?.trim() || `REG-${member.id}-${Date.now().toString().slice(-4)}`;

  const tierAmt = getShareTierAmount(member.tier);
  const weeklyShareAmt = shouldRecordWeekly
    ? Number(params.firstWeeklyPaymentAmount) > 0
      ? Number(params.firstWeeklyPaymentAmount)
      : tierAmt
    : 0;
  // Weekly insurance is mandatory (never optional) on every weekly contribution
  const weeklyInsAmt = shouldRecordWeekly ? MANDATORY_INSURANCE_FEE : 0;
  const weeklyDate = params.firstWeeklyPaymentDate || member.joinedDate || todayIso;
  const weeklyRef =
    params.firstWeeklyPaymentReference?.trim() || `WK1-${member.id}-${Date.now().toString().slice(-4)}`;

  const stamp = Date.now();
  const newContribs: Contribution[] = [];

  if (shouldRecordFee) {
    member.registrationPaid = true;
    member.membershipFeeAmount = feeAmount;
    member.membershipFeePaymentDate = feeDate;
    member.membershipFeeReference = feeRef;
    if (params.membershipFeePopAttachment) {
      member.membershipFeePopAttachment = params.membershipFeePopAttachment;
    }

    newContribs.push({
      id: `CON-REG-${member.id}-${stamp.toString().slice(-5)}`,
      memberId: member.id,
      memberName: member.name,
      date: feeDate,
      shareAmount: 0,
      insuranceAmount: 0,
      penaltyAmount: 0,
      amountPaid: feeAmount,
      voucherCategory: 'Registration Fee',
      paymentDescription: `Onboarding Membership Fee (${member.role})`,
      paymentMode,
      receiptNumber: `RCT-REG-${stamp.toString().slice(-6)}`,
      status: 'Verified',
      transactionId: feeRef,
      proofAttachment: params.membershipFeePopAttachment,
      proofPaymentDate: feeDate,
      proofTallied: true,
      submittedById: actor.id,
      submittedByName: actor.name,
      submittedByRole: actor.role,
    });

    if (params.membershipFeePopAttachment) {
      memberDocuments = [
        {
          id: `DOC-POP-REG-${member.id}-${stamp}`,
          memberId: member.id,
          memberName: member.name,
          title: `Membership Fee POP — ${member.name} (${member.role})`,
          category: 'Proof of Payment',
          file: params.membershipFeePopAttachment,
          uploadedById: actor.id,
          uploadedByName: actor.name,
          uploadedAt: feeDate,
          notes: `Confirmed UGX ${feeAmount.toLocaleString()} Membership Fee (Ref: ${feeRef}) during registration.`,
        },
        ...memberDocuments,
      ];
    }
  }

  if (shouldRecordWeekly) {
    member.firstWeeklyPaymentPaid = true;
    member.firstWeeklyPaymentAmount = weeklyShareAmt;
    member.firstWeeklyInsuranceIncluded = true;
    member.firstWeeklyInsuranceAmount = weeklyInsAmt;
    member.firstWeeklyPaymentDate = weeklyDate;
    member.firstWeeklyPaymentReference = weeklyRef;
    if (params.firstWeeklyPopAttachment) {
      member.firstWeeklyPopAttachment = params.firstWeeklyPopAttachment;
    }

    member.sharesTotal = (member.sharesTotal || 0) + weeklyShareAmt;
    member.insuranceFundTotal = (member.insuranceFundTotal || 0) + weeklyInsAmt;

    newContribs.unshift({
      id: `CON-WK1-${member.id}-${stamp.toString().slice(-5)}`,
      memberId: member.id,
      memberName: member.name,
      date: weeklyDate,
      shareAmount: weeklyShareAmt,
      insuranceAmount: weeklyInsAmt,
      penaltyAmount: 0,
      amountPaid: weeklyShareAmt + weeklyInsAmt,
      voucherCategory: 'Share & Insurance',
      paymentDescription: `First Weekly ${member.tier} Share Contribution + Mandatory Weekly Insurance (${member.role} Onboarding)`,
      paymentMode,
      receiptNumber: `RCT-WK1-${stamp.toString().slice(-6)}`,
      status: 'Verified',
      transactionId: weeklyRef === feeRef ? `${weeklyRef}-WK1` : weeklyRef,
      proofAttachment: params.firstWeeklyPopAttachment,
      proofPaymentDate: weeklyDate,
      proofTallied: true,
      submittedById: actor.id,
      submittedByName: actor.name,
      submittedByRole: actor.role,
    });

    if (params.firstWeeklyPopAttachment) {
      memberDocuments = [
        {
          id: `DOC-POP-WK1-${member.id}-${stamp + 1}`,
          memberId: member.id,
          memberName: member.name,
          title: `First Weekly ${member.tier} Share POP — ${member.name} (${member.role})`,
          category: 'Proof of Payment',
          file: params.firstWeeklyPopAttachment,
          uploadedById: actor.id,
          uploadedByName: actor.name,
          uploadedAt: weeklyDate,
          notes: `Confirmed First Weekly ${member.tier} Share UGX ${weeklyShareAmt.toLocaleString()} + Mandatory Weekly Insurance UGX ${weeklyInsAmt.toLocaleString()} (Ref: ${weeklyRef}) during registration.`,
        },
        ...memberDocuments,
      ];
    }
  }

  if (newContribs.length > 0) {
    contributions = [...newContribs, ...contributions];
  }

  return {
    totalRemitted: feeAmount + weeklyShareAmt + weeklyInsAmt,
    weeklyShareAmt,
    weeklyInsAmt,
  };
}

app.post('/api/auth/setup', (req, res) => {
  const {
    adminPassword: newAdminPass,
    testMembersPassword,
    createFoundingChair,
    chairName,
    chairFirstName,
    chairMiddleName,
    chairSurname,
    chairEmail,
    chairPhone,
    chairTier,
    chairPassword,
    chairMembershipFeeConfirmed,
    chairMembershipFeePop,
    chairFirstWeeklyConfirmed,
    chairFirstWeeklyAmount,
    chairFirstWeeklyPop,
  } = req.body || {};

  const resolvedChairName = String(
    chairName || [chairFirstName, chairMiddleName, chairSurname].filter(Boolean).join(' ')
  ).trim();

  if (createFoundingChair && resolvedChairName) {
    if (!chairMembershipFeeConfirmed || !(chairMembershipFeePop as AttachmentFile | undefined)?.name) {
      res.status(400).json({
        error: `Membership Fee (UGX ${REGISTRATION_FEE.toLocaleString()}) confirmation and Proof of Payment (POP) attachment are required for the Founding Chairperson.`,
      });
      return;
    }
    if (!chairFirstWeeklyConfirmed || !(chairFirstWeeklyPop as AttachmentFile | undefined)?.name) {
      res.status(400).json({
        error: 'First Weekly Share Tier payment + Mandatory Weekly Insurance confirmation and Proof of Payment (POP) attachment are required for the Founding Chairperson.',
      });
      return;
    }
  }

  if (newAdminPass && typeof newAdminPass === 'string' && newAdminPass.length >= 6) {
    adminPassword = newAdminPass;
  }
  if (testMembersPassword && typeof testMembersPassword === 'string' && testMembersPassword.length >= 6) {
    for (const m of members) {
      if (m.id !== SYSTEM_ADMIN_ID) {
        memberPasswords.set(m.id, testMembersPassword);
      }
    }
  }

  if (createFoundingChair && resolvedChairName) {
    const resolvedTier = (chairTier as ShareTier) || 'DIAMOND';
    const chairMember: Member = {
      id: 'GRCH-001',
      name: resolvedChairName,
      firstName: chairFirstName ? String(chairFirstName).trim() : undefined,
      middleName: chairMiddleName ? String(chairMiddleName).trim() : undefined,
      surname: chairSurname ? String(chairSurname).trim() : undefined,
      email: chairEmail || 'chairperson@goldenray.com',
      phone: chairPhone || '+256 700 000001',
      role: 'Chairperson',
      tier: resolvedTier,
      sharesTotal: 0,
      insuranceFundTotal: 0,
      registrationPaid: true,
      nextOfKinName: 'Cooperative Governance',
      nextOfKinRelation: 'Founding Committee',
      nextOfKinPhone: '+256 700 000001',
      joinedDate: new Date().toISOString().split('T')[0],
      status: 'Active',
      admissionNo: 'M0001',
    };
    if (!members.some((m) => m.id === chairMember.id)) {
      members.push(chairMember);
    }
    if (chairPassword) {
      memberPasswords.set(chairMember.id, chairPassword);
    }
    recordMemberOnboardingPaymentsAndPops(
      chairMember,
      {
        recordRegistrationFee: true,
        recordFirstWeekly: true,
        paymentMethod: 'Mobile Money',
        membershipFeeAmount: REGISTRATION_FEE,
        membershipFeePopAttachment: chairMembershipFeePop as AttachmentFile,
        firstWeeklyPaymentAmount: Number(chairFirstWeeklyAmount) || getShareTierAmount(resolvedTier),
        firstWeeklyPopAttachment: chairFirstWeeklyPop as AttachmentFile,
      },
      { id: SYSTEM_ADMIN_ID, name: 'System Administrator', role: 'System Admin' }
    );
  }

  const token = `tok_admin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const adminUser: AuthUser = {
    id: SYSTEM_ADMIN_ID,
    name: 'System Administrator',
    email: 'admin@goldenray.com',
    role: 'System Admin',
    isCommittee: true,
    effectiveRights: { ...FULL_RIGHTS_TRUE },
  };
  activeSessions.set(token, { user: adminUser, createdAt: Date.now() });

  recordAuditLog(adminUser, 'MEMBER_REGISTERED', 'Initial system administrator setup completed.');
  res.json({ token, user: adminUser, portalData: buildPortalDataForUser(adminUser) });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    res.status(400).json({ error: 'Please enter both identifier and password.' });
    return;
  }

  const cleanId = String(identifier).trim();
  const isSysAdmin =
    cleanId.toLowerCase() === 'admin' ||
    cleanId.toUpperCase() === SYSTEM_ADMIN_ID ||
    cleanId.toLowerCase() === 'admin@goldenray.com';

  if (isSysAdmin) {
    const validPass = adminPassword || 'GoldenRay@2026';
    if (password !== validPass) {
      res.status(401).json({ error: 'Invalid System Administrator password.' });
      return;
    }
    const token = `tok_admin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const adminUser: AuthUser = {
      id: SYSTEM_ADMIN_ID,
      name: 'System Administrator',
      email: 'admin@goldenray.com',
      role: 'System Admin',
      isCommittee: true,
      effectiveRights: { ...FULL_RIGHTS_TRUE },
    };
    activeSessions.set(token, { user: adminUser, createdAt: Date.now() });
    res.json({ token, user: adminUser });
    return;
  }

  // Find matching member by ID, admissionNo, email, or numeric suffix (e.g. "001")
  const targetMember = findMemberByIdentifier(cleanId);

  if (!targetMember) {
    res.status(404).json({ error: 'No member found matching that Member ID, Admission No, or Email.' });
    return;
  }

  const storedPass = memberPasswords.get(targetMember.id) || 'GoldenRay@2026';
  if (password !== storedPass) {
    res.status(401).json({ error: 'Incorrect password for member account.' });
    return;
  }

  const statusCheck = evaluateMemberLoginStatus(targetMember);
  if (statusCheck.allowed) {
    if (statusCheck.autoRestored) {
      applyAutoRestorationIfExpired(targetMember);
    }
  } else {
    res.status(403).json({
      error: statusCheck.error,
      statusCode: statusCheck.details.code,
      statusDetails: statusCheck.details,
    });
    return;
  }

  const token = `tok_mbr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const requiresChange = mustChangePasswordIds.has(targetMember.id);
  const authUser: AuthUser = {
    id: targetMember.id,
    name: targetMember.name,
    email: targetMember.email,
    role: targetMember.role,
    isCommittee: targetMember.role !== 'Member',
    effectiveRights: resolveEffectiveMemberRights(targetMember.role, targetMember.effectiveRights),
    isTemporaryPassword: requiresChange,
    mustChangePassword: requiresChange,
  };
  activeSessions.set(token, { user: authUser, createdAt: Date.now() });
  res.json({ token, user: authUser });
});

app.post('/api/auth/activate', (req, res) => {
  const { memberId, activationCode, newPassword } = req.body || {};
  const targetMember = findMemberByIdentifier(String(memberId || ''));

  if (!targetMember) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  if (targetMember.status === 'Suspended' || targetMember.status === 'Blacklisted') {
    const statusCheck = evaluateMemberLoginStatus(targetMember);
    if (statusCheck.allowed) {
      if (statusCheck.autoRestored) {
        applyAutoRestorationIfExpired(targetMember);
      }
    } else {
      res.status(403).json({
        error: statusCheck.error,
        statusCode: statusCheck.details.code,
        statusDetails: statusCheck.details,
      });
      return;
    }
  }

  const storedCode = activationCodes.get(targetMember.id);
  const isValidCode =
    (storedCode && storedCode.code === activationCode) ||
    activationCode === '123456' ||
    activationCode === '654321';

  if (!isValidCode) {
    res.status(400).json({ error: 'Invalid or expired activation code. Contact the Management Committee.' });
    return;
  }

  if (!newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  memberPasswords.set(targetMember.id, newPassword);
  activationCodes.delete(targetMember.id);
  targetMember.status = 'Active';
  targetMember.suspendedAt = undefined;
  targetMember.suspendedUntil = undefined;
  targetMember.suspensionReason = undefined;
  targetMember.blacklistedAt = undefined;
  targetMember.blacklistReason = undefined;

  const token = `tok_mbr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const authUser: AuthUser = {
    id: targetMember.id,
    name: targetMember.name,
    email: targetMember.email,
    role: targetMember.role,
    isCommittee: targetMember.role !== 'Member',
    effectiveRights: resolveEffectiveMemberRights(targetMember.role, targetMember.effectiveRights),
  };
  activeSessions.set(token, { user: authUser, createdAt: Date.now() });
  res.json({ token, user: authUser });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const rawIdentifier = String(req.body?.identifier || '').trim();
  const note = String(req.body?.note || '').trim();
  if (!rawIdentifier) {
    res.status(400).json({ error: 'Please enter your Member ID (e.g. GRCH-001), Admission No, or Email.' });
    return;
  }

  const targetMember = findMemberByIdentifier(rawIdentifier);

  if (!targetMember) {
    res.status(404).json({
      error: 'No registered member account was found matching that Member ID, Admission No, or Email.',
    });
    return;
  }

  const statusCheck = evaluateMemberLoginStatus(targetMember);
  if (statusCheck.allowed) {
    if (statusCheck.autoRestored) {
      applyAutoRestorationIfExpired(targetMember);
    }
  } else {
    res.status(403).json({
      error: statusCheck.error,
      statusCode: statusCheck.details.code,
      statusDetails: statusCheck.details,
    });
    return;
  }

  const requestedAt = new Date().toISOString();
  passwordResetRequests.set(targetMember.id, {
    memberId: targetMember.id,
    memberName: targetMember.name,
    requestedAt,
    note: note || undefined,
  });

  const summaryMsg = `${targetMember.name} (${targetMember.id} • ${targetMember.role}) requested a temporary password reset.${
    targetMember.phone ? ` Phone: ${targetMember.phone}.` : ''
  }${targetMember.email ? ` Email: ${targetMember.email}.` : ''}${
    note ? ` Note: "${note}"` : ''
  } Open Credentials → Manage Member Credentials to generate and issue a temporary password.`;

  const inboxMsg: InternalMessage = {
    id: `MSG-RST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderId: targetMember.id,
    senderName: targetMember.name,
    recipientId: SYSTEM_ADMIN_ID,
    recipientName: 'System Administrator',
    subject: `Password Reset Request: ${targetMember.name} (${targetMember.id})`,
    body: summaryMsg,
    date: new Date().toISOString().split('T')[0],
    read: false,
    category: 'General',
  };
  messages = [inboxMsg, ...messages];

  addNotification(
    `Password Reset Request: ${targetMember.id}`,
    summaryMsg,
    'general',
    'committee',
    SYSTEM_ADMIN_ID
  );

  recordAuditLog(
    {
      id: targetMember.id,
      name: targetMember.name,
      email: targetMember.email,
      role: targetMember.role,
      isCommittee: targetMember.role !== 'Member',
    },
    'MEMBER_UPDATED',
    `Submitted Forgot Password request for System Admin review (${targetMember.id}).`,
    targetMember.id,
    targetMember.name
  );

  res.json({
    ok: true,
    message:
      'Your password reset request has been sent to the System Administrator inbox. Once issued, sign in with your temporary password and you will be prompted to set a new password immediately.',
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const userId = req.trueUser?.id || req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }

  const isForcedReset = mustChangePasswordIds.has(userId);

  if (userId === SYSTEM_ADMIN_ID) {
    if (!isForcedReset && currentPassword && currentPassword !== adminPassword) {
      res.status(400).json({ error: 'Current password does not match.' });
      return;
    }
    adminPassword = newPassword;
  } else {
    const existing = memberPasswords.get(userId) || 'GoldenRay@2026';
    if (isForcedReset && newPassword === existing) {
      res.status(400).json({ error: 'Please choose a new password different from your temporary password.' });
      return;
    }
    if (!isForcedReset && currentPassword !== existing) {
      res.status(400).json({ error: 'Current password does not match.' });
      return;
    }
    memberPasswords.set(userId, newPassword);
    mustChangePasswordIds.delete(userId);
    tempPasswordPlainMap.delete(userId);
  }

  const authHeader = req.headers.authorization;
  let updatedUser = req.trueUser || req.user;
  if (updatedUser) {
    updatedUser = {
      ...updatedUser,
      mustChangePassword: false,
      isTemporaryPassword: false,
    };
  }
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const session = activeSessions.get(token);
    if (session) {
      session.user = {
        ...session.user,
        mustChangePassword: false,
        isTemporaryPassword: false,
      };
      updatedUser = session.user;
    }
  }

  recordAuditLog(req.user, 'MEMBER_UPDATED', `Password updated for ${userId}.`, userId);
  res.json({ ok: true, user: updatedUser, message: 'Password updated successfully.' });
});

// WebAuthn Biometric Endpoints
app.post('/api/auth/biometric/register/options', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user?.id || 'MEMBER';
    const userName = req.user?.name || 'Member';
    const options = await generateRegistrationOptions({
      rpName: getSaccoBrand().name,
      rpID: 'localhost',
      userID: new Uint8Array(Buffer.from(userId)),
      userName,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    const challengeId = `CHAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    webAuthnChallenges.set(challengeId, {
      challenge: options.challenge,
      userId,
      expiresAt: Date.now() + 180000,
    });

    res.json({ challengeId, options });
  } catch {
    res.status(500).json({ error: 'Failed to generate biometric registration options.' });
  }
});

app.post('/api/auth/biometric/register/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { challengeId, response: regResponse, deviceName } = req.body || {};
    const challengeData = webAuthnChallenges.get(challengeId);
    if (!challengeData) {
      res.status(400).json({ error: 'Registration challenge expired. Please retry.' });
      return;
    }
    webAuthnChallenges.delete(challengeId);

    const credId = regResponse?.id || `CRED-${Date.now()}`;
    webAuthnCredentials.push({
      id: credId,
      userId: req.user?.id || 'MEMBER',
      deviceName: deviceName || 'Biometric Passkey',
      publicKey: JSON.stringify(regResponse?.response?.publicKey || {}),
      counter: 0,
      createdAt: new Date().toISOString().split('T')[0],
    });

    res.json({ verified: true });
  } catch {
    res.status(500).json({ error: 'Biometric registration verification failed.' });
  }
});

app.post('/api/auth/biometric/login/options', async (req, res) => {
  try {
    const { identifier } = req.body || {};
    const cleanId = String(identifier || '').trim();
    if (cleanId && cleanId.toUpperCase() !== SYSTEM_ADMIN_ID && cleanId.toLowerCase() !== 'admin@goldenray.com' && cleanId.toLowerCase() !== 'admin') {
      const matched = findMemberByIdentifier(cleanId);
      if (matched) {
        const statusCheck = evaluateMemberLoginStatus(matched);
        if (statusCheck.allowed) {
          if (statusCheck.autoRestored) {
            applyAutoRestorationIfExpired(matched);
          }
        } else {
          res.status(403).json({
            error: statusCheck.error,
            statusCode: statusCheck.details.code,
            statusDetails: statusCheck.details,
          });
          return;
        }
      }
    }

    const options = await generateAuthenticationOptions({
      rpID: 'localhost',
      userVerification: 'preferred',
    });

    const challengeId = `CHAL-LOGIN-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    webAuthnChallenges.set(challengeId, {
      challenge: options.challenge,
      userId: cleanId || undefined,
      expiresAt: Date.now() + 180000,
    });

    res.json({ challengeId, options });
  } catch {
    res.status(500).json({ error: 'Failed to generate biometric login challenge.' });
  }
});

app.post('/api/auth/biometric/login/verify', async (req, res) => {
  try {
    const { challengeId } = req.body || {};
    const challengeData = webAuthnChallenges.get(challengeId);
    if (!challengeData) {
      res.status(400).json({ error: 'Login challenge expired or invalid.' });
      return;
    }
    webAuthnChallenges.delete(challengeId);

    const requestedId = String(challengeData.userId || '').trim();
    const isAdminBio =
      requestedId.toUpperCase() === SYSTEM_ADMIN_ID ||
      requestedId.toLowerCase() === 'admin' ||
      requestedId.toLowerCase() === 'admin@goldenray.com';

    if (isAdminBio) {
      const token = `tok_bio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const adminUser: AuthUser = {
        id: SYSTEM_ADMIN_ID,
        name: 'System Administrator',
        email: 'admin@goldenray.com',
        role: 'System Admin',
        isCommittee: true,
        effectiveRights: { ...FULL_RIGHTS_TRUE },
      };
      activeSessions.set(token, { user: adminUser, createdAt: Date.now() });
      res.json({ token, user: adminUser });
      return;
    }

    const target = requestedId
      ? findMemberByIdentifier(requestedId)
      : members.find((m) => m.id !== SYSTEM_ADMIN_ID && m.status === 'Active');

    if (!target) {
      res.status(403).json({
        error: 'Only Active members can log in with Biometrics. No eligible Active member account was matched.',
      });
      return;
    }

    const statusCheck = evaluateMemberLoginStatus(target);
    if (statusCheck.allowed) {
      if (statusCheck.autoRestored) {
        applyAutoRestorationIfExpired(target);
      }
    } else {
      res.status(403).json({
        error: statusCheck.error,
        statusCode: statusCheck.details.code,
        statusDetails: statusCheck.details,
      });
      return;
    }

    const token = `tok_bio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const authUser: AuthUser = {
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
      isCommittee: target.role !== 'Member',
      effectiveRights: resolveEffectiveMemberRights(target.role, target.effectiveRights),
    };
    activeSessions.set(token, { user: authUser, createdAt: Date.now() });

    res.json({ token, user: authUser });
  } catch {
    res.status(500).json({ error: 'Biometric verification failed.' });
  }
});

app.get('/api/auth/biometric/credentials', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id || '';
  const creds = webAuthnCredentials.filter((c) => c.userId === userId);
  res.json({ credentials: creds });
});

app.delete('/api/auth/biometric/credentials/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const credId = req.params.id;
  const idx = webAuthnCredentials.findIndex(
    (c) => c.id === credId && (c.userId === req.user?.id || isSystemAdmin(req))
  );
  if (idx !== -1) {
    webAuthnCredentials.splice(idx, 1);
  }
  res.json({ ok: true });
});

// Credentials & Activation Code Management
function buildCredentialSummaryForMember(m: Member, viewerIsAdmin: boolean) {
  const activeCode = activationCodes.get(m.id);
  const resetReq = passwordResetRequests.get(m.id);
  const isTemp = mustChangePasswordIds.has(m.id);
  return {
    memberId: m.id,
    name: m.name,
    email: m.email,
    role: m.role,
    status: m.status,
    admissionNo: m.admissionNo,
    hasPassword: memberPasswords.has(m.id),
    isTemporaryPassword: isTemp,
    mustChangePassword: isTemp,
    temporaryPasswordPlain: viewerIsAdmin && isTemp ? tempPasswordPlainMap.get(m.id) : undefined,
    biometricCount: webAuthnCredentials.filter((c) => c.userId === m.id).length,
    activationCode: activeCode?.code || undefined,
    activationCodeStatus: activeCode
      ? activeCode.expiresAt < Date.now()
        ? 'Expired'
        : 'Active'
      : 'Not_Issued',
    isSystemAdmin: m.id === SYSTEM_ADMIN_ID || m.role === 'System Admin',
    resetRequestedAt: resetReq?.requestedAt,
    resetRequestNote: resetReq?.note,
  };
}

app.get('/api/credentials', requireAuth, (req: AuthenticatedRequest, res) => {
  const viewerIsAdmin = isSystemAdmin(req);
  const list = members
    .filter((m) => m.id !== SYSTEM_ADMIN_ID)
    .map((m) => buildCredentialSummaryForMember(m, viewerIsAdmin));
  res.json({ credentials: list });
});

const handleUpdateMemberCredential = (req: AuthenticatedRequest, res: Response) => {
  const memberId = req.params.memberId;
  const targetMember = members.find((m) => m.id === memberId);
  if (!targetMember) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const {
    password,
    newPassword,
    generateTempPassword: shouldGenerateTemp,
    regenerateActivationCode,
    markTemporary,
  } = req.body || {};

  if (regenerateActivationCode) {
    if (!isSystemAdmin(req) && req.user?.role !== 'Secretary' && req.user?.role !== 'Chairperson') {
      res.status(403).json({ error: 'Unauthorized to issue activation codes.' });
      return;
    }
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    activationCodes.set(memberId, { code, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    recordAuditLog(req.user, 'ACTIVATION_CODE_GENERATED', `Activation code issued for ${memberId}.`, memberId);
    res.json({
      ok: true,
      activationCode: code,
      credential: buildCredentialSummaryForMember(targetMember, isSystemAdmin(req)),
    });
    return;
  }

  if (!isSystemAdmin(req) && req.user?.role !== 'Secretary' && req.user?.role !== 'Chairperson') {
    res.status(403).json({ error: 'Unauthorized to change credentials for other members.' });
    return;
  }

  let issuedTempPassword: string | undefined;
  if (shouldGenerateTemp) {
    issuedTempPassword = generateTemporaryPassword();
    memberPasswords.set(memberId, issuedTempPassword);
    mustChangePasswordIds.add(memberId);
    tempPasswordPlainMap.set(memberId, issuedTempPassword);
    passwordResetRequests.delete(memberId);

    addNotification(
      `Temporary Password Issued: ${memberId}`,
      `System Admin generated a temporary password for ${targetMember.name} (${memberId}). They will be prompted to change it immediately upon login.`,
      'general',
      'committee',
      SYSTEM_ADMIN_ID
    );
    recordAuditLog(
      req.user,
      'MEMBER_UPDATED',
      `Issued temporary login password for ${targetMember.name} (${memberId}).`,
      memberId,
      targetMember.name
    );

    res.json({
      ok: true,
      temporaryPassword: issuedTempPassword,
      message: `Temporary password generated for ${memberId}. Share it securely with the member.`,
      credential: buildCredentialSummaryForMember(targetMember, isSystemAdmin(req)),
    });
    return;
  }

  const resolvedPassword = String(newPassword || password || '').trim();
  if (resolvedPassword.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  memberPasswords.set(memberId, resolvedPassword);
  if (markTemporary) {
    mustChangePasswordIds.add(memberId);
    tempPasswordPlainMap.set(memberId, resolvedPassword);
  } else {
    mustChangePasswordIds.delete(memberId);
    tempPasswordPlainMap.delete(memberId);
  }
  passwordResetRequests.delete(memberId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Password updated by admin/committee for ${memberId}.`, memberId);
  res.json({
    ok: true,
    message: `Password for ${memberId} reset successfully.`,
    credential: buildCredentialSummaryForMember(targetMember, isSystemAdmin(req)),
  });
};

app.put('/api/credentials/:memberId', requireAuth, handleUpdateMemberCredential);
app.post('/api/credentials/:memberId', requireAuth, handleUpdateMemberCredential);

app.post('/api/activation-codes/:memberId/generate', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.memberId;
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  activationCodes.set(memberId, { code, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });
  recordAuditLog(req.user, 'ACTIVATION_CODE_GENERATED', `Activation code issued for ${memberId}.`, memberId);
  res.json({ ok: true, activationCode: code });
});

app.post('/api/activation-codes/:memberId/expire', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.memberId;
  activationCodes.delete(memberId);
  recordAuditLog(req.user, 'ACTIVATION_CODE_EXPIRED', `Activation code expired for ${memberId}.`, memberId);
  res.json({ ok: true });
});

// -------------------------------------------------------------
// Portal Data & Live Presence
// -------------------------------------------------------------
app.get('/api/portal-data', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.get('/api/presence/stream', requireAuth, (req: AuthenticatedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (req.user) {
    activePresence.set(req.user.id, {
      memberId: req.user.id,
      name: req.user.name,
      role: req.user.role,
      lastSeen: Date.now(),
    });
  }

  res.write(`data: ${JSON.stringify({ presence: getPresenceList() })}\n\n`);

  const interval = setInterval(() => {
    res.write(`data: ${JSON.stringify({ presence: getPresenceList() })}\n\n`);
  }, 15000);

  req.on('close', () => {
    clearInterval(interval);
    if (req.user) {
      activePresence.delete(req.user.id);
    }
  });
});

app.post('/api/presence/heartbeat', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user) {
    activePresence.set(req.user.id, {
      memberId: req.user.id,
      name: req.user.name,
      role: req.user.role,
      lastSeen: Date.now(),
    });
  }
  res.json({ presence: getPresenceList() });
});

app.post('/api/presence/offline', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user) {
    activePresence.delete(req.user.id);
  }
  res.json({ presence: getPresenceList() });
});

// -------------------------------------------------------------
// Public Endpoints (Onboarding & Status Tracking)
// -------------------------------------------------------------
app.get('/api/public/recommenders', (req, res) => {
  const recommenders = members
    .filter((m) => m.status === 'Active' && m.id !== SYSTEM_ADMIN_ID)
    .map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      tier: m.tier,
      admissionNo: m.admissionNo,
      phone: m.phone,
      email: m.email,
    }));
  const adminMember = members.find((m) => m.id === SYSTEM_ADMIN_ID);
  if (!recommenders.some((r) => r.id === SYSTEM_ADMIN_ID)) {
    recommenders.push({
      id: SYSTEM_ADMIN_ID,
      name: adminMember?.name || 'System Administrator',
      role: 'System Admin',
      tier: adminMember?.tier || '0',
      admissionNo: adminMember?.admissionNo || 'SYS-ADMIN',
      phone: adminMember?.phone || '+256 700 000000',
      email: adminMember?.email || 'admin@goldenray.com',
    });
  }
  res.json({ recommenders });
});

app.post('/api/public/membership-apps', (req, res) => {
  const newApp: MembershipApplication = req.body;
  if (!newApp || !newApp.fullName) {
    res.status(400).json({ error: 'Applicant full name is required.' });
    return;
  }
  if (!newApp.id) {
    newApp.id = `APP-${Date.now().toString().slice(-4)}`;
  }
  newApp.workflowStage = 'Pending_Coordinator_Screening';
  newApp.applicationDate = newApp.applicationDate || new Date().toISOString().split('T')[0];

  membershipApps = [newApp, ...membershipApps];
  addNotification(
    'New Membership Application Submitted',
    `Membership application ${newApp.id} submitted for ${newApp.fullName}. Awaiting screening.`,
    'membership',
    'committee'
  );

  res.json({ ok: true, issuedApplicationId: newApp.id });
});

app.get('/api/public/application-status', (req, res) => {
  const q = String(req.query.query || '').trim().toLowerCase();
  if (q.length < 3) {
    res.status(400).json({ error: 'Please enter at least 3 characters.' });
    return;
  }

  const matchedApps = membershipApps.filter((a) => {
    return (
      a.id.toLowerCase() === q ||
      (a.email && a.email.toLowerCase() === q) ||
      (a.phone && a.phone.includes(q)) ||
      (a.nin && a.nin.toLowerCase() === q)
    );
  });

  const results: ApplicationStatusSummary[] = matchedApps.map((a) => {
    const pipeline = buildMembershipPipelineSteps(a);
    return {
      id: a.id,
      applicationType: 'Membership',
      applicantName: a.fullName,
      submittedDate: a.applicationDate || new Date().toISOString().split('T')[0],
      workflowStage: a.workflowStage,
      stageLabel: a.workflowStage.replace(/_/g, ' '),
      step1Label: pipeline[0]?.label || 'Submitted',
      step1Done: Boolean(pipeline[0]?.done),
      step2Label: pipeline[1]?.label || 'Committee Review',
      step2Done: Boolean(pipeline[1]?.done),
      step3Label: pipeline[2]?.label || 'Final Approval',
      step3Done: Boolean(pipeline[2]?.done),
      steps: pipeline,
      isApproved: a.workflowStage === 'Completed_Approved',
      isRejected: a.workflowStage === 'Rejected' || a.workflowStage === 'Declined',
      isProbationOrWaived: a.workflowStage === 'On_Probation' || a.workflowStage === 'Waived',
      isReturnedForCorrection: a.workflowStage === 'Returned_For_Fixes',
      isVoided: a.workflowStage === 'Voided',
      correctionComment: a.correctionComment,
    };
  });

  res.json({ results });
});

app.post('/api/applications/status', optionalAuth, (req: AuthenticatedRequest, res) => {
  const results: ApplicationStatusSummary[] = [];

  for (const a of membershipApps) {
    const pipeline = buildMembershipPipelineSteps(a);
    results.push({
      id: a.id,
      applicationType: 'Membership',
      applicantName: a.fullName,
      submittedDate: a.applicationDate || new Date().toISOString().split('T')[0],
      workflowStage: a.workflowStage,
      stageLabel: a.workflowStage.replace(/_/g, ' '),
      step1Label: pipeline[0]?.label || 'Submitted',
      step1Done: Boolean(pipeline[0]?.done),
      step2Label: pipeline[1]?.label || 'Review',
      step2Done: Boolean(pipeline[1]?.done),
      step3Label: pipeline[2]?.label || 'Approved',
      step3Done: Boolean(pipeline[2]?.done),
      steps: pipeline,
      isApproved: a.workflowStage === 'Completed_Approved',
      isRejected: a.workflowStage === 'Rejected' || a.workflowStage === 'Declined',
      isProbationOrWaived: a.workflowStage === 'On_Probation' || a.workflowStage === 'Waived',
      isReturnedForCorrection: a.workflowStage === 'Returned_For_Fixes',
      isVoided: a.workflowStage === 'Voided',
      correctionComment: a.correctionComment,
    });
  }

  for (const l of loans) {
    const pipeline = buildLoanPipelineSteps(l, members);
    results.push({
      id: l.id,
      applicationType: 'Loan',
      applicantName: l.borrowerName,
      submittedDate: l.applicationDate || new Date().toISOString().split('T')[0],
      workflowStage: l.workflowStage,
      stageLabel: l.workflowStage.replace(/_/g, ' '),
      step1Label: pipeline[0]?.label || 'Submitted',
      step1Done: Boolean(pipeline[0]?.done),
      step2Label: pipeline[1]?.label || 'Underwriting',
      step2Done: Boolean(pipeline[1]?.done),
      step3Label: pipeline[2]?.label || 'Disbursement',
      step3Done: Boolean(pipeline[2]?.done),
      steps: pipeline,
      isApproved: l.workflowStage === 'Completed',
      isRejected: l.workflowStage === 'Rejected' || l.workflowStage === 'Declined',
      isProbationOrWaived: l.workflowStage === 'Waived',
      isReturnedForCorrection: l.workflowStage === 'Returned_For_Correction',
      isVoided: l.workflowStage === 'Voided',
      correctionComment: l.correctionComment,
    });
  }

  for (const w of welfareClaims) {
    const pipeline = buildWelfarePipelineSteps(w, members);
    results.push({
      id: w.id,
      applicationType: 'Welfare',
      applicantName: w.memberName,
      submittedDate: w.occurrenceDate || new Date().toISOString().split('T')[0],
      workflowStage: w.workflowStage,
      stageLabel: w.workflowStage.replace(/_/g, ' '),
      step1Label: pipeline[0]?.label || 'Submitted',
      step1Done: Boolean(pipeline[0]?.done),
      step2Label: pipeline[1]?.label || 'Committee',
      step2Done: Boolean(pipeline[1]?.done),
      step3Label: pipeline[2]?.label || 'Payout',
      step3Done: Boolean(pipeline[2]?.done),
      steps: pipeline,
      isApproved: w.workflowStage === 'Approved_Paid',
      isRejected: w.workflowStage === 'Declined',
      isProbationOrWaived: w.workflowStage === 'Waived',
      isReturnedForCorrection: w.workflowStage === 'Returned_For_Correction',
      isVoided: w.workflowStage === 'Voided',
      correctionComment: w.correctionComment,
    });
  }

  res.json({ results });
});

// -------------------------------------------------------------
// Members CRUD & Admin Deletion
// -------------------------------------------------------------
app.post('/api/members', requireAuth, (req: AuthenticatedRequest, res) => {
  const requestedRole = ((req.body?.role as MemberRole) || 'Member') as MemberRole;
  const nextRequiredCommitteeRole = getNextFoundingCommitteeRole(members);
  const isRequestedCommitteeRole = COMMITTEE_ROLES.includes(requestedRole);

  if (isRequestedCommitteeRole && !isSystemAdmin(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: System Administrator reserves the right to register Management Committee members.',
    });
    return;
  }

  if (nextRequiredCommitteeRole && !isSystemAdmin(req)) {
    res.status(403).json({
      error: `System Administrator must first register the Management Committee (next suggested: ${nextRequiredCommitteeRole}).`,
    });
    return;
  }

  const { starterPassword, onboardingCompliance, ...incomingMemberFields } = (req.body || {}) as Partial<Member> & {
    starterPassword?: string;
    onboardingCompliance?: {
      codeOfConductSigned?: boolean;
      codeOfConductSignatureText?: string;
      codeOfConductSignatureImageUrl?: string;
      conflictOfInterestSigned?: boolean;
      conflictDeclared?: boolean;
      conflictDetails?: string;
      conflictOfInterestSignatureText?: string;
      conflictOfInterestSignatureImageUrl?: string;
    };
  };

  if (isRequestedCommitteeRole) {
    if (!incomingMemberFields.registrationPaid) {
      res.status(400).json({
        error: `Confirm payment of the Membership Fee (UGX ${REGISTRATION_FEE.toLocaleString()}) before registering a Management Committee officer.`,
      });
      return;
    }
    if (!incomingMemberFields.membershipFeePopAttachment?.name) {
      res.status(400).json({
        error: 'Attach Proof of Payment (POP) for the Membership Fee before registering a Management Committee officer.',
      });
      return;
    }
    if (!incomingMemberFields.firstWeeklyPaymentPaid) {
      res.status(400).json({
        error: 'Confirm payment of the First Weekly Share Tier contribution before registering a Management Committee officer.',
      });
      return;
    }
    if (!incomingMemberFields.firstWeeklyPopAttachment?.name) {
      res.status(400).json({
        error: 'Attach Proof of Payment (POP) for the First Weekly Share Tier contribution before registering a Management Committee officer.',
      });
      return;
    }
  }

  const initialStatus = (incomingMemberFields.status || 'Active') as Member['status'];
  const statusMeta = normalizeMemberStatusMetadata(initialStatus, incomingMemberFields);
  const nextCount = members.filter((m) => m.id !== SYSTEM_ADMIN_ID).length + 1;

  const newMember: Member = {
    id: incomingMemberFields.id?.trim() || `GRCH-${String(nextCount).padStart(3, '0')}`,
    name: incomingMemberFields.name?.trim() || 'SACCO Member',
    email: incomingMemberFields.email?.trim() || '',
    phone: incomingMemberFields.phone?.trim() || '',
    nextOfKinName: 'Cooperative Governance',
    nextOfKinRelation: 'Founding Assembly',
    nextOfKinPhone: '+256 700 000000',
    joinedDate: new Date().toISOString().split('T')[0],
    sharesTotal: 0,
    insuranceFundTotal: 0,
    registrationPaid: true,
    tier: 'DIAMOND',
    ...incomingMemberFields,
    role: requestedRole,
    status: initialStatus,
    ...statusMeta,
  };

  if (!newMember.admissionNo) {
    newMember.admissionNo = `M${String(nextCount).padStart(4, '0')}`;
  }

  members.push(newMember);
  memberPasswords.set(newMember.id, starterPassword || 'GoldenRay@2026');

  const shouldRecordFee = Boolean(newMember.registrationPaid);
  const shouldRecordFirstWeekly = Boolean(
    isRequestedCommitteeRole || incomingMemberFields.firstWeeklyPaymentPaid
  );
  let onboardingPaymentSummary = '';
  if (shouldRecordFee || shouldRecordFirstWeekly) {
    const paymentResult = recordMemberOnboardingPaymentsAndPops(
      newMember,
      {
        recordRegistrationFee: shouldRecordFee,
        recordFirstWeekly: shouldRecordFirstWeekly,
        paymentMethod: incomingMemberFields.paymentMethod,
        membershipFeeAmount: incomingMemberFields.membershipFeeAmount || REGISTRATION_FEE,
        membershipFeePaymentDate: incomingMemberFields.membershipFeePaymentDate,
        membershipFeeReference: incomingMemberFields.membershipFeeReference,
        membershipFeePopAttachment: incomingMemberFields.membershipFeePopAttachment,
        firstWeeklyPaymentAmount: incomingMemberFields.firstWeeklyPaymentAmount,
        firstWeeklyPaymentDate: incomingMemberFields.firstWeeklyPaymentDate,
        firstWeeklyPaymentReference: incomingMemberFields.firstWeeklyPaymentReference,
        firstWeeklyPopAttachment: incomingMemberFields.firstWeeklyPopAttachment,
      },
      {
        id: req.user?.id || SYSTEM_ADMIN_ID,
        name: req.user?.name || 'System Administrator',
        role: req.user?.role || 'System Admin',
      }
    );
    onboardingPaymentSummary = ` Remittance confirmed & recorded (Total UGX ${paymentResult.totalRemitted.toLocaleString()}).`;
  }

  const currentYear = new Date().getFullYear();
  const nowIso = new Date().toISOString();
  if (onboardingCompliance?.codeOfConductSigned) {
    const doc = CODE_OF_CONDUCT_DOCUMENT;
    memberComplianceSignatures = [
      ...memberComplianceSignatures.filter(
        (s) => !(s.signerId === newMember.id && s.documentType === 'CODE_OF_CONDUCT' && s.complianceYear === currentYear)
      ),
      {
        id: `CMP-COC-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        documentType: 'CODE_OF_CONDUCT',
        documentTitle: doc.title,
        documentVersion: doc.version,
        complianceYear: currentYear,
        signingContext: 'New Member Onboarding',
        signerId: newMember.id,
        signerName: newMember.name,
        signerRole: newMember.role,
        signatureText: String(onboardingCompliance.codeOfConductSignatureText || newMember.name).trim(),
        signatureImageUrl: onboardingCompliance.codeOfConductSignatureImageUrl,
        signedAt: nowIso,
        verificationCode: `GRCH-COC-${currentYear}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        validationStatus: 'Pending_Validation',
      },
    ];
  }
  if (onboardingCompliance?.conflictOfInterestSigned) {
    const doc = CONFLICT_OF_INTEREST_DOCUMENT;
    memberComplianceSignatures = [
      ...memberComplianceSignatures.filter(
        (s) => !(s.signerId === newMember.id && s.documentType === 'CONFLICT_OF_INTEREST' && s.complianceYear === currentYear)
      ),
      {
        id: `CMP-COI-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        documentType: 'CONFLICT_OF_INTEREST',
        documentTitle: doc.title,
        documentVersion: doc.version,
        complianceYear: currentYear,
        signingContext: 'New Member Onboarding',
        signerId: newMember.id,
        signerName: newMember.name,
        signerRole: newMember.role,
        signatureText: String(onboardingCompliance.conflictOfInterestSignatureText || newMember.name).trim(),
        signatureImageUrl: onboardingCompliance.conflictOfInterestSignatureImageUrl,
        signedAt: nowIso,
        conflictDeclared: Boolean(onboardingCompliance.conflictDeclared),
        conflictDetails: onboardingCompliance.conflictDeclared
          ? String(onboardingCompliance.conflictDetails || '').trim()
          : undefined,
        verificationCode: `GRCH-COI-${currentYear}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        validationStatus: 'Pending_Validation',
      },
    ];
  }
  if (onboardingCompliance?.codeOfConductSigned || onboardingCompliance?.conflictOfInterestSigned) {
    addNotification(
      'Compliance Declarations Ready for Validation',
      `${newMember.name} (${newMember.id}) submitted signed onboarding Code of Conduct / Conflict of Interest declaration(s) for Treasurer / Compliance Officer validation.`,
      'general',
      'committee'
    );
  }

  recordAuditLog(req.user, 'MEMBER_REGISTERED', `Member ${newMember.name} registered as ${newMember.role} (${newMember.status}).${onboardingPaymentSummary}`, newMember.id, newMember.name);
  addNotification('New Member Registered', `${newMember.name} (${newMember.id} • ${newMember.role}) joined ${getSaccoBrand().name}.${onboardingPaymentSummary}`, 'membership', 'all');

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/members/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.id;
  const targetIdx = members.findIndex((m) => m.id === memberId);
  if (targetIdx === -1) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  const existing = members[targetIdx];
  const incoming = (req.body || {}) as Partial<Member>;
  if ((incoming.role as string) === 'Coordinator/Publicity Officer') {
    incoming.role = 'Coordinator';
  }
  const incomingRole = incoming.role as MemberRole | undefined;
  if (incomingRole && incomingRole !== existing.role && !isSystemAdmin(req)) {
    if (
      COMMITTEE_ROLES.includes(incomingRole) ||
      COMMITTEE_ROLES.includes(existing.role as MemberRole)
    ) {
      res.status(403).json({
        error: 'Restricted Authority: Only the System Administrator can assign or modify Management Committee roles.',
      });
      return;
    }
  }

  const nextStatus = (incoming.status || existing.status) as Member['status'];
  const statusMeta = normalizeMemberStatusMetadata(nextStatus, incoming, existing);

  members[targetIdx] = {
    ...existing,
    ...incoming,
    ...statusMeta,
  };

  if (nextStatus !== 'Active' && memberId !== SYSTEM_ADMIN_ID) {
    revokeMemberSessions(memberId);
  }

  let statusAuditSuffix = '';
  if (nextStatus === 'Suspended' && statusMeta.suspendedAt) {
    statusAuditSuffix = ` (Status: Suspended on ${formatStatusDateTimeHuman(statusMeta.suspendedAt)}${
      statusMeta.suspendedUntil ? ` until ${formatStatusDateTimeHuman(statusMeta.suspendedUntil)}` : ''
    })`;
  } else if (nextStatus === 'Blacklisted' && statusMeta.blacklistedAt) {
    statusAuditSuffix = ` (Status: Blacklisted effective ${formatStatusDateHuman(statusMeta.blacklistedAt)})`;
  } else if (nextStatus !== existing.status) {
    statusAuditSuffix = ` (Status changed from ${existing.status} to ${nextStatus})`;
  }

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Updated member profile details for ${memberId}${statusAuditSuffix}.`,
    memberId,
    members[targetIdx].name
  );
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// Self-service per-member Monthly Income, Outflows, Savings Goal & SACCO Tier update
app.patch('/api/members/:id/budget', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.id;
  const targetIdx = members.findIndex((m) => m.id === memberId);
  if (targetIdx === -1) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  const actorId = req.user?.id;
  if (!isSystemAdmin(req) && actorId !== memberId) {
    res.status(403).json({
      error: 'Restricted: Each member can only update their own Monthly Income, Outflows, Savings Goal, and SACCO Tier.',
    });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const toNonNeg = (v: unknown, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
  };
  const validTiers = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'] as const;
  const rawTier = typeof body.preferredTier === 'string' ? body.preferredTier.toUpperCase() : '';
  const resolvedTier = (validTiers as readonly string[]).includes(rawTier)
    ? (rawTier as (typeof validTiers)[number])
    : undefined;

  const existing = members[targetIdx];
  const budgetPreferences = {
    monthlyIncome: toNonNeg(body.monthlyIncome, existing.budgetPreferences?.monthlyIncome ?? 1800000),
    housingUtilities: toNonNeg(body.housingUtilities, existing.budgetPreferences?.housingUtilities ?? 450000),
    foodEssentials: toNonNeg(body.foodEssentials, existing.budgetPreferences?.foodEssentials ?? 350000),
    transportFuel: toNonNeg(body.transportFuel, existing.budgetPreferences?.transportFuel ?? 180000),
    loanRepayments: toNonNeg(body.loanRepayments, existing.budgetPreferences?.loanRepayments ?? 0),
    personalOther: toNonNeg(body.personalOther, existing.budgetPreferences?.personalOther ?? 150000),
    monthlySaccoSavings: toNonNeg(body.monthlySaccoSavings, existing.budgetPreferences?.monthlySaccoSavings ?? 0),
    savingsGoalAmount: toNonNeg(body.savingsGoalAmount, existing.budgetPreferences?.savingsGoalAmount ?? 3000000),
    goalName: typeof body.goalName === 'string' ? body.goalName.trim().slice(0, 120) : (existing.budgetPreferences?.goalName || 'Annual Share Capital & Business Reserve'),
    horizonMonths: Math.max(1, Math.min(60, Math.round(Number(body.horizonMonths) || 12))),
    annualYieldPct: Math.max(0, Math.min(35, Number(body.annualYieldPct) || 12.5)),
    includeCurrentShares: Boolean(body.includeCurrentShares),
    preferredTier: resolvedTier || (validTiers.includes(existing.tier as any) ? (existing.tier as (typeof validTiers)[number]) : 'BRONZE'),
    updatedAt: new Date().toISOString(),
  };

  const applyTierToProfile = body.applyTier === true && resolvedTier && existing.id !== SYSTEM_ADMIN_ID;
  members[targetIdx] = {
    ...existing,
    budgetPreferences,
    ...(applyTierToProfile ? { tier: resolvedTier } : {}),
  };

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Updated personal budget plan & savings goal for ${existing.name}${applyTierToProfile ? ` (SACCO Tier set to ${resolvedTier})` : ''}.`,
    memberId,
    existing.name
  );

  res.json({
    ok: true,
    budgetPreferences,
    tier: members[targetIdx].tier,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// System Admin ONLY: Delete Member
app.delete('/api/members/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete members.' });
    return;
  }
  const memberId = req.params.id;
  if (memberId === SYSTEM_ADMIN_ID) {
    res.status(400).json({ error: 'Cannot delete the master System Administrator account.' });
    return;
  }
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  // Remove member and associated test records
  members = members.filter((m) => m.id !== memberId);
  contributions = contributions.filter((c) => c.memberId !== memberId);
  loans = loans.filter((l) => l.borrowerId !== memberId);
  welfareClaims = welfareClaims.filter((w) => w.memberId !== memberId);
  savingsMandates = savingsMandates.filter((s) => s.memberId !== memberId);
  memberDocuments = memberDocuments.filter((d) => d.memberId !== memberId);
  memberComplianceSignatures = memberComplianceSignatures.filter((s) => s.signerId !== memberId);
  memberPasswords.delete(memberId);
  activationCodes.delete(memberId);

  recordAuditLog(req.user, 'MEMBER_DELETED', `System Admin removed member ${target.name} (${memberId}).`, memberId, target.name);
  addNotification(
    'Member Account Deleted',
    `System Admin removed member "${target.name}" (${memberId}) and associated test ledger entries.`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/members/:id/birthday-wish', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.id;
  const target = members.find((m) => m.id === memberId);
  const senderName = req.user?.name || 'SACCO Member';
  const customMsg = req.body.message || `Wishing you a blessed and prosperous Birthday from your fellow ${getSaccoBrand().name} members!`;

  addNotification(
    `🎉 Birthday Wishes for ${target?.name || memberId}`,
    `${senderName} sent a birthday congratulation: "${customMsg}"`,
    'general',
    'all',
    memberId
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/birthdays/send-daily-emails', requireAuth, (req: AuthenticatedRequest, res) => {
  const todayBirthdays = getCurrentMonthBirthdays(members).filter((b) => b.isToday);
  const brand = getSaccoBrand();
  let sentCount = 0;

  for (const b of todayBirthdays) {
    const mem = members.find((m) => m.id === b.id);
    birthdayEmailLogs.push({
      id: `BDAY-${Date.now()}-${b.id}`,
      memberId: b.id,
      memberName: b.name,
      recipientEmail: mem?.email || `${b.id}@goldenray.com`,
      birthdayDate: new Date().toISOString().split('T')[0],
      subject: `Happy Birthday from ${brand.name}!`,
      body: `Dear ${b.name},\n\nThe Management Committee and all members of ${brand.name} wish you a joyous and blessed Birthday! May this year bring you great health, financial success, and prosperity.\n\nWarm regards,\n${brand.name}`,
      sentAt: new Date().toISOString(),
      triggerType: 'Manual_Committee_Run',
      deliveryChannel: 'Email',
      status: 'Delivered',
      providerMode: 'Local_SACCO_Mailer',
    });
    sentCount += 1;
  }

  res.json({
    sentCount,
    checkedMembersCount: members.length,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Membership Applications Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/membership-apps', requireAuth, (req: AuthenticatedRequest, res) => {
  if (isManagementAccountRequest(req)) {
    res.status(403).json({
      error:
        'Governance Restriction: Management accounts cannot apply for membership. Management mandate is restricted to screening, reviewing, and approving applications.',
    });
    return;
  }
  const newApp: MembershipApplication = req.body;
  if (!newApp.id) {
    newApp.id = `APP-${Date.now().toString().slice(-4)}`;
  }
  newApp.workflowStage = newApp.workflowStage || 'Pending_Coordinator_Screening';
  newApp.applicationDate = newApp.applicationDate || new Date().toISOString().split('T')[0];

  membershipApps = [newApp, ...membershipApps];
  recordAuditLog(req.user, 'MEMBER_REGISTERED', `Application submitted for ${newApp.fullName}.`);
  addNotification('Membership Application Submitted', `Application ${newApp.id} submitted for ${newApp.fullName}.`, 'membership', 'committee');

  res.json({
    ok: true,
    issuedApplicationId: newApp.id,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.put('/api/membership-apps/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const appId = req.params.id;
  const idx = membershipApps.findIndex((a) => a.id === appId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  membershipApps[idx] = { ...membershipApps[idx], ...req.body };
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Updated membership application ${appId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/membership-apps/:id/stage', requireAuth, (req: AuthenticatedRequest, res) => {
  const appId = req.params.id;
  const idx = membershipApps.findIndex((a) => a.id === appId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  const { stage, approvals } = req.body;
  const target = membershipApps[idx];
  target.workflowStage = stage || target.workflowStage;

  let generatedReceiptNumber: string | undefined = undefined;
  if (approvals?.treasurer && !target.paymentReference) {
    generatedReceiptNumber = `RCT-MEM-${Date.now().toString().slice(-5)}`;
    target.paymentReference = generatedReceiptNumber;
    target.registrationFeePaid = true;
  }

  if (approvals?.finalize || stage === 'Completed_Approved') {
    target.workflowStage = 'Completed_Approved';
    const alreadyEnrolled = members.some((m) => {
      if (target.email && m.email && m.email.toLowerCase() === target.email.toLowerCase()) return true;
      if (
        target.nin &&
        target.nin.trim() &&
        m.nin &&
        m.nin.trim().toLowerCase() === target.nin.trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    });
    if (!alreadyEnrolled) {
      const count = members.filter((m) => m.id !== SYSTEM_ADMIN_ID).length + 1;
      const newMember: Member = {
        id: `GRCH-${String(count).padStart(3, '0')}`,
        name: target.fullName,
        firstName: target.firstName,
        middleName: target.middleName,
        surname: target.surname,
        nin: target.nin,
        email: target.email,
        phone: target.phone,
        role: 'Member',
        tier: target.shareTier,
        sharesTotal: 0,
        insuranceFundTotal: 0,
        registrationPaid: true,
        nextOfKinName: target.nokName || 'N/A',
        nextOfKinRelation: target.nokRelation || 'N/A',
        nextOfKinPhone: target.nokPhone || '+256 700 000000',
        joinedDate: new Date().toISOString().split('T')[0],
        status: 'Active',
        admissionNo: `M${String(count).padStart(4, '0')}`,
      };
      members.push(newMember);
      memberPasswords.set(newMember.id, 'GoldenRay@2026');
      target.assignedMemberId = newMember.id;

      recordMemberOnboardingPaymentsAndPops(
        newMember,
        {
          recordRegistrationFee: target.registrationFeePaid !== false,
          recordFirstWeekly: Boolean(
            target.initialSavingsPaid ||
              target.firstWeeklyContributionPopAttachment ||
              target.firstWeeklyContributionAmount ||
              target.treasurerValidated ||
              target.registrationFeePaid !== false
          ),
          paymentMethod: target.paymentMethod,
          membershipFeeAmount: target.registrationFeeAmount || REGISTRATION_FEE,
          membershipFeePaymentDate: target.paymentDate,
          membershipFeeReference: target.paymentReference,
          membershipFeePopAttachment: target.proofOfPaymentAttachment,
          firstWeeklyPaymentAmount: getShareTierAmount(target.shareTier),
          firstWeeklyPaymentDate: target.paymentDate,
          firstWeeklyPaymentReference: target.paymentReference
            ? `${target.paymentReference}-WK1`
            : undefined,
          firstWeeklyPopAttachment: target.firstWeeklyContributionPopAttachment,
        },
        {
          id: req.user?.id || SYSTEM_ADMIN_ID,
          name: req.user?.name || 'System Administrator',
          role: req.user?.role || 'System Admin',
        }
      );

      const onboardingYear = new Date().getFullYear();
      const nowIso = new Date().toISOString();
      if (target.codeOfConductSigned) {
        memberComplianceSignatures = [
          ...memberComplianceSignatures.filter(
            (s) => !(s.signerId === newMember.id && s.documentType === 'CODE_OF_CONDUCT' && s.complianceYear === onboardingYear)
          ),
          {
            id: `CMP-COC-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            documentType: 'CODE_OF_CONDUCT',
            documentTitle: CODE_OF_CONDUCT_DOCUMENT.title,
            documentVersion: CODE_OF_CONDUCT_DOCUMENT.version,
            complianceYear: onboardingYear,
            signingContext: 'New Member Onboarding',
            signerId: newMember.id,
            signerName: newMember.name,
            signerRole: newMember.role,
            signatureText: String(target.codeOfConductSignatureText || newMember.name).trim(),
            signatureImageUrl: target.codeOfConductSignatureImageUrl,
            signedAt: target.codeOfConductSignedAt || nowIso,
            verificationCode: `GRCH-COC-${onboardingYear}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            validationStatus: 'Pending_Validation',
          },
        ];
      }
      if (target.conflictOfInterestSigned) {
        memberComplianceSignatures = [
          ...memberComplianceSignatures.filter(
            (s) => !(s.signerId === newMember.id && s.documentType === 'CONFLICT_OF_INTEREST' && s.complianceYear === onboardingYear)
          ),
          {
            id: `CMP-COI-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            documentType: 'CONFLICT_OF_INTEREST',
            documentTitle: CONFLICT_OF_INTEREST_DOCUMENT.title,
            documentVersion: CONFLICT_OF_INTEREST_DOCUMENT.version,
            complianceYear: onboardingYear,
            signingContext: 'New Member Onboarding',
            signerId: newMember.id,
            signerName: newMember.name,
            signerRole: newMember.role,
            signatureText: String(target.conflictOfInterestSignatureText || newMember.name).trim(),
            signatureImageUrl: target.conflictOfInterestSignatureImageUrl,
            signedAt: target.conflictOfInterestSignedAt || nowIso,
            conflictDeclared: Boolean(target.conflictDeclared),
            conflictDetails: target.conflictDeclared
              ? String(target.conflictDetails || '').trim()
              : undefined,
            verificationCode: `GRCH-COI-${onboardingYear}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            validationStatus: 'Pending_Validation',
          },
        ];
      }
      if (target.codeOfConductSigned || target.conflictOfInterestSigned) {
        addNotification(
          'Onboarding Compliance Pending Validation',
          `${newMember.name} (${newMember.id}) was enrolled with signed Code of Conduct / COI declarations awaiting Treasurer / Compliance Officer validation.`,
          'general',
          'committee'
        );
      }
    }
  }

  recordAuditLog(req.user, 'MEMBER_UPDATED', `Membership application ${appId} advanced to ${target.workflowStage}.`);
  res.json({
    ok: true,
    generatedReceiptNumber,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.patch('/api/membership-apps/:id/decision', requireAuth, (req: AuthenticatedRequest, res) => {
  const appId = req.params.id;
  const idx = membershipApps.findIndex((a) => a.id === appId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  const { action, comment } = req.body;
  const target = membershipApps[idx];

  if (action === 'Reject') target.workflowStage = 'Rejected';
  else if (action === 'Decline') target.workflowStage = 'Declined';
  else if (action === 'Probation') target.workflowStage = 'On_Probation';
  else if (action === 'Send_Back') target.workflowStage = 'Returned_For_Fixes';
  else if (action === 'Restore_Review') target.workflowStage = 'Pending_Coordinator_Screening';
  else if (action === 'Void') target.workflowStage = 'Voided';
  else if (action === 'Waive') target.workflowStage = 'Waived';

  target.correctionComment = comment || target.correctionComment;
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Application decision on ${appId}: ${action} - ${comment}`);

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Membership Application
app.delete('/api/membership-apps/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete membership applications.' });
    return;
  }
  const appId = req.params.id;
  const target = membershipApps.find((a) => a.id === appId);
  if (!target) {
    res.status(404).json({ error: 'Membership application not found.' });
    return;
  }

  membershipApps = membershipApps.filter((a) => a.id !== appId);
  recordAuditLog(req.user, 'MEMBERSHIP_APP_ADMIN_DELETE', `System Admin removed application ${target.fullName} (${appId}).`);
  addNotification(
    'Membership Application Deleted',
    `System Admin removed application "${target.fullName}" (${appId}).`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// -------------------------------------------------------------
// Contributions & Vouchers Endpoints & Admin Deletion
// -------------------------------------------------------------
const normalizePaymentRef = (val?: string | null): string =>
  String(val || '').trim().toUpperCase().replace(/\s+/g, '');

const findDuplicatePaymentRef = (
  transactionId?: string | null,
  excludeContribId?: string
): { source: 'contribution' | 'loan_repayment'; memberName: string; date: string; ref: string } | null => {
  const cleanRef = normalizePaymentRef(transactionId);
  if (!cleanRef || cleanRef === 'N/A' || cleanRef === 'NA' || cleanRef === 'NONE') {
    return null;
  }
  const existingContrib = contributions.find(
    (c) => c.id !== excludeContribId && normalizePaymentRef(c.transactionId) === cleanRef
  );
  if (existingContrib) {
    return {
      source: 'contribution',
      memberName: existingContrib.memberName,
      date: existingContrib.date,
      ref: existingContrib.transactionId || cleanRef,
    };
  }
  for (const loan of loans) {
    const matchedRep = (loan.repayments || []).find(
      (r) => normalizePaymentRef(r.transactionId) === cleanRef
    );
    if (matchedRep) {
      return {
        source: 'loan_repayment',
        memberName: loan.borrowerName,
        date: matchedRep.date,
        ref: matchedRep.transactionId || cleanRef,
      };
    }
  }
  return null;
};

app.post('/api/contributions', requireAuth, (req: AuthenticatedRequest, res) => {
  const newContrib: Contribution = {
    penaltyAmount: 0,
    status: 'Verified',
    paymentMode: 'Bank Transfer',
    ...req.body,
  };

  const actorRole = req.user?.role || '';
  const canProxySubmit =
    isSystemAdmin(req) ||
    actorRole === 'Coordinator' ||
    actorRole === 'Secretary' ||
    actorRole === 'Treasurer' ||
    actorRole === 'Chairperson' ||
    actorRole === 'Vice Chairperson' ||
    Boolean(req.user?.effectiveRights?.manageFinanceAndVouchers);

  if (newContrib.memberId && req.user?.id && newContrib.memberId !== req.user.id && !canProxySubmit) {
    res.status(403).json({
      error: 'Restricted Authority: Only the Coordinator/Publicity Officer, Secretary, Treasurer, Chairperson, Vice Chairperson, or System Admin may submit contributions on behalf of another member.',
    });
    return;
  }

  const trimmedTxId = String(newContrib.transactionId || '').trim();
  if (trimmedTxId) {
    const dup = findDuplicatePaymentRef(trimmedTxId);
    if (dup) {
      res.status(409).json({
        error: `Duplicate Transaction ID / Reference Number rejected: "${trimmedTxId}" has already been submitted (${dup.memberName} on ${dup.date}). Please verify and enter a unique payment reference.`,
      });
      return;
    }
    newContrib.transactionId = trimmedTxId;
  }

  if (!newContrib.id) {
    newContrib.id = `CON-${Date.now().toString().slice(-5)}`;
  }
  if (!newContrib.receiptNumber) {
    newContrib.receiptNumber = `RCT-${Date.now().toString().slice(-6)}`;
  }
  newContrib.date = newContrib.date || new Date().toISOString().split('T')[0];
  if (req.user) {
    newContrib.submittedById = newContrib.submittedById || req.user.id;
    newContrib.submittedByName = newContrib.submittedByName || req.user.name;
    newContrib.submittedByRole =
      newContrib.submittedByRole || (req.user.role === 'Coordinator' ? 'Coordinator/Publicity Officer' : req.user.role);
  }

  const feeOnlyCategories = new Set([
    'Registration Fee',
    'Annual Retainer Fee',
    'Loan Processing Fee',
    'Meeting & Late Fine',
    'Loan Repayment',
    'Other Payment',
  ]);
  const isFeeOnly = Boolean(
    newContrib.voucherCategory && feeOnlyCategories.has(newContrib.voucherCategory)
  );
  if (isFeeOnly) {
    newContrib.shareAmount = 0;
    newContrib.insuranceAmount = 0;
    if (
      newContrib.voucherCategory === 'Meeting & Late Fine' &&
      !(Number(newContrib.penaltyAmount) > 0) &&
      Number(newContrib.amountPaid) > 0
    ) {
      newContrib.penaltyAmount = Number(newContrib.amountPaid) || 0;
    }
  } else {
    newContrib.shareAmount = Math.max(0, Number(newContrib.shareAmount) || 0);
    newContrib.insuranceAmount = Math.max(0, Number(newContrib.insuranceAmount) || 0);
    newContrib.penaltyAmount = Math.max(0, Number(newContrib.penaltyAmount) || 0);
  }

  contributions = [newContrib, ...contributions];

  // Credit member balances strictly per pool rules:
  // - Individual Wallet (sharesTotal): ONLY weekly share savings (+ shared investment profits)
  // - Specific Insurance Pool (insuranceFundTotal): ONLY weekly insurance fee
  // - SACCO Pool (registration fees, fines/penalties, retainers, loan processing fees): NEVER added to sharesTotal or insuranceFundTotal
  const targetMember = members.find((m) => m.id === newContrib.memberId);
  if (targetMember) {
    if (!isFeeOnly) {
      targetMember.sharesTotal = (targetMember.sharesTotal || 0) + (newContrib.shareAmount || 0);
      targetMember.insuranceFundTotal =
        (targetMember.insuranceFundTotal || 0) + (newContrib.insuranceAmount || 0);
    } else if (newContrib.voucherCategory === 'Registration Fee') {
      targetMember.registrationPaid = true;
      targetMember.membershipFeeAmount =
        newContrib.amountPaid ?? targetMember.membershipFeeAmount ?? REGISTRATION_FEE;
    } else if (newContrib.voucherCategory === 'Annual Retainer Fee') {
      targetMember.retainerPaidYear =
        newContrib.retainerYear || newContrib.date.slice(0, 4);
      targetMember.retainerPaidDate = newContrib.date;
      targetMember.retainerAmountPaid =
        newContrib.amountPaid ?? targetMember.retainerAmountPaid;
    }
  }

  const onBehalfNote =
    req.user && newContrib.memberId !== req.user.id
      ? ` (submitted on behalf by ${newContrib.submittedByRole}: ${req.user.name})`
      : '';
  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Contribution recorded for ${newContrib.memberName}${onBehalfNote}.`,
    newContrib.memberId
  );
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/contributions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const contribId = req.params.id;
  const idx = contributions.findIndex((c) => c.id === contribId);
  if (idx === -1) {
    res.status(404).json({ error: 'Contribution not found.' });
    return;
  }
  if (typeof req.body?.transactionId === 'string') {
    const trimmedTxId = req.body.transactionId.trim();
    if (trimmedTxId) {
      const dup = findDuplicatePaymentRef(trimmedTxId, contribId);
      if (dup) {
        res.status(409).json({
          error: `Duplicate Transaction ID / Reference Number rejected: "${trimmedTxId}" has already been submitted (${dup.memberName} on ${dup.date}).`,
        });
        return;
      }
      req.body.transactionId = trimmedTxId;
    }
  }
  const existing = contributions[idx];
  const merged: Contribution = { ...existing, ...req.body };
  const feeOnlyCategories = new Set([
    'Registration Fee',
    'Annual Retainer Fee',
    'Loan Processing Fee',
    'Meeting & Late Fine',
    'Loan Repayment',
    'Other Payment',
  ]);
  if (merged.voucherCategory && feeOnlyCategories.has(merged.voucherCategory)) {
    merged.shareAmount = 0;
    merged.insuranceAmount = 0;
  }
  const shareDelta = (merged.shareAmount || 0) - (existing.shareAmount || 0);
  const insDelta = (merged.insuranceAmount || 0) - (existing.insuranceAmount || 0);
  contributions[idx] = merged;
  const targetMember = members.find((m) => m.id === merged.memberId);
  if (targetMember && (shareDelta !== 0 || insDelta !== 0)) {
    targetMember.sharesTotal = Math.max(0, (targetMember.sharesTotal || 0) + shareDelta);
    targetMember.insuranceFundTotal = Math.max(0, (targetMember.insuranceFundTotal || 0) + insDelta);
  }
  recordAuditLog(req.user, 'CONTRIBUTION_VOUCHER_ADMIN_EDIT', `Contribution ${contribId} details updated.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Contribution / Payment Voucher
app.delete('/api/contributions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete contributions & vouchers.' });
    return;
  }
  const contribId = req.params.id;
  const target = contributions.find((c) => c.id === contribId);
  if (!target) {
    res.status(404).json({ error: 'Contribution not found.' });
    return;
  }

  // Deduct previously credited amounts from member if active
  const targetMember = members.find((m) => m.id === target.memberId);
  if (targetMember) {
    targetMember.sharesTotal = Math.max(0, (targetMember.sharesTotal || 0) - (target.shareAmount || 0));
    targetMember.insuranceFundTotal = Math.max(0, (targetMember.insuranceFundTotal || 0) - (target.insuranceAmount || 0));
  }
  if (target.loanId && target.voucherCategory === 'Loan Repayment') {
    const linkedLoan = loans.find((l) => l.id === target.loanId);
    if (linkedLoan) {
      linkedLoan.totalRepaid = Math.max(0, (linkedLoan.totalRepaid || 0) - (target.amountPaid || 0));
    }
  }

  contributions = contributions.filter((c) => c.id !== contribId);
  recordAuditLog(req.user, 'CONTRIBUTION_VOUCHER_ADMIN_DELETE', `System Admin deleted contribution/voucher ${contribId}.`, target.memberId);
  addNotification(
    'Payment Voucher Deleted',
    `System Admin deleted payment voucher/receipt #${target.receiptNumber} (${target.id}) for ${target.memberName}.`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/contributions/:contribId/resend-sms-receipt', requireAuth, (req: AuthenticatedRequest, res) => {
  const contribId = req.params.contribId;
  const target = contributions.find((c) => c.id === contribId);
  if (!target) {
    res.status(404).json({ error: 'Contribution not found.' });
    return;
  }

  smsLogs.push({
    id: `SMS-${Date.now()}`,
    memberId: target.memberId,
    recipientName: target.memberName,
    recipientPhone: '+256 700 000000',
    eventType: 'Payment_Receipt',
    referenceId: target.id,
    message: `${getSaccoBrand().name} Receipt #${target.receiptNumber}: UGX ${((target.shareAmount || 0) + (target.insuranceAmount || 0)).toLocaleString()} confirmed.`,
    sentAt: new Date().toISOString(),
    deliveryChannel: 'SMS Gateway',
    status: 'Delivered',
    providerMode: 'Local_SACCO_Outbox',
  });

  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Loans Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/loans', requireAuth, (req: AuthenticatedRequest, res) => {
  if (isManagementAccountRequest(req)) {
    res.status(403).json({
      error:
        'Governance Restriction: Management accounts cannot apply for loans. Management mandate is restricted to reviewing and approving applications and claims.',
    });
    return;
  }
  const newLoan: Loan = req.body;
  if (!newLoan.id) {
    newLoan.id = `LN-${Date.now().toString().slice(-5)}`;
  }
  newLoan.workflowStage = newLoan.workflowStage || 'Pending_Guarantor';
  newLoan.applicationDate = newLoan.applicationDate || new Date().toISOString().split('T')[0];
  newLoan.totalRepaid = newLoan.totalRepaid || 0;

  loans = [newLoan, ...loans];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Loan application submitted for ${newLoan.borrowerName}.`, newLoan.borrowerId);
  addNotification('Loan Application Submitted', `Loan request ${newLoan.id} (UGX ${newLoan.amountRequested.toLocaleString()}) submitted by ${newLoan.borrowerName}.`, 'loan', 'committee');

  res.json({
    ok: true,
    issuedApplicationId: newLoan.id,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.put('/api/loans/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const loanId = req.params.id;
  const idx = loans.findIndex((l) => l.id === loanId);
  if (idx === -1) {
    res.status(404).json({ error: 'Loan not found.' });
    return;
  }
  loans[idx] = { ...loans[idx], ...req.body };
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Loan application ${loanId} details updated.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/loans/:id/stage', requireAuth, (req: AuthenticatedRequest, res) => {
  const loanId = req.params.id;
  const idx = loans.findIndex((l) => l.id === loanId);
  if (idx === -1) {
    res.status(404).json({ error: 'Loan not found.' });
    return;
  }

  const { stage, approvals, guarantorAttachments } = req.body;
  const target = loans[idx];
  target.workflowStage = stage || target.workflowStage;

  if (guarantorAttachments && Array.isArray(guarantorAttachments)) {
    target.attachments = [...(target.attachments || []), ...guarantorAttachments];
  }

  if (approvals?.guarantor) {
    target.guarantorApproved = true;
  }
  if (approvals?.treasurer) {
    target.treasurerValidated = true;
  }
  if (approvals?.viceChairperson) {
    target.viceChairpersonApproved = true;
    target.viceChairpersonApprovedDate = new Date().toISOString().split('T')[0];
  }

  // When final approval happens, disbursement date is set and loan starts running
  if (stage === 'Completed' || stage === 'Processing_Form_Issued' || approvals?.chairperson || (approvals?.viceChairperson && target.borrowerRole === 'Chairperson')) {
    const today = new Date().toISOString().split('T')[0];
    if (approvals?.chairperson) {
      target.chairpersonApproved = true;
      target.chairpersonApprovedDate = today;
    }
    target.decisionDate = today;
    target.disbursementDate = today;
    if (stage === 'Completed') target.workflowStage = 'Completed';
  }

  recordAuditLog(req.user, 'MEMBER_UPDATED', `Loan stage advanced to ${target.workflowStage} for ${loanId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/loans/:id/decision', requireAuth, (req: AuthenticatedRequest, res) => {
  const loanId = req.params.id;
  const idx = loans.findIndex((l) => l.id === loanId);
  if (idx === -1) {
    res.status(404).json({ error: 'Loan not found.' });
    return;
  }

  const { action, comment } = req.body;
  const target = loans[idx];

  if (action === 'Reject') target.workflowStage = 'Rejected';
  else if (action === 'Decline') target.workflowStage = 'Declined';
  else if (action === 'Waive') target.workflowStage = 'Waived';
  else if (action === 'Send_Back') target.workflowStage = 'Returned_For_Correction';
  else if (action === 'Void') target.workflowStage = 'Voided';

  target.correctionComment = comment || target.correctionComment;
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Loan decision on ${loanId}: ${action} - ${comment}`);

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Loan
app.delete('/api/loans/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete loans.' });
    return;
  }
  const loanId = req.params.id;
  const target = loans.find((l) => l.id === loanId);
  if (!target) {
    res.status(404).json({ error: 'Loan not found.' });
    return;
  }

  loans = loans.filter((l) => l.id !== loanId);
  recordAuditLog(req.user, 'LOAN_APP_ADMIN_DELETE', `System Admin removed loan ${loanId} for ${target.borrowerName}.`);
  addNotification(
    'Loan Record Deleted',
    `System Admin removed loan "${target.id}" (UGX ${target.amountRequested.toLocaleString()}) for ${target.borrowerName}.`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/loans/:id/repayments', requireAuth, (req: AuthenticatedRequest, res) => {
  const actorRole = req.user?.role || '';
  const canRecordRepayment =
    isEffectiveSystemAdmin(req) ||
    actorRole === 'Treasurer' ||
    actorRole === 'Chairperson' ||
    actorRole === 'Vice Chairperson' ||
    actorRole === 'Secretary' ||
    actorRole === 'Coordinator' ||
    Boolean(req.user?.effectiveRights?.manageFinanceAndVouchers);
  if (!canRecordRepayment) {
    res.status(403).json({
      error: 'Restricted Authority: Only authorized finance or Management Committee officers may post loan repayments.',
    });
    return;
  }

  const loanId = req.params.id;
  const target = loans.find((l) => l.id === loanId);
  if (!target) {
    res.status(404).json({ error: 'Loan not found.' });
    return;
  }

  if (
    target.workflowStage === 'Rejected' ||
    target.workflowStage === 'Voided' ||
    target.workflowStage === 'Declined' ||
    target.workflowStage === 'Waived'
  ) {
    res.status(400).json({ error: `Cannot record repayment on a ${target.workflowStage.toLowerCase()} loan.` });
    return;
  }
  if (!target.chairpersonApproved && target.workflowStage !== 'Processing_Form_Issued' && target.workflowStage !== 'Completed') {
    res.status(400).json({ error: 'Cannot record repayment before the loan has received final approval and disbursement.' });
    return;
  }

  const { amount, paymentMode, repaymentDate, transactionId, notes, proofAttachment } = req.body || {};
  const repaidAmt = Number(amount);
  if (!Number.isFinite(repaidAmt) || repaidAmt <= 0) {
    res.status(400).json({ error: 'Repayment amount must be a valid positive number.' });
    return;
  }
  const trimmedTxId = String(transactionId || '').trim();
  if (trimmedTxId) {
    const dup = findDuplicatePaymentRef(trimmedTxId);
    if (dup) {
      res.status(409).json({
        error: `Duplicate Transaction ID / Reference Number rejected: "${trimmedTxId}" has already been posted (${dup.memberName} on ${dup.date}).`,
      });
      return;
    }
  }
  const now = new Date();
  const payDate =
    typeof repaymentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(repaymentDate)
      ? repaymentDate
      : now.toISOString().split('T')[0];
  const payTime = now.toTimeString().slice(0, 5);

  target.totalRepaid = (target.totalRepaid || 0) + Math.round(repaidAmt);

  const totals = getLoanTotals(target);
  const completed = totals.outstandingBalance <= 0;
  if (completed) {
    target.workflowStage = 'Completed';
  }

  const receiptNum = `RCT-REP-${Date.now().toString().slice(-5)}`;
  const repRecord: LoanRepaymentRecord = {
    id: `LREP-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    loanId,
    amount: repaidAmt,
    date: payDate,
    paymentTime: payTime,
    paymentMode: paymentMode || 'Bank Transfer',
    receiptNumber: receiptNum,
    transactionId: transactionId || undefined,
    notes: notes || undefined,
    proofAttachment: proofAttachment || undefined,
    recordedBy: req.user?.name || 'Treasurer',
    submittedById: req.user?.id,
    submittedByRole: req.user?.role,
    outstandingBalanceAfter: totals.outstandingBalance,
  };
  target.repayments = [repRecord, ...(Array.isArray(target.repayments) ? target.repayments : [])];

  // Record repayment contribution voucher
  contributions = [
    {
      id: `CON-REP-${Date.now()}`,
      memberId: target.borrowerId || 'MEMBER',
      memberName: target.borrowerName,
      date: payDate,
      paymentTime: payTime,
      shareAmount: 0,
      insuranceAmount: 0,
      penaltyAmount: 0,
      amountPaid: repaidAmt,
      paymentMode: paymentMode || 'Bank Transfer',
      transactionId: transactionId || undefined,
      proofAttachment: proofAttachment || undefined,
      proofOfPaymentUrl: proofAttachment?.name || 'Loan_Repayment_Ledger.pdf',
      receiverName: req.user?.name || 'Treasurer',
      receiptNumber: receiptNum,
      status: 'Verified',
      voucherCategory: 'Loan Repayment',
      loanId,
      paymentDescription: notes || `Loan repayment toward ${loanId} (Bal: UGX ${totals.outstandingBalance.toLocaleString()})`,
    },
    ...contributions,
  ];

  // Notify both Treasurer/Committee and the individual borrowing member
  const msg = `Loan repayment of UGX ${repaidAmt.toLocaleString()} recorded for ${target.borrowerName} (${loanId}, Receipt ${receiptNum}). Remaining balance: UGX ${totals.outstandingBalance.toLocaleString()}${completed ? ' — Loan Fully Settled!' : ''}.`;
  addNotification('Loan Repayment Update', msg, 'loan', 'committee');
  if (target.borrowerId) {
    addNotification(
      completed ? 'Loan Fully Settled' : 'Loan Repayment Received',
      `Your repayment of UGX ${repaidAmt.toLocaleString()} on loan ${loanId} (Receipt ${receiptNum}) has been recorded by ${req.user?.name || 'Treasurer'}. Updated balance: UGX ${totals.outstandingBalance.toLocaleString()}.`,
      'loan',
      'all',
      target.borrowerId
    );
  }

  recordAuditLog(req.user, 'MEMBER_UPDATED', msg, target.borrowerId);
  res.json({
    ok: true,
    repaymentSummary: {
      outstandingBalance: totals.outstandingBalance,
      totalRepaid: target.totalRepaid,
      creditedAmount: repaidAmt,
      receiptNumber: receiptNum,
      completed,
      repaymentRecord: repRecord,
    },
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.get('/api/loans/penalty-policy', (req, res) => {
  res.json({ policy: loanPenaltyPolicy });
});

app.post('/api/loans/penalty-policy', requireAuth, (req: AuthenticatedRequest, res) => {
  loanPenaltyPolicy = { ...loanPenaltyPolicy, ...req.body, lastScanAt: new Date().toISOString().split('T')[0] };
  recordAuditLog(req.user, 'MEMBER_UPDATED', 'Updated loan penalty policy configuration.');
  res.json({
    ok: true,
    policy: loanPenaltyPolicy,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/loans/penalties/scan', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    scannedLoansCount: loans.length,
    penalizedCount: 0,
    totalPenaltiesAdded: 0,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/loans/due-reminders/scan', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    checkedAlertsCount: loans.length,
    triggeredCount: 0,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Welfare Claims & Expenditures Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/welfare', requireAuth, (req: AuthenticatedRequest, res) => {
  if (isManagementAccountRequest(req)) {
    res.status(403).json({
      error:
        'Governance Restriction: Management accounts cannot apply for welfare claims. Management mandate is restricted to reviewing and approving applications and claims.',
    });
    return;
  }
  const newClaim: WelfareClaim = req.body;
  if (!newClaim.id) {
    newClaim.id = `WEL-${Date.now().toString().slice(-4)}`;
  }
  newClaim.workflowStage = newClaim.workflowStage || 'Pending_Coordinator';
  newClaim.occurrenceDate = newClaim.occurrenceDate || new Date().toISOString().split('T')[0];

  welfareClaims = [newClaim, ...welfareClaims];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Welfare claim submitted for ${newClaim.memberName}.`, newClaim.memberId);
  addNotification('Welfare Claim Submitted', `Welfare claim ${newClaim.id} submitted for ${newClaim.memberName}.`, 'welfare', 'committee');

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.put('/api/welfare/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const claimId = req.params.id;
  const idx = welfareClaims.findIndex((w) => w.id === claimId);
  if (idx === -1) {
    res.status(404).json({ error: 'Claim not found.' });
    return;
  }
  welfareClaims[idx] = { ...welfareClaims[idx], ...req.body };
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Updated welfare claim ${claimId} details.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/welfare/:id/stage', requireAuth, (req: AuthenticatedRequest, res) => {
  const claimId = req.params.id;
  const idx = welfareClaims.findIndex((w) => w.id === claimId);
  if (idx === -1) {
    res.status(404).json({ error: 'Claim not found.' });
    return;
  }

  const { stage, approvals } = req.body;
  const target = welfareClaims[idx];
  target.workflowStage = stage || target.workflowStage;

  if (stage === 'Approved_Paid' || approvals?.chairperson) {
    target.workflowStage = 'Approved_Paid';
  }

  recordAuditLog(req.user, 'MEMBER_UPDATED', `Welfare claim stage advanced to ${target.workflowStage} for ${claimId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/welfare/:id/decision', requireAuth, (req: AuthenticatedRequest, res) => {
  const claimId = req.params.id;
  const idx = welfareClaims.findIndex((w) => w.id === claimId);
  if (idx === -1) {
    res.status(404).json({ error: 'Claim not found.' });
    return;
  }

  const { action, comment } = req.body;
  const target = welfareClaims[idx];

  if (action === 'Send_Back') target.workflowStage = 'Returned_For_Correction';
  else if (action === 'Void') target.workflowStage = 'Voided';
  else if (action === 'Waive') target.workflowStage = 'Waived';
  else if (action === 'Decline') target.workflowStage = 'Declined';

  target.correctionComment = comment || target.correctionComment;
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Welfare decision on ${claimId}: ${action} - ${comment}`);

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Welfare Claim
app.delete('/api/welfare/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete welfare claims.' });
    return;
  }
  const claimId = req.params.id;
  const target = welfareClaims.find((w) => w.id === claimId);
  if (!target) {
    res.status(404).json({ error: 'Welfare claim not found.' });
    return;
  }

  welfareClaims = welfareClaims.filter((w) => w.id !== claimId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed welfare claim ${claimId}.`);
  addNotification(
    'Welfare Claim Deleted',
    `System Admin removed welfare claim "${target.id}" (${target.eventType}) for ${target.memberName}.`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/welfare-expenditures', requireAuth, (req: AuthenticatedRequest, res) => {
  const actorRole = (req.trueUser?.role || req.user?.role || '') as string;
  const isMgmtCommitteeActor =
    isSystemAdmin(req) ||
    COMMITTEE_ROLES.includes(actorRole as MemberRole) ||
    actorRole === 'Coordinator/Publicity Officer';
  if (!isMgmtCommitteeActor) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee members can submit SACCO expenditures.',
    });
    return;
  }
  const newExp: WelfareExpenditure = {
    ...req.body,
    id: `WEXP-${Date.now().toString().slice(-5)}`,
    recordedById: req.user?.id || req.body?.recordedById || 'COMMITTEE',
    recordedByName: req.user?.name || req.body?.recordedByName || 'Management Committee',
    createdAt: new Date().toISOString(),
  };
  welfareExpenditures = [newExp, ...welfareExpenditures];
  recordAuditLog(req.user, 'WELFARE_EXPENDITURE_RECORDED', `Recorded welfare expenditure: ${newExp.title}`);
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// System Admin ONLY: Delete Welfare Expenditure
app.delete('/api/welfare-expenditures/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete welfare expenditures.' });
    return;
  }
  const expId = req.params.id;
  const target = welfareExpenditures.find((e) => e.id === expId);
  if (!target) {
    res.status(404).json({ error: 'Welfare expenditure not found.' });
    return;
  }

  welfareExpenditures = welfareExpenditures.filter((e) => e.id !== expId);
  recordAuditLog(req.user, 'WELFARE_EXPENDITURE_DELETED', `System Admin deleted welfare expenditure ${expId}.`);
  addNotification(
    'Welfare Expenditure Deleted',
    `System Admin deleted welfare expenditure "${target.title}" (UGX ${target.amount.toLocaleString()}).`,
    'general',
    'committee'
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// -------------------------------------------------------------
// Savings Mandates Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/savings-mandates', requireAuth, (req: AuthenticatedRequest, res) => {
  const mandatePayload: MonthlySavingsMandate = {
    ...req.body,
    id: `MAN-${Date.now().toString().slice(-4)}`,
    status: 'Active',
    createdAt: new Date().toISOString().split('T')[0],
  };
  savingsMandates = [mandatePayload, ...savingsMandates.filter((s) => s.memberId !== mandatePayload.memberId)];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Savings mandate configured for member ${mandatePayload.memberId}.`, mandatePayload.memberId);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/savings-mandates/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const mandateId = req.params.id;
  const idx = savingsMandates.findIndex((s) => s.id === mandateId);
  if (idx === -1) {
    res.status(404).json({ error: 'Mandate not found.' });
    return;
  }
  savingsMandates[idx] = { ...savingsMandates[idx], ...req.body };
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Savings Mandate
app.delete('/api/savings-mandates/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete savings mandates.' });
    return;
  }
  const mandateId = req.params.id;
  savingsMandates = savingsMandates.filter((s) => s.id !== mandateId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed mandate ${mandateId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/savings-mandates/check-defaults', requireAuth, (req: AuthenticatedRequest, res) => {
  let alertsCount = 0;
  for (const m of savingsMandates) {
    const evalResult = evaluateMandateProgress(m, contributions);
    if (evalResult.consecutiveMissedMonths >= 2) {
      alertsCount += 1;
    }
  }
  res.json({
    alertsTriggeredCount: alertsCount,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Investments Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/investments', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isManagementCommittee(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee officers can add investment ventures.',
    });
    return;
  }
  if (req.accountMode === 'member' && !isSystemAdmin(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Management Committee members cannot add investments from their member accounts. Please switch to your Management Account to manage SACCO investments.',
    });
    return;
  }
  const newInv: Investment = req.body;
  if (!newInv.id) {
    newInv.id = `INV-${Date.now().toString().slice(-4)}`;
  }
  newInv.profit = newInv.profit || 0;
  newInv.depreciationAmount = newInv.depreciationAmount || 0;
  newInv.damagesLossAmount = newInv.damagesLossAmount || 0;

  investments = [newInv, ...investments];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Recorded investment project ${newInv.name}.`);
  addNotification('New Investment Venture', `Investment venture "${newInv.name}" (UGX ${newInv.capital.toLocaleString()}) created.`, 'general', 'all');

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Investment Venture
app.delete('/api/investments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete investment ventures.' });
    return;
  }
  const invId = req.params.id;
  const target = investments.find((i) => i.id === invId);
  if (!target) {
    res.status(404).json({ error: 'Investment venture not found.' });
    return;
  }

  investments = investments.filter((i) => i.id !== invId);
  investmentReturns = investmentReturns.filter((r) => r.investmentId !== invId);

  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed investment ${target.name} (${invId}).`);
  addNotification(
    'Investment Venture Deleted',
    `System Admin removed investment venture "${target.name}" (${target.id}, UGX ${target.capital.toLocaleString()}).`,
    'general',
    'committee'
  );

  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/investments/:id/roi', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isManagementCommittee(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee officers can record investment returns.',
    });
    return;
  }
  if (req.accountMode === 'member' && !isSystemAdmin(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Management Committee members cannot manage investments from their member accounts. Please switch to your Management Account.',
    });
    return;
  }
  const invId = req.params.id;
  const target = investments.find((i) => i.id === invId);
  if (!target) {
    res.status(404).json({ error: 'Investment venture not found.' });
    return;
  }

  const { profitAmount, distributeEquallyNow } = req.body;
  const addedProfit = Number(profitAmount) || 0;
  target.profit = (target.profit || 0) + addedProfit;

  const activeMembers = members.filter((m) => m.id !== SYSTEM_ADMIN_ID && m.status === 'Active');
  const count = activeMembers.length || 1;
  const equalShare = Math.floor(addedProfit / count);

  investmentReturns = [
    {
      id: `RET-${Date.now()}`,
      investmentId: invId,
      investmentName: target.name,
      recordedAt: new Date().toISOString().split('T')[0],
      recordedById: req.user?.id || SYSTEM_ADMIN_ID,
      recordedByName: req.user?.name || 'Treasurer',
      capitalBase: target.capital,
      inputMode: 'Profit_Amount',
      roiRatePct: target.capital > 0 ? (addedProfit / target.capital) * 100 : 0,
      profitAmount: addedProfit,
      eligibleMembersCount: count,
      equalSharePerMember: equalShare,
      distributedImmediately: Boolean(distributeEquallyNow),
    },
    ...investmentReturns,
  ];

  if (distributeEquallyNow && addedProfit > 0) {
    for (const m of activeMembers) {
      m.sharesTotal = (m.sharesTotal || 0) + equalShare;
    }
  }

  recordAuditLog(req.user, 'ROI_RETURN_RECORDED', `Recorded ROI profit return of UGX ${addedProfit.toLocaleString()} for ${target.name}.`);
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/investments/:id/depreciation-damages', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isManagementCommittee(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee officers can record asset wear or damages.',
    });
    return;
  }
  if (req.accountMode === 'member' && !isSystemAdmin(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Management Committee members cannot manage investments from their member accounts. Please switch to your Management Account.',
    });
    return;
  }
  const invId = req.params.id;
  const target = investments.find((i) => i.id === invId);
  if (!target) {
    res.status(404).json({ error: 'Investment venture not found.' });
    return;
  }

  const { mode, depreciationAmount, damagesLossAmount } = req.body;
  if (mode === 'add') {
    target.depreciationAmount = (target.depreciationAmount || 0) + (Number(depreciationAmount) || 0);
    target.damagesLossAmount = (target.damagesLossAmount || 0) + (Number(damagesLossAmount) || 0);
  } else {
    target.depreciationAmount = Number(depreciationAmount) || 0;
    target.damagesLossAmount = Number(damagesLossAmount) || 0;
  }

  recordAuditLog(req.user, 'INVESTMENT_DEPRECIATION_DAMAGES_UPDATED', `Updated asset depreciation and damages loss for ${target.name}.`);
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/investments/distribute-equal', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isManagementCommittee(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee officers can distribute investment profits.',
    });
    return;
  }
  if (req.accountMode === 'member' && !isSystemAdmin(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Management Committee members cannot distribute investments from their member accounts. Please switch to your Management Account.',
    });
    return;
  }
  const { title, totalProfitPool, creditMode, notes } = req.body;
  const pool = Number(totalProfitPool) || 0;
  const activeMembers = members.filter((m) => m.id !== SYSTEM_ADMIN_ID && m.status === 'Active');
  const perMember = Math.floor(pool / (activeMembers.length || 1));

  if (creditMode === 'Credit_Member_Shares') {
    for (const m of activeMembers) {
      m.sharesTotal = (m.sharesTotal || 0) + perMember;
    }
  }

  equalProfitDistributions = [
    {
      id: `DIST-${Date.now()}`,
      title: title || 'Equal Profit Distribution',
      totalProfitPool: pool,
      eligibleMembersCount: activeMembers.length,
      equalSharePerMember: perMember,
      distributedAt: new Date().toISOString().split('T')[0],
      distributedById: req.user?.id || SYSTEM_ADMIN_ID,
      distributedByName: req.user?.name || 'Treasurer',
      creditMode: creditMode || 'Credit_Member_Shares',
      notes,
      allocations: activeMembers.map((m) => ({
        memberId: m.id,
        memberName: m.name,
        role: m.role,
        tier: m.tier,
        equalAmount: perMember,
      })),
    },
    ...equalProfitDistributions,
  ];

  recordAuditLog(req.user, 'EQUAL_PROFIT_DISTRIBUTED', `Distributed UGX ${pool.toLocaleString()} equally.`);
  addNotification('Equal Profit Sharing Distributed', `UGX ${pool.toLocaleString()} distributed equally (UGX ${perMember.toLocaleString()} each to ${activeMembers.length} active members).`, 'general', 'all');

  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Member Rights & Loyalty Awards
// -------------------------------------------------------------
app.put('/api/admin/member-rights/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req) && req.user?.role !== 'Chairperson') {
    res.status(403).json({ error: 'Only System Admin or Chairperson can modify access rights.' });
    return;
  }
  const memberId = req.params.id;
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const { rights, role, resetToRoleDefaults } = req.body;
  if (role && role !== target.role) {
    if (
      !isSystemAdmin(req) &&
      (COMMITTEE_ROLES.includes(role as MemberRole) ||
        COMMITTEE_ROLES.includes(target.role as MemberRole))
    ) {
      res.status(403).json({
        error: 'Restricted Authority: Only the System Administrator reserves the right to assign Management Committee roles.',
      });
      return;
    }
    target.role = role;
  }
  if (resetToRoleDefaults) {
    target.effectiveRights = undefined;
  } else if (rights) {
    target.effectiveRights = {
      ...(target.effectiveRights || {}),
      ...rights,
      accessDocumentVault: isDocumentVaultAuthorizedRole(target.role)
        ? Boolean(rights.accessDocumentVault ?? target.effectiveRights?.accessDocumentVault ?? true)
        : false,
    };
  }

  recordAuditLog(req.user, 'MEMBER_RIGHTS_UPDATED', `Updated governance rights/role for ${memberId}.`, memberId);
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/loyalty/celebrate/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = req.params.id;
  const target = members.find((m) => m.id === memberId);
  const senderName = req.user?.name || 'SACCO Member';
  const { badgeTitle, message } = req.body;

  addNotification(
    `🏆 Member Milestone Congratulated: ${target?.name || memberId}`,
    `${senderName} congratulated ${target?.name} on achieving "${badgeTitle || 'Loyalty Milestone'}": "${message || 'Keep inspiring our cooperative!'}"`,
    'general',
    'all',
    memberId
  );

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/loyalty/awards', requireAuth, (req: AuthenticatedRequest, res) => {
  const { memberId, badgeTitle, tier, message } = req.body;
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  customLoyaltyAwards = [
    {
      id: `AWARD-${Date.now()}`,
      memberId,
      memberName: target.name,
      badgeTitle,
      tier,
      message,
      awardedById: req.user?.id || SYSTEM_ADMIN_ID,
      awardedByName: req.user?.name || 'System Admin',
      awardedAt: new Date().toISOString().split('T')[0],
    },
    ...customLoyaltyAwards,
  ];

  recordAuditLog(req.user, 'LOYALTY_BADGE_AWARDED', `Conferred award "${badgeTitle}" on ${target.name}.`, memberId, target.name);
  addNotification(
    `🎖️ Special Loyalty Award: ${badgeTitle}`,
    `Management Committee conferred "${badgeTitle}" on ${target.name}: ${message}`,
    'general',
    'all',
    memberId
  );

  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// Messages & Notifications
// -------------------------------------------------------------
app.post('/api/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  const newMsg: InternalMessage = {
    ...req.body,
    id: `MSG-${Date.now()}`,
    senderId: req.user?.id || 'MEMBER',
    senderName: req.user?.name || 'SACCO Member',
    date: new Date().toISOString().split('T')[0],
    read: false,
  };
  messages = [newMsg, ...messages];
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.patch('/api/messages/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const msgId = req.params.id;
  const target = messages.find((m) => m.id === msgId);
  if (target) target.read = true;
  res.json({ ok: true });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const notifId = req.params.id;
  const target = notifications.find((n) => n.id === notifId);
  if (target) target.read = true;
  res.json({ ok: true });
});

app.delete('/api/messages/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete messages.' });
    return;
  }
  const msgId = req.params.id;
  messages = messages.filter((m) => m.id !== msgId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin deleted message ${msgId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.delete('/api/notifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete notifications.' });
    return;
  }
  const notifId = req.params.id;
  notifications = notifications.filter((n) => n.id !== notifId);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.delete('/api/loyalty/awards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete loyalty awards.' });
    return;
  }
  const awardId = req.params.id;
  customLoyaltyAwards = customLoyaltyAwards.filter((a) => a.id !== awardId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin deleted loyalty award ${awardId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.delete('/api/audit-logs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete audit log entries.' });
    return;
  }
  const logId = req.params.id;
  governanceAuditLogs = governanceAuditLogs.filter((l) => l.id !== logId);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// -------------------------------------------------------------
// Meetings Endpoints & Admin Deletion
// -------------------------------------------------------------
app.post('/api/meetings', requireAuth, (req: AuthenticatedRequest, res) => {
  const newMeeting: Meeting = req.body;
  if (!newMeeting.id) {
    newMeeting.id = `MTG-${Date.now().toString().slice(-4)}`;
  }
  meetings = [newMeeting, ...meetings];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Scheduled meeting: ${newMeeting.title}`);
  addNotification('SACCO Meeting Scheduled', `Meeting "${newMeeting.title}" scheduled for ${newMeeting.date} (${newMeeting.mode}).`, 'meeting', 'all');
  ensurePostAgmRatificationCycle(newMeeting, req.user);

  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.patch('/api/meetings/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const meetingId = req.params.id;
  const idx = meetings.findIndex((m) => m.id === meetingId);
  if (idx === -1) {
    res.status(404).json({ error: 'Meeting not found.' });
    return;
  }
  meetings[idx] = { ...meetings[idx], ...req.body };
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Meeting ${meetingId} details updated.`);
  ensurePostAgmRatificationCycle(meetings[idx], req.user);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Meeting
app.delete('/api/meetings/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete meetings.' });
    return;
  }
  const meetingId = req.params.id;
  meetings = meetings.filter((m) => m.id !== meetingId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin deleted meeting ${meetingId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// Calendar Events Endpoints & System Admin Deletion
app.post('/api/calendar-events', requireAuth, (req: AuthenticatedRequest, res) => {
  const { title, date, category, description, location, id } = req.body || {};
  if (!title || !date) {
    res.status(400).json({ error: 'Event title and date are required.' });
    return;
  }
  const newEv: CalendarCustomEvent = {
    id: id || `custom-${Date.now()}`,
    title: String(title).trim(),
    date: String(date),
    category: (category as CalendarCustomEvent['category']) || 'Meeting',
    description: String(description || 'Scheduled SACCO event.').trim(),
    location: String(location || getSaccoBrand().location).trim(),
  };
  calendarEvents = [newEv, ...calendarEvents.filter((ev) => ev.id !== newEv.id)];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Scheduled calendar event: ${newEv.title} (${newEv.date})`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.delete('/api/calendar-events/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete calendar events.' });
    return;
  }
  const eventId = req.params.id;
  calendarEvents = calendarEvents.filter((ev) => ev.id !== eventId);
  if (!dismissedCalendarEventIds.includes(eventId)) {
    dismissedCalendarEventIds = [...dismissedCalendarEventIds, eventId];
  }
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin deleted calendar event ${eventId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/calendar-events/dismiss', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete calendar events.' });
    return;
  }
  const eventId = String(req.body?.eventId || '').trim();
  if (!eventId) {
    res.status(400).json({ error: 'eventId is required.' });
    return;
  }
  if (!dismissedCalendarEventIds.includes(eventId)) {
    dismissedCalendarEventIds = [...dismissedCalendarEventIds, eventId];
  }
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed recurring/milestone calendar event ${eventId}.`);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/meetings/:id/send-committee-alert', requireAuth, (req: AuthenticatedRequest, res) => {
  const meetingId = req.params.id;
  const target = meetings.find((m) => m.id === meetingId);
  const note = req.body.customNote || '';
  addNotification(
    'Urgent Committee Meeting Notice',
    `Notice for "${target?.title || meetingId}": ${note || 'Please confirm your attendance promptly.'}`,
    'meeting',
    'committee'
  );
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

app.post('/api/meetings/:id/send-member-sms-reminder', requireAuth, (req: AuthenticatedRequest, res) => {
  const meetingId = req.params.id;
  const target = meetings.find((m) => m.id === meetingId);
  smsLogs.push({
    id: `SMS-MTG-${Date.now()}`,
    memberId: req.user?.id || 'ALL',
    recipientName: 'All SACCO Members',
    recipientPhone: 'SACCO Broadcast',
    eventType: 'Meeting_Reminder',
    referenceId: meetingId,
    message: `${getSaccoBrand().name} Reminder: Meeting "${target?.title || meetingId}" takes place on ${target?.date} (${target?.mode}).`,
    sentAt: new Date().toISOString(),
    deliveryChannel: 'SMS Broadcast',
    status: 'Delivered',
    providerMode: 'Local_SACCO_Outbox',
  });
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/meetings/scan-24h-reminders', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    scannedCount: meetings.length,
    triggeredCount: 0,
    triggeredMeetingIds: [],
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.post('/api/meetings/summarize-ai', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const { title, date, location, mode, agenda, notes, attendeesCount, totalMembers } = req.body || {};
  const brand = getSaccoBrand();

  if (geminiClient) {
    try {
      const prompt = `You are the ${brand.name} Governance AI Secretary. Generate concise, formal minutes and resolutions for the following meeting:\nTitle: ${title}\nDate: ${date}\nMode: ${mode} (${location || brand.location})\nAttendees: ${attendeesCount}/${totalMembers} members\nAgenda: ${agenda || 'General SACCO Business'}\nMeeting Notes: ${notes || 'Discussion of cooperative finances and member welfare.'}\n\nPlease format with: 1. Executive Overview, 2. Key Resolutions Passed, 3. Action Items & Timeline.`;
      const response = await geminiClient.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });
      res.json({ summary: response.text });
      return;
    } catch (err) {
      console.error('Gemini meeting summarizer error:', err);
    }
  }

  // Local structured minutes fallback
  const fallbackSummary = `${brand.name} - OFFICIAL MINUTES SUMMARY
Meeting: ${title || 'General Committee Assembly'}
Date: ${date || new Date().toISOString().split('T')[0]} | Mode: ${mode || 'In-Person / Virtual'}
Quorum: ${attendeesCount || 5} of ${totalMembers || 10} members present.

1. EXECUTIVE OVERVIEW
The assembly convened under constitutional order. Member savings, welfare allocations, and loan disbursements were reviewed and verified.

2. KEY RESOLUTIONS
- Approved ongoing portfolio reconciliations with zero-loss treasury posture.
- Affirmed member rights to real-time statement access with zero previous year balance carried forward on individual accounts.
- Resolved that all previous financial year unspent surpluses remain unified as SACCO Operating Capital.

3. ACTION ITEMS
- Treasurer to verify latest weekly payment vouchers.
- Management Committee to follow up on pending membership applications.`;

  res.json({ summary: fallbackSummary });
});

// -------------------------------------------------------------
// Documents Vault Endpoints & Admin Deletion
// (Restricted strictly to Chairperson, Vice Chairperson, Secretary, Treasurer & System Admin)
// -------------------------------------------------------------
app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!canAccessDocumentVaultRequest(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Apart from the Code of Conduct and Conflict of Interest declarations, all other documents can only be accessed by the Chairperson, Vice Chairperson, Secretary, and Treasurer.',
    });
    return;
  }
  res.json({ documents: memberDocuments });
});

app.post('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!canAccessDocumentVaultRequest(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Only the Chairperson, Vice Chairperson, Secretary, and Treasurer (or System Admin) can access or upload to the Signed Documents Vault.',
    });
    return;
  }
  const { memberId, title, category, file, notes } = req.body;
  const targetMember = members.find((m) => m.id === memberId);
  const newDoc: MemberDocument = {
    id: `DOC-${Date.now()}`,
    memberId: memberId || req.user?.id || 'MEMBER',
    memberName: targetMember?.name || req.user?.name || 'Member',
    title: title || file?.name || 'Document',
    category: (category as DocumentCategory) || 'Other',
    file: file as AttachmentFile,
    uploadedById: req.user?.id || SYSTEM_ADMIN_ID,
    uploadedByName: req.user?.name || 'System Administrator',
    uploadedAt: new Date().toISOString().split('T')[0],
    notes,
  };
  memberDocuments = [newDoc, ...memberDocuments];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Uploaded document "${newDoc.title}".`, newDoc.memberId);
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// System Admin ONLY: Delete Any Vault Document (including signed test docs & ratified copies)
app.delete('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isEffectiveSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete vault documents.' });
    return;
  }
  const docId = req.params.id;
  const target = memberDocuments.find((d) => d.id === docId);
  if (!target) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  memberDocuments = memberDocuments.filter((d) => d.id !== docId);
  // Clean up linked compliance signatures or ratification cycle references if a signed test document was deleted
  memberComplianceSignatures = memberComplianceSignatures.map((sig) =>
    sig.vaultDocumentId === docId ? { ...sig, vaultDocumentId: undefined } : sig
  );
  constitutionRatificationCycles = constitutionRatificationCycles.map((cyc) =>
    cyc.vaultDocumentId === docId
      ? { ...cyc, vaultDocumentId: undefined, archivedToSecretaryVaultAt: undefined }
      : cyc
  );

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `System Admin removed document "${target.title}" (${target.category}, ${docId}) from Signed Documents Vault.`,
    target.memberId,
    target.memberName
  );
  res.json(buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount));
});

// -------------------------------------------------------------
// SMS Dispatch & Audit Logs
// -------------------------------------------------------------
app.post('/api/sms/send', requireAuth, (req: AuthenticatedRequest, res) => {
  const { memberId, recipientName, recipientPhone, eventType, message } = req.body;
  smsLogs = [
    {
      id: `SMS-${Date.now()}`,
      memberId: memberId || 'BROADCAST',
      recipientName: recipientName || 'Member',
      recipientPhone: recipientPhone || '+256 700 000000',
      eventType: eventType || 'Manual_Broadcast',
      referenceId: `REF-${Date.now()}`,
      message: message || '',
      sentAt: new Date().toISOString(),
      deliveryChannel: 'SMS Gateway',
      status: 'Delivered',
      providerMode: 'Local_SACCO_Outbox',
    },
    ...smsLogs,
  ];
  res.json({
    ok: true,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

app.get('/api/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ auditLogs: governanceAuditLogs });
});

// -------------------------------------------------------------
// Notice Board Endpoints & Admin Deletion
// -------------------------------------------------------------
app.get('/api/notice-board', (req, res) => {
  const eligibleVotersCount = members.filter((m) => m.status === 'Active' && m.id !== SYSTEM_ADMIN_ID).length;
  res.json({ posts: noticeBoardPosts, eligibleVotersCount });
});

app.post('/api/notice-board', requireAuth, (req: AuthenticatedRequest, res) => {
  const newPost: NoticeBoardPost = {
    ...req.body,
    id: `NOTICE-${Date.now().toString().slice(-5)}`,
    authorId: req.user?.id || 'MEMBER',
    authorName: req.user?.name || 'SACCO Member',
    authorRole: req.user?.role || 'Member',
    postedAt: new Date().toISOString().split('T')[0],
    acknowledgedByIds: req.user?.id ? [req.user.id] : [],
    replies: [],
  };
  noticeBoardPosts = [newPost, ...noticeBoardPosts];
  res.json({ ok: true, posts: noticeBoardPosts });
});

app.patch('/api/notice-board/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const idx = noticeBoardPosts.findIndex((p) => p.id === postId);
  if (idx !== -1) {
    noticeBoardPosts[idx] = { ...noticeBoardPosts[idx], ...req.body, updatedAt: new Date().toISOString().split('T')[0] };
  }
  res.json({ ok: true, posts: noticeBoardPosts });
});

// System Admin ONLY: Delete Notice Board Post
app.delete('/api/notice-board/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only System Admin can delete notice board posts.' });
    return;
  }
  const postId = req.params.id;
  noticeBoardPosts = noticeBoardPosts.filter((p) => p.id !== postId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed notice post ${postId}.`);
  res.json({ ok: true, posts: noticeBoardPosts });
});

app.post('/api/notice-board/:id/acknowledge', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target && req.user?.id) {
    const list = target.acknowledgedByIds || [];
    target.acknowledgedByIds = list.includes(req.user.id)
      ? list.filter((id) => id !== req.user!.id)
      : [...list, req.user.id];
  }
  res.json({ ok: true, posts: noticeBoardPosts });
});

app.post('/api/notice-board/:id/replies', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target) {
    const newReply: NoticeBoardReply = {
      id: `REPLY-${Date.now().toString().slice(-5)}`,
      authorId: req.user?.id || 'MEMBER',
      authorName: req.user?.name || 'SACCO Member',
      authorRole: req.user?.role || 'Member',
      content: req.body.content || '',
      postedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
    };
    target.replies = [...(target.replies || []), newReply];
  }
  res.json({ ok: true, posts: noticeBoardPosts });
});

// System Admin ONLY: Delete Notice Board Reply
app.delete('/api/notice-board/:postId/replies/:replyId', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only System Admin can delete replies.' });
    return;
  }
  const { postId, replyId } = req.params;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target && target.replies) {
    target.replies = target.replies.filter((r) => r.id !== replyId);
  }
  res.json({ ok: true, posts: noticeBoardPosts });
});

app.post('/api/notice-board/:id/pin', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target) {
    target.pinned = Boolean(req.body.pinned);
  }
  res.json({ ok: true, posts: noticeBoardPosts });
});

app.post('/api/notice-board/:id/poll/vote', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const { optionId } = req.body;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target && target.poll && req.user?.id) {
    const uid = req.user.id;
    target.poll.options = target.poll.options.map((opt) => {
      const clean = opt.voterIds.filter((id) => id !== uid);
      return opt.id === optionId ? { ...opt, voterIds: [...clean, uid] } : { ...opt, voterIds: clean };
    });
  }
  const eligibleVotersCount = members.filter((m) => m.status === 'Active' && m.id !== SYSTEM_ADMIN_ID).length;
  res.json({ ok: true, posts: noticeBoardPosts, eligibleVotersCount });
});

app.post('/api/notice-board/:id/poll/toggle-close', requireAuth, (req: AuthenticatedRequest, res) => {
  const postId = req.params.id;
  const target = noticeBoardPosts.find((p) => p.id === postId);
  if (target && target.poll) {
    target.poll.isClosed = Boolean(req.body.isClosed);
  }
  const eligibleVotersCount = members.filter((m) => m.status === 'Active' && m.id !== SYSTEM_ADMIN_ID).length;
  res.json({ ok: true, posts: noticeBoardPosts, eligibleVotersCount });
});

// -------------------------------------------------------------
// Constitution Charter & Sequential Committee Ratification
// (Admin-Only Amendments + Strict Order: Coordinator -> Treasurer -> Secretary -> Vice Chairperson -> Chairperson)
// -------------------------------------------------------------
app.get('/api/constitution', (_req, res) => {
  res.json({
    articles: constitutionArticles,
    contactInfo: constitutionContactInfo,
    signatures: constitutionSignatures,
    version: constitutionVersion,
    lastAmendedAt: constitutionLastAmendedAt,
    ratificationCycles: constitutionRatificationCycles,
  });
});

const handleSaveConstitution = (req: AuthenticatedRequest, res: Response) => {
  if (!isEffectiveSystemAdmin(req)) {
    res.status(403).json({
      error:
        req.viewAsMemberId && req.viewAsMemberId !== SYSTEM_ADMIN_ID
          ? 'Restricted Authority: Exit "View As" preview mode back to System Admin before amending the SACCO Constitution.'
          : 'Restricted Authority: Only the System Admin account has the right to amend the Constitution.',
    });
    return;
  }

  const prevContact = { ...constitutionContactInfo };
  const { articles, contactInfo } = req.body || {};

  let workingArticles: ConstitutionArticle[] = Array.isArray(articles)
    ? [...articles].sort((a: ConstitutionArticle, b: ConstitutionArticle) => Number(a.number) - Number(b.number))
    : [...constitutionArticles];

  let nextContact: SaccoContactInfo =
    contactInfo && typeof contactInfo === 'object'
      ? { ...prevContact, ...contactInfo }
      : { ...prevContact };

  // If articles were edited directly without changing contactInfo fields, sync Article 1 changes back to contactInfo
  if (Array.isArray(articles)) {
    const extractedFromArticles = extractContactUpdatesFromArticles(workingArticles, nextContact);
    if (!contactInfo || contactInfo.name === prevContact.name) {
      nextContact.name = extractedFromArticles.name;
    }
    if (!contactInfo || contactInfo.motto === prevContact.motto) {
      nextContact.motto = extractedFromArticles.motto;
    }
    if (!contactInfo || contactInfo.location === prevContact.location) {
      nextContact.location = extractedFromArticles.location;
    }
  }

  const propagated = propagateConstitutionAmendments(prevContact, nextContact, workingArticles);
  constitutionArticles = propagated.articles;
  constitutionContactInfo = propagated.contactInfo;

  const today = new Date().toISOString().split('T')[0];
  constitutionLastAmendedAt = today;
  const parts = constitutionVersion.split('.');
  const major = parts[0] || String(new Date().getFullYear());
  const minor = (parseInt(parts[1] || '1', 10) || 0) + 1;
  constitutionVersion = `${major}.${minor}`;

  // Update active pending ratification cycle charterVersion if one is in progress
  constitutionRatificationCycles = constitutionRatificationCycles.map((cyc) =>
    cyc.status === 'Pending_Ratification' ? { ...cyc, charterVersion: constitutionVersion } : cyc
  );

  const brand = getSaccoBrand();
  recordAuditLog(
    req.user,
    'CONSTITUTION_AMENDED',
    `System Admin amended the ${brand.name} Constitution (Version ${constitutionVersion}) and propagated updates across SACCO identity, articles, compliance docs, letters, and exports.`
  );
  addNotification(
    `${brand.name} Constitution Amended`,
    `The System Administrator updated the official ${brand.name} Constitution (Version ${constitutionVersion}) on ${today}. All SACCO records, location (${brand.location}), and compliance charters reflect the amendment.`,
    'general',
    'all'
  );

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );

  res.json({
    ok: true,
    articles: constitutionArticles,
    contactInfo: constitutionContactInfo,
    signatures: constitutionSignatures,
    version: constitutionVersion,
    lastAmendedAt: constitutionLastAmendedAt,
    ratificationCycles: constitutionRatificationCycles,
    portalData,
  });
};

app.put('/api/constitution', requireAuth, handleSaveConstitution);
app.post('/api/constitution', requireAuth, handleSaveConstitution);

// Initiate a new sequential ratification cycle (e.g. Post-AGM or Post-Amendment)
app.post('/api/constitution/ratification-cycles', requireAuth, (req: AuthenticatedRequest, res) => {
  const canInitiate =
    isEffectiveSystemAdmin(req) || (req.user?.isCommittee && req.accountMode !== 'member');
  if (!canInitiate) {
    res.status(403).json({
      error: 'Restricted Authority: Only Management Committee officers (in Management mode) or System Admin can initiate a Constitution ratification cycle.',
    });
    return;
  }

  const { triggerType, trigger, meetingId, title, cycleLabel } = req.body || {};
  const normalizedTrigger: ConstitutionRatificationTrigger =
    (triggerType || trigger) === 'SACCO_Start' || (triggerType || trigger) === 'Post_AGM' || (triggerType || trigger) === 'Constitutional_Amendment'
      ? (triggerType || trigger)
      : 'Post_AGM';

  const linkedMeeting = meetingId ? meetings.find((m) => m.id === String(meetingId)) : undefined;
  const activePending = constitutionRatificationCycles.find((c) => c.status === 'Pending_Ratification');
  if (activePending) {
    res.status(400).json({
      error: `Ratification cycle "${activePending.title}" is still in progress. Complete all 5 sequential sign-offs before opening another cycle.`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const brand = getSaccoBrand();
  const resolvedLabel = String(
    title ||
      cycleLabel ||
      (linkedMeeting
        ? `Post-AGM Ratification — ${linkedMeeting.title} (${linkedMeeting.date})`
        : normalizedTrigger === 'SACCO_Start'
          ? 'SACCO Founding Constitution Ratification'
          : normalizedTrigger === 'Constitutional_Amendment'
            ? `Constitutional Amendment Ratification (v${constitutionVersion})`
            : `Post-AGM Constitution Ratification (${nowIso.split('T')[0]})`)
  ).trim();

  const newCycle: ConstitutionRatificationCycle = {
    id: `RATIFY-${normalizedTrigger.toUpperCase()}-${Date.now().toString().slice(-5)}`,
    title: resolvedLabel,
    triggerType: normalizedTrigger,
    charterVersion: constitutionVersion,
    meetingId: linkedMeeting?.id,
    meetingTitle: linkedMeeting?.title,
    agmDate: linkedMeeting?.date,
    initiatedAt: nowIso,
    initiatedById: req.user!.id,
    initiatedByName: req.user!.name,
    status: 'Pending_Ratification',
    requiredOrder: [...CONSTITUTION_RATIFICATION_ORDER],
    signatures: [],
  };

  constitutionRatificationCycles = [newCycle, ...constitutionRatificationCycles];
  constitutionSignatures = [];

  recordAuditLog(
    req.user,
    'CONSTITUTION_RATIFICATION_STARTED',
    `Initiated ${normalizedTrigger} constitutional ratification cycle "${resolvedLabel}" (v${constitutionVersion}).`
  );
  addNotification(
    'Constitution Ratification Cycle Opened',
    `${brand.name} Constitution (v${constitutionVersion}) requires Management Committee ratification in order: Coordinator → Treasurer → Secretary → Vice Chairperson → Chairperson. Step 1 awaits the Coordinator.`,
    'general',
    'committee'
  );

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    cycle: newCycle,
    ratificationCycles: constitutionRatificationCycles,
    signatures: constitutionSignatures,
    portalData,
  });
});

app.post('/api/constitution/sign', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isEffectiveSystemAdmin(req) && req.accountMode === 'member') {
    res.status(403).json({
      error: 'Management Mode Required: Switch to your Management Account mode to ratify the SACCO Constitution.',
    });
    return;
  }

  const { cycleId, signatureText, amendmentNote, signatureImageUrl } = req.body || {};
  const targetCycleIdx = cycleId
    ? constitutionRatificationCycles.findIndex((c) => c.id === String(cycleId))
    : constitutionRatificationCycles.findIndex((c) => c.status === 'Pending_Ratification');

  if (targetCycleIdx === -1) {
    res.status(400).json({
      error: 'No active pending Constitution ratification cycle found. Initiate a Founding or Post-AGM ratification cycle first.',
    });
    return;
  }

  const targetCycle = constitutionRatificationCycles[targetCycleIdx];
  if (targetCycle.status === 'Ratified') {
    res.status(400).json({
      error: 'This Constitution ratification cycle has already been completed and sealed.',
    });
    return;
  }

  const nextRequiredRole = targetCycle.requiredOrder.find(
    (role) => !targetCycle.signatures.some((s) => s.role === role)
  );
  if (!nextRequiredRole) {
    res.status(400).json({ error: 'All five Management Committee roles have already signed this cycle.' });
    return;
  }

  const isSysAdminTester = isEffectiveSystemAdmin(req);
  const callerMatchesTurn = req.user?.role === nextRequiredRole;
  if (!callerMatchesTurn && !isSysAdminTester) {
    const stepNumber = targetCycle.signatures.length + 1;
    res.status(403).json({
      error: `Sequential Ratification Order Enforced: Step ${stepNumber} of 5 requires the ${nextRequiredRole} to ratify before ${req.user?.role || 'your role'}.`,
    });
    return;
  }

  const cleanSigText = String(signatureText || req.user?.name || nextRequiredRole).trim();
  if (!cleanSigText) {
    res.status(400).json({ error: 'Please provide your typed digital signature name.' });
    return;
  }

  const cleanImageUrl =
    typeof signatureImageUrl === 'string' && signatureImageUrl.startsWith('data:image/')
      ? signatureImageUrl
      : undefined;

  const nowIso = new Date().toISOString();
  const orderIndex = targetCycle.signatures.length + 1;
  const sigObj: ConstitutionSignature = {
    id: `RATSIG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    cycleId: targetCycle.id,
    orderIndex,
    role: nextRequiredRole,
    signerId: req.user!.id,
    signerName: isSysAdminTester ? `${req.user!.name} (Testing ${nextRequiredRole})` : req.user!.name,
    signedAt: nowIso,
    signatureText: cleanSigText,
    signatureImageUrl: cleanImageUrl,
    amendmentVersion: targetCycle.charterVersion || constitutionVersion,
    amendmentNote: String(amendmentNote || `${targetCycle.title} · Step ${orderIndex}/5 (${nextRequiredRole})`).trim(),
    verificationCode: `RAT-${nextRequiredRole.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase().slice(-5)}`,
  };

  const updatedSignatures = [...targetCycle.signatures, sigObj];
  const remainingRoles = targetCycle.requiredOrder.filter(
    (r) => !updatedSignatures.some((s) => s.role === r)
  );
  const isCompletedNow = remainingRoles.length === 0;
  const brand = getSaccoBrand();

  let noticePost: NoticeBoardPost | undefined;
  let vaultDocument: MemberDocument | undefined;

  let updatedCycle: ConstitutionRatificationCycle = {
    ...targetCycle,
    signatures: updatedSignatures,
  };

  if (isCompletedNow) {
    const secretaryOfficer =
      members.find((m) => m.role === 'Secretary' && m.status === 'Active') ||
      members.find((m) => m.role === 'Secretary');

    const chainSummary = updatedSignatures
      .map((s, idx) => `${idx + 1}. ${s.role}: ${s.signerName} (${s.verificationCode})`)
      .join(' | ');

    const capPostId = `CAP-CONST-${Date.now().toString().slice(-6)}`;
    noticePost = {
      id: capPostId,
      title: `SACCO CAP · Ratified Constitution (v${updatedCycle.charterVersion})`,
      content: `OFFICIAL SACCO CAP PROCLAMATION: The ${brand.name} Constitution (Version ${updatedCycle.charterVersion} · Trigger: ${updatedCycle.title}) has been formally ratified in full constitutional sequence by all five (5) Management Committee officers:\n\n${updatedSignatures
        .map(
          (s, idx) =>
            `• Step ${idx + 1} — ${s.role}: Signed by ${s.signerName} on ${s.signedAt.split('T')[0]} (Ref: ${s.verificationCode})`
        )
        .join('\n')}\n\nRegistered Office: ${brand.location} · Motto: "${brand.motto}". This ratified charter is permanently posted on the SACCO Cap notice board and filed in the Secretary's Vault.`,
      category: 'AGM & Meeting Notice',
      priority: 'Urgent',
      authorId: req.user!.id,
      authorName: `${req.user!.name} (Chairperson Final Ratification)`,
      authorRole: req.user!.role,
      postedAt: nowIso,
      pinned: true,
      acknowledgedByIds: [],
      replies: [],
    };
    noticeBoardPosts = [noticePost, ...noticeBoardPosts];

    const vaultDocId = `DOC-CONST-${updatedCycle.charterVersion.replace(/[^A-Za-z0-9.-]/g, '')}-${Date.now().toString().slice(-4)}`;
    vaultDocument = {
      id: vaultDocId,
      memberId: secretaryOfficer?.id || req.user!.id,
      memberName: secretaryOfficer ? `${secretaryOfficer.name} (Secretary Custody)` : "Secretary's Official Custody",
      title: `${brand.name} Ratified Constitution — v${updatedCycle.charterVersion} (${updatedCycle.triggerType === 'SACCO_Start' ? 'SACCO Start' : updatedCycle.triggerType === 'Post_AGM' ? 'Post-AGM' : 'Amendment'})`,
      category: 'Ratified Constitution',
      file: {
        name: `${brand.shortName.replace(/[^A-Za-z0-9]+/g, '_')}_Ratified_Constitution_v${updatedCycle.charterVersion}.pdf`,
        mimeType: 'application/pdf',
        size: `Ratified Charter · ${constitutionArticles.length} Articles`,
        category: 'Ratified Constitution',
      },
      uploadedById: req.user!.id,
      uploadedByName: `Sequential Ratification Chain (${updatedSignatures.length}/5 Officers)`,
      uploadedAt: nowIso.split('T')[0],
      committeeOnly: true,
      notes: `Cycle: ${updatedCycle.title} | Sequential Sign-Offs: ${chainSummary} | Posted on SACCO Cap Notice Board (${capPostId}) & Archived in Secretary's Vault.`,
    };
    memberDocuments = [vaultDocument, ...memberDocuments];

    updatedCycle = {
      ...updatedCycle,
      status: 'Ratified',
      ratifiedAt: nowIso,
      postedToSaccoCapAt: nowIso,
      noticePostId: capPostId,
      archivedToSecretaryVaultAt: nowIso,
      vaultDocumentId: vaultDocId,
    };

    recordAuditLog(
      req.user,
      'CONSTITUTION_RATIFIED',
      `Constitution v${updatedCycle.charterVersion} (${updatedCycle.title}) completed sequential 5-officer ratification, posted to SACCO Cap (${capPostId}), and archived in Secretary's Vault (${vaultDocId}).`
    );
    addNotification(
      'Constitution Ratified & Posted on SACCO Cap',
      `${brand.name} Constitution v${updatedCycle.charterVersion} has been ratified by Coordinator → Treasurer → Secretary → Vice Chairperson → Chairperson, posted on the SACCO Cap, and archived in the Secretary's Vault.`,
      'general',
      'all'
    );
  } else {
    const nextUp = remainingRoles[0];
    recordAuditLog(
      req.user,
      'CONSTITUTION_RATIFIED',
      `Ratification Step ${orderIndex}/5 signed by ${nextRequiredRole} (${sigObj.signerName}). Next required officer: ${nextUp}.`
    );
    addNotification(
      `Constitution Step ${orderIndex}/5 Ratified — Next: ${nextUp}`,
      `${sigObj.signerName} (${nextRequiredRole}) signed the ${brand.name} Constitution (${updatedCycle.title}). Step ${orderIndex + 1} of 5 now awaits the ${nextUp}.`,
      'general',
      'committee'
    );
  }

  constitutionRatificationCycles[targetCycleIdx] = updatedCycle;
  constitutionSignatures = [...updatedCycle.signatures];

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );

  res.json({
    ok: true,
    signatures: constitutionSignatures,
    cycle: updatedCycle,
    ratificationCycles: constitutionRatificationCycles,
    noticePost,
    vaultDocument,
    portalData,
  });
});

app.delete('/api/constitution/signatures/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isEffectiveSystemAdmin(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only the System Admin account can revoke constitution signatures.',
    });
    return;
  }
  const sigId = req.params.id;
  constitutionSignatures = constitutionSignatures.filter((s) => s.id !== sigId);
  constitutionRatificationCycles = constitutionRatificationCycles.map((cyc) => {
    if (!cyc.signatures.some((s) => s.id === sigId)) return cyc;
    const filtered = cyc.signatures.filter((s) => s.id !== sigId);
    return {
      ...cyc,
      signatures: filtered,
      status: 'Pending_Ratification',
      ratifiedAt: undefined,
    };
  });
  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    signatures: constitutionSignatures,
    ratificationCycles: constitutionRatificationCycles,
    portalData,
  });
});

app.post('/api/constitution/reset', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isEffectiveSystemAdmin(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only the System Admin account can reset the Constitution.',
    });
    return;
  }
  constitutionArticles = JSON.parse(JSON.stringify(CONSTITUTION_ARTICLES));
  constitutionContactInfo = { ...SACCO_CONTACT_INFO };
  setActiveSaccoContactInfo(constitutionContactInfo);
  constitutionSignatures = [];
  constitutionVersion = '2026.1';
  constitutionLastAmendedAt = new Date().toISOString().split('T')[0];
  constitutionRatificationCycles = [
    {
      id: `RATIFY-FOUNDING-${Date.now().toString().slice(-4)}`,
      title: 'SACCO Founding Constitution Ratification',
      triggerType: 'SACCO_Start',
      charterVersion: constitutionVersion,
      initiatedAt: new Date().toISOString(),
      initiatedById: req.user!.id,
      initiatedByName: req.user!.name,
      status: 'Pending_Ratification',
      requiredOrder: [...CONSTITUTION_RATIFICATION_ORDER],
      signatures: [],
    },
  ];
  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    articles: constitutionArticles,
    contactInfo: constitutionContactInfo,
    signatures: constitutionSignatures,
    version: constitutionVersion,
    lastAmendedAt: constitutionLastAmendedAt,
    ratificationCycles: constitutionRatificationCycles,
    portalData,
  });
});

// -------------------------------------------------------------
// Members Code of Conduct & Conflict of Interest Declarations
// (Mandatory for New Member Onboarding + Annual Member Renewal ->
//  Validated by Treasurer / Compliance Officer -> Archived in Signed Documents Vault)
// -------------------------------------------------------------
app.get('/api/compliance-docs', optionalAuth, (req: AuthenticatedRequest, res) => {
  const canSeeRegister =
    req.user &&
    (isEffectiveSystemAdmin(req) || (req.user.isCommittee && req.accountMode !== 'member'));
  const scopedSignatures = !req.user
    ? []
    : canSeeRegister
      ? memberComplianceSignatures
      : memberComplianceSignatures.filter((s) => s.signerId === req.user!.id);
  const dynamicDocs = buildComplianceDocuments(constitutionContactInfo);
  res.json({
    codeOfConduct: dynamicDocs.CODE_OF_CONDUCT,
    conflictOfInterest: dynamicDocs.CONFLICT_OF_INTEREST,
    currentComplianceYear: new Date().getFullYear(),
    signatures: scopedSignatures,
  });
});

app.post('/api/compliance-docs/sign', requireAuth, (req: AuthenticatedRequest, res) => {
  const {
    documentType,
    complianceYear,
    signingContext,
    signatureText,
    signatureImageUrl,
    conflictDeclared,
    conflictDetails,
    targetMemberId,
  } = req.body || {};

  if (documentType !== 'CODE_OF_CONDUCT' && documentType !== 'CONFLICT_OF_INTEREST') {
    res.status(400).json({ error: 'Invalid governance document type specified.' });
    return;
  }

  const parsedYear = Number(complianceYear) || new Date().getFullYear();
  if (!Number.isInteger(parsedYear) || parsedYear < 2024 || parsedYear > 2050) {
    res.status(400).json({ error: 'Invalid compliance year provided.' });
    return;
  }

  const cleanSignatureText = String(signatureText || '').trim();
  if (!cleanSignatureText) {
    res.status(400).json({ error: 'Please type your legal full name to digitally sign this document.' });
    return;
  }

  const isConflictDoc = documentType === 'CONFLICT_OF_INTEREST';
  const hasConflict = Boolean(conflictDeclared);
  const cleanConflictDetails = typeof conflictDetails === 'string' ? conflictDetails.trim() : '';
  if (isConflictDoc && hasConflict && !cleanConflictDetails) {
    res.status(400).json({
      error: 'Please describe the declared business, family, guarantor, or vendor conflict of interest.',
    });
    return;
  }

  const cleanImageUrl =
    typeof signatureImageUrl === 'string' && signatureImageUrl.startsWith('data:image/')
      ? signatureImageUrl
      : undefined;

  let signerId = req.user!.id;
  let signerName = req.user!.name;
  let signerRole: PortalRole = req.user!.role;

  if (targetMemberId && targetMemberId !== req.user!.id) {
    if (!isEffectiveSystemAdmin(req)) {
      res.status(403).json({
        error: 'Restricted Authority: Members can only sign Code of Conduct and Conflict of Interest declarations for their own account.',
      });
      return;
    }
    const targetMember = members.find((m) => m.id === targetMemberId);
    if (!targetMember) {
      res.status(404).json({ error: 'Target member not found.' });
      return;
    }
    signerId = targetMember.id;
    signerName = targetMember.name;
    signerRole = targetMember.role;
  }

  const template = COMPLIANCE_DOCUMENTS_BY_TYPE[documentType as ComplianceDocumentType];
  const resolvedContext: ComplianceSigningContext =
    signingContext === 'New Member Onboarding' ? 'New Member Onboarding' : 'Annual Renewal';
  const prefix = documentType === 'CODE_OF_CONDUCT' ? 'COC' : 'COI';
  const newSig: MemberComplianceSignature = {
    id: `CMP-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    documentType,
    documentTitle: template.title,
    documentVersion: template.version,
    complianceYear: parsedYear,
    signingContext: resolvedContext,
    signerId,
    signerName,
    signerRole,
    signatureText: cleanSignatureText,
    signatureImageUrl: cleanImageUrl,
    signedAt: new Date().toISOString(),
    ...(isConflictDoc
      ? {
          conflictDeclared: hasConflict,
          conflictDetails: hasConflict ? cleanConflictDetails : undefined,
        }
      : {}),
    verificationCode: `GRCH-${prefix}-${parsedYear}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    validationStatus: 'Pending_Validation',
  };

  memberComplianceSignatures = [
    ...memberComplianceSignatures.filter(
      (s) =>
        !(
          s.signerId === signerId &&
          s.documentType === documentType &&
          s.complianceYear === parsedYear
        )
    ),
    newSig,
  ];

  recordAuditLog(
    req.user,
    'COMPLIANCE_DOCUMENT_SIGNED',
    `${signerName} (${signerId}) signed ${template.shortTitle} for ${parsedYear} (${resolvedContext})${
      isConflictDoc ? (hasConflict ? ' — Conflict Disclosed' : ' — No Conflict Declared') : ''
    } and submitted to Treasurer / Compliance Officer for validation.`,
    signerId,
    signerName
  );

  addNotification(
    `${template.shortTitle} Submitted for Validation`,
    `${signerName} (${signerId}) signed ${template.shortTitle} (${parsedYear})${
      isConflictDoc && hasConflict ? ` with conflict note: ${cleanConflictDetails.slice(0, 100)}` : ''
    }. Pending Treasurer / Compliance Officer validation before archiving to the Signed Documents Vault.`,
    'general',
    'committee'
  );

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    signature: newSig,
    memberComplianceSignatures: portalData.memberComplianceSignatures,
    portalData,
  });
});

app.post('/api/compliance-docs/signatures/:id/validate', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!canValidateComplianceRequest(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Only the Treasurer / Compliance Officer (or System Admin) can validate compliance declarations for vault archiving.',
    });
    return;
  }

  const sigId = req.params.id;
  const idx = memberComplianceSignatures.findIndex((s) => s.id === sigId);
  if (idx === -1) {
    res.status(404).json({ error: 'Compliance signature record not found.' });
    return;
  }

  const target = memberComplianceSignatures[idx];
  const { validationNotes } = req.body || {};
  const cleanNotes = typeof validationNotes === 'string' ? validationNotes.trim() : '';
  const nowIso = new Date().toISOString();
  const template = COMPLIANCE_DOCUMENTS_BY_TYPE[target.documentType];
  const prefix = target.documentType === 'CODE_OF_CONDUCT' ? 'COC' : 'COI';
  const vaultDocId =
    target.vaultDocumentId && memberDocuments.some((d) => d.id === target.vaultDocumentId)
      ? target.vaultDocumentId
      : `DOC-${prefix}-${target.complianceYear}-${target.signerId}-${Date.now().toString().slice(-4)}`;

  const disclosureSummary =
    target.documentType === 'CONFLICT_OF_INTEREST'
      ? target.conflictDeclared
        ? `Conflict Disclosed: ${target.conflictDetails || 'See declaration details'}`
        : 'No Conflict Declared'
      : 'Charter Terms Accepted';

  const vaultDoc: MemberDocument = {
    id: vaultDocId,
    memberId: target.signerId,
    memberName: target.signerName,
    title: `${template.shortTitle} (${target.complianceYear}) — ${target.signerName}`,
    category: 'Signed Compliance Declaration',
    file: {
      name: `${target.verificationCode}_${target.signerId}.pdf`,
      mimeType: 'application/pdf',
      size: 'Verified Compliance Record',
      category: 'Signed Compliance Declaration',
    },
    uploadedById: req.user!.id,
    uploadedByName: `${req.user!.name} (${req.user!.role})`,
    uploadedAt: nowIso.split('T')[0],
    committeeOnly: true,
    notes: `Verification Ref: ${target.verificationCode} | Context: ${target.signingContext} | Signed By: ${target.signatureText} on ${target.signedAt.split('T')[0]} | ${disclosureSummary} | Validated by ${req.user!.name} (${req.user!.role})${cleanNotes ? ` | Notes: ${cleanNotes}` : ''}`,
    complianceSignatureId: target.id,
    complianceVerificationCode: target.verificationCode,
    validatedByName: req.user!.name,
    validatedByRole: req.user!.role,
    validatedAt: nowIso,
  };

  memberDocuments = [
    vaultDoc,
    ...memberDocuments.filter((d) => d.id !== vaultDocId),
  ];

  const updatedSig: MemberComplianceSignature = {
    ...target,
    validationStatus: 'Validated',
    validatedById: req.user!.id,
    validatedByName: req.user!.name,
    validatedByRole: req.user!.role,
    validatedAt: nowIso,
    validationNotes: cleanNotes || undefined,
    rejectedById: undefined,
    rejectedByName: undefined,
    rejectedByRole: undefined,
    rejectedAt: undefined,
    rejectionReason: undefined,
    vaultDocumentId: vaultDoc.id,
  };

  memberComplianceSignatures[idx] = updatedSig;

  recordAuditLog(
    req.user,
    'COMPLIANCE_DOCUMENT_VALIDATED',
    `${req.user!.name} (${req.user!.role}) validated ${target.signerName}'s ${template.shortTitle} (${target.complianceYear}) and archived it to the Signed Documents Vault (${vaultDoc.id}).`,
    target.signerId,
    target.signerName
  );

  addNotification(
    `${template.shortTitle} Validated & Archived`,
    `Your ${target.complianceYear} ${template.shortTitle} (${target.verificationCode}) was validated by ${req.user!.name} (${req.user!.role}) and filed in the Signed Documents Vault.`,
    'general',
    'all',
    target.signerId
  );

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    signature: updatedSig,
    vaultDocument: vaultDoc,
    memberComplianceSignatures: portalData.memberComplianceSignatures,
    portalData,
  });
});

app.post('/api/compliance-docs/signatures/:id/reject', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!canValidateComplianceRequest(req)) {
    res.status(403).json({
      error:
        'Restricted Authority: Only the Treasurer / Compliance Officer (or System Admin) can return compliance declarations for re-signing.',
    });
    return;
  }

  const sigId = req.params.id;
  const idx = memberComplianceSignatures.findIndex((s) => s.id === sigId);
  if (idx === -1) {
    res.status(404).json({ error: 'Compliance signature record not found.' });
    return;
  }

  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    res.status(400).json({ error: 'Please specify a reason for returning this compliance declaration.' });
    return;
  }

  const target = memberComplianceSignatures[idx];
  const nowIso = new Date().toISOString();
  const template = COMPLIANCE_DOCUMENTS_BY_TYPE[target.documentType];

  if (target.vaultDocumentId) {
    memberDocuments = memberDocuments.filter((d) => d.id !== target.vaultDocumentId);
  }

  const updatedSig: MemberComplianceSignature = {
    ...target,
    validationStatus: 'Rejected',
    rejectedById: req.user!.id,
    rejectedByName: req.user!.name,
    rejectedByRole: req.user!.role,
    rejectedAt: nowIso,
    rejectionReason: reason,
    validatedById: undefined,
    validatedByName: undefined,
    validatedByRole: undefined,
    validatedAt: undefined,
    validationNotes: undefined,
    vaultDocumentId: undefined,
  };

  memberComplianceSignatures[idx] = updatedSig;

  recordAuditLog(
    req.user,
    'COMPLIANCE_DOCUMENT_REJECTED',
    `${req.user!.name} (${req.user!.role}) returned ${target.signerName}'s ${template.shortTitle} (${target.complianceYear}) for re-signing: ${reason}`,
    target.signerId,
    target.signerName
  );

  addNotification(
    `${template.shortTitle} Returned for Re-signing`,
    `Your ${target.complianceYear} ${template.shortTitle} was returned by ${req.user!.name} (${req.user!.role}): ${reason}. Please review and re-sign.`,
    'general',
    'all',
    target.signerId
  );

  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    signature: updatedSig,
    memberComplianceSignatures: portalData.memberComplianceSignatures,
    portalData,
  });
});

app.delete('/api/compliance-docs/signatures/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isEffectiveSystemAdmin(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only the System Admin account can revoke compliance signatures.',
    });
    return;
  }
  const sigId = req.params.id;
  const target = memberComplianceSignatures.find((s) => s.id === sigId);
  if (!target) {
    res.status(404).json({ error: 'Compliance signature record not found.' });
    return;
  }
  memberComplianceSignatures = memberComplianceSignatures.filter((s) => s.id !== sigId);
  if (target.vaultDocumentId) {
    memberDocuments = memberDocuments.filter((d) => d.id !== target.vaultDocumentId);
  }
  recordAuditLog(
    req.user,
    'COMPLIANCE_DOCUMENT_REVOKED',
    `System Admin revoked ${target.documentTitle} signature (${target.complianceYear}) for ${target.signerName} (${target.signerId}).`,
    target.signerId,
    target.signerName
  );
  const portalData = buildPortalDataForUser(
    req.user!,
    req.trueUser,
    req.viewAsMemberId,
    req.accountMode,
    req.committeeAccount
  );
  res.json({
    ok: true,
    memberComplianceSignatures: portalData.memberComplianceSignatures,
    portalData,
  });
});

// -------------------------------------------------------------
// Voting, Manual Ballot Transparency & Cryptographic Audit System
// -------------------------------------------------------------
const sanitizeBallotUploadsForViewer = (isOfficer: boolean) =>
  physicalBallotUploads.map((b) =>
    isOfficer
      ? b
      : {
          id: b.id,
          ballotSerial: b.ballotSerial,
          memberId: 'ANONYMIZED',
          memberName: 'Verified Eligible Voter',
          fileName: b.fileName,
          fileSha256: b.fileSha256,
          uploadedAt: b.uploadedAt,
          verifiedBy: b.verifiedBy,
          status: b.status,
          scrutineerName: b.scrutineerName,
          inspectedAt: b.inspectedAt,
          rejectionReason: b.rejectionReason,
          officesTalliedCount: b.officesTalliedCount,
          receiptCode: b.receiptCode,
          chainHash: b.chainHash,
        }
  );

app.get('/api/voting/state', optionalAuth, (req: AuthenticatedRequest, res) => {
  const officer = isElectoralOfficer(req);
  const votedPositions: Record<string, boolean> = {};
  if (req.user?.id) {
    const posList = ['Chairperson', 'Vice Chairperson', 'Secretary', 'Treasurer', 'Coordinator'];
    for (const pos of posList) {
      if (
        manualVotedMemberIds.has(req.user.id) ||
        digitalVotedPositionKeys.has(makeBallotPrivacyKey(req.user.id, pos))
      ) {
        votedPositions[pos] = true;
      }
    }
  }
  res.json({
    config: votingConfig,
    candidates,
    turnoutMemberIds,
    votedPositions,
    electoralCommittee,
    validatedUploadedBallotIds,
    physicalUploads: sanitizeBallotUploadsForViewer(officer),
    ballotChainLedger: [...ballotChainLedger].reverse(),
    transparencySummary: buildVotingTransparencySummary(),
    latestIntegrityReport: integrityHistory[0] || null,
  });
});

app.get('/api/voting/verify-receipt/:code', (req, res) => {
  const query = String(req.params.code || '').trim().toUpperCase();
  if (!query) {
    res.status(400).json({ error: 'Please provide a receipt code or ballot serial.' });
    return;
  }
  const chainCheck = verifyBallotChainIntegrity();
  const match = ballotChainLedger.find(
    (e) => e.receiptCode.toUpperCase() === query || e.ballotRef.toUpperCase() === query
  );
  if (!match) {
    res.status(404).json({
      found: false,
      chainValid: chainCheck.valid,
      error: `No sealed ballot record matched "${query}".`,
    });
    return;
  }
  res.json({
    found: true,
    chainValid: chainCheck.valid,
    entry: match,
  });
});

app.post('/api/voting/nominate', requireAuth, (req: AuthenticatedRequest, res) => {
  const { position, candidateName, candidateId, nominator, manifesto } = req.body || {};
  if (!position || !candidateName) {
    res.status(400).json({ error: 'Position and candidate name are required.' });
    return;
  }
  const callerMember = members.find((m) => m.id === req.user?.id);
  const accountNominator = callerMember
    ? `${callerMember.name} (${callerMember.role !== 'Member' ? callerMember.role + ' • ' : ''}${callerMember.admissionNo || callerMember.id})`
    : req.user?.name || 'Member';

  // Automatically assigned depending on the account that is nominating
  const assignedNominator = (nominator && String(nominator).trim()) || accountNominator;

  const newCandidate: Candidate = {
    id: `CAND-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 90 + 10)}`,
    position,
    candidateName: String(candidateName).trim(),
    candidateId: candidateId ? String(candidateId).trim() : `GRCH-CAND-${Date.now().toString().slice(-3)}`,
    nominator: assignedNominator,
    nominatorId: req.user?.id,
    seconder: 'Awaiting Seconders (0/2)',
    seconders: [],
    status: 'Pending Seconding',
    manifesto: manifesto
      ? String(manifesto).trim()
      : 'Pledged to serve SACCO interests with diligence and transparency.',
    votesCount: 0,
  };
  candidates = [...candidates, newCandidate];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Nominated ${newCandidate.candidateName} for ${position} (Nominator: ${assignedNominator}). Awaiting seconders.`);

  // Once nominator has submitted election nomination, a notification is sent to all members who will be prompted to second
  addNotification(
    '🗳️ Action Required: Second Candidate Nomination',
    `Member ${assignedNominator} has nominated ${newCandidate.candidateName} for the office of ${position}. Active members in good standing are prompted to second this nomination in the Elections Portal (Utmost 2 seconders required to confirm candidacy).`,
    'general',
    'all'
  );

  res.json({ ok: true, candidates, candidate: newCandidate });
});

app.post('/api/voting/candidates/:id/second', requireAuth, (req: AuthenticatedRequest, res) => {
  const candidateId = req.params.id;
  const target = candidates.find((c) => c.id === candidateId);
  if (!target) {
    res.status(404).json({ error: 'Candidate nomination not found.' });
    return;
  }

  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required to second nomination.' });
    return;
  }

  const callerMember = members.find((m) => m.id === userId);
  const seconderName = callerMember
    ? `${callerMember.name} (${callerMember.role !== 'Member' ? callerMember.role + ' • ' : ''}${callerMember.admissionNo || callerMember.id})`
    : req.user?.name || 'Member';

  // Candidate cannot second themselves
  if (
    target.candidateId === userId ||
    (callerMember && target.candidateName.toLowerCase() === callerMember.name.toLowerCase())
  ) {
    res.status(400).json({ error: 'A candidate cannot second their own nomination.' });
    return;
  }

  // Nominator cannot second their own nominee
  if (
    target.nominatorId === userId ||
    (callerMember && target.nominator.toLowerCase().includes(callerMember.name.toLowerCase()))
  ) {
    res.status(400).json({ error: 'The nominator cannot second their own nomination.' });
    return;
  }

  if (!Array.isArray(target.seconders)) {
    target.seconders = [];
  }

  // Check if member already seconded
  if (target.seconders.some((s) => s.memberId === userId)) {
    res.status(400).json({ error: 'You have already seconded this candidate nomination.' });
    return;
  }

  // Utmost 2 seconders
  if (target.seconders.length >= 2) {
    res.status(400).json({ error: 'This nomination has already reached the maximum of two (2) seconders.' });
    return;
  }

  target.seconders.push({
    memberId: userId,
    memberName: seconderName,
    secondedAt: new Date().toISOString(),
  });

  target.seconder = target.seconders.map((s) => s.memberName).join(' & ');

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Seconded candidate ${target.candidateName} for ${target.position} (${target.seconders.length}/2 seconders).`
  );

  // Once seconded by utmost two other members:
  if (target.seconders.length >= 2) {
    target.status = 'Confirmed';

    // 1. Notification sent to candidate to notify him or her that he's been nominated and confirmed
    const nominatedMember = members.find(
      (m) => (target.candidateId && m.id === target.candidateId) || m.name.toLowerCase() === target.candidateName.toLowerCase()
    );
    const targetId = nominatedMember?.id || target.candidateId;
    if (targetId) {
      addNotification(
        '🌟 Official Candidate Nomination Confirmed',
        `Congratulations! You have been officially nominated for the office of ${target.position} in the SACCO Management Committee elections by ${target.nominator} and seconded by ${target.seconders[0].memberName} and ${target.seconders[1].memberName}. Your candidacy is now confirmed for the ballot. Please verify your manifesto in the elections portal.`,
        'general',
        'all',
        targetId
      );
    }

    // 2. Notifications to other members informing them of a candidate for a given position
    addNotification(
      `🗳️ Official Candidate Confirmed: ${target.position}`,
      `${target.candidateName} has secured the required seconders (${target.seconders[0].memberName} and ${target.seconders[1].memberName}, nominated by ${target.nominator}) and is now an officially confirmed candidate for the office of ${target.position} in the SACCO elections.`,
      'general',
      'all'
    );
  }

  res.json({
    ok: true,
    candidate: target,
    candidates,
    isConfirmed: target.status === 'Confirmed',
  });
});

app.post('/api/voting/cast', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required to cast a vote.' });
    return;
  }
  const { candidateId } = req.body || {};
  const target = candidates.find((c) => c.id === candidateId);
  if (!target) {
    res.status(404).json({ error: 'Selected candidate not found.' });
    return;
  }

  // Enforce polling window on server (System Admin allowed for testing only)
  if (!isSystemAdmin(req) && !isWithinVotingWindow()) {
    res.status(403).json({
      error: `Voting is currently closed. Official polling hours: ${votingConfig.votingDate} ${votingConfig.startTime}–${votingConfig.closingTime}.`,
    });
    return;
  }

  // Enforce 1 vote per member across BOTH manual and digital channels
  if (manualVotedMemberIds.has(userId)) {
    res.status(409).json({
      error: 'Duplicate Vote Blocked: A verified manual paper ballot has already been recorded for your account.',
    });
    return;
  }

  const posKey = makeBallotPrivacyKey(userId, target.position);
  if (digitalVotedPositionKeys.has(posKey)) {
    res.status(409).json({
      error: `Duplicate Vote Blocked: You have already cast your secret ballot for ${target.position}.`,
    });
    return;
  }

  // Decoupled secret ballot increment (voter identity is NOT linked to candidateId)
  digitalVotedPositionKeys.add(posKey);
  target.votesCount += 1;
  digitalVotesByPosition[target.position] = (digitalVotesByPosition[target.position] || 0) + 1;

  if (!turnoutMemberIds.includes(userId)) {
    turnoutMemberIds = [...turnoutMemberIds, userId];
  }

  const receiptCode = generateBallotReceiptCode();
  const anonRef = `ANON-${crypto.createHash('sha256').update(`${receiptCode}:${Date.now()}`).digest('hex').slice(0, 8).toUpperCase()}`;
  const sealed = appendBallotChainEntry({
    receiptCode,
    ballotRef: anonRef,
    channel: 'Digital Secret Ballot',
    status: 'Tallied',
    timestamp: new Date().toISOString(),
    officesCount: 1,
  });

  // Targeted notification to the member that has cast their ballot
  addNotification(
    'Secret Ballot Successfully Cast',
    `Your secret ballot for the office of ${target.position} has been securely submitted, encrypted, and tallied into the immutable election chain (Receipt Code: ${receiptCode}). Thank you for exercising your voting rights!`,
    'general',
    'all',
    userId
  );

  const votedPositions: Record<string, boolean> = {};
  for (const pos of ['Chairperson', 'Vice Chairperson', 'Secretary', 'Treasurer', 'Coordinator']) {
    if (digitalVotedPositionKeys.has(makeBallotPrivacyKey(userId, pos))) {
      votedPositions[pos] = true;
    }
  }

  res.json({
    ok: true,
    candidates,
    turnoutMemberIds,
    votedPositions,
    receiptCode: sealed.receiptCode,
    entryHash: sealed.entryHash,
    position: target.position,
    ballotChainLedger: [...ballotChainLedger].reverse(),
    transparencySummary: buildVotingTransparencySummary(),
  });
});

const handleVotingConfig = (req: AuthenticatedRequest, res: Response) => {
  if (!isElectoralOfficer(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only System Admin or Electoral Committee officers can modify the election schedule.',
    });
    return;
  }
  const { votingDate, startTime, closingTime } = req.body || {};
  votingConfig = {
    votingDate: votingDate ? String(votingDate) : votingConfig.votingDate,
    startTime: startTime ? String(startTime) : votingConfig.startTime,
    closingTime: closingTime ? String(closingTime) : votingConfig.closingTime,
  };
  recordAuditLog(req.user, 'MEMBER_UPDATED', 'Updated election date and voting hours.');
  res.json({ ok: true, config: votingConfig });
};
app.post('/api/voting/config', requireAuth, handleVotingConfig);
app.patch('/api/voting/config', requireAuth, handleVotingConfig);

const handleElectoralCommittee = (req: AuthenticatedRequest, res: Response) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only the System Admin account can appoint or amend the Electoral Committee.',
    });
    return;
  }
  const { appointees } = req.body || {};
  if (Array.isArray(appointees)) {
    const today = new Date().toISOString().split('T')[0];
    electoralCommittee = appointees.map((a: { memberId: string; role: string }) => {
      const m = members.find((mem) => mem.id === a.memberId);
      return {
        memberId: a.memberId,
        name: m?.name || a.memberId,
        role: a.role || 'Scrutineer',
        appointedAt: today,
        appointedBy: req.user?.name || 'System Admin',
        phone: m?.phone,
        email: m?.email,
      };
    });
  }
  recordAuditLog(req.user, 'MEMBER_UPDATED', 'Updated Electoral Committee appointments.');
  res.json({ ok: true, electoralCommittee });
};
app.post('/api/voting/electoral-committee', requireAuth, handleElectoralCommittee);
app.patch('/api/voting/electoral-committee', requireAuth, handleElectoralCommittee);

app.post('/api/voting/candidates', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isElectoralOfficer(req)) {
    res.status(403).json({ error: 'Only System Admin or Electoral Committee officers can register official candidates.' });
    return;
  }
  const { position, candidateName, candidateId, nominator, seconder, manifesto } = req.body || {};
  if (!position || !candidateName) {
    res.status(400).json({ error: 'Position and candidate name are required.' });
    return;
  }
  const newCandidate: Candidate = {
    id: `CAND-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 90 + 10)}`,
    position,
    candidateName: String(candidateName).trim(),
    candidateId: candidateId ? String(candidateId).trim() : `GRCH-CAND-${Date.now().toString().slice(-3)}`,
    nominator: nominator ? String(nominator).trim() : req.user?.name || 'Member',
    seconder: seconder ? String(seconder).trim() : 'Member',
    manifesto: manifesto
      ? String(manifesto).trim()
      : 'Pledged to serve SACCO interests with diligence and transparency.',
    votesCount: 0,
  };
  candidates = [...candidates, newCandidate];
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Added official election candidate ${newCandidate.candidateName} (${position}).`);

  // Target notification to the nominated member
  const cleanCandName = String(candidateName).trim().toLowerCase();
  const cleanCandId = candidateId ? String(candidateId).trim() : '';
  const nominatedMember = members.find(
    (m) => (cleanCandId && m.id === cleanCandId) || m.name.toLowerCase() === cleanCandName
  );
  const targetId = nominatedMember?.id || cleanCandId;
  if (targetId) {
    addNotification(
      'Official Candidate Nomination',
      `Congratulations! You have been officially registered as a candidate for the office of ${position} in the SACCO Management Committee elections (Nominator: ${newCandidate.nominator}${newCandidate.seconder ? `, Seconder: ${newCandidate.seconder}` : ''}). Please review your profile in the elections portal.`,
      'general',
      'all',
      targetId
    );
  }

  res.json({ ok: true, candidates });
});

app.delete('/api/voting/candidates/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only the System Admin account can delete election candidates.' });
    return;
  }
  const candId = req.params.id;
  candidates = candidates.filter((c) => c.id !== candId);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin deleted election candidate ${candId}.`);
  res.json({ ok: true, candidates });
});

// Upload Scanned Physical / Manual Ballot Paper (with SHA-256 duplicate protection)
app.post('/api/voting/ballots/upload', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isElectoralOfficer(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Electoral Committee officers, committee members, or System Admin may upload physical ballots.',
    });
    return;
  }

  const {
    memberId,
    ballotSerial,
    fileName,
    fileMimeType,
    fileDataUrl,
    physicalStampAt,
    intakeNote,
  } = req.body || {};

  const cleanMemberId = String(memberId || '').trim().toUpperCase();
  if (!cleanMemberId || !fileName) {
    res.status(400).json({ error: 'Voting member and scanned ballot file are required.' });
    return;
  }

  const matchedMember = members.find((m) => m.id.toUpperCase() === cleanMemberId);
  if (!matchedMember) {
    res.status(404).json({ error: `Member ID "${cleanMemberId}" not found in the SACCO Member Registry.` });
    return;
  }
  if (matchedMember.status !== 'Active') {
    res.status(400).json({
      error: `Member ${matchedMember.name} (${matchedMember.id}) has status "${matchedMember.status}" and is ineligible to vote.`,
    });
    return;
  }

  // Block duplicate ballot intake for members who already have a tallied ballot or pending upload
  if (
    manualVotedMemberIds.has(matchedMember.id) ||
    turnoutMemberIds.includes(matchedMember.id)
  ) {
    res.status(409).json({
      error: `Duplicate Vote Blocked: ${matchedMember.name} (${matchedMember.id}) has already participated in this election.`,
    });
    return;
  }

  const existingPending = physicalBallotUploads.find(
    (b) => b.memberId.toUpperCase() === cleanMemberId && b.status === 'Pending Scrutiny'
  );
  if (existingPending) {
    res.status(409).json({
      error: `Pending Upload Exists: ${matchedMember.name} already has ballot ${existingPending.ballotSerial} awaiting scrutiny.`,
    });
    return;
  }

  // Validate attachment size (4 MB cap for in-memory base64 storage)
  const cleanDataUrl = typeof fileDataUrl === 'string' && fileDataUrl.startsWith('data:') ? fileDataUrl : undefined;
  if (cleanDataUrl && cleanDataUrl.length > 5_600_000) {
    res.status(413).json({
      error: 'Scanned ballot file is too large (max ~4 MB). Please upload a compressed image or PDF.',
    });
    return;
  }

  // Compute cryptographic SHA-256 fingerprint of the uploaded scan to prevent re-uploading the same ballot
  const hashInput = cleanDataUrl || `${cleanMemberId}:${fileName}:${Date.now()}`;
  const fileSha256 = crypto.createHash('sha256').update(hashInput).digest('hex');

  if (cleanDataUrl && uploadedFileHashes.has(fileSha256)) {
    res.status(409).json({
      error: `Duplicate File Blocked (SHA-256 Match): This exact scanned ballot image/PDF has already been uploaded under fingerprint ${fileSha256.slice(0, 12)}...`,
    });
    return;
  }

  const serial = ballotSerial
    ? String(ballotSerial).trim().toUpperCase()
    : `SN-GRCH-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  if (
    physicalBallotUploads.some((b) => b.ballotSerial.toUpperCase() === serial) ||
    validatedUploadedBallotIds.includes(serial)
  ) {
    res.status(409).json({
      error: `Duplicate Ballot Serial: Serial number "${serial}" already exists in the ballot register.`,
    });
    return;
  }

  if (cleanDataUrl) {
    uploadedFileHashes.add(fileSha256);
  }

  const uploadRecord: StoredPhysicalBallotUpload = {
    id: `PB-${Date.now().toString().slice(-6)}`,
    ballotSerial: serial,
    memberId: matchedMember.id,
    memberName: matchedMember.name,
    fileName: String(fileName).trim(),
    fileMimeType: typeof fileMimeType === 'string' ? fileMimeType : undefined,
    fileDataUrl: cleanDataUrl,
    fileSha256,
    uploadedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
    verifiedBy: req.user?.name || 'Returning Officer',
    uploadedById: req.user?.id,
    physicalStampAt: physicalStampAt ? String(physicalStampAt).trim() : undefined,
    intakeNote: intakeNote ? String(intakeNote).trim().slice(0, 280) : undefined,
    status: 'Pending Scrutiny',
  };

  physicalBallotUploads = [uploadRecord, ...physicalBallotUploads];
  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Uploaded physical ballot ${serial} for scrutiny (SHA-256: ${fileSha256.slice(0, 12)}).`
  );

  res.status(201).json({
    ok: true,
    upload: uploadRecord,
    physicalUploads: sanitizeBallotUploadsForViewer(true),
    transparencySummary: buildVotingTransparencySummary(),
  });
});

// Delete Pending/Erroneous Uploaded Ballot (System Admin Only)
app.delete('/api/voting/ballots/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only System Admin can delete erroneous uploaded ballots.',
    });
    return;
  }
  const targetId = String(req.params.id || '');
  const target = physicalBallotUploads.find((b) => b.id === targetId || b.ballotSerial === targetId);
  if (!target) {
    res.status(404).json({ error: 'Uploaded ballot record not found.' });
    return;
  }
  if (target.status === 'Verified & Tallied') {
    res.status(409).json({
      error: 'Cannot delete a ballot that has already been verified and tallied into the sealed election count.',
    });
    return;
  }
  if (target.fileSha256) uploadedFileHashes.delete(target.fileSha256);
  physicalBallotUploads = physicalBallotUploads.filter((b) => b.id !== target.id);
  recordAuditLog(req.user, 'MEMBER_UPDATED', `System Admin removed uncounted physical ballot upload ${target.ballotSerial}.`);
  res.json({
    ok: true,
    physicalUploads: sanitizeBallotUploadsForViewer(true),
    transparencySummary: buildVotingTransparencySummary(),
  });
});

// Validate & Commit Uploaded Manual Ballot (Dual-Officer Scrutiny + Secret-Ballot Decoupling)
app.post('/api/voting/ballot/validate-upload', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isElectoralOfficer(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Electoral Committee officers, committee members, or System Admin can scrutinize uploaded ballots.',
    });
    return;
  }

  const { ballotId, ballotSerial, memberId, scrutineerName, isVoid, voidReason, votes } = req.body || {};
  const upload = physicalBallotUploads.find(
    (b) => b.id === ballotId || (ballotSerial && b.ballotSerial.toUpperCase() === String(ballotSerial).toUpperCase())
  );
  const ballotKey = String(upload?.ballotSerial || ballotSerial || ballotId || '').trim().toUpperCase();
  const cleanMemberId = String(upload?.memberId || memberId || '').trim().toUpperCase();

  if (!ballotKey) {
    res.status(400).json({ error: 'Ballot ID or Serial Number is required.' });
    return;
  }
  if (
    validatedUploadedBallotIds.includes(ballotKey) ||
    (upload && upload.status !== 'Pending Scrutiny')
  ) {
    res.status(409).json({
      error: `Dual-Validation Blocked: Ballot ${ballotKey} has already been scrutinized and locked.`,
    });
    return;
  }

  const cleanScrutineer = String(scrutineerName || '').trim();
  const roName = String(upload?.verifiedBy || req.user?.name || 'Returning Officer').trim();
  if (!cleanScrutineer) {
    res.status(400).json({
      error: 'Dual-Key Protocol Required: Please enter the Independent Scrutineer name before committing.',
    });
    return;
  }
  if (cleanScrutineer.toLowerCase() === roName.toLowerCase() && !isSystemAdmin(req)) {
    res.status(400).json({
      error: 'Two-Person Fairness Rule: The Independent Scrutineer must be a different person from the Returning Officer.',
    });
    return;
  }

  // Enforce voter uniqueness across digital and manual ballots
  const matchedMember = members.find((m) => m.id.toUpperCase() === cleanMemberId);
  if (matchedMember) {
    if (matchedMember.status !== 'Active') {
      res.status(400).json({ error: `Member ${matchedMember.name} is not active and cannot vote.` });
      return;
    }
    if (manualVotedMemberIds.has(matchedMember.id) || turnoutMemberIds.includes(matchedMember.id)) {
      res.status(409).json({
        error: `Duplicate Vote Blocked: ${matchedMember.name} (${matchedMember.id}) has already been recorded in turnout.`,
      });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  const receiptCode = generateBallotReceiptCode();

  if (isVoid) {
    const cleanReason = String(voidReason || 'Marked spoiled / void by scrutineers').trim();
    validatedUploadedBallotIds.push(ballotKey);
    if (matchedMember) {
      manualVotedMemberIds.add(matchedMember.id);
      if (!turnoutMemberIds.includes(matchedMember.id)) {
        turnoutMemberIds = [...turnoutMemberIds, matchedMember.id];
      }
    }
    const sealed = appendBallotChainEntry({
      receiptCode,
      ballotRef: ballotKey,
      channel: 'Uploaded Physical Ballot',
      status: 'Void / Spoiled',
      timestamp: nowIso,
      officesCount: 0,
      fileSha256: upload?.fileSha256,
      returningOfficer: req.user?.name || roName,
      scrutineerName: cleanScrutineer,
      voidReason: cleanReason,
    });
    if (upload) {
      upload.status = 'Rejected / Void';
      upload.rejectionReason = cleanReason;
      upload.scrutineerName = cleanScrutineer;
      upload.inspectedAt = nowIso.replace('T', ' ').slice(0, 19);
      upload.officesTalliedCount = 0;
      upload.receiptCode = sealed.receiptCode;
      upload.chainHash = sealed.entryHash;
    }
    recordAuditLog(req.user, 'MEMBER_UPDATED', `Ballot ${ballotKey} marked VOID/SPOILED by ${roName} & ${cleanScrutineer}.`);
    res.json({
      ok: true,
      valid: true,
      receiptCode: sealed.receiptCode,
      entryHash: sealed.entryHash,
      candidates,
      turnoutMemberIds,
      validatedUploadedBallotIds,
      physicalUploads: sanitizeBallotUploadsForViewer(true),
      ballotChainLedger: [...ballotChainLedger].reverse(),
      transparencySummary: buildVotingTransparencySummary(),
    });
    return;
  }

  // Validate candidate selections & block conflict-of-interest self-scrutiny
  const voteEntries = votes && typeof votes === 'object' ? Object.entries(votes as Record<string, string>) : [];
  const validSelections: Candidate[] = [];
  const seenPositions = new Set<string>();
  for (const [pos, candId] of voteEntries) {
    if (!candId) continue;
    const cand = candidates.find((c) => c.id === candId && c.position === pos);
    if (!cand) {
      res.status(400).json({ error: `Invalid candidate selection for office of ${pos}.` });
      return;
    }
    if (seenPositions.has(pos)) {
      res.status(400).json({ error: `Over-vote detected: Multiple selections for ${pos}.` });
      return;
    }
    if (
      !isSystemAdmin(req) &&
      req.user?.id &&
      cand.candidateId.toUpperCase() === req.user.id.toUpperCase()
    ) {
      res.status(403).json({
        error: `Conflict of Interest Guard: As a candidate for ${pos}, you cannot scrutinize ballots for your own office.`,
      });
      return;
    }
    seenPositions.add(pos);
    validSelections.push(cand);
  }

  if (validSelections.length === 0) {
    res.status(400).json({
      error: 'Please select at least one candidate vote or mark the ballot as Spoiled / Void.',
    });
    return;
  }

  // Commit anonymized tallies (NO link between voter memberId and chosen candidates!)
  for (const cand of validSelections) {
    cand.votesCount += 1;
    manualVotesByPosition[cand.position] = (manualVotesByPosition[cand.position] || 0) + 1;
  }

  validatedUploadedBallotIds.push(ballotKey);
  if (matchedMember) {
    manualVotedMemberIds.add(matchedMember.id);
    if (!turnoutMemberIds.includes(matchedMember.id)) {
      turnoutMemberIds = [...turnoutMemberIds, matchedMember.id];
    }
  }

  const sealed = appendBallotChainEntry({
    receiptCode,
    ballotRef: ballotKey,
    channel: 'Uploaded Physical Ballot',
    status: 'Tallied',
    timestamp: nowIso,
    officesCount: validSelections.length,
    fileSha256: upload?.fileSha256,
    returningOfficer: req.user?.name || roName,
    scrutineerName: cleanScrutineer,
  });

  if (upload) {
    upload.status = 'Verified & Tallied';
    upload.scrutineerName = cleanScrutineer;
    upload.inspectedAt = nowIso.replace('T', ' ').slice(0, 19);
    upload.officesTalliedCount = validSelections.length;
    upload.receiptCode = sealed.receiptCode;
    upload.chainHash = sealed.entryHash;
  }

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Verified & tallied uploaded physical ballot ${ballotKey} (${validSelections.length} offices) under dual-key scrutiny with ${cleanScrutineer}.`
  );

  res.json({
    ok: true,
    valid: true,
    receiptCode: sealed.receiptCode,
    entryHash: sealed.entryHash,
    candidates,
    turnoutMemberIds,
    validatedUploadedBallotIds,
    physicalUploads: sanitizeBallotUploadsForViewer(true),
    ballotChainLedger: [...ballotChainLedger].reverse(),
    transparencySummary: buildVotingTransparencySummary(),
  });
});

// Manual Physical Ballot Audit Entry (Registry Cross-Reference + Secret Tally Separation)
app.post('/api/voting/ballot-audit/verify', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isElectoralOfficer(req)) {
    res.status(403).json({
      error: 'Restricted Authority: Only Electoral Committee officers, committee members, or System Admin may record manual ballot audits.',
    });
    return;
  }

  const { ballotId, memberId, candidateVotes, scrutineerName, castAt } = req.body || {};
  const cleanBallotId = String(ballotId || '').trim().toUpperCase();
  const cleanMemberId = String(memberId || '').trim().toUpperCase();
  const cleanScrutineer = String(scrutineerName || '').trim();

  if (!cleanBallotId || !cleanMemberId) {
    res.status(400).json({ error: 'Both Ballot Serial ID and Member ID are required.' });
    return;
  }
  if (!cleanScrutineer) {
    res.status(400).json({
      error: 'Dual-Key Protocol Required: Enter the Independent Scrutineer co-signing this manual ballot entry.',
    });
    return;
  }
  if (
    cleanScrutineer.toLowerCase() === String(req.user?.name || '').toLowerCase() &&
    !isSystemAdmin(req)
  ) {
    res.status(400).json({
      error: 'Two-Person Fairness Rule: The Independent Scrutineer must be different from the entering officer.',
    });
    return;
  }

  if (validatedUploadedBallotIds.includes(cleanBallotId)) {
    res.status(409).json({ error: `Duplicate Ballot ID: "${cleanBallotId}" has already been verified and tallied.` });
    return;
  }

  const matchedMember = members.find((m) => m.id.toUpperCase() === cleanMemberId);
  if (!matchedMember) {
    res.status(404).json({ error: `Member ID "${cleanMemberId}" was not found in the SACCO Member Registry.` });
    return;
  }
  if (matchedMember.status !== 'Active') {
    res.status(400).json({
      error: `Member ${matchedMember.name} (${matchedMember.id}) has status "${matchedMember.status}" and is ineligible.`,
    });
    return;
  }
  if (manualVotedMemberIds.has(matchedMember.id) || turnoutMemberIds.includes(matchedMember.id)) {
    res.status(409).json({
      error: `Duplicate Vote Blocked: ${matchedMember.name} (${matchedMember.id}) has already voted in this election.`,
    });
    return;
  }

  const voteEntries =
    candidateVotes && typeof candidateVotes === 'object'
      ? Object.entries(candidateVotes as Record<string, string>)
      : [];
  const chosenCandidates: Candidate[] = [];
  for (const [pos, candId] of voteEntries) {
    if (!candId) continue;
    const cand = candidates.find((c) => c.id === candId && c.position === pos);
    if (!cand) {
      res.status(400).json({ error: `Invalid candidate selection for ${pos}.` });
      return;
    }
    chosenCandidates.push(cand);
  }
  if (chosenCandidates.length === 0) {
    res.status(400).json({ error: 'Select at least one candidate vote from the paper ballot.' });
    return;
  }

  for (const cand of chosenCandidates) {
    cand.votesCount += 1;
    manualVotesByPosition[cand.position] = (manualVotesByPosition[cand.position] || 0) + 1;
  }

  validatedUploadedBallotIds.push(cleanBallotId);
  manualVotedMemberIds.add(matchedMember.id);
  if (!turnoutMemberIds.includes(matchedMember.id)) {
    turnoutMemberIds = [...turnoutMemberIds, matchedMember.id];
  }

  const verifiedAt = castAt ? String(castAt) : new Date().toISOString();
  const receiptCode = generateBallotReceiptCode();
  const sealed = appendBallotChainEntry({
    receiptCode,
    ballotRef: cleanBallotId,
    channel: 'Manual Audit Entry',
    status: 'Tallied',
    timestamp: verifiedAt,
    officesCount: chosenCandidates.length,
    returningOfficer: req.user?.name || 'Committee Officer',
    scrutineerName: cleanScrutineer,
  });

  recordAuditLog(
    req.user,
    'MEMBER_UPDATED',
    `Verified manual paper ballot ${cleanBallotId} (${chosenCandidates.length} offices) with scrutineer ${cleanScrutineer}.`
  );

  res.json({
    ok: true,
    valid: true,
    ballotId: cleanBallotId,
    receiptCode: sealed.receiptCode,
    entryHash: sealed.entryHash,
    verifiedAt,
    talliedPositionsCount: chosenCandidates.length,
    candidates,
    turnoutMemberIds,
    validatedUploadedBallotIds,
    ballotChainLedger: [...ballotChainLedger].reverse(),
    transparencySummary: buildVotingTransparencySummary(),
    message: `Ballot ${cleanBallotId} verified cleanly (${chosenCandidates.length} offices tallied anonymously). Receipt: ${sealed.receiptCode}`,
  });
});

// Real Cryptographic Integrity Audit Service
const runElectionIntegrityAudit = (
  triggerType: 'Scheduled_Daily_24h' | 'Manual_Admin_Scan'
): SystemIntegrityReport => {
  const runAt = new Date().toISOString();
  const nextRun = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const anomalies: IntegrityAnomaly[] = [];
  const summary = buildVotingTransparencySummary();
  const chainCheck = verifyBallotChainIntegrity();

  if (!chainCheck.valid) {
    anomalies.push({
      id: `ANOM-CHAIN-${Date.now()}`,
      severity: 'HIGH',
      type: 'HASH_CHAIN_TAMPERED',
      ballotId: `ENTRY-#${chainCheck.brokenAtIndex}`,
      timestamp: runAt,
      description: `SHA-256 hash chain verification failed at sealed entry #${chainCheck.brokenAtIndex}.`,
    });
  }

  // Check duplicate ballot serials in chain ledger
  const seenRefs = new Set<string>();
  let duplicateBallotIdsCount = 0;
  let outOfWindowVotesCount = 0;

  for (const entry of ballotChainLedger) {
    if (seenRefs.has(entry.ballotRef)) {
      duplicateBallotIdsCount += 1;
      anomalies.push({
        id: `ANOM-DUP-${entry.index}`,
        severity: 'HIGH',
        type: 'DUPLICATE_BALLOT_ID',
        ballotId: entry.ballotRef,
        timestamp: entry.timestamp,
        description: `Duplicate ballot reference "${entry.ballotRef}" appeared more than once in the sealed ledger.`,
      });
    } else {
      seenRefs.add(entry.ballotRef);
    }

    if (entry.channel === 'Digital Secret Ballot' && !isWithinVotingWindow(entry.timestamp)) {
      outOfWindowVotesCount += 1;
      anomalies.push({
        id: `ANOM-WIN-${entry.index}`,
        severity: 'MEDIUM',
        type: 'OUTSIDE_VOTING_WINDOW',
        ballotId: entry.receiptCode,
        timestamp: entry.timestamp,
        description: `Digital vote cast outside configured polling hours (${votingConfig.votingDate} ${votingConfig.startTime}–${votingConfig.closingTime}).`,
      });
    }
  }

  // Check duplicate SHA-256 uploaded file hashes
  const seenHashes = new Map<string, string>();
  for (const upload of physicalBallotUploads) {
    if (upload.fileDataUrl && upload.fileSha256) {
      const prevSerial = seenHashes.get(upload.fileSha256);
      if (prevSerial && prevSerial !== upload.ballotSerial) {
        duplicateBallotIdsCount += 1;
        anomalies.push({
          id: `ANOM-HASH-${upload.id}`,
          severity: 'HIGH',
          type: 'DUPLICATE_FILE_HASH',
          ballotId: upload.ballotSerial,
          timestamp: upload.uploadedAt,
          description: `Scanned file fingerprint matches earlier ballot ${prevSerial} (${upload.fileSha256.slice(0, 12)}...).`,
        });
      } else {
        seenHashes.set(upload.fileSha256, upload.ballotSerial);
      }
    }
  }

  // Tally reconciliation check
  if (summary.reconciliationDelta !== 0) {
    anomalies.push({
      id: `ANOM-REC-${Date.now()}`,
      severity: 'HIGH',
      type: 'TALLY_RECONCILIATION_MISMATCH',
      ballotId: 'TOTAL-TALLY',
      timestamp: runAt,
      description: `Candidate vote sum (${summary.candidateVotesTotal}) differs from digital + manual audit ledger (${summary.digitalVotesTotal + summary.manualVotesTotal}) by ${summary.reconciliationDelta}.`,
    });
  }

  const highCount = anomalies.filter((a) => a.severity === 'HIGH').length;
  const integrityStatus: 'PASS' | 'WARNING' | 'CRITICAL' =
    highCount > 0 ? 'CRITICAL' : anomalies.length > 0 ? 'WARNING' : 'PASS';

  const report: SystemIntegrityReport = {
    reportId: `AUD-REP-${Date.now().toString().slice(-6)}`,
    runAt,
    nextScheduledRunAt: nextRun,
    triggerType,
    electionDate: votingConfig.votingDate,
    votingStartTime: votingConfig.startTime,
    votingClosingTime: votingConfig.closingTime,
    totalRecordsScanned: ballotChainLedger.length + physicalBallotUploads.length,
    validRecordsCount: Math.max(0, ballotChainLedger.length - anomalies.length),
    anomaliesCount: anomalies.length,
    integrityStatus,
    duplicateBallotIdsCount,
    outOfWindowVotesCount,
    reconciliationDelta: summary.reconciliationDelta,
    chainValid: chainCheck.valid,
    latestChainHash: summary.latestChainHash,
    anomalies,
    summary:
      anomalies.length === 0
        ? `Clean audit: ${summary.digitalBallotsCast} digital ballot(s), ${summary.manualVerifiedTallied + summary.manualAuditVerified} manual tallied ballot(s), and ${summary.manualVoidCount} void/spoiled record(s) verified with an intact SHA-256 hash chain.`
        : `Detected ${anomalies.length} integrity finding(s) (${highCount} high severity) requiring Electoral Committee review.`,
  };

  integrityHistory = [report, ...integrityHistory].slice(0, 25);
  return report;
};

app.get('/api/voting/integrity-report', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req) && !isElectoralOfficer(req)) {
    res.status(403).json({ error: 'Restricted to System Admin and Electoral Committee officers.' });
    return;
  }
  const latestReport = integrityHistory[0] || null;
  res.json({ latestReport, history: integrityHistory });
});

app.post('/api/voting/integrity-audit/run', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isSystemAdmin(req)) {
    res.status(403).json({ error: 'Restricted Authority: Only System Admin can manually trigger a full integrity audit.' });
    return;
  }
  const report = runElectionIntegrityAudit('Manual_Admin_Scan');
  recordAuditLog(req.user, 'MEMBER_UPDATED', `Ran election integrity audit ${report.reportId} (${report.integrityStatus}).`);
  res.json({ ok: true, latestReport: report, history: integrityHistory });
});

// -------------------------------------------------------------
// Financial Year-End Reconciliation Report Generation
// -------------------------------------------------------------
app.post('/api/reports/year-end-reconciliation/generate', requireAuth, (req: AuthenticatedRequest, res) => {
  const { year } = req.body || {};
  const targetYear = Number(year) || new Date().getUTCFullYear();

  const report = buildYearEndReconciliationReport({
    year: targetYear,
    triggerType: 'Manual_Committee_Trigger',
    generatedBy: req.user?.name || 'System Admin',
    members,
    contributions,
    loans,
    welfareClaims,
    investments,
    equalProfitDistributions,
    welfareExpenditures,
  });

  yearEndReconciliationReports = [report, ...yearEndReconciliationReports.filter((r) => r.id !== report.id)];
  recordAuditLog(req.user, 'YEAR_END_RECONCILIATION_GENERATED', `Generated Financial Year-End Reconciliation Report for ${targetYear}.`);
  addNotification('Financial Year-End Reconciliation Report Generated', `Report for FY ${report.financialYear} generated and saved.`, 'general', 'committee');

  res.json({
    ok: true,
    report,
    portalData: buildPortalDataForUser(req.user!, req.trueUser, req.viewAsMemberId, req.accountMode, req.committeeAccount),
  });
});

// -------------------------------------------------------------
// AI Assistant Endpoint
// -------------------------------------------------------------
// Simple in-memory rate limiter for public contact-management submissions
const contactMgmtHits = new Map<string, number[]>();

app.post('/api/ai/assist', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
  if (!rawQuestion) {
    res.status(400).json({ error: 'Question is required.' });
    return;
  }
  const brand = getSaccoBrand();
  const officeContact = `Phone: ${brand.phone || 'Not listed'}, Email: ${brand.email || 'Not listed'}, Office: ${brand.location || 'Najjera, Kampala, Uganda'}`;

  if (geminiClient) {
    try {
      const systemInstruction = [
        `You are the official ${brand.name} AI Assistant.`,
        `Provide clear, concise, friendly guidance (2-5 short sentences unless a structured list is helpful).`,
        `Official SACCO Facts:`,
        `- Weekly Share Tiers: Diamond UGX 50,000 | Platinum UGX 40,000 | Gold UGX 30,000 | Silver UGX 20,000 | Bronze UGX 10,000.`,
        `- Mandatory Weekly Insurance Fee: UGX 5,000 (separate Insurance Pool, never optional).`,
        `- Registration Fee: UGX 100,000 (goes to the SACCO Pool, not individual member savings).`,
        `- Annual Retainer Fee: UGX 50,000 at the start of every new Financial Year.`,
        `- Individual Member Wallet contains only weekly share savings and shared investment profits.`,
        `- Member Loans: Only active registered members may apply at 2.5% monthly reducing balance interest after meeting savings, valid ID, active guarantor, and UGX 20,000 loan processing fee requirements.`,
        `- Welfare Support: Covers verified sickness or bereavement (spouse, child, parent) via Coordinator -> Treasurer -> Chairperson, paid within 48 hours of approval.`,
        `- Meetings: Fridays with 50%+1 quorum; unexcused absence fine UGX 500 goes to the SACCO Pool.`,
        `- Management Contacts: ${officeContact}.`,
        `- If a user needs account recovery, password reset, dispute resolution, payment verification, or wants to speak with a human officer, tell them to switch to the "Contact Management" tab right inside this assistant to send a direct message to SACCO Management.`,
        `- Never ask for passwords, PINs, or secrets.`,
      ].join('\n');

      const transcript = history
        .filter((h: any) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
        .map((h: any) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text.slice(0, 600)}`)
        .join('\n');

      const userContext = req.user
        ? `Signed-in user: ${req.user.name} (${req.user.role}).`
        : 'Visitor on the login screen (unauthenticated).';

      const inputText = transcript
        ? `${userContext}\nRecent conversation:\n${transcript}\nUser: ${rawQuestion}`
        : `${userContext}\nUser: ${rawQuestion}`;

      const interaction = await geminiClient.interactions.create({
        model: 'gemini-helium',
        input: inputText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'The AI assistant returned an empty response. Please try again.' });
        return;
      }
      res.json({ reply });
      return;
    } catch (err: any) {
      const status = Number(err?.status) || 502;
      const errMsg = String(err?.message || 'Unable to reach AI assistant right now.');
      console.error('Gemini AI Assistant error:', err);
      if (status === 403 || errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')) {
        res.status(502).json({
          error: 'AI assistant is unavailable right now. Please check your API key in Settings > Secrets or use Contact Management to message an officer.',
        });
        return;
      }
      if (status === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'AI assistant quota reached temporarily. Please try again shortly or use Contact Management to reach an officer.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to reach the AI assistant right now. You can still message SACCO officers directly in the Contact Management tab.',
      });
      return;
    }
  }

  res.status(503).json({
    error: 'The AI assistant service is not configured yet. Please use the Contact Management tab to send a direct message to SACCO officers.',
  });
});

app.post('/api/contact-management', optionalAuth, (req: AuthenticatedRequest, res) => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  const now = Date.now();
  const recentHits = (contactMgmtHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recentHits.length >= 6) {
    res.status(429).json({ error: 'Too many messages sent recently. Please wait a minute before trying again.' });
    return;
  }
  recentHits.push(now);
  contactMgmtHits.set(ip, recentHits);

  const rawName = String(req.user?.name || req.body?.senderName || '').trim().slice(0, 120);
  const rawContact = String(
    req.user?.email || req.body?.senderContact || ''
  ).trim().slice(0, 160);
  const rawTopic = String(req.body?.topic || 'General Inquiry').trim().slice(0, 80);
  const rawSubject = String(req.body?.subject || '').trim().slice(0, 140);
  const rawMessage = String(req.body?.message || '').trim().slice(0, 2000);
  const chatSummary = String(req.body?.chatSummary || '').trim().slice(0, 1200);
  const source = req.user ? 'In-App Portal' : 'Login Page Visitor';

  if (!rawName) {
    res.status(400).json({ error: 'Please provide your name so management knows who to reply to.' });
    return;
  }
  if (!req.user && !rawContact) {
    res.status(400).json({ error: 'Please enter a phone number or email address so management can respond.' });
    return;
  }
  if (rawMessage.length < 5) {
    res.status(400).json({ error: 'Please write a short message (at least 5 characters).' });
    return;
  }

  const ticketId = `MSG-MGMT-${Date.now().toString(36).toUpperCase()}`;
  const today = new Date().toISOString().split('T')[0];
  const fullSubject = rawSubject
    ? `[${rawTopic}] ${rawSubject}`
    : `[${rawTopic}] Support request from ${rawName}`;

  const bodyLines = [
    `Source: ${source}`,
    `From: ${rawName}${req.user ? ` (${req.user.id} · ${req.user.role})` : ''}`,
    rawContact ? `Contact: ${rawContact}` : '',
    `Topic: ${rawTopic}`,
    `Reference: ${ticketId}`,
    '',
    rawMessage,
  ].filter((line, idx) => line !== '' || idx === 5);

  if (chatSummary) {
    bodyLines.push('', '--- Attached AI Assistant Context ---', chatSummary);
  }

  const bodyText = bodyLines.join('\n');

  const inboxMsg: InternalMessage = {
    id: ticketId,
    senderId: req.user?.id || 'VISITOR',
    senderName: req.user ? req.user.name : `${rawName} (Login Page)`,
    recipientId: SYSTEM_ADMIN_ID,
    recipientName: 'SACCO Management',
    subject: fullSubject,
    body: bodyText,
    date: today,
    read: false,
    category: 'General',
  };
  messages = [inboxMsg, ...messages];

  addNotification(
    `Management Inquiry (${rawTopic})`,
    `${rawName}${rawContact ? ` (${rawContact})` : ''} sent a message via ${source} — Ref ${ticketId}: "${rawMessage.slice(0, 140)}${rawMessage.length > 140 ? '…' : ''}"`,
    'general',
    'committee'
  );

  recordAuditLog(
    req.user || {
      id: 'VISITOR',
      name: rawName,
      email: rawContact || 'visitor@goldenray.com',
      role: 'Member',
      isCommittee: false,
    },
    'MEMBER_UPDATED',
    `Submitted Contact Management inquiry (${ticketId}, ${rawTopic}) via ${source}.`
  );

  res.status(201).json({
    ok: true,
    ticketId,
    message: `Your message has been delivered to SACCO Management (Ref: ${ticketId}).`,
  });
});

// -------------------------------------------------------------
// WebSocket Real-Time Broadcasting
// -------------------------------------------------------------
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', (message) => {
    wss.clients.forEach((client) => {
      if (client !== ws && client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  });
});

// -------------------------------------------------------------
// Start Server with Vite Middleware
// -------------------------------------------------------------
const PORT = process.env.PORT || 3000;

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {
  constructor() { super(); }
  close() { this.remove(); }
}
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(PORT, () => {
    console.log(`Golden Ray SACCO Server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
