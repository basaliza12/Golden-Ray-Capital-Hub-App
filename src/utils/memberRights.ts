import type { MemberRightKey, MemberRightsMap, PortalAccountMode, PortalRole } from '../types.ts';

export interface MemberRightDefinition {
  key: MemberRightKey;
  label: string;
  category: 'Membership' | 'Credit' | 'Treasury' | 'Governance';
  description: string;
}

export const MEMBER_RIGHT_DEFINITIONS: MemberRightDefinition[] = [
  {
    key: 'viewMembersDirectory',
    label: 'Members Directory Access',
    category: 'Membership',
    description: 'View full SACCO members ledger, contact details, and member profiles.',
  },
  {
    key: 'manageMembersRegister',
    label: 'Member Onboarding & Activation',
    category: 'Membership',
    description: 'Register members, edit profiles, issue activation codes, and manage credentials.',
  },
  {
    key: 'approveMembershipApps',
    label: 'Membership Workflow Sign-Off',
    category: 'Membership',
    description: 'Recommend, validate, place on probation, approve, or reject membership applications.',
  },
  {
    key: 'approveLoans',
    label: 'Loan Underwriting & Waivers',
    category: 'Credit',
    description: 'Validate, approve, waive, reject, or record repayments for SACCO loan requests.',
  },
  {
    key: 'manageFinanceAndVouchers',
    label: 'Contributions & Treasury Ledgers',
    category: 'Treasury',
    description: 'Verify or adjust payment vouchers, savings mandates, and dividend/insurance statements.',
  },
  {
    key: 'manageInvestmentsAndRoi',
    label: 'Investments, ROI & Profit Sharing',
    category: 'Treasury',
    description: 'Create investment projects, record ROI returns, and distribute profits equally to members.',
  },
  {
    key: 'manageWelfareClaims',
    label: 'Welfare Support & Payouts',
    category: 'Governance',
    description: 'Verify, approve, and mark welfare claims as paid from the insurance pool.',
  },
  {
    key: 'manageMeetingsAndComms',
    label: 'Meetings, Attendance & Broadcasts',
    category: 'Governance',
    description: 'Schedule meetings, manage attendance fines, host rooms, and send email/SMS notices.',
  },
  {
    key: 'manageLoyaltyRewards',
    label: 'Loyalty Milestones & Awards',
    category: 'Governance',
    description: 'Send automated congratulatory notices and confer custom member loyalty badges.',
  },
  {
    key: 'accessDocumentVault',
    label: 'Signed Documents Vault & SACCO Files',
    category: 'Governance',
    description:
      'Access the Signed Documents Vault and all restricted SACCO documents (Chairperson, Vice Chairperson, Secretary & Treasurer only).',
  },
];

export const ALL_MEMBER_RIGHT_KEYS: MemberRightKey[] = MEMBER_RIGHT_DEFINITIONS.map((d) => d.key);

export const FULL_RIGHTS_TRUE: MemberRightsMap = {
  viewMembersDirectory: true,
  manageMembersRegister: true,
  approveMembershipApps: true,
  approveLoans: true,
  manageFinanceAndVouchers: true,
  manageInvestmentsAndRoi: true,
  manageWelfareClaims: true,
  manageMeetingsAndComms: true,
  manageLoyaltyRewards: true,
  accessDocumentVault: true,
};

export const BASE_MEMBER_RIGHTS: MemberRightsMap = {
  viewMembersDirectory: true,
  manageMembersRegister: false,
  approveMembershipApps: false,
  approveLoans: false,
  manageFinanceAndVouchers: false,
  manageInvestmentsAndRoi: false,
  manageWelfareClaims: false,
  manageMeetingsAndComms: false,
  manageLoyaltyRewards: false,
  accessDocumentVault: false,
};

export const DEFAULT_ROLE_RIGHTS: Record<PortalRole, MemberRightsMap> = {
  'System Admin': { ...FULL_RIGHTS_TRUE },
  Chairperson: {
    ...FULL_RIGHTS_TRUE,
    manageMembersRegister: true,
  },
  'Vice Chairperson': {
    ...FULL_RIGHTS_TRUE,
    manageInvestmentsAndRoi: true,
  },
  Secretary: {
    viewMembersDirectory: true,
    manageMembersRegister: true,
    approveMembershipApps: true,
    approveLoans: false,
    manageFinanceAndVouchers: false,
    manageInvestmentsAndRoi: false,
    manageWelfareClaims: false,
    manageMeetingsAndComms: true,
    manageLoyaltyRewards: true,
    accessDocumentVault: true,
  },
  Treasurer: {
    viewMembersDirectory: true,
    manageMembersRegister: false,
    approveMembershipApps: true,
    approveLoans: true,
    manageFinanceAndVouchers: true,
    manageInvestmentsAndRoi: true,
    manageWelfareClaims: true,
    manageMeetingsAndComms: false,
    manageLoyaltyRewards: false,
    accessDocumentVault: true,
  },
  Coordinator: {
    viewMembersDirectory: true,
    manageMembersRegister: false,
    approveMembershipApps: false,
    approveLoans: false,
    manageFinanceAndVouchers: false,
    manageInvestmentsAndRoi: false,
    manageWelfareClaims: true,
    manageMeetingsAndComms: true,
    manageLoyaltyRewards: true,
    accessDocumentVault: false,
  },
  Member: { ...BASE_MEMBER_RIGHTS },
};

export const DOCUMENT_VAULT_ALLOWED_ROLES: readonly PortalRole[] = [
  'System Admin',
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
];

export const COMPLIANCE_VALIDATOR_ROLES: readonly PortalRole[] = [
  'System Admin',
  'Treasurer',
];

export const CONTRIBUTION_PROXY_ROLES: readonly PortalRole[] = [
  'System Admin',
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
  'Coordinator',
];

export function isDocumentVaultAuthorizedRole(role?: PortalRole | string): boolean {
  return Boolean(role && DOCUMENT_VAULT_ALLOWED_ROLES.includes(role as PortalRole));
}

export function isComplianceValidatorRole(role?: PortalRole | string): boolean {
  return Boolean(role && COMPLIANCE_VALIDATOR_ROLES.includes(role as PortalRole));
}

export function canSubmitProxyContributionOrVoucher(
  role?: PortalRole | string,
  overrideMap?: Partial<MemberRightsMap> | null
): boolean {
  if (!role) return false;
  if (role === 'System Admin') return true;
  if (
    role === 'Coordinator' ||
    role === 'Coordinator/Publicity Officer' ||
    role === 'Secretary' ||
    role === 'Treasurer' ||
    role === 'Chairperson' ||
    role === 'Vice Chairperson'
  ) {
    return true;
  }
  return Boolean(overrideMap?.manageFinanceAndVouchers);
}

export function resolveEffectiveMemberRights(
  role: PortalRole,
  overrideMap?: Partial<MemberRightsMap> | null
): MemberRightsMap {
  if (role === 'System Admin') {
    return { ...FULL_RIGHTS_TRUE };
  }
  const base = DEFAULT_ROLE_RIGHTS[role] || BASE_MEMBER_RIGHTS;
  if (!overrideMap) {
    return { ...base };
  }
  const merged: MemberRightsMap = { ...base };
  for (const key of ALL_MEMBER_RIGHT_KEYS) {
    if (typeof overrideMap[key] === 'boolean') {
      merged[key] = overrideMap[key] as boolean;
    }
  }
  return merged;
}

export function countEnabledRights(rights: MemberRightsMap): number {
  return ALL_MEMBER_RIGHT_KEYS.filter((k) => Boolean(rights[k])).length;
}

export interface PortalAccessFlags {
  isSystemAdmin: boolean;
  isCommittee: boolean;
  effectiveRights: MemberRightsMap;
  canViewMembersDirectory: boolean;
  canManageMembersRegister: boolean;
  canApproveMembershipApps: boolean;
  canApproveLoans: boolean;
  canManageFinanceAndVouchers: boolean;
  canManageInvestmentsAndRoi: boolean;
  canManageWelfareClaims: boolean;
  canManageMeetingsAndComms: boolean;
  canManageLoyaltyRewards: boolean;
  canAccessDocumentVault: boolean;
  canValidateComplianceDocs: boolean;
}

export function getPortalAccessFlags(
  role: PortalRole,
  overrideMap?: Partial<MemberRightsMap> | null,
  memberId?: string,
  accountMode: PortalAccountMode = 'management'
): PortalAccessFlags {
  const isSystemAdmin = memberId === 'SYSADMIN' || role === 'System Admin';
  const isMemberModeOverride = !isSystemAdmin && accountMode === 'member';
  const isCommittee =
    isSystemAdmin ||
    (!isMemberModeOverride &&
      (role === 'Chairperson' ||
        role === 'Vice Chairperson' ||
        role === 'Secretary' ||
        role === 'Treasurer' ||
        role === 'Coordinator'));
  const effectiveRights = isSystemAdmin
    ? { ...FULL_RIGHTS_TRUE }
    : isMemberModeOverride
      ? { ...BASE_MEMBER_RIGHTS }
      : resolveEffectiveMemberRights(role, overrideMap);

  const roleAllowedVault =
    isSystemAdmin || (!isMemberModeOverride && isDocumentVaultAuthorizedRole(role));
  const roleAllowedValidator =
    isSystemAdmin || (!isMemberModeOverride && isComplianceValidatorRole(role));

  return {
    isSystemAdmin,
    isCommittee,
    effectiveRights,
    canViewMembersDirectory: isSystemAdmin || Boolean(effectiveRights.viewMembersDirectory),
    canManageMembersRegister: isSystemAdmin || Boolean(effectiveRights.manageMembersRegister),
    canApproveMembershipApps: isSystemAdmin || Boolean(effectiveRights.approveMembershipApps),
    canApproveLoans: isSystemAdmin || Boolean(effectiveRights.approveLoans),
    canManageFinanceAndVouchers: isSystemAdmin || Boolean(effectiveRights.manageFinanceAndVouchers),
    canManageInvestmentsAndRoi: isSystemAdmin || Boolean(effectiveRights.manageInvestmentsAndRoi),
    canManageWelfareClaims: isSystemAdmin || Boolean(effectiveRights.manageWelfareClaims),
    canManageMeetingsAndComms: isSystemAdmin || Boolean(effectiveRights.manageMeetingsAndComms),
    canManageLoyaltyRewards: isSystemAdmin || Boolean(effectiveRights.manageLoyaltyRewards),
    canAccessDocumentVault: isSystemAdmin || (roleAllowedVault && Boolean(effectiveRights.accessDocumentVault)),
    canValidateComplianceDocs: roleAllowedValidator,
  };
}

