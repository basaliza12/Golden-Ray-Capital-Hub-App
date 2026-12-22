export type ShareTier = 'DIAMOND' | 'PLATINUM' | 'GOLD' | 'SILVER' | 'BRONZE';
export type MemberShareTier = ShareTier | '0';

export interface ShareTierInfo {
  name: ShareTier;
  amount: number; // UGX
  color: string;
}

export const SHARE_TIERS: Record<ShareTier, ShareTierInfo> = {
  DIAMOND: { name: 'DIAMOND', amount: 50000, color: 'bg-cyan-500 text-white' },
  PLATINUM: { name: 'PLATINUM', amount: 40000, color: 'bg-purple-500 text-white' },
  GOLD: { name: 'GOLD', amount: 30000, color: 'bg-amber-500 text-white' },
  SILVER: { name: 'SILVER', amount: 20000, color: 'bg-slate-400 text-white' },
  BRONZE: { name: 'BRONZE', amount: 10000, color: 'bg-orange-700 text-white' },
};

export function getShareTierAmount(tier?: string): number {
  if (!tier || tier === '0') return 0;
  return SHARE_TIERS[tier as ShareTier]?.amount ?? 0;
}

export const MANDATORY_INSURANCE_FEE = 5000; // UGX weekly
export const REGISTRATION_FEE = 100000; // UGX
export const ANNUAL_RETAINER_FEE = 50000; // UGX

export type MemberRole =
  | 'Chairperson'
  | 'Vice Chairperson'
  | 'Secretary'
  | 'Treasurer'
  | 'Coordinator'
  | 'Member';

export type PortalRole = MemberRole | 'System Admin';

export const COORDINATOR_ROLE_LABEL = 'Coordinator/Publicity Officer';

export function getRoleDisplayLabel(role?: string | null): string {
  if (!role) return '';
  if (role === 'Coordinator') return COORDINATOR_ROLE_LABEL;
  return role;
}

export interface MemberBudgetPreferences {
  monthlyIncome: number;
  housingUtilities: number;
  foodEssentials: number;
  transportFuel: number;
  loanRepayments: number;
  personalOther: number;
  monthlySaccoSavings: number;
  savingsGoalAmount: number;
  goalName: string;
  horizonMonths: number;
  annualYieldPct: number;
  includeCurrentShares: boolean;
  preferredTier?: ShareTier;
  updatedAt?: string;
}

export interface Member {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  email: string;
  secondaryEmail?: string;
  phone: string;
  gender?: 'Male' | 'Female' | string;
  dateOfBirth?: string;
  nin?: string;
  address?: string;
  occupation?: string;
  maritalStatus?: string;
  role: PortalRole;
  tier: MemberShareTier;
  sharesTotal: number;
  insuranceFundTotal: number;
  registrationPaid: boolean;
  membershipFeeAmount?: number;
  membershipFeePaymentDate?: string;
  membershipFeeReference?: string;
  membershipFeePopAttachment?: AttachmentFile;
  firstWeeklyPaymentPaid?: boolean;
  firstWeeklyPaymentAmount?: number;
  firstWeeklyInsuranceIncluded?: boolean;
  firstWeeklyInsuranceAmount?: number;
  firstWeeklyPaymentDate?: string;
  firstWeeklyPaymentReference?: string;
  firstWeeklyPopAttachment?: AttachmentFile;
  retainerPaidYear?: string | number;
  retainerPaidDate?: string;
  retainerAmountPaid?: number;
  paymentMethod?: string;
  purposeForJoining?: string;
  recommenderName?: string;
  nextOfKinName: string;
  nextOfKinRelation: string;
  nextOfKinPhone: string;
  nextOfKinAddress?: string;
  joinedDate: string;
  status: 'Active' | 'Suspended' | 'Pending' | 'Blacklisted';
  suspendedAt?: string;
  suspendedUntil?: string;
  suspensionReason?: string;
  blacklistedAt?: string;
  blacklistReason?: string;
  avatarUrl?: string;
  admissionNo?: string;
  digitalSignature?: string;
  digitalSignatureHash?: string;
  isConfidentialMasked?: boolean;
  isOnline?: boolean;
  lastSeenAt?: string;
  standingTier?: MemberTierLevel;
  standingScore?: number;
  effectiveRights?: MemberRightsMap;
  personalWalletBalance?: number;
  budgetPreferences?: MemberBudgetPreferences;
}

export interface AuthStatusBlockDetails {
  code: 'ACCOUNT_SUSPENDED' | 'ACCOUNT_BLACKLISTED' | 'ACCOUNT_PENDING';
  status: 'Suspended' | 'Blacklisted' | 'Pending';
  memberId: string;
  memberName?: string;
  suspendedAt?: string;
  suspendedUntil?: string;
  blacklistedAt?: string;
  reason?: string;
}

export interface MemberPresenceStatus {
  memberId: string;
  isOnline: boolean;
  lastSeenAt?: string;
}

export interface BirthdayCelebrant {
  id: string;
  name: string;
  role: Member['role'];
  tier: MemberShareTier;
  day: number;
  monthName: string;
  birthdayLabel: string;
  isToday: boolean;
  wishedThisMonth: boolean;
}

export type MemberTierLevel = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface MemberTierScoreResult {
  tier: MemberTierLevel;
  score: number;
  lifetimeSavings: number;
  completedLoansCount: number;
  penaltiesOrDefaultsCount: number;
  summaryLabel: string;
}

export interface MemberAttendanceSummary {
  memberId: string;
  attendedCount: number;
  totalMeetings: number;
  attendanceScore: number;
}

export interface MemberEngagementMetrics {
  memberId: string;
  memberName: string;
  role: PortalRole;
  tier: MemberShareTier;
  tierScore: MemberTierScoreResult;
  attendanceScore: number;
  attendedMeetings: number;
  totalMeetings: number;
  contributionConsistency: number;
  loanTimeliness: number;
  overallEngagementScore: number;
  leadershipCandidate: boolean;
}

export interface BirthdayEmailLog {
  id: string;
  memberId: string;
  memberName: string;
  recipientEmail: string;
  birthdayDate: string;
  subject: string;
  body: string;
  sentAt: string;
  triggerType: 'Auto_Daily_Service' | 'Manual_Committee_Run';
  deliveryChannel: string;
  status: 'Delivered' | 'Queued_Mailer' | 'Failed';
  providerMode: 'Local_SACCO_Mailer' | 'Resend_Email_Gateway' | 'Webhook_Email_Relay';
}

export const COMMITTEE_ROLES: MemberRole[] = [
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
  'Coordinator',
];

export function isCommitteeRole(role?: string): boolean {
  return Boolean(role && (role === 'System Admin' || COMMITTEE_ROLES.includes(role as MemberRole)));
}

export function getNextFoundingCommitteeRole(
  membersList: Array<Pick<Member, 'id' | 'role'>>
): MemberRole | null {
  const nonAdminMembers = membersList.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'
  );
  for (const committeeRole of COMMITTEE_ROLES) {
    if (!nonAdminMembers.some((m) => m.role === committeeRole)) {
      return committeeRole;
    }
  }
  return null;
}

export type MemberRightKey =
  | 'viewMembersDirectory'
  | 'manageMembersRegister'
  | 'approveMembershipApps'
  | 'approveLoans'
  | 'manageFinanceAndVouchers'
  | 'manageInvestmentsAndRoi'
  | 'manageWelfareClaims'
  | 'manageMeetingsAndComms'
  | 'manageLoyaltyRewards'
  | 'accessDocumentVault';

export type MemberRightsMap = Record<MemberRightKey, boolean>;

export interface MemberRightsRecord {
  memberId: string;
  memberName: string;
  email: string;
  role: PortalRole;
  status: Member['status'];
  tier: MemberShareTier;
  rights: MemberRightsMap;
  defaultRights: MemberRightsMap;
  hasCustomOverrides: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: PortalRole;
  isCommittee: boolean;
  effectiveRights?: MemberRightsMap;
  isTemporaryPassword?: boolean;
  mustChangePassword?: boolean;
}

export type ActivationCodeStatus = 'Active' | 'Expired' | 'Used' | 'Not_Issued';

export interface DirectoryMemberEntry {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  role: PortalRole;
  tier: MemberShareTier;
  admissionNo?: string;
  phone: string;
  email: string;
  status?: Member['status'];
  joinedDate?: string;
  suspendedAt?: string;
  suspendedUntil?: string;
  blacklistedAt?: string;
  sharesTotal?: number;
  insuranceFundTotal?: number;
}

export interface BiometricCredentialSummary {
  id: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt?: string;
  transports?: string[];
}

export interface MemberCredentialSummary {
  memberId: string;
  name: string;
  email: string;
  role: PortalRole;
  status: Member['status'];
  hasPassword: boolean;
  isTemporaryPassword?: boolean;
  mustChangePassword?: boolean;
  temporaryPasswordPlain?: string;
  biometricCount?: number;
  activationCode?: string;
  activationCodeStatus?: ActivationCodeStatus;
  activationCodeIssuedAt?: string;
  activationCodeExpiresAt?: string;
  activationCodeIssuedBy?: string;
  activationCodeNote?: string;
  lastUpdated?: string;
  isSystemAdmin?: boolean;
  resetRequestedAt?: string;
  resetRequestNote?: string;
}

export type GovernanceAuditActionType =
  | 'MEMBER_REGISTERED'
  | 'MEMBER_UPDATED'
  | 'MEMBER_DELETED'
  | 'ACTIVATION_CODE_GENERATED'
  | 'ACTIVATION_CODE_EXPIRED'
  | 'MEMBER_ACTIVATED_WITH_CODE'
  | 'CONTRIBUTION_VOUCHER_ADMIN_EDIT'
  | 'CONTRIBUTION_VOUCHER_ADMIN_DELETE'
  | 'MEMBERSHIP_APP_ADMIN_DELETE'
  | 'LOAN_APP_ADMIN_DELETE'
  | 'MEMBER_RIGHTS_UPDATED'
  | 'ROI_RETURN_RECORDED'
  | 'INVESTMENT_DEPRECIATION_DAMAGES_UPDATED'
  | 'EQUAL_PROFIT_DISTRIBUTED'
  | 'LOYALTY_BADGE_AWARDED'
  | 'WELFARE_EXPENDITURE_RECORDED'
  | 'WELFARE_EXPENDITURE_DELETED'
  | 'YEAR_END_RECONCILIATION_GENERATED'
  | 'COMPLIANCE_DOCUMENT_SIGNED'
  | 'COMPLIANCE_DOCUMENT_VALIDATED'
  | 'COMPLIANCE_DOCUMENT_REJECTED'
  | 'COMPLIANCE_DOCUMENT_REVOKED'
  | 'CONSTITUTION_AMENDED'
  | 'CONSTITUTION_RATIFICATION_STARTED'
  | 'CONSTITUTION_RATIFIED';

export interface GovernanceAuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: PortalRole;
  actionType: GovernanceAuditActionType;
  targetMemberId?: string;
  targetMemberName?: string;
  targetMemberRole?: PortalRole;
  codePreview?: string;
  summary: string;
  metadata?: string;
}

export interface MonthlyContributionTrendPoint {
  month: string;
  shareCapital: number;
  insuranceAndPenalties: number;
  totalContributions: number;
}

export interface MonthlyLoanTrendPoint {
  month: string;
  disbursedPortfolio: number;
  repaidAmount: number;
  activeOutstanding: number;
}

export interface AttachmentFile {
  name: string;
  mimeType: string;
  size?: string;
  dataUrl?: string;
  category?: string;
}

export type VoucherSourceCategory =
  | 'Share Contribution'
  | 'Insurance Fund'
  | 'Share & Insurance'
  | 'Loan Repayment'
  | 'Registration Fee'
  | 'Annual Retainer Fee'
  | 'Loan Processing Fee'
  | 'Meeting & Late Fine'
  | 'Other Payment';

export interface Contribution {
  id: string;
  memberId: string;
  memberName: string;
  date: string;
  paymentTime?: string; // HH:MM (24-hour)
  expectedPayDate?: string; // Expected weekly pay date (YYYY-MM-DD)
  shareAmount: number;
  insuranceAmount: number;
  penaltyAmount: number;
  amountPaid?: number;
  voucherCategory?: VoucherSourceCategory;
  retainerYear?: string;
  paymentDescription?: string;
  loanId?: string;
  paymentMode: 'Bank Transfer' | 'MTN Mobile Money' | 'Airtel Money' | 'Cash';
  depositingAccountName?: string;
  bankName?: string;
  phoneNumber?: string;
  receiverName?: string;
  receiptNumber: string;
  status: 'Verified' | 'Pending' | 'Late';
  transactionId?: string;
  proofOfPaymentUrl?: string;
  proofAttachment?: AttachmentFile;
  proofPaymentDate?: string;
  proofPaymentTime?: string;
  proofTallied?: boolean;
  submittedById?: string;
  submittedByName?: string;
  submittedByRole?: string;
}

export type MembershipWorkflowStage =
  | 'Pending_Coordinator_Screening'
  | 'Returned_For_Fixes'
  | 'Pending_Secretary_Review'
  | 'Pending_Treasurer_Validation'
  | 'Pending_ViceChair_Approval'
  | 'Pending_Chair_Approval'
  | 'Pending_Secretary_Registration'
  | 'Pending_Induction'
  | 'Deferred_Enquiry'
  | 'Completed_Approved'
  | 'Waived'
  | 'Voided'
  | 'Declined'
  | 'Rejected'
  // Legacy backward compatibility aliases
  | 'Pending_Recommender'
  | 'Pending_Treasurer'
  | 'Pending_Chairperson'
  | 'On_Probation';

export type MembershipCommitteeRecommendation =
  | 'Recommend_Approval'
  | 'Request_More_Info'
  | 'Recommend_Rejection';

export type MembershipBoardResolution = 'Approve' | 'Reject' | 'Defer';

export interface ApplicationStatusStepItem {
  step: number;
  label: string;
  done: boolean;
  current?: boolean;
  returned?: boolean;
  optional?: boolean;
  note?: string;
}

export interface MembershipApplication {
  id: string;
  fullName: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  gender: string;
  dateOfBirth: string;
  nin: string;
  phone: string;
  email: string;
  address: string;
  occupation: string;
  maritalStatus: string;
  nokName: string;
  nokRelation: string;
  nokPhone: string;
  shareTier: ShareTier;
  registrationFeePaid: boolean;
  registrationFeeAmount?: number;
  initialSharesPaid?: boolean;
  initialSavingsPaid?: boolean;
  proofOfPaymentsConfirmed?: boolean;
  applicantSignature?: string;
  paymentMethod: string;
  paymentReference?: string;
  paymentDate?: string;
  depositingAccountName?: string;
  proofOfPaymentAttachment?: AttachmentFile;
  firstWeeklyContributionPopAttachment?: AttachmentFile;
  firstWeeklyContributionAmount?: number;
  purposeForJoining: string;
  recommenderName: string; // Must be member
  recommenderId?: string;
  recommenderPhone?: string;
  recommenderEmail?: string;
  recommenderRole?: string;
  recommenderAdmissionNo?: string;
  recommenderTier?: ShareTier;
  workflowStage: MembershipWorkflowStage;
  recommenderApproved: boolean;
  coordinatorScreened?: boolean;
  coordinatorScreenedBy?: string;
  coordinatorScreenedDate?: string;
  coordinatorNotes?: string;
  secretaryReviewed?: boolean;
  secretaryReviewedBy?: string;
  secretaryReviewDate?: string;
  secretaryMinutesNote?: string;
  treasurerValidated: boolean;
  treasurerValidatedBy?: string;
  treasurerValidationDate?: string;
  committeeRecommendation?: MembershipCommitteeRecommendation;
  committeeMinutesRef?: string;
  returnedReason?: string;
  returnedDate?: string;
  viceChairApproved?: boolean;
  viceChairApprovedBy?: string;
  viceChairApprovedDate?: string;
  applicantRole?: PortalRole;
  chairpersonApproved: boolean;
  chairpersonApprovedBy?: string;
  chairpersonApprovedDate?: string;
  boardResolution?: MembershipBoardResolution;
  boardMinutesRef?: string;
  boardResolutionNote?: string;
  boardResolutionDate?: string;
  applicantNotifiedAt?: string;
  notificationChannels?: string[];
  notificationSummary?: string;
  admissionNo?: string;
  assignedMemberId?: string;
  secretaryRegisteredBy?: string;
  secretaryRegisteredDate?: string;
  inductionCompleted?: boolean;
  inductionCompletedBy?: string;
  inductionDate?: string;
  inductionNotes?: string;
  agmRatified?: boolean;
  agmRatifiedBy?: string;
  agmRatifiedDate?: string;
  agmMeetingTitle?: string;
  applicationDate: string;
  submittedById?: string;
  submittedByName?: string;
  correctionComment?: string;
  correctionRequestedBy?: string;
  correctionRequestedDate?: string;
  resubmittedAt?: string;
  decisionComment?: string;
  decisionBy?: string;
  decisionDate?: string;
  probationUntil?: string;
  probationPlacedByRole?: 'Chairperson' | 'Vice Chairperson';
  receiptIssued?: boolean;
  receiptNumber?: string;
  receiptIssuedAt?: string;
  receiptIssuedBy?: string;
  receiptDispatchedToApplicant?: boolean;
  receiptDispatchedToRecommender?: boolean;
  receiptDispatchSummary?: string;
  attachments?: AttachmentFile[];
  codeOfConductSigned?: boolean;
  codeOfConductSignatureText?: string;
  codeOfConductSignatureImageUrl?: string;
  codeOfConductSignedAt?: string;
  conflictOfInterestSigned?: boolean;
  conflictDeclared?: boolean;
  conflictDetails?: string;
  conflictOfInterestSignatureText?: string;
  conflictOfInterestSignatureImageUrl?: string;
  conflictOfInterestSignedAt?: string;
}

export type LoanWorkflowStage =
  | 'Pending_Guarantor'
  | 'Returned_For_Correction'
  | 'Pending_Treasurer'
  | 'Pending_ViceChairperson'
  | 'Pending_Chairperson'
  | 'Processing_Form_Issued'
  | 'Completed'
  | 'Waived'
  | 'Voided'
  | 'Declined'
  | 'Rejected';

export type LoanPenaltyMode = 'Percentage' | 'Flat';

export interface LoanPenaltyPolicy {
  enabled: boolean;
  mode: LoanPenaltyMode;
  percentageRate: number;
  flatFeeAmount: number;
  gracePeriodDays: number;
  lastScanAt?: string;
}

export interface LoanPenaltyRecord {
  id: string;
  loanId: string;
  borrowerId?: string;
  borrowerName: string;
  installmentNumber: number;
  installmentDueDate: string;
  mode: LoanPenaltyMode;
  rateOrFlatApplied: number;
  overdueInstallmentAmount: number;
  penaltyAmountAdded: number;
  previousOutstandingBalance: number;
  newOutstandingBalance: number;
  appliedAt: string;
  triggerType: 'Auto_Schedule_Scan' | 'Manual_Committee_Scan';
}

export interface MonthlySavingsMandate {
  id: string;
  memberId: string;
  memberName: string;
  monthlyTargetAmount: number;
  startMonth: string; // YYYY-MM
  dueDayOfMonth: number;
  preferredChannel: Contribution['paymentMode'];
  status: 'Active' | 'Paused';
  autoRemind: boolean;
  consecutiveMissedMonths: number;
  missedMonthKeys: string[];
  lastEvaluatedMonth?: string;
  lastMetMonth?: string;
  twoMonthAlertSentAt?: string;
  twoMonthAlertCycleKey?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoanRepaymentRecord {
  id: string;
  loanId: string;
  amount: number;
  date: string;
  paymentTime?: string;
  paymentMode: Contribution['paymentMode'];
  receiptNumber: string;
  transactionId?: string;
  depositingAccountName?: string;
  bankName?: string;
  phoneNumber?: string;
  receiverName?: string;
  recordedBy?: string;
  submittedById?: string;
  submittedByRole?: string;
  notes?: string;
  proofAttachment?: AttachmentFile;
  outstandingBalanceAfter?: number;
}

export interface LoanRepaymentSubmission {
  amount: number;
  paymentMode: Contribution['paymentMode'];
  repaymentDate?: string;
  transactionId?: string;
  receiptNumber?: string;
  depositingAccountName?: string;
  bankName?: string;
  phoneNumber?: string;
  notes?: string;
  proofAttachment?: AttachmentFile;
}

export interface Loan {
  id: string;
  borrowerId?: string;
  borrowerName: string;
  borrowerFirstName?: string;
  borrowerMiddleName?: string;
  borrowerSurname?: string;
  borrowerRole?: PortalRole;
  borrowerType: 'Member' | 'Non-Member';
  amountRequested: number;
  interestRateMonthly: number;
  interestCalculationMethod?: 'reducing_balance';
  repaymentPeriodMonths: number;
  purpose: string;
  guarantorId?: string;
  guarantorName?: string; // Must be member
  guarantorContact?: string;
  guarantorEmail?: string;
  guarantorRole?: string;
  guarantorAdmissionNo?: string;
  guarantorTier?: ShareTier;
  workflowStage: LoanWorkflowStage;
  guarantorApproved: boolean;
  treasurerValidated: boolean;
  viceChairpersonApproved?: boolean;
  viceChairpersonApprovedBy?: string;
  viceChairpersonApprovedDate?: string;
  chairpersonApproved: boolean;
  chairpersonApprovedDate?: string;
  applicationDate: string;
  disbursementDate?: string;
  dueDate: string;
  repaymentPortalCreatedAt?: string;
  totalRepaid: number;
  defaultPenaltyApplied: boolean;
  penaltyAmountAccrued?: number;
  penaltyHistory?: LoanPenaltyRecord[];
  repayments?: LoanRepaymentRecord[];
  submittedById?: string;
  submittedByName?: string;
  correctionComment?: string;
  correctionRequestedBy?: string;
  correctionRequestedDate?: string;
  resubmittedAt?: string;
  decisionComment?: string;
  decisionBy?: string;
  decisionDate?: string;
  passportPhotoUrl?: string;
  nationalIdCopyUrl?: string;
  attachments?: AttachmentFile[];
}

export type WelfareWorkflowStage =
  | 'Pending_Coordinator'
  | 'Returned_For_Correction'
  | 'Pending_Treasurer'
  | 'Pending_ViceChairperson'
  | 'Pending_Chairperson'
  | 'Approved_Paid'
  | 'Waived'
  | 'Voided'
  | 'Declined';

export interface WelfareClaim {
  id: string;
  memberId: string;
  memberName: string;
  applicantRole?: PortalRole;
  eventType: 'Sickness' | 'Death of Spouse' | 'Death of Child' | 'Death of Parent';
  occurrenceDate: string;
  preferredMode: string;
  proofDetails: string;
  workflowStage: WelfareWorkflowStage;
  coordinatorReviewed: boolean;
  treasurerValidated: boolean;
  viceChairpersonApproved?: boolean;
  viceChairpersonApprovedBy?: string;
  viceChairpersonApprovedDate?: string;
  chairpersonApproved: boolean;
  status: 'Submitted' | 'Returned' | 'Verified' | 'Approved' | 'Paid' | 'Waived' | 'Voided' | 'Declined';
  amountRequested?: number;
  amountApproved: number;
  submissionDate: string;
  submittedById?: string;
  submittedByName?: string;
  correctionComment?: string;
  correctionRequestedBy?: string;
  correctionRequestedDate?: string;
  resubmittedAt?: string;
  decisionComment?: string;
  decisionBy?: string;
  decisionDate?: string;
  proofAttachmentUrl?: string;
  proofAttachment?: AttachmentFile;
  beneficiaryReceiptProof?: AttachmentFile;
  beneficiaryReceiptConfirmed?: boolean;
  beneficiaryProofNote?: string;
}

export type WelfareExpenditureCategory =
  | 'Conviviality Moments'
  | 'Member Hospitality'
  | 'Social Gathering'
  | 'Annual Dinner / Assembly'
  | 'General Welfare';

export interface WelfareExpenditure {
  id: string;
  title: string;
  category: WelfareExpenditureCategory;
  amount: number;
  date: string;
  recordedById: string;
  recordedByName: string;
  receiptAttachment?: AttachmentFile;
  receiptAttachmentUrl?: string;
  notes?: string;
  offsetFromYearEndPool: boolean;
  createdAt: string;
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  time?: string;
  mode: 'Physical' | 'Online';
  location: string;
  quorumMet: boolean;
  attendeesCount: number;
  attendeeMemberIds?: string[];
  finedMembersCount: number;
  agenda?: string;
  notes: string;
  minutesAttachment?: AttachmentFile;
  committeeReminderEnabled?: boolean;
  reminder24hSentAt?: string;
  reminder24hTriggerType?: 'Auto_24h' | 'Manual_Committee';
  reminder24hRecipients?: string[];
  smsReminderSentAt?: string;
}

export interface CalendarCustomEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  category: 'Meeting' | 'Financial' | 'Governance' | 'Social' | 'Deadline';
  description: string;
  location: string;
}

export interface MeetingEmailDispatchLog {
  id: string;
  meetingId: string;
  meetingTitle: string;
  recipientCount: number;
  recipientNames: string[];
  recipientEmails: string[];
  sentAt: string;
  triggerType: 'Auto_24h' | 'Manual_Committee';
  deliveryChannel: string;
  subject: string;
  body: string;
}

export interface SmsDispatchLog {
  id: string;
  memberId: string;
  recipientName: string;
  recipientPhone: string;
  eventType:
    | 'Payment_Receipt'
    | 'Meeting_Reminder'
    | 'Manual_Broadcast'
    | 'Loan_Penalty_Alert'
    | 'Savings_Mandate_Default'
    | 'Election_Nomination_Alert';
  referenceId: string;
  message: string;
  sentAt: string;
  deliveryChannel: string;
  status: 'Delivered' | 'Queued_Gateway' | 'Failed';
  providerMode: 'Local_SACCO_Outbox' | 'AfricasTalking_Gateway' | 'Twilio_Gateway';
}

export interface SACCONotificationMeta {
  loanId?: string;
  installmentNumber?: number;
  dueDate?: string;
  daysUntilDue?: number;
  amountDue?: number;
  installmentInterest?: number;
  interestAccrued?: number;
  remainingBalance?: number;
  reportId?: string;
  financialYear?: string;
  applicationId?: string;
  applicationType?: 'Membership' | 'Loan' | 'Welfare';
  requiredRole?: PortalRole;
  requiresManagementAccount?: boolean;
}

export interface SACCONotification {
  id: string;
  title: string;
  message: string;
  date: string;
  read: boolean;
  type: 'loan' | 'membership' | 'meeting' | 'welfare' | 'general';
  audience?: 'all' | 'committee';
  targetMemberId?: string;
  meta?: SACCONotificationMeta;
}

export interface ElectoralCommitteeMember {
  memberId: string;
  name: string;
  role: 'Chairperson' | 'Secretary' | 'Returning Officer' | 'Scrutineer' | 'Member';
  appointedAt: string;
  appointedBy: string;
  phone?: string;
  email?: string;
}

export interface ConstitutionArticle {
  number: number;
  title: string;
  content: string[];
  subsections?: { subtitle: string; text: string[] }[];
}

export const CONSTITUTION_RATIFICATION_ORDER: MemberRole[] = [
  'Coordinator',
  'Treasurer',
  'Secretary',
  'Vice Chairperson',
  'Chairperson',
];

export type ConstitutionRatificationTrigger =
  | 'SACCO_Start'
  | 'Post_AGM'
  | 'Constitutional_Amendment';

export type ConstitutionRatificationStatus = 'Pending_Ratification' | 'Ratified';

export interface ConstitutionSignature {
  id: string;
  cycleId?: string;
  orderIndex?: number;
  role: PortalRole;
  signerId: string;
  signerName: string;
  signedAt: string;
  signatureText: string;
  signatureImageUrl?: string;
  amendmentVersion: string;
  amendmentNote?: string;
  verificationCode: string;
}

export interface ConstitutionRatificationCycle {
  id: string;
  title: string;
  triggerType: ConstitutionRatificationTrigger;
  charterVersion: string;
  meetingId?: string;
  meetingTitle?: string;
  agmDate?: string;
  initiatedAt: string;
  initiatedById: string;
  initiatedByName: string;
  status: ConstitutionRatificationStatus;
  requiredOrder: MemberRole[];
  signatures: ConstitutionSignature[];
  ratifiedAt?: string;
  postedToSaccoCapAt?: string;
  noticePostId?: string;
  vaultDocumentId?: string;
  archivedToSecretaryVaultAt?: string;
}

export type ComplianceDocumentType = 'CODE_OF_CONDUCT' | 'CONFLICT_OF_INTEREST';
export type ComplianceSigningContext = 'New Member Onboarding' | 'Annual Renewal';

export interface ComplianceDocumentClause {
  number: number;
  title: string;
  points: string[];
}

export interface ComplianceDocumentTemplate {
  documentType: ComplianceDocumentType;
  title: string;
  shortTitle: string;
  version: string;
  effectiveDate: string;
  summary: string;
  clauses: ComplianceDocumentClause[];
}

export type ComplianceValidationStatus =
  | 'Pending_Validation'
  | 'Validated'
  | 'Rejected';

export interface MemberComplianceSignature {
  id: string;
  documentType: ComplianceDocumentType;
  documentTitle: string;
  documentVersion: string;
  complianceYear: number;
  signingContext: ComplianceSigningContext;
  signerId: string;
  signerName: string;
  signerRole: PortalRole;
  signatureText: string;
  signatureImageUrl?: string;
  signedAt: string;
  conflictDeclared?: boolean;
  conflictDetails?: string;
  verificationCode: string;
  validationStatus: ComplianceValidationStatus;
  validatedById?: string;
  validatedByName?: string;
  validatedByRole?: PortalRole;
  validatedAt?: string;
  validationNotes?: string;
  rejectedById?: string;
  rejectedByName?: string;
  rejectedByRole?: PortalRole;
  rejectedAt?: string;
  rejectionReason?: string;
  vaultDocumentId?: string;
}

export interface SaccoContactInfo {
  name: string;
  location: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  motto: string;
  saccoStartDate?: string; // e.g. YYYY-MM-DD
  registrationFee?: number;
  annualRetainerFee?: number;
  weeklyInsuranceFee?: number;
  loanProcessingFee?: number;
  loanInterestRatePct?: number;
  meetingAbsenceFine?: number;
  lateContributionPenaltyPct?: number;
  officeHours?: {
    weekdays: string;
    saturday: string;
    sunday: string;
  };
}

export interface ApplicationStatusSummary {
  id: string;
  applicationType: 'Membership' | 'Loan' | 'Welfare';
  applicantName: string;
  applicantRole?: PortalRole;
  submittedDate: string;
  workflowStage: string;
  stageLabel: string;
  step1Label: string;
  step1Done: boolean;
  step2Label: string;
  step2Done: boolean;
  step3Label: string;
  step3Done: boolean;
  steps?: ApplicationStatusStepItem[];
  isApproved: boolean;
  isRejected: boolean;
  isProbationOrWaived: boolean;
  isReturnedForCorrection?: boolean;
  isVoided?: boolean;
  submittedById?: string;
  submittedByName?: string;
  correctionComment?: string;
  correctionRequestedBy?: string;
  correctionRequestedDate?: string;
  assignedMemberId?: string;
  admissionNo?: string;
  amountRequested?: number;
  repaymentPeriodMonths?: number;
  shareTier?: string;
  registrationFeePaid?: boolean;
  registrationFeeAmount?: number;
  paymentMethod?: string;
  paymentReference?: string;
  paymentDate?: string;
  depositingAccountName?: string;
  hasOnboardingFeePop?: boolean;
  hasFirstWeeklyContributionPop?: boolean;
  recommenderName?: string;
  purpose?: string;
  interestRateMonthly?: number;
  eventType?: string;
  occurrenceDate?: string;
  preferredMode?: string;
  amountApproved?: number;
  totalRepaid?: number;
  receiptIssued?: boolean;
  receiptNumber?: string;
  receiptIssuedAt?: string;
  receiptIssuedBy?: string;
  receiptDispatchedToApplicant?: boolean;
  receiptDispatchedToRecommender?: boolean;
  receiptDispatchSummary?: string;
  decisionComment?: string;
  decisionBy?: string;
  decisionDate?: string;
  probationUntil?: string;
}

export type DocumentCategory =
  | 'National ID Copy'
  | 'Signed Compliance Declaration'
  | 'Ratified Constitution'
  | 'Signed Agreement'
  | 'Official Letter'
  | 'Tax Form'
  | 'Passport Photo'
  | 'Proof of Residence'
  | 'Proof of Payment'
  | 'Rejected Application'
  | 'Other';

export interface MemberDocument {
  id: string;
  memberId: string;
  memberName: string;
  title: string;
  category: DocumentCategory;
  file: AttachmentFile;
  uploadedById: string;
  uploadedByName: string;
  uploadedAt: string;
  notes?: string;
  committeeOnly?: boolean;
  applicationType?: 'Membership' | 'Loan';
  applicationId?: string;
  rejectionReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionStage?: string;
  archivedAttachments?: AttachmentFile[];
  complianceSignatureId?: string;
  complianceVerificationCode?: string;
  validatedByName?: string;
  validatedByRole?: PortalRole;
  validatedAt?: string;
}

export interface RepaymentInstallment {
  installmentNumber: number;
  expectedDate: string;
  openingPrincipal: number;
  principalDue: number;
  monthlyInterest: number;
  cumulativeInterest: number;
  totalInstallment: number;
  remainingBalance: number;
  amountPaidTowardInstallment: number;
  status: 'Paid' | 'Partial' | 'Upcoming' | 'Overdue';
}

export interface Investment {
  id: string;
  name: string;
  type: 'Loan Portfolio' | 'Real Estate' | 'Treasury Bonds' | 'Agribusiness' | 'Fixed Deposit' | string;
  startDate: string;
  maturityDate?: string;
  termMonths?: number;
  capital: number;
  grossProfit?: number;
  depreciationRatePct?: number;
  depreciationAmount?: number;
  damagesLossAmount?: number;
  depreciationAndDamagesNotes?: string;
  profit: number;
  profitPerActiveMember: number;
  roiRatePct?: number;
  lastRoiRecordedAt?: string;
  distributedProfitTotal?: number;
  status: 'Active' | 'Matured' | 'Reviewing';
  description?: string;
}

export interface InvestmentReturnEntry {
  id: string;
  investmentId: string;
  investmentName: string;
  recordedAt: string;
  recordedById: string;
  recordedByName: string;
  capitalBase: number;
  inputMode: 'ROI_Percentage' | 'Profit_Amount';
  roiRatePct: number;
  grossProfitAmount?: number;
  depreciationDeducted?: number;
  damagesDeducted?: number;
  profitAmount: number;
  eligibleMembersCount: number;
  equalSharePerMember: number;
  notes?: string;
  distributedImmediately: boolean;
}

export interface EqualProfitAllocationItem {
  memberId: string;
  memberName: string;
  admissionNo?: string;
  role: PortalRole;
  tier: MemberShareTier;
  equalAmount: number;
}

export interface EqualProfitDistribution {
  id: string;
  title: string;
  sourceInvestmentId?: string;
  sourceInvestmentName?: string;
  distributedAt: string;
  distributedById: string;
  distributedByName: string;
  totalProfitPool: number;
  eligibleMembersCount: number;
  equalSharePerMember: number;
  creditMode: 'Record_Payout_Voucher' | 'Credit_Member_Shares';
  notes?: string;
  allocations: EqualProfitAllocationItem[];
}

export type LoyaltyMilestoneKey =
  | 'five_year_contributor'
  | 'three_year_steward'
  | 'one_year_saver'
  | 'millionaire_shareholder'
  | 'half_million_builder'
  | 'zero_default_borrower'
  | 'governance_anchor'
  | 'founding_pioneer'
  | 'custom_award';

export interface LoyaltyMilestoneBadge {
  key: LoyaltyMilestoneKey;
  title: string;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
  category: 'Tenure' | 'Savings' | 'Credit' | 'Governance' | 'Recognition';
  points: number;
  earnedAt: string;
  congratulatoryMessage: string;
}

export interface CustomLoyaltyAward {
  id: string;
  memberId: string;
  memberName: string;
  badgeTitle: string;
  tier: LoyaltyMilestoneBadge['tier'];
  message: string;
  awardedById: string;
  awardedByName: string;
  awardedAt: string;
}

export interface MemberLoyaltyProfile {
  memberId: string;
  memberName: string;
  admissionNo?: string;
  role: PortalRole;
  tier: MemberShareTier;
  joinedDate: string;
  tenureYears: number;
  loyaltyPoints: number;
  loyaltyRank: 'Heritage Patron' | 'Legacy Steward' | 'Committed Builder' | 'Rising Saver';
  badges: LoyaltyMilestoneBadge[];
  nextMilestoneTitle: string;
  nextMilestoneProgressPct: number;
  congratulatoryHeadline: string;
  verifiedContributionsCount: number;
  sharesTotal: number;
}

export interface InternalMessage {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string; // 'ALL_COMMITTEE' or member ID
  recipientName: string;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  category?: 'General' | 'Loan Inquiry' | 'Welfare' | 'Committee Notice' | 'Official Receipt';
  applicationId?: string;
  receiptNumber?: string;
  receiptSummary?: ApplicationStatusSummary;
}

export interface SaccoStatementSummary {
  statusAsAtDate: string;
  financialYear: string;
  fyStartDate: string;
  fyEndDate: string;
  insurancePayoutDate: string; // 2 weeks prior to FY end (Article 14.2)
  sharesPayoutDate: string; // FY end (Article 14.1)
  totalMembersCount: number;
  paidRegistrationCount: number;
  totalRegistrationFees: number;
  annualRetainerPaidCount: number;
  totalAnnualRetainerFees: number;
  totalSaccoShares: number;
  totalSaccoInsurance: number;
  totalWelfareDisbursed: number;
  netInsurancePool: number;
  totalContributionFines: number;
  totalLoanPenalties: number;
  totalFines: number;
  totalLoanProcessingFees?: number;
  totalOtherSaccoFees?: number;
  saccoPoolTotal?: number;
  totalSharedInvestmentProfits?: number;
  totalWeeklyMemberSavings?: number;
  lastSaccoPayDate: string;
  lastSaccoPayTime?: string;
  saccoCompliance: number;
  totalInvestmentsCapital: number;
  totalInvestmentNetBookValue?: number;
  totalInvestmentDepreciation?: number;
  totalInvestmentDamages?: number;
  totalInvestmentProfit: number;
  totalLoanInterestEarned: number;
  totalProfits: number;
  totalWelfareExpenditures: number;
  netDistributableSurplusAfterExpenditures?: number;
  expectedInsurancePayoutTotal: number;
  expectedSharesPayoutTotal: number;
  totalLoanPortfolio: number;
  totalRepaidLoans: number;
  totalOutstandingLoans: number;
  investableCapital: number;
  totalBalanceCarriedForward: number;
  chairName: string;
  secName: string;
  treasName: string;
}

export interface MeetingRoomParticipant {
  memberId: string;
  name: string;
  role: PortalRole;
  audioEnabled: boolean;
  muted: boolean;
  handRaised: boolean;
  joinedAt: string;
  videoEnabled?: boolean;
}

export interface DirectCallInvitation {
  callerId: string;
  callerName: string;
  callerRole: PortalRole;
  targetId: string;
  targetName: string;
  roomId: string;
  callMode: 'video' | 'audio';
  timestamp: number;
}

export interface IncomingCallEvent {
  callerId: string;
  callerName: string;
  callerRole?: PortalRole;
  roomId: string;
  callMode: 'video' | 'audio';
  timestamp: number;
}

export interface MeetingChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: PortalRole;
  text: string;
  sentAt: string;
}

export interface OnlineMeetingRoomSummary {
  roomId: string;
  title: string;
  linkedMeetingId?: string;
  description?: string;
  participantCount: number;
  participants: MeetingRoomParticipant[];
  messageCount: number;
}

export interface YearEndMemberProfitSummary {
  memberId: string;
  memberName: string;
  admissionNo?: string;
  role: PortalRole;
  tier: MemberShareTier;
  closingShares: number;
  netInsuranceShare: number;
  equalProfitsReceived: number;
  shareDividendProjection: number;
  totalEstimatedPayout: number;
}

export interface YearEndDistributionRecordSummary {
  id: string;
  title: string;
  sourceInvestmentName?: string;
  distributedAt: string;
  totalProfitPool: number;
  eligibleMembersCount: number;
  equalSharePerMember: number;
  creditMode: 'Record_Payout_Voucher' | 'Credit_Member_Shares';
}

export interface YearEndReconciliationReport {
  id: string;
  financialYear: string;
  fyStartDate: string;
  reportDate: string; // YYYY-12-31
  generatedAt: string;
  triggerType: 'Auto_Dec31_Service' | 'Manual_Committee_Trigger';
  generatedBy: string;
  activeMembersCount: number;
  openingShareCapital: number;
  closingShareCapital: number;
  fyShareAdditions: number;
  netShareGrowthAmount: number;
  netShareGrowthPct: number;
  openingTotalEquity: number;
  closingTotalEquity: number;
  netGrowthAmount: number;
  netGrowthPct: number;
  closingInsurancePool: number;
  totalWelfareDisbursed: number;
  netInsurancePool: number;
  insurancePayoutDate: string;
  totalRegistrationFees: number;
  totalFinesAndPenalties: number;
  totalInvestmentCapital: number;
  totalInvestmentNetBookValue?: number;
  totalInvestmentDepreciation?: number;
  totalInvestmentDamages?: number;
  totalInvestmentProfit: number;
  totalLoanInterestEarned: number;
  grossRevenue: number;
  totalProfitPoolAvailable: number;
  statutoryReserve20: number;
  retainedEarnings10: number;
  distributableSurplus70: number;
  totalWelfareExpenditures: number;
  netDistributablePoolAfterExpenditures: number;
  equalDistributionsCount: number;
  totalProfitsDistributedEqually: number;
  equalSharePerMemberTotal: number;
  undistributedProfitPool: number;
  totalLoansDisbursed: number;
  totalLoansRepaid: number;
  totalOutstandingLoans: number;
  committeeNotified: boolean;
  summaryNotes: string;
  distributionRecords: YearEndDistributionRecordSummary[];
  memberProfitSummaries: YearEndMemberProfitSummary[];
}

export interface AdminViewContextMemberOption {
  id: string;
  name: string;
  role: PortalRole;
  tier: MemberShareTier;
  status: Member['status'];
  admissionNo?: string;
}

export interface AdminViewContext {
  isSystemAdmin: boolean;
  isImpersonating: boolean;
  activeViewId: string;
  activeViewName: string;
  activeViewRole: PortalRole;
  availableMembers: AdminViewContextMemberOption[];
}

export type PortalAccountMode = 'management' | 'member';

export interface AccountModeContext {
  canToggle: boolean;
  activeMode: PortalAccountMode;
  committeeRole: PortalRole;
  committeeRights: MemberRightsMap;
  memberRights: MemberRightsMap;
}

export type NoticeBoardCategory =
  | 'Announcement'
  | 'Candidate Manifesto'
  | 'AGM & Meeting Notice'
  | 'Policy & Circular'
  | 'Dividend & Finance'
  | 'Welfare & Community';

export type NoticeBoardPriority = 'Urgent' | 'Important' | 'Normal';

export interface NoticeBoardReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: PortalRole;
  content: string;
  postedAt: string;
}

export interface NoticeBoardPollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface NoticeBoardPoll {
  question: string;
  options: NoticeBoardPollOption[];
  allowChangeVote?: boolean;
  closesAt?: string;
  isAgmPoll?: boolean;
  agmSessionTitle?: string;
  agendaItem?: string;
  quorumTargetPct?: number;
  isClosed?: boolean;
}

export interface NoticeBoardPost {
  id: string;
  title: string;
  category: NoticeBoardCategory;
  priority: NoticeBoardPriority;
  content: string;
  pinned?: boolean;
  authorId: string;
  authorName: string;
  authorRole: PortalRole;
  postedAt: string;
  updatedAt?: string;
  expiresAt?: string;
  candidateName?: string;
  candidateMemberId?: string;
  candidatePosition?: string;
  campaignSlogan?: string;
  keyPledges?: string[];
  attachment?: AttachmentFile;
  acknowledgedByIds?: string[];
  replies?: NoticeBoardReply[];
  poll?: NoticeBoardPoll;
}

export type StandardSaccoDocType =
  | 'membership_appointment'
  | 'loan_approval'
  | 'loan_appraisal_checklist'
  | 'loan_agreement'
  | 'membership_suspension'
  | 'membership_termination'
  | 'membership_probation'
  | 'committee_appointment'
  | 'member_clearance'
  | 'guarantor_notice'
  | 'guarantor_indemnity'
  | 'annual_retainer_notice'
  | 'agm_resolution'
  | 'membership_induction'
  | 'dividend_share_certificate'
  | 'custom_letter';

export interface StandardSaccoDocumentDraft {
  docType: StandardSaccoDocType;
  documentTitle: string;
  badgeText: string;
  isConfidential: boolean;
  referenceNo: string;
  issueDate: string;
  recipientMemberId?: string;
  recipientName: string;
  recipientDesignationOrId: string;
  recipientContact: string;
  subjectLine: string;
  salutation: string;
  bodyParagraphs: string[];
  bulletPoints: string[];
  closingNote: string;
  signatoryName: string;
  signatoryTitle: string;
  countersignatoryName?: string;
  countersignatoryTitle?: string;
}





