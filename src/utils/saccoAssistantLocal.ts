import { CONSTITUTION_ARTICLES } from '../data/mockData.ts';
import type { ConstitutionArticle, SaccoContactInfo } from '../types.ts';
import { resolveSaccoBrand } from './saccoLetterhead.ts';

export function answerSaccoQuestionLocally(
  question: string,
  liveArticles?: ConstitutionArticle[],
  liveContactInfo?: SaccoContactInfo
): string {
  const brand = resolveSaccoBrand(liveContactInfo);
  const articles = liveArticles && liveArticles.length > 0 ? liveArticles : CONSTITUTION_ARTICLES;
  const q = (question || '').trim().toLowerCase();
  if (!q) {
    return `Ask me about ${brand.name} share tiers, member loans (2.5% monthly), Friday contributions, welfare support, meetings, AGM polls, or privacy rules.`;
  }

  if (q.includes('share') || q.includes('tier') || q.includes('diamond') || q.includes('platinum') || q.includes('gold') || q.includes('silver') || q.includes('bronze')) {
    return 'Weekly Share Tiers (Article 4.4): DIAMOND UGX 50,000 | PLATINUM UGX 40,000 | GOLD UGX 30,000 | SILVER UGX 20,000 | BRONZE UGX 10,000. All members also pay UGX 5,000 weekly into the Mandatory Insurance Fund. Contributions are due Fridays by 12:00 Noon (10% late penalty thereafter).';
  }

  if (q.includes('loan') || q.includes('interest') || q.includes('repay') || q.includes('installment') || q.includes('guarantor') || q.includes('amort') || q.includes('emi')) {
    return 'Member Loans & Amortization (Articles 9 & 10): Only active registered SACCO members may apply for loans at 2.5% monthly interest upon meeting savings (20-30%), valid ID, active Guarantor, and UGX 20,000 Loan Processing Fee requirements. Preview schedules in the Loans Desk Calculator.';
  }

  if (q.includes('welfare') || q.includes('sick') || q.includes('death') || q.includes('bereave')) {
    return 'Welfare Support Fund (Article 8.3): Covers verified member sickness or bereavement (spouse, child, or parent). Workflow: Coordinator/Publicity Officer -> Treasurer -> Chairperson, paid within 48 hours of approval. Submitting members can edit their claims while under review.';
  }

  if (q.includes('notice') || q.includes('manifesto') || q.includes('poll') || q.includes('agm') || q.includes('pin') || q.includes('reply') || q.includes('thread') || q.includes('ratif')) {
    return 'Constitution Ratification & SACCO Cap (Articles 20 & 22): At SACCO start and after every AGM, the Management Committee ratifies the Constitution in order (Coordinator/Publicity Officer -> Treasurer -> Secretary -> Vice Chairperson -> Chairperson), then posts it on the SACCO Cap notice board and archives it in the Secretary’s Vault.';
  }

  if (q.includes('meet') || q.includes('quorum') || q.includes('fine') || q.includes('absent') || q.includes('agenda') || q.includes('friday') || q.includes('video') || q.includes('minute')) {
    return 'Meetings & Video Calling (Article 7): Regular meetings hold on Fridays with 50%+1 quorum and UGX 500 unexcused absence fine. Committee officers mark attendance from the member roster and compile meeting minutes summaries, and members can host live video rooms or direct 1-on-1 in-app calls.';
  }

  if (q.includes('privacy') || q.includes('confidential') || q.includes('document') || q.includes('vault') || q.includes('login')) {
    return 'Privacy & Security (Article 15): Apart from the Code of Conduct and Conflict of Interest declarations, all SACCO vault documents are accessible strictly to the Chairperson, Vice Chairperson, Secretary, and Treasurer in Management mode.';
  }

  if (q.includes('register') || q.includes('join') || q.includes('membership') || q.includes('retainer') || q.includes('fee')) {
    return 'Membership & Retainer Fees (Articles 4 & 11): New applicants pay UGX 100,000 registration fee and follow the 8-Stage Approval Order: (1) Submission with signed form, docs & payment proof -> (2) Coordinator/Publicity Officer Screening -> (3) Admissions Committee (Secretary Review & Treasurer Validation/Recommendation) -> (4) Board Approval (Vice Chair -> Chairperson Resolution) -> (5) Written/SMS/Email Notice -> (6) Secretary Register Entry & Member ID -> (7) Induction -> (8) AGM Ratification. Existing members pay a mandatory Annual Retainer Fee of UGX 50,000 at the start of every new SACCO Financial Year.';
  }

  // Search Constitution articles for keyword matches
  const words = q.split(/\s+/).filter((w) => w.length >= 4);
  for (const art of articles) {
    const haystack = [art.title, ...art.content, ...(art.subsections || []).flatMap((s) => [s.subtitle, ...s.text])]
      .join(' ')
      .toLowerCase();
    if (words.some((w) => haystack.includes(w))) {
      const snippet = art.content[0] || art.subsections?.[0]?.text?.[0] || '';
      return `Article ${art.number} (${art.title}): ${snippet}`;
    }
  }

  return `${brand.name} Summary (Articles 1-23): Weekly savings due Friday 12:00 Noon (UGX 10,000-50,000 shares + UGX 5,000 insurance), UGX 50,000 Annual Retainer Fee at start of each Financial Year, 8-stage membership admission order, member-only loans at 2.5%/month, welfare payouts within 48 hours, and Friday meeting quorum at 50%+1.`;
}

