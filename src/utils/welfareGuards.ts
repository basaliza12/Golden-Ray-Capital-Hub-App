import type { WelfareClaim, WelfareExpenditure } from '../types.ts';

export const DISALLOWED_CLAIM_EXPENDITURE_CATEGORIES = new Set([
  'bereavement relief logistics',
  'bereavement & relief logistics',
  'emergency medical grant',
  'medical support transport',
]);

const CLAIM_EVENT_KEYWORDS_RE =
  /\b(sickness|medical|hospital|admission|surgery|bereavement|burial|funeral|condolence|death\s+of\s+(spouse|child|parent)|welfare\s+claim|sickness\s+claim|bereavement\s+claim)\b/i;

const EXPLICIT_CLAIM_PHRASE_RE =
  /\b(welfare\s+claim|sickness\s+claim|bereavement\s+claim|medical\s+claim|death\s+of\s+(spouse|child|parent))\b/i;

export interface DuplicateWelfareClaimMatch {
  claim?: WelfareClaim;
  reason: string;
}

export function findDuplicateWelfareClaimForExpenditure(
  candidate: {
    title?: string;
    category?: string;
    amount?: number;
    notes?: string;
  },
  welfareClaims: WelfareClaim[] = []
): DuplicateWelfareClaimMatch | null {
  const categoryNorm = (candidate.category || '').trim().toLowerCase();
  if (DISALLOWED_CLAIM_EXPENDITURE_CATEGORIES.has(categoryNorm)) {
    return {
      reason:
        'Individual sickness, medical, or bereavement claim payouts belong solely under Welfare Support Claims (Insurance Fund) and must not be duplicated under Expenditures.',
    };
  }

  const combinedText = `${candidate.title || ''} ${candidate.notes || ''}`.trim();
  const combinedLower = combinedText.toLowerCase();
  const numericAmount = Math.round(Number(candidate.amount) || 0);

  for (const claim of welfareClaims) {
    if (claim.workflowStage === 'Voided' || claim.workflowStage === 'Declined') {
      continue;
    }

    const claimId = (claim.id || '').trim();
    if (claimId && combinedLower.includes(claimId.toLowerCase())) {
      return {
        claim,
        reason: `Expenditure references existing welfare claim ${claim.id} (${claim.memberName}). Welfare claims are already accounted for under Welfare Support Claims and cannot be duplicated under Expenditures.`,
      };
    }

    const memberName = (claim.memberName || '').trim().toLowerCase();
    const claimAmount = Math.round(claim.amountApproved || claim.amountRequested || 0);
    if (memberName && combinedLower.includes(memberName)) {
      const hasClaimKeyword = CLAIM_EVENT_KEYWORDS_RE.test(combinedText);
      const matchesClaimAmount = numericAmount > 0 && claimAmount > 0 && numericAmount === claimAmount;
      if (hasClaimKeyword || matchesClaimAmount) {
        return {
          claim,
          reason: `This entry duplicates ${claim.memberName}'s ${claim.eventType} welfare claim (${claim.id}). Member welfare claims are disbursed from the Insurance Fund and must not be recorded again under Expenditures.`,
        };
      }
    }
  }

  if (EXPLICIT_CLAIM_PHRASE_RE.test(combinedText)) {
    return {
      reason:
        'Welfare claim payouts (sickness or bereavement benefits) must be submitted under Welfare Support Claims rather than Expenditures to avoid duplication.',
    };
  }

  return null;
}

export function filterNonClaimWelfareExpenditures(
  expenditures: WelfareExpenditure[] = [],
  welfareClaims: WelfareClaim[] = []
): WelfareExpenditure[] {
  return expenditures.filter(
    (exp) =>
      !findDuplicateWelfareClaimForExpenditure(
        {
          title: exp.title,
          category: exp.category,
          amount: exp.amount,
          notes: exp.notes,
        },
        welfareClaims
      )
  );
}
