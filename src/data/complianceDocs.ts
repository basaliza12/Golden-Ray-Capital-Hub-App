import type { ComplianceDocumentTemplate, SaccoContactInfo } from '../types.ts';

export function buildComplianceDocuments(contactInfo?: Partial<SaccoContactInfo>): {
  CODE_OF_CONDUCT: ComplianceDocumentTemplate;
  CONFLICT_OF_INTEREST: ComplianceDocumentTemplate;
} {
  const rawName = (contactInfo?.name || 'Golden Ray Capital Hub').trim();
  const cleanShort = rawName.replace(/\s+SACCO$/i, '').trim() || 'Golden Ray Capital Hub';
  const displayName = `${cleanShort
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ')} SACCO`;
  const location = (contactInfo?.location || 'Najjera, Kampala, Uganda').trim();

  const CODE_OF_CONDUCT: ComplianceDocumentTemplate = {
    documentType: 'CODE_OF_CONDUCT',
    title: 'Members Code of Conduct & Ethical Charter',
    shortTitle: 'Code of Conduct',
    version: '2026.1',
    effectiveDate: '2026-01-01',
    summary: `Binding ethical standards, confidentiality obligations, cooperative discipline, and member conduct rules governing all ${displayName} (${location}) members, prospective entrants, and elected officers.`,
    clauses: [
      {
        number: 1,
        title: 'Purpose, Cooperative Integrity & Mutual Respect',
        points: [
          `Every member of ${displayName} upholds honesty, transparency, fairness, and mutual respect in all SACCO dealings, meetings, and communications.`,
          'Members must never engage in harassment, intimidation, defamatory rumors, or conduct that undermines member trust or institutional harmony.',
        ],
      },
      {
        number: 2,
        title: 'Financial Discipline & Timely Obligations',
        points: [
          'Members shall remit weekly share capital and mandatory insurance contributions on or before Friday 12:00 Noon, accompanied by truthful and verifiable Proof of Payment.',
          'Borrowers and guarantors shall honor approved loan repayment schedules promptly and submit genuine supporting records for every loan or welfare application.',
        ],
      },
      {
        number: 3,
        title: 'Confidentiality & Data Protection',
        points: [
          'Member balances, loan ledgers, National ID copies, Next of Kin records, welfare claims, and personal contact information accessed in the SACCO are strictly confidential.',
          'Members and Committee officers must never share private member records, screenshots, or login credentials with unauthorized third parties.',
        ],
      },
      {
        number: 4,
        title: 'Zero Tolerance for Fraud, Bribery & Undue Influence',
        points: [
          'Forging payment slips, submitting fabricated welfare claims, offering kickbacks for loan or membership approvals, or interfering with Electoral Committee balloting is strictly prohibited.',
          'Confirmed misconduct attracts disciplinary sanctions under Article 5 of the SACCO Constitution, including suspension or expulsion after a fair hearing.',
        ],
      },
      {
        number: 5,
        title: 'Governance Participation & Annual Attestation',
        points: [
          'Members shall attend scheduled meetings in good standing, respect quorum rules and democratic majority resolutions, and safeguard SACCO property and reputation.',
          'All new members must sign this Code of Conduct upon admission, and all continuing members must reaffirm it annually at the start of each compliance year.',
        ],
      },
    ],
  };

  const CONFLICT_OF_INTEREST: ComplianceDocumentTemplate = {
    documentType: 'CONFLICT_OF_INTEREST',
    title: 'Conflict of Interest Policy & Annual Declaration',
    shortTitle: 'Conflict of Interest',
    version: '2026.1',
    effectiveDate: '2026-01-01',
    summary: `Mandatory disclosure standards requiring every ${displayName} member and officer to identify, declare, and step back from personal, family, guarantor, or commercial interests that could compete with or improperly influence SACCO decisions.`,
    clauses: [
      {
        number: 1,
        title: 'Duty of Loyalty & Definition of Conflict',
        points: [
          'A conflict of interest arises whenever a member’s private financial, business, employment, family, or guarantor relationship could bias—or reasonably appear to bias—their impartiality in a SACCO decision, vote, loan appraisal, procurement, or investment.',
          `All new members upon joining, and all existing members and officers annually, have a binding duty to act in the best collective interest of ${displayName}.`,
        ],
      },
      {
        number: 2,
        title: 'Declarable Relationships & Transactions',
        points: [
          'Members must disclose any direct or indirect ownership, agency, or family tie with vendors, landlords, borrowers, investment partners, or service providers doing business with the SACCO.',
          'Committee officers and guarantors must declare when an applicant, borrower, or claimant is a spouse, sibling, parent, child, employer, employee, or co-owner in an external enterprise.',
        ],
      },
      {
        number: 3,
        title: 'Mandatory Recusal & Abstention Protocol',
        points: [
          'Any member or Management Committee officer with a real or perceived conflict on a loan, welfare claim, membership vetting, investment contract, or disciplinary hearing must disclose it immediately and recuse themselves from deliberation and voting.',
          'No officer may validate, approve, or endorse their own loan, welfare payout, or personal reimbursement.',
        ],
      },
      {
        number: 4,
        title: 'Prohibition on Unapproved Gifts & Insider Advantage',
        points: [
          'Members and officers must not solicit or accept personal gifts, commissions, hospitality, or preferential favors from borrowers, contractors, or prospective applicants.',
          'Insider information obtained through SACCO governance must never be used for private financial gain or competing investments.',
        ],
      },
      {
        number: 5,
        title: 'Annual Renewal & Duty to Update Promptly',
        points: [
          'Signing this Declaration is mandatory for all new member applications and must be renewed annually by every active member.',
          'If a new conflict arises mid-year after annual signing, the member must submit an updated Conflict of Interest Declaration within fourteen (14) days.',
        ],
      },
    ],
  };

  return { CODE_OF_CONDUCT, CONFLICT_OF_INTEREST };
}

const DEFAULT_COMPLIANCE_DOCS = buildComplianceDocuments();

export const CODE_OF_CONDUCT_DOCUMENT: ComplianceDocumentTemplate =
  DEFAULT_COMPLIANCE_DOCS.CODE_OF_CONDUCT;

export const CONFLICT_OF_INTEREST_DOCUMENT: ComplianceDocumentTemplate =
  DEFAULT_COMPLIANCE_DOCS.CONFLICT_OF_INTEREST;

export const COMPLIANCE_DOCUMENTS_BY_TYPE = {
  CODE_OF_CONDUCT: CODE_OF_CONDUCT_DOCUMENT,
  CONFLICT_OF_INTEREST: CONFLICT_OF_INTEREST_DOCUMENT,
} as const;
