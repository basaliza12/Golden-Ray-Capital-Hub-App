import { COMMITTEE_ROLES } from '../types.ts';
import type {
  ApplicationStatusStepItem,
  Loan,
  LoanWorkflowStage,
  Member,
  MemberRole,
  MembershipApplication,
  MembershipWorkflowStage,
  PortalRole,
  WelfareClaim,
  WelfareWorkflowStage,
} from '../types.ts';

export function isManagementCommitteeRole(role?: string | null): role is MemberRole {
  return Boolean(role && COMMITTEE_ROLES.includes(role as MemberRole));
}

export function resolveMemberRoleByIdentity(
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[],
  identity: { id?: string; name?: string; email?: string; fallbackRole?: PortalRole }
): PortalRole | undefined {
  if (identity.fallbackRole && isManagementCommitteeRole(identity.fallbackRole)) {
    return identity.fallbackRole;
  }
  const cleanId = identity.id?.trim();
  if (cleanId) {
    const byId = members.find((m) => m.id === cleanId);
    if (byId) return byId.role;
  }
  const cleanEmail = identity.email?.trim().toLowerCase();
  if (cleanEmail) {
    const byEmail = members.find((m) => m.email?.trim().toLowerCase() === cleanEmail);
    if (byEmail) return byEmail.role;
  }
  const cleanName = identity.name?.trim().toLowerCase();
  if (cleanName) {
    const byName = members.find((m) => m.name?.trim().toLowerCase() === cleanName);
    if (byName) return byName.role;
  }
  return identity.fallbackRole;
}

export function resolveLoanApplicantRole(
  loan: Pick<Loan, 'borrowerId' | 'borrowerName' | 'borrowerRole'>,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): PortalRole | undefined {
  return resolveMemberRoleByIdentity(members, {
    id: loan.borrowerId,
    name: loan.borrowerName,
    fallbackRole: loan.borrowerRole,
  });
}

export function resolveWelfareApplicantRole(
  claim: Pick<WelfareClaim, 'memberId' | 'memberName' | 'applicantRole'>,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): PortalRole | undefined {
  return resolveMemberRoleByIdentity(members, {
    id: claim.memberId,
    name: claim.memberName,
    fallbackRole: claim.applicantRole,
  });
}

export function resolveMembershipApplicantRole(
  app: Pick<MembershipApplication, 'assignedMemberId' | 'fullName' | 'email' | 'applicantRole'>,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): PortalRole | undefined {
  if (app.applicantRole && isManagementCommitteeRole(app.applicantRole)) {
    return app.applicantRole;
  }
  if (app.assignedMemberId) {
    const byId = members.find((m) => m.id === app.assignedMemberId);
    if (byId && isManagementCommitteeRole(byId.role)) return byId.role;
  }
  const cleanEmail = app.email?.trim().toLowerCase();
  if (cleanEmail) {
    const byEmail = members.find((m) => m.email?.trim().toLowerCase() === cleanEmail);
    if (byEmail && isManagementCommitteeRole(byEmail.role)) return byEmail.role;
  }
  const cleanName = app.fullName?.trim().toLowerCase();
  if (cleanName) {
    const byName = members.find((m) => m.name?.trim().toLowerCase() === cleanName);
    if (byName && isManagementCommitteeRole(byName.role)) return byName.role;
  }
  return app.applicantRole;
}

export interface CommitteeRoutingFlags {
  applicantRole?: PortalRole;
  isCommitteeApplicant: boolean;
  isChairpersonApplicant: boolean;
  isViceChairpersonApplicant: boolean;
  isOtherCommitteeApplicant: boolean;
  skipCoordinator: boolean;
  skipTreasurer: boolean;
  requiresViceChairBeforeChair: boolean;
  finalApproverMode: 'chair_or_vc' | 'vc_only' | 'chair_only';
}

export function getCommitteeRoutingFlags(applicantRole?: PortalRole): CommitteeRoutingFlags {
  const isCommitteeApplicant = isManagementCommitteeRole(applicantRole);
  const isChairpersonApplicant = applicantRole === 'Chairperson';
  const isViceChairpersonApplicant = applicantRole === 'Vice Chairperson';
  const isOtherCommitteeApplicant =
    isCommitteeApplicant && !isChairpersonApplicant && !isViceChairpersonApplicant;

  return {
    applicantRole,
    isCommitteeApplicant,
    isChairpersonApplicant,
    isViceChairpersonApplicant,
    isOtherCommitteeApplicant,
    skipCoordinator: applicantRole === 'Coordinator',
    skipTreasurer: applicantRole === 'Treasurer',
    requiresViceChairBeforeChair: isOtherCommitteeApplicant,
    finalApproverMode: isChairpersonApplicant
      ? 'vc_only'
      : isViceChairpersonApplicant || isOtherCommitteeApplicant
        ? 'chair_only'
        : 'chair_or_vc',
  };
}

// ============================================================================
// Initial Stages & Next-Stage Transitions
// ============================================================================

export function getInitialLoanWorkflowState(applicantRole?: PortalRole): {
  workflowStage: LoanWorkflowStage;
  guarantorApproved: boolean;
  treasurerValidated: boolean;
  viceChairpersonApproved: boolean;
  chairpersonApproved: boolean;
} {
  void applicantRole;
  return {
    workflowStage: 'Pending_Guarantor',
    guarantorApproved: false,
    treasurerValidated: false,
    viceChairpersonApproved: false,
    chairpersonApproved: false,
  };
}

export function getNextLoanStageAfterGuarantor(applicantRole?: PortalRole): {
  nextStage: LoanWorkflowStage;
  autoSkippedTreasurer: boolean;
} {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.skipTreasurer) {
    return { nextStage: 'Pending_ViceChairperson', autoSkippedTreasurer: true };
  }
  return { nextStage: 'Pending_Treasurer', autoSkippedTreasurer: false };
}

export function getNextLoanStageAfterTreasurer(applicantRole?: PortalRole): LoanWorkflowStage {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.isChairpersonApplicant || flags.requiresViceChairBeforeChair) {
    return 'Pending_ViceChairperson';
  }
  return 'Pending_Chairperson';
}

export function getInitialWelfareWorkflowState(applicantRole?: PortalRole): {
  workflowStage: WelfareWorkflowStage;
  coordinatorReviewed: boolean;
  treasurerValidated: boolean;
  viceChairpersonApproved: boolean;
  chairpersonApproved: boolean;
} {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.skipCoordinator) {
    return {
      workflowStage: 'Pending_Treasurer',
      coordinatorReviewed: true,
      treasurerValidated: false,
      viceChairpersonApproved: false,
      chairpersonApproved: false,
    };
  }
  return {
    workflowStage: 'Pending_Coordinator',
    coordinatorReviewed: false,
    treasurerValidated: false,
    viceChairpersonApproved: false,
    chairpersonApproved: false,
  };
}

export function getNextWelfareStageAfterCoordinator(applicantRole?: PortalRole): {
  nextStage: WelfareWorkflowStage;
  autoSkippedTreasurer: boolean;
} {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.skipTreasurer) {
    return { nextStage: 'Pending_ViceChairperson', autoSkippedTreasurer: true };
  }
  return { nextStage: 'Pending_Treasurer', autoSkippedTreasurer: false };
}

export function getNextWelfareStageAfterTreasurer(applicantRole?: PortalRole): WelfareWorkflowStage {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.isChairpersonApplicant || flags.requiresViceChairBeforeChair) {
    return 'Pending_ViceChairperson';
  }
  return 'Pending_Chairperson';
}

export function getNextMembershipStageAfterRecommender(applicantRole?: PortalRole): {
  nextStage: MembershipWorkflowStage;
  autoSkippedTreasurer: boolean;
} {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.skipTreasurer) {
    return { nextStage: 'Pending_ViceChair_Approval', autoSkippedTreasurer: true };
  }
  return { nextStage: 'Pending_Treasurer', autoSkippedTreasurer: false };
}

export function getNextMembershipStageAfterTreasurer(
  applicantRole?: PortalRole
): MembershipWorkflowStage {
  const flags = getCommitteeRoutingFlags(applicantRole);
  if (flags.isChairpersonApplicant || flags.requiresViceChairBeforeChair) {
    return 'Pending_ViceChair_Approval';
  }
  return 'Pending_Chairperson';
}

// ============================================================================
// Pipeline Step Builders (3 or 4 Steps depending on Applicant Committee Role)
// ============================================================================

export function buildLoanPipelineSteps(
  loan: Loan,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): ApplicationStatusStepItem[] {
  const applicantRole = resolveLoanApplicantRole(loan, members);
  const flags = getCommitteeRoutingFlags(applicantRole);
  const isApproved = Boolean(
    loan.chairpersonApproved ||
      loan.workflowStage === 'Processing_Form_Issued' ||
      loan.workflowStage === 'Completed'
  );
  const gDone = Boolean(loan.guarantorApproved);
  const tDone = Boolean(loan.treasurerValidated);
  const vcDone = Boolean(loan.viceChairpersonApproved || (flags.isChairpersonApplicant && isApproved));

  if (flags.isChairpersonApplicant) {
    return [
      {
        step: 1,
        label: `Guarantor (${loan.guarantorName || 'Active Member'})`,
        done: gDone,
        current: loan.workflowStage === 'Pending_Guarantor',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: loan.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chairperson Approval (Chair Recused)',
        done: vcDone || isApproved,
        current: loan.workflowStage === 'Pending_ViceChairperson',
      },
    ];
  }

  if (flags.isViceChairpersonApplicant) {
    return [
      {
        step: 1,
        label: `Guarantor (${loan.guarantorName || 'Active Member'})`,
        done: gDone,
        current: loan.workflowStage === 'Pending_Guarantor',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: loan.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Chairperson Approval (Vice Chair Recused)',
        done: isApproved,
        current: loan.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  if (flags.requiresViceChairBeforeChair) {
    return [
      {
        step: 1,
        label: `Guarantor (${loan.guarantorName || 'Active Member'})`,
        done: gDone,
        current: loan.workflowStage === 'Pending_Guarantor',
      },
      {
        step: 2,
        label: flags.skipTreasurer
          ? 'Treasurer (Auto-Skipped — Applicant)'
          : 'Treasurer Validation',
        done: tDone,
        optional: flags.skipTreasurer,
        current: !flags.skipTreasurer && loan.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chairperson Approval',
        done: vcDone || isApproved,
        current: loan.workflowStage === 'Pending_ViceChairperson',
      },
      {
        step: 4,
        label: 'Chairperson Final Approval',
        done: isApproved,
        current: loan.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  return [
    {
      step: 1,
      label: `Guarantor (${loan.guarantorName || 'Active Member'})`,
      done: gDone,
      current: loan.workflowStage === 'Pending_Guarantor',
    },
    {
      step: 2,
      label: 'Treasurer Validation',
      done: tDone,
      current: loan.workflowStage === 'Pending_Treasurer',
    },
    {
      step: 3,
      label: 'Chairperson Approval',
      done: isApproved,
      current: loan.workflowStage === 'Pending_Chairperson',
    },
  ];
}

export function buildWelfarePipelineSteps(
  claim: WelfareClaim,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): ApplicationStatusStepItem[] {
  const applicantRole = resolveWelfareApplicantRole(claim, members);
  const flags = getCommitteeRoutingFlags(applicantRole);
  const isApproved = Boolean(claim.chairpersonApproved || claim.workflowStage === 'Approved_Paid');
  const cDone = Boolean(claim.coordinatorReviewed);
  const tDone = Boolean(claim.treasurerValidated);
  const vcDone = Boolean(claim.viceChairpersonApproved || (flags.isChairpersonApplicant && isApproved));

  if (flags.isChairpersonApplicant) {
    return [
      {
        step: 1,
        label: 'Coordinator/Publicity Officer Review',
        done: cDone,
        current: claim.workflowStage === 'Pending_Coordinator',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: claim.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chair Approval & Payout (Chair Recused)',
        done: vcDone || isApproved,
        current: claim.workflowStage === 'Pending_ViceChairperson',
      },
    ];
  }

  if (flags.isViceChairpersonApplicant) {
    return [
      {
        step: 1,
        label: 'Coordinator/Publicity Officer Review',
        done: cDone,
        current: claim.workflowStage === 'Pending_Coordinator',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: claim.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Chairperson Approval & Payout (VC Recused)',
        done: isApproved,
        current: claim.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  if (flags.requiresViceChairBeforeChair) {
    return [
      {
        step: 1,
        label: flags.skipCoordinator
          ? 'Coordinator (Auto-Skipped — Applicant)'
          : 'Coordinator Review',
        done: cDone,
        optional: flags.skipCoordinator,
        current: !flags.skipCoordinator && claim.workflowStage === 'Pending_Coordinator',
      },
      {
        step: 2,
        label: flags.skipTreasurer
          ? 'Treasurer (Auto-Skipped — Applicant)'
          : 'Treasurer Validation',
        done: tDone,
        optional: flags.skipTreasurer,
        current: !flags.skipTreasurer && claim.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chairperson Approval',
        done: vcDone || isApproved,
        current: claim.workflowStage === 'Pending_ViceChairperson',
      },
      {
        step: 4,
        label: 'Chairperson Final Approval & Payout',
        done: isApproved,
        current: claim.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  return [
    {
      step: 1,
      label: 'Coordinator/Publicity Officer Review',
      done: cDone,
      current: claim.workflowStage === 'Pending_Coordinator',
    },
    {
      step: 2,
      label: 'Treasurer Validation',
      done: tDone,
      current: claim.workflowStage === 'Pending_Treasurer',
    },
    {
      step: 3,
      label: 'Chairperson Approval & Payout',
      done: isApproved,
      current: claim.workflowStage === 'Pending_Chairperson',
    },
  ];
}

export function buildMembershipPipelineSteps(
  app: MembershipApplication,
  members: Pick<Member, 'id' | 'name' | 'email' | 'role'>[] = []
): ApplicationStatusStepItem[] {
  const applicantRole = resolveMembershipApplicantRole(app, members);
  const flags = getCommitteeRoutingFlags(applicantRole);
  const isApproved = Boolean(app.chairpersonApproved || app.workflowStage === 'Completed_Approved');
  const rDone = Boolean(app.recommenderApproved);
  const tDone = Boolean(app.treasurerValidated);
  const vcDone = Boolean(app.viceChairApproved || (flags.isChairpersonApplicant && isApproved));

  if (flags.isChairpersonApplicant) {
    return [
      {
        step: 1,
        label: `Recommender (${app.recommenderName || 'Active Member'})`,
        done: rDone,
        current: app.workflowStage === 'Pending_Recommender',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: app.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chair Approval & Admission (Chair Recused)',
        done: vcDone || isApproved,
        current: app.workflowStage === 'Pending_ViceChair_Approval',
      },
    ];
  }

  if (flags.isViceChairpersonApplicant) {
    return [
      {
        step: 1,
        label: `Recommender (${app.recommenderName || 'Active Member'})`,
        done: rDone,
        current: app.workflowStage === 'Pending_Recommender',
      },
      {
        step: 2,
        label: 'Treasurer Validation',
        done: tDone,
        current: app.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Chairperson Approval & Admission (VC Recused)',
        done: isApproved,
        current: app.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  if (flags.requiresViceChairBeforeChair) {
    return [
      {
        step: 1,
        label: `Recommender (${app.recommenderName || 'Active Member'})`,
        done: rDone,
        current: app.workflowStage === 'Pending_Recommender',
      },
      {
        step: 2,
        label: flags.skipTreasurer
          ? 'Treasurer (Auto-Skipped — Applicant)'
          : 'Treasurer Validation',
        done: tDone,
        optional: flags.skipTreasurer,
        current: !flags.skipTreasurer && app.workflowStage === 'Pending_Treasurer',
      },
      {
        step: 3,
        label: 'Vice Chairperson Approval',
        done: vcDone || isApproved,
        current: app.workflowStage === 'Pending_ViceChair_Approval',
      },
      {
        step: 4,
        label: 'Chairperson & Admission',
        done: isApproved,
        current: app.workflowStage === 'Pending_Chairperson',
      },
    ];
  }

  return [
    {
      step: 1,
      label: `Recommender (${app.recommenderName || 'Active Member'})`,
      done: rDone,
      current: app.workflowStage === 'Pending_Recommender',
    },
    {
      step: 2,
      label: 'Treasurer Validation',
      done: tDone,
      current: app.workflowStage === 'Pending_Treasurer',
    },
    {
      step: 3,
      label: 'Chairperson & Admission',
      done: isApproved,
      current: app.workflowStage === 'Pending_Chairperson',
    },
  ];
}

export function hasMembershipOnboardingFeePop(
  app: Pick<
    MembershipApplication,
    'proofOfPaymentAttachment' | 'attachments' | 'proofOfPaymentsConfirmed'
  >
): boolean {
  if (app.proofOfPaymentAttachment && Boolean(app.proofOfPaymentAttachment.name)) {
    return true;
  }
  if (Array.isArray(app.attachments)) {
    const matchedPop = app.attachments.find((att) => {
      const haystack = `${att.category || ''} ${att.name || ''}`;
      const isWeeklyOnly =
        /first\s*weekly|weekly\s*contribution/i.test(haystack) &&
        !/onboarding|registration/i.test(haystack);
      if (isWeeklyOnly) return false;
      return /pop|proof\s*of\s*payment|onboarding\s*fee|registration\s*fee|payment\s*receipt|deposit\s*slip/i.test(
        haystack
      );
    });
    if (matchedPop) return true;
  }
  return Boolean(app.proofOfPaymentsConfirmed);
}

export function hasMembershipFirstWeeklyContributionPop(
  app: Pick<
    MembershipApplication,
    'firstWeeklyContributionPopAttachment' | 'attachments'
  >
): boolean {
  if (
    app.firstWeeklyContributionPopAttachment &&
    Boolean(app.firstWeeklyContributionPopAttachment.name)
  ) {
    return true;
  }
  if (Array.isArray(app.attachments)) {
    const matched = app.attachments.find((att) =>
      /first\s*weekly|weekly\s*contribution|contribution\s*pop/i.test(
        `${att.category || ''} ${att.name || ''}`
      )
    );
    if (matched) return true;
  }
  return false;
}

export function isMembershipReceiptEligible(
  app: Pick<
    MembershipApplication,
    | 'proofOfPaymentAttachment'
    | 'firstWeeklyContributionPopAttachment'
    | 'attachments'
    | 'proofOfPaymentsConfirmed'
    | 'registrationFeePaid'
    | 'paymentMethod'
    | 'recommenderApproved'
    | 'treasurerValidated'
    | 'workflowStage'
  >
): boolean {
  if (
    app.workflowStage === 'Rejected' ||
    app.workflowStage === 'Declined' ||
    app.workflowStage === 'Voided'
  ) {
    return false;
  }
  const hasPop = hasMembershipOnboardingFeePop(app);
  const hasWeeklyPop = hasMembershipFirstWeeklyContributionPop(app);
  const hasMode = Boolean(app.paymentMethod && app.paymentMethod.trim());
  const feePaid = Boolean(app.registrationFeePaid);
  return Boolean(
    hasPop &&
      hasWeeklyPop &&
      hasMode &&
      feePaid &&
      app.recommenderApproved &&
      app.treasurerValidated
  );
}

export function getMembershipReceiptPendingReason(
  app: Pick<
    MembershipApplication,
    | 'proofOfPaymentAttachment'
    | 'firstWeeklyContributionPopAttachment'
    | 'attachments'
    | 'proofOfPaymentsConfirmed'
    | 'registrationFeePaid'
    | 'paymentMethod'
    | 'recommenderApproved'
    | 'treasurerValidated'
    | 'workflowStage'
  >
): string {
  if (
    app.workflowStage === 'Rejected' ||
    app.workflowStage === 'Declined' ||
    app.workflowStage === 'Voided'
  ) {
    return `Application ${app.workflowStage.replace(/_/g, ' ').toLowerCase()} — no official receipt issued.`;
  }
  const missing: string[] = [];
  if (!app.registrationFeePaid) missing.push('Onboarding Fee payment confirmation');
  if (!app.paymentMethod?.trim()) missing.push('Mode of payment');
  if (!hasMembershipOnboardingFeePop(app)) {
    missing.push('Onboarding Fee POP attachment');
  }
  if (!hasMembershipFirstWeeklyContributionPop(app)) {
    missing.push('First Weekly Contribution POP attachment');
  }
  if (!app.recommenderApproved) missing.push('Recommender review');
  if (!app.treasurerValidated) missing.push('Treasurer validation');
  if (missing.length === 0) return 'Official receipt issued and dispatched.';
  return `Receipt locked: requires ${missing.join(', ')}.`;
}

