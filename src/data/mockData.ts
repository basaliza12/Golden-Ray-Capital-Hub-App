import type {
  Member,
  Contribution,
  Loan,
  WelfareClaim,
  WelfareExpenditure,
  Meeting,
  ConstitutionArticle,
  MembershipApplication,
  MonthlySavingsMandate,
  Investment,
  InternalMessage,
} from '../types.ts';

export const INITIAL_MEMBERS: Member[] = [];

export const INITIAL_CONTRIBUTIONS: Contribution[] = [];

export const INITIAL_LOANS: Loan[] = [];

export const INITIAL_MEMBERSHIP_APPS: MembershipApplication[] = [];

export const INITIAL_WELFARE_CLAIMS: WelfareClaim[] = [];

export const INITIAL_WELFARE_EXPENDITURES: WelfareExpenditure[] = [];

export const INITIAL_MEETINGS: Meeting[] = [];

export const INITIAL_SAVINGS_MANDATES: MonthlySavingsMandate[] = [];

export const INITIAL_INVESTMENTS: Investment[] = [];

export const INITIAL_MESSAGES: InternalMessage[] = [];

export const CONSTITUTION_ARTICLES: ConstitutionArticle[] = [
  {
    number: 1,
    title: 'NAME, MOTTO, SUPREMACY AND REGISTERED OFFICE',
    subsections: [
      {
        subtitle: '1.1 NAME & MOTTO',
        text: [
          'The cooperative society shall be known as GOLDEN RAY CAPITAL HUB SACCO.',
          'Motto: Unity, Savings & Success.',
        ],
      },
      {
        subtitle: '1.2 REGISTERED OFFICE',
        text: [
          'The SACCO shall maintain its principal registered office at Najjera, Kampala, Uganda, or at such other location within Uganda as may be approved by members at a duly convened General Meeting.',
        ],
      },
      {
        subtitle: '1.3 SUPREMACY OF THE CONSTITUTION',
        text: [
          'This Constitution is the supreme governing charter of Golden Ray Capital Hub SACCO and binds every active member, probationary applicant, guarantor, Management Committee officer, and Electoral Committee member.',
          'All policies, resolutions, financial practices, and decisions of the SACCO shall conform strictly to the provisions herein and applicable cooperative laws of Uganda.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 2,
    title: 'VISION AND MISSION',
    subsections: [
      {
        subtitle: '2.1 VISION',
        text: [
          'To build a financially stable, transparent, united, and prosperous member-owned cooperative that empowers every member to achieve lasting socio-economic growth.',
        ],
      },
      {
        subtitle: '2.2 MISSION',
        text: [
          'To improve the socio-economic wellbeing of members through disciplined weekly share mobilization, affordable credit, prudent collective investments, mutual welfare support, and accountable cooperative leadership.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 3,
    title: 'OBJECTIVES OF THE SACCO',
    content: [
      'To mobilize, organize, and coordinate member savings toward a sustainable savings, credit, and collective investment cooperative.',
      'To unite members and cultivate solidarity, mutual respect, transparency, financial literacy, and cooperative enterprise.',
      'To maintain sustainable operational, insurance, and statutory reserve funds that safeguard long-term institutional liquidity and resilience.',
      'To invest surplus SACCO funds prudently in viable ventures—including Real Estate, Treasury Bonds, Agribusiness, Fixed Deposits, and secured Member Credit—approved through proper governance resolution.',
      'To safeguard member rights, provide open channels for announcements, consultations, and grievances, and uphold natural justice in all disciplinary proceedings.',
      'To provide timely mutual welfare assistance to members and declared beneficiaries during verified medical emergencies or bereavement.',
      'To acquire, hold, mortgage, lease, or dispose of movable and immovable property in the name of the SACCO upon General Meeting resolution.',
      'To operate and reconcile official SACCO Bank Accounts and Mobile Money collections under joint Executive oversight with verifiable receipts for every transaction.',
      'To carry out all lawful activities incidental or conducive to the attainment of these objectives for the collective prosperity of members.',
    ],
  },
  {
    number: 4,
    title: 'MEMBERSHIP, ADMISSION PROCEDURE, SHARE TIERS & OBLIGATIONS',
    subsections: [
      {
        subtitle: '4.1 ELIGIBILITY & ADMISSION PROCESS',
        text: [
          'Membership is open to adults of sound mind and good character who subscribe to the common bond, values, and objectives of Golden Ray Capital Hub SACCO.',
          'Every new membership application shall pass through the following official stages:',
          '1. APPLICATION SUBMISSION: The applicant submits a completed and signed membership application accompanied by a valid National ID, passport photographs, an active member recommendation, and proof of initial payments.',
          '2. PRELIMINARY SCREENING (Coordinator): The Coordinator checks completeness, eligibility, common-bond alignment, and supporting documents. Incomplete applications are returned to the applicant; complete files proceed for committee review.',
          '3. ADMISSIONS & COMPLIANCE REVIEW (Secretary & Treasurer): The Secretary reviews suitability and character while the Treasurer verifies payment of the registration fee and initial share obligations, recording a formal recommendation.',
          '4. BOARD APPROVAL (Vice Chairperson & Chairperson): The Vice Chairperson endorses and the Chairperson signs off on the formal Management Committee resolution to approve, defer, or decline the application.',
          '5. NOTIFICATION: The SACCO formally informs the applicant of the Committee’s decision.',
          '6. ENROLMENT IN THE REGISTER: Upon approval, the Secretary enters the new member into the Official Register of Members, assigns a unique Member Number and Admission Number, and issues an official Membership Card.',
          '7. INDUCTION & ORIENTATION: Each new member receives orientation on constitutional rights, savings duties, loan terms, welfare coverage, and annual obligations.',
          '8. AGM RATIFICATION: Newly admitted members are presented for confirmation at the next Annual General Meeting.',
        ],
      },
      {
        subtitle: '4.2 REGISTRATION FEE & ANNUAL RETAINER FEE',
        text: [
          'Registration Fee: Every new applicant pays a non-refundable Membership Registration Fee of UGX 100,000/= upon admission. Existing active members do not re-apply.',
          'Annual Retainer Fee: Every existing member shall pay a mandatory Annual Retainer Fee of UGX 50,000/= at the start of every Financial Year (January 1st) to sustain active standing, voting eligibility, and cooperative administration.',
        ],
      },
      {
        subtitle: '4.3 MEMBER RECRUITMENT INCENTIVE',
        text: [
          'An active member who recommends a new applicant who completes registration and contributes consistently for at least four (4) consecutive weeks qualifies for a recruitment incentive set by the Management Committee and ratified by the General Meeting.',
        ],
      },
      {
        subtitle: '4.4 WEEKLY SHARE TIERS & INSURANCE FUND',
        text: [
          'Every shareholding member selects and commits to one of the following weekly share contribution tiers (UGX): DIAMOND = 50,000 | PLATINUM = 40,000 | GOLD = 30,000 | SILVER = 20,000 | BRONZE = 10,000.',
          'Mandatory Weekly Insurance Fund: Every active member contributes UGX 5,000/= weekly alongside their share contribution to sustain the mutual welfare and insurance pool.',
          'Monthly Savings Commitments: Members who commit to recurring monthly savings schedules are expected to honor them promptly. Missing two (2) consecutive months triggers formal follow-up from the Management Committee.',
        ],
      },
      {
        subtitle: '4.5 CONTRIBUTION DEADLINE & PROOF OF PAYMENT',
        text: [
          'All weekly share and insurance contributions are due on or before 12:00 Noon every Friday, supported by valid proof of payment stating the member’s name, payment date, amount, and purpose.',
        ],
      },
      {
        subtitle: '4.6 OFFICIAL REGISTER OF MEMBERS & STATEMENTS',
        text: [
          'The Secretary maintains an accurate and up-to-date Register of Members containing admission numbers, shareholdings, contact records, and declared beneficiaries. Members are entitled to receive accurate statements of their personal savings and obligations upon request.',
        ],
      },
      {
        subtitle: '4.7 MANDATORY NEXT OF KIN DECLARATION',
        text: [
          'Every member must declare and keep current at least one Next of Kin beneficiary upon admission for succession and emergency matters under Article 16.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 5,
    title: 'CESSATION, SUSPENSION AND EXPULSION OF MEMBERSHIP',
    content: [
      '5.1 VOLUNTARY RESIGNATION & NATURAL CESSATION: Membership ends upon written resignation settled at Financial Year End after clearing all loan and guarantor obligations, upon death, upon certified unsoundness of mind, or upon lawful expulsion.',
      '5.2 SUSPENSION & EXPULSION: Upon recommendation by the Management Committee and approval by a two-thirds (2/3) majority vote at a properly convened General Meeting, the SACCO may suspend or expel a member for persistent default, fraud, breach of confidentiality, or conduct injurious to the SACCO, provided the member is granted a fair hearing first.',
    ],
  },
  {
    number: 6,
    title: 'THE MANAGEMENT COMMITTEE & GOVERNANCE STRUCTURE',
    subsections: [
      {
        subtitle: '6.1 COMMITTEE COMPOSITION & TENURE',
        text: [
          'The Management Committee comprises five (5) duly elected shareholding members: Chairperson, Vice Chairperson, Secretary, Treasurer, and Coordinator.',
          'Officers assume office upon election and ratification at a General Meeting and remain accountable to the entire membership throughout their term.',
        ],
      },
      {
        subtitle: '6.2 SUPREMACY OF THE GENERAL MEETING',
        text: [
          'The Annual General Meeting (AGM) of shareholding members is the supreme governing authority of Golden Ray Capital Hub SACCO.',
          'The Management Committee exercises delegated day-to-day stewardship solely in the best interest of members, enforcing this Constitution, safeguarding funds, maintaining records, and upholding fair elections.',
        ],
      },
      {
        subtitle: '6.3 DUTIES OF EXECUTIVE OFFICERS',
        text: [
          'Chairperson: Presides over General and Committee meetings, casts a deciding vote in the event of a tie, grants final approval on membership admissions, loans, and welfare claims, and serves as the official spokesperson of the SACCO.',
          'Vice Chairperson: Deputizes for the Chairperson in their absence, endorses membership admissions and major credit requests ahead of final approval, and oversees delegated investment and strategic initiatives.',
          'Secretary: Keeps official correspondence, minutes of meetings, the Register of Members, admission records, member circulars, and formal notices of General and Committee meetings.',
          'Treasurer: Serves as custodian of SACCO funds and books of accounts, verifies registration fees, annual retainer fees, weekly contributions, loan disbursements, and welfare payouts, enforces approved penalties, and presents periodic financial reports.',
          'Coordinator: Connects leadership with general membership, screens incoming membership applications and welfare claims for completeness, coordinates meeting attendance, and supports member orientation and welfare outreach.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 7,
    title: 'MEETINGS, QUORUM, MINUTES & ATTENDANCE',
    subsections: [
      {
        subtitle: '7.1 MEETING SCHEDULE & NOTICE',
        text: [
          'Regular SACCO meetings convene on Fridays unless rescheduled by the Management Committee with reasonable advance notice circulated to all members.',
          'Annual General Meetings (AGM) and Special General Meetings must be announced with clear agendas and sufficient notice to enable full member participation.',
        ],
      },
      {
        subtitle: '7.2 MEETING FORMATS',
        text: [
          'Ordinary weekly and Committee meetings may be held in person, remotely through approved voice or video conferencing, or in hybrid format so that all active members can participate meaningfully.',
        ],
      },
      {
        subtitle: '7.3 QUORUM REQUIREMENT',
        text: [
          'Quorum for valid General Meeting resolutions and elections shall be fifty percent plus one (50% + 1) of active shareholding members eligible to vote.',
        ],
      },
      {
        subtitle: '7.4 ATTENDANCE, MINUTES & ABSENCE FINE',
        text: [
          'An accurate attendance roll shall be kept for every scheduled meeting, and official minutes recording decisions and action items shall be compiled by the Secretary and preserved for member inspection.',
          'Members shall be reminded at least twenty-four (24) hours before scheduled meetings. Unexcused absence from a scheduled weekly meeting without prior apology attracts a fine of UGX 500/=. ',
        ],
      },
      {
        subtitle: '7.5 MEMBER FELLOWSHIP',
        text: [
          'The SACCO may organize approved fellowship gatherings, annual dinners, and member retreats endorsed by the Management Committee to strengthen cooperative unity.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 8,
    title: 'FINANCIAL MANAGEMENT, RECEIPTS & WELFARE SUPPORT',
    subsections: [
      {
        subtitle: '8.1 APPROVED PAYMENT CHANNELS & RECEIPTS',
        text: [
          'All monies paid into or disbursed from the SACCO must pass through approved Bank Accounts, Mobile Money lines, verified Cash deposits, or duly authorized Payment Vouchers.',
          'Every payment must be supported by clear proof of payment stating the member’s name, date, amount, and purpose. Upon verification by the Treasurer, an official receipt is issued to the member.',
        ],
      },
      {
        subtitle: '8.2 LATE WEEKLY CONTRIBUTION PENALTY',
        text: [
          'Any weekly share contribution received after Friday 12:00 Noon attracts a ten percent (10%) late penalty calculated on the member’s weekly share tier obligation.',
        ],
      },
      {
        subtitle: '8.3 MUTUAL WELFARE SUPPORT FUND',
        text: [
          'Coverage: The Welfare Fund assists active contributing members in cases of verified serious sickness of the member, or bereavement involving a spouse, biological or adopted child, or parent.',
          'Reporting & Disbursement: Sickness claims must be reported within five (5) days and bereavement immediately. Claims are verified by the Coordinator, reviewed by the Treasurer, and approved by the Chairperson, with payout completed within forty-eight (48) hours of final approval.',
          'Accountability: Every claim must be backed by genuine supporting evidence. The Management Committee reviews all claims fairly and records every decision for member audit.',
        ],
      },
      {
        subtitle: '8.4 DOUBLE-ENTRY ACCOUNTING, IMMUTABILITY & REVERSALS',
        text: [
          'All SACCO financial transactions shall be posted into a balanced Double-Entry Accounting Ledger mapped to an approved Chart of Accounts covering Assets, Liabilities, Equity/Reserves, Income, and Expenditure, with verifiable Trial Balance, Income Statement, Balance Sheet, and Cash Flow reporting.',
          'Every financial transaction shall carry a unique Reference Number and Receipt Number. Once verified and posted, no financial entry may be silently deleted or altered; errors shall be corrected strictly through authorized reversal and adjusting journal entries preserving full audit history.',
        ],
      },
      {
        subtitle: '8.5 CONFIDENTIALITY & FINANCIAL REPORTING',
        text: [
          'Individual savings, loans, and welfare balances remain strictly confidential between the owning member and authorized Management Committee officers. Consolidated SACCO financial statements are prepared by the Treasurer for General Assembly oversight.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 9,
    title: 'MEMBER LOANS, ELIGIBILITY, REPAYMENT & DEFAULT RECOVERY',
    subsections: [
      {
        subtitle: '9.1 LOAN ELIGIBILITY, PRODUCTS & CREDIT TERMS',
        text: [
          'Member-Only Credit: Only active registered shareholding members of Golden Ray Capital Hub SACCO may borrow from the SACCO. Non-members are ineligible for SACCO credit.',
          'Configurable Loan Products: Subject to General Meeting policy approval, the SACCO may offer Ordinary Loans, Emergency Loans, School Fees Loans, Business Loans, Development Loans, Short-Term Loans, and Special Committee-Approved Loans, each with published configurable caps, durations, processing fees, and interest terms.',
          'Eligibility Criteria: An applicant must have consistent savings history (typically 3 to 6 months), accumulated shares and savings covering at least 20% to 30% of the requested loan amount, a valid National ID, no existing loan defaults, acceptable debt-service affordability, and payment of the non-refundable UGX 20,000/= Loan Processing Fee (or approved product fee).',
          'Interest & Approval Stages: Standard loans bear interest at 2.5% per month on a reducing balance basis (flat-rate schedules may only apply to specifically AGM-approved products). No loan may be disbursed until every mandatory stage is completed: Eligibility Check → Complete Application & Fee → Credit Appraisal (5 Cs) → Guarantor Acceptance → Treasurer Verification → Vice Chairperson Endorsement → Chairperson Approval → Signed Agreement → Disbursement.',
        ],
      },
      {
        subtitle: '9.2 REPAYMENT SCHEDULES, ALLOCATION WATERFALL & RESTRUCTURING',
        text: [
          'Every approved loan shall be accompanied by a clear repayment schedule showing monthly principal, interest, installment due dates, and outstanding balance so both the borrower and the Committee track progress accurately.',
          'Repayment Allocation: Partial and full repayments shall follow the SACCO’s approved allocation order—accrued penalties first, then applicable fees, accrued interest, and finally principal—unless otherwise resolved by the Management Committee in accordance with law.',
          'Early Repayment & Restructuring: Members may make early or extra repayments without hidden penalties. Loan restructuring or refinancing requires documented justification, guarantor re-consent, and formal Committee approval.',
        ],
      },
      {
        subtitle: '9.3 INSTALLMENT REMINDERS & DECLINED APPLICATIONS',
        text: [
          'Borrowers shall be notified at least seven (7) days before each installment due date stating the amount due and remaining balance.',
          'Where a loan application is declined, the Committee shall communicate the reasons in writing and preserve the record in the SACCO files.',
        ],
      },
      {
        subtitle: '9.4 DEFAULT PENALTIES, AGING & LOAN-LOSS PROVISIONING',
        text: [
          'Failure to pay an installment by the due date and expiry of the approved grace period attracts a default penalty (5% of the overdue installment or the flat fee set by approved policy), recoverable from the borrower’s savings and thereafter from guarantor savings.',
          'Portfolio Quality & Classification: Active loans shall be monitored by Days Past Due (DPD), Portfolio-at-Risk (PAR 1+, PAR 30+, PAR 60+, PAR 90+), and prudential classification tiers (Normal, Watch, Substandard, Doubtful, and Loss) with appropriate loan-loss provisioning aligned to Ugandan Tier-4 cooperative standards.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 10,
    title: 'GUARANTORSHIP & EXPOSURE LIMITS',
    content: [
      '10.1 GUARANTOR ELIGIBILITY & EXPOSURE LIMIT: A guarantor must be an active shareholding member in good standing with no defaulted loans and must give verifiable digital or written acceptance before loan approval. The total outstanding principal and balance guaranteed across all active loans by any member shall not exceed that guarantor’s available share and savings coverage (100% exposure cap unless specifically varied by AGM resolution).',
      '10.2 EXPOSURE MONITORING & RELEASE: The Treasurer shall monitor individual guarantor utilization and block over-exposed guarantees. A guarantor is formally released only upon full settlement of the guaranteed loan or approved substitution by another eligible guarantor.',
      '10.3 JOINT AND SEVERAL LIABILITY: Guarantors are jointly and severally liable with the borrower. Upon verified default beyond the grace period and documented recovery notices, the Management Committee is authorized to recover unpaid principal, accrued interest, and penalties from the guarantor’s shares and savings.',
    ],
  },
  {
    number: 11,
    title: 'SOURCES OF SACCO INCOME',
    content: [
      'The income of Golden Ray Capital Hub SACCO comprises non-refundable Membership Registration Fees (UGX 100,000/=), mandatory Annual Retainer Fees (UGX 50,000/=), Loan Processing Fees (UGX 20,000/=), Weekly Share Capital Contributions, Weekly Insurance Fund Contributions (UGX 5,000/=), Late Contribution and Loan Default Penalties, Meeting Absence Fines, Interest on Member Loans (2.5% per month), Returns on Collective Investments, and lawful Grants or Donations.',
    ],
  },
  {
    number: 12,
    title: 'INVESTMENT POLICY & PROFIT SHARING',
    content: [
      '12.1 PRUDENT INVESTMENT MANDATE: Surplus SACCO capital may be invested in thoroughly evaluated ventures—including Real Estate, Treasury Bonds, Agribusiness, Fixed Deposits, and secured Member Credit—prioritizing capital safety and sustainable returns.',
      '12.2 EQUAL INVESTMENT PROFIT SHARING: Declared net profits from collective SACCO investment ventures shall be distributed equitably among all active shareholding members in good standing, either via approved payout or credit to each member’s share capital.',
    ],
  },
  {
    number: 13,
    title: 'WITHDRAWALS AND TRANSFER OF SHARES',
    content: [
      '13.1 YEAR-END SHARE LOCK-IN: To protect lending liquidity and collective investments, no member may withdraw accumulated shares or mandatory savings before the close of the Financial Year (December 31st), except upon approved cessation of membership under Article 5.',
      '13.2 TRANSFER OF SHARES: A member may transfer shares to an approved transferee who satisfies the admission criteria and registration obligations under Article 4; accrued annual surplus entitlements are reconciled at Financial Year End.',
    ],
  },
  {
    number: 14,
    title: 'DIVIDENDS, STATUTORY RESERVES & YEAR-END RECONCILIATION',
    content: [
      '14.1 STATUTORY ANNUAL SURPLUS ALLOCATION: Net annual SACCO surplus declared at Financial Year End shall be allocated as 20% Statutory Reserve, 10% Retained Earnings, and 70% Distributable Member Dividends apportioned fairly according to eligible member shareholdings.',
      '14.2 AUTHORIZED DIVIDEND DECLARATION: No dividend shall be distributed automatically. Every dividend declaration requires a verified Financial Year-End reconciliation, Management Committee recommendation, eligible shareholding preview, and formal approval at the Annual General Meeting.',
      '14.3 INSURANCE FUND YEAR-END DISTRIBUTION: Any net surplus remaining in the Weekly Insurance Fund after all approved welfare payouts under Article 8 shall be distributed to active contributing members two (2) weeks prior to Financial Year End.',
      '14.4 ANNUAL RECONCILIATION: As at December 31st each year, the SACCO shall prepare a comprehensive Financial Year-End Reconciliation covering net equity growth, statutory reserves, interest income, expenses, loan-loss provisions, and individual member distribution statements.',
    ],
  },
  {
    number: 15,
    title: 'CODE OF CONDUCT & MEMBER CONFIDENTIALITY',
    subsections: [
      {
        subtitle: '15.1 FIVE PILLARS OF CONDUCT',
        text: [
          '(1) Respect and integrity in all meetings, discussions, and member interactions;',
          '(2) Strict confidentiality regarding fellow members’ personal, financial, and identification details;',
          '(3) Discipline in meeting weekly contribution deadlines, loan covenants, and constitutional duties;',
          '(4) Transparency in record keeping, receipts, financial reporting, and elections;',
          '(5) Mutual cooperation in uplifting member enterprises and community welfare.',
        ],
      },
      {
        subtitle: '15.2 ACCESS TO RECORDS & PERSONAL SECURITY',
        text: [
          'Every member is responsible for safeguarding their personal membership credentials and identification records. Only the owning member and authorized Management Committee officers may inspect confidential member files and financial records.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 16,
    title: 'SUCCESSION AND BENEFICIARIES',
    content: [
      'Upon the death or certified permanent incapacitation of a member, all verified shares, savings, accrued dividends, and insurance entitlements shall devolve strictly upon the declared Next of Kin recorded in the Register of Members, subject to formal verification and deduction of any outstanding SACCO loan or guarantor obligations.',
    ],
  },
  {
    number: 17,
    title: 'BOOKS OF ACCOUNTS, BANKING & MEMBER RECOGNITION',
    content: [
      '17.1 BOOKS OF ACCOUNTS & RECORDS: Complete ledgers, payment vouchers, receipts, financial statements, membership files, and governance resolutions shall be maintained accurately and preserved securely by the SACCO.',
      '17.2 BANK ACCOUNTS & FINANCIAL YEAR: All SACCO bank accounts shall operate in the registered name of GOLDEN RAY CAPITAL HUB SACCO. The Financial Year runs for twelve (12) consecutive months from January 1st to December 31st.',
      '17.3 MEMBER RECOGNITION: The SACCO may recognize active members for continuous tenure, consistent savings discipline, exemplary loan repayment, and outstanding service to the cooperative.',
    ],
  },
  {
    number: 18,
    title: 'INTERNAL CONTROLS & INDEPENDENT AUDIT',
    content: [
      '18.1 INTERNAL CONTROLS & ANOMALY MONITORING: The Management Committee shall conduct periodic financial and operational reviews to monitor late contributions, dormant commitments, guarantor exposure, duplicate payment references, Portfolio-at-Risk ratios, and compliance gaps promptly.',
      '18.2 ANNUAL EXTERNAL AUDIT: The accounts of the SACCO shall be audited annually by a qualified independent Auditor appointed by the General Meeting, and the audited report shall be presented to all members at the AGM.',
      '18.3 ADVISORY SCOPE OF DIGITAL & AI TOOLS: Automated analytics, forecasting, and AI assistant features operate strictly in an advisory and informational capacity. No automated or AI tool may independently approve loans, disburse funds, modify balances, waive penalties, or cast votes.',
    ],
  },
  {
    number: 19,
    title: 'THE COMMON SEAL & OFFICIAL INSIGNIA',
    content: [
      'The official Common Seal and emblem of Golden Ray Capital Hub SACCO remain in the joint custody of the Chairperson and Secretary and shall be affixed solely to duly authorized certificates, legal instruments, Membership Cards, and ratified governance documents.',
    ],
  },
  {
    number: 20,
    title: 'CONSTITUTIONAL AMENDMENTS & RATIFICATION',
    content: [
      '20.1 AMENDMENT THRESHOLD: Any substantive amendment, addition, or repeal of an Article in this Constitution requires approval by a two-thirds (2/3) majority vote of eligible members present and voting at a duly convened Annual or Special General Meeting.',
      '20.2 SEQUENTIAL RATIFICATION, SACCO CAP & SECRETARY VAULT CUSTODY: When the SACCO commences operations and after every Annual General Meeting (AGM), this Constitution shall be ratified sequentially by the Management Committee in strict order: (1) Coordinator, (2) Treasurer, (3) Secretary, (4) Vice Chairperson, and (5) Chairperson. Upon final Chairperson sign-off, the ratified Constitution shall be formally posted on the SACCO Cap notice board and archived in the Secretary’s Vault.',
    ],
  },
  {
    number: 21,
    title: 'ELECTIONS, NOMINATIONS & ELECTORAL COMMITTEE',
    subsections: [
      {
        subtitle: '21.1 SECRET BALLOT & ONE-VOTE-PER-OFFICE RULE',
        text: [
          'Management Committee elections (Chairperson, Vice Chairperson, Secretary, Treasurer, and Coordinator) and formal AGM resolutions shall be decided by secret ballot.',
          'Every active shareholding member in good standing is entitled to strictly one (1) vote per contested office or ballot resolution.',
        ],
      },
      {
        subtitle: '21.2 NOMINATIONS & CANDIDATE MANIFESTOS',
        text: [
          'During an open nomination window, any eligible active member may be nominated with the endorsement of a nominator and a seconder.',
          'All valid nominations are vetted for eligibility by the Electoral Committee, and approved candidates’ manifestos and pledges are communicated openly to all members ahead of polling.',
        ],
      },
      {
        subtitle: '21.3 ELECTORAL COMMITTEE & BALLOT INTEGRITY',
        text: [
          'An independent Electoral Committee shall be appointed from active members in good standing to oversee nominations, voter verification, polling, counting, and result certification.',
          'Every verified ballot is counted strictly once against the active Register of Members and permanently sealed upon completion of tallying to guarantee election integrity.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 22,
    title: 'OFFICIAL COMMUNICATIONS, MEMBER NOTICES & CONSULTATIONS',
    subsections: [
      {
        subtitle: '22.1 OFFICIAL NOTICES & MEMBER AWARENESS',
        text: [
          'Official SACCO communications include General Announcements, Candidate Manifestos, AGM and Meeting Notices, Policy Circulars, Dividend and Financial Bulletins, and Welfare and Community Updates.',
          'Members are encouraged to review and acknowledge official circulars promptly to stay informed on cooperative decisions and deadlines.',
        ],
      },
      {
        subtitle: '22.2 CONSTRUCTIVE DISCUSSION & FEEDBACK',
        text: [
          'Members may raise questions, request clarifications, and offer constructive feedback on official notices and proposals in accordance with the Code of Conduct under Article 15.',
        ],
      },
      {
        subtitle: '22.3 URGENT DIRECTIVES & CONSULTATIVE VOTES',
        text: [
          'Urgent directives, meeting calls, and election notices shall be highlighted prominently for member attention. Consultative polls on cooperative matters restrict each active member to one vote and close formally at the announced deadline.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 23,
    title: 'GOVERNANCE ACCOUNTABILITY, RECORDS & DISPUTE RESOLUTION',
    content: [
      '23.1 ACCOUNTABILITY LOG: All major governance actions—including admissions, status changes, committee appointments, financial approvals, policy decisions, and constitutional amendments—shall be recorded transparently for Committee and Auditor inspection.',
      '23.2 OFFICIAL DOCUMENTATION: Official member registers, financial statements, loan schedules, payment receipts, and ratified copies of this Constitution shall be maintained in standardized Golden Ray Capital Hub SACCO format.',
      '23.3 DISPUTE RESOLUTION: Any dispute arising between members, or between a member and the SACCO, shall first be addressed amicably through the Management Committee before escalation to a General Meeting or lawful cooperative arbitration under Ugandan law.',
    ],
  },
  {
    number: 24,
    title: 'UGANDA COOPERATIVE & REGULATORY COMPLIANCE',
    subsections: [
      {
        subtitle: '24.1 STATUTORY ALIGNMENT',
        text: [
          'The SACCO shall operate in alignment with applicable laws of the Republic of Uganda, including the Cooperative Societies Act, guidance from the Ministry of Trade, Industry and Cooperatives (MTIC), and—where applicable to its licensing tier—Uganda Microfinance Regulatory Authority (UMRA) Tier-4 Microfinance Institutions and Money Lenders Act standards.',
          'The Management Committee shall confirm prevailing statutory obligations with competent Ugandan authorities before activating or modifying external regulatory thresholds.',
        ],
      },
      {
        subtitle: '24.2 PRUDENTIAL INDICATORS & DORMANT ACCOUNTS',
        text: [
          'The Treasurer shall monitor and report Capital Adequacy, Liquidity Reserves, Loan-to-Savings ratios, Portfolio-at-Risk (PAR 30+), and Loan-Loss Provisioning regularly to the Committee and General Meeting.',
          'Accounts of active members exhibiting no contribution or transaction activity for ninety (90) consecutive days or longer shall be flagged for Committee follow-up, and accounts meeting statutory dormancy thresholds shall follow documented notice and reactivation safeguards without forfeiting rightful member balances.',
        ],
      },
      {
        subtitle: '24.3 RECORD RETENTION & DATA PROTECTION',
        text: [
          'All accounting ledgers, signed loan agreements, payment vouchers, AGM minutes, and statutory filings shall be retained securely for a minimum of seven (7) years (or longer where required by law).',
          'Member personal data—including National IDs, contact records, Next of Kin declarations, and financial statements—shall be processed lawfully, confidentially, and strictly for cooperative purposes in line with the Uganda Data Protection and Privacy Act.',
        ],
      },
    ],
    content: [],
  },
  {
    number: 25,
    title: 'DIGITAL SYSTEMS, PAYMENT VERIFICATION, CYBERSECURITY & BUSINESS CONTINUITY',
    subsections: [
      {
        subtitle: '25.1 BACKEND-ENFORCED ACCESS CONTROL & AUTHENTICATION',
        text: [
          'Access to the SACCO digital platform shall be governed by strict Role-Based Access Control (RBAC) enforced on the backend server—never relying solely on interface visibility. Privileged accounts holding financial or administrative authority shall utilize strong passwords and multi-factor or biometric verification where supported.',
        ],
      },
      {
        subtitle: '25.2 TRUSTED PAYMENT VERIFICATION & IDEMPOTENCY',
        text: [
          'Deposits, share purchases, loan repayments, and disbursements routed via MTN Mobile Money Uganda, Airtel Money Uganda, or approved bank channels shall carry unique transaction references and idempotent duplicate-reference checks. Unverified screenshots or unconfirmed client-side notices shall never independently settle balances as cleared funds.',
        ],
      },
      {
        subtitle: '25.3 IMMUTABLE AUDIT LOGS, BACKUPS & RECOVERY',
        text: [
          'The platform shall maintain authoritative server-side financial calculations, tamper-evident audit logs recording actor, timestamp, and action, periodic encrypted data backups, and a documented recovery plan to safeguard cooperative continuity against technical failure or loss.',
        ],
      },
    ],
    content: [],
  },
];

export const SACCO_CONTACT_INFO = {
  name: 'GOLDEN RAY CAPITAL HUB',
  location: 'Najjera, Kampala, Uganda',
  phone: '+256 700 123456 / +256 772 987654',
  whatsapp: '+256 700 123456',
  email: 'goldenray.capitalhub@gmail.com',
  website: 'www.goldenraycapitalhub.com',
  officeHours: {
    weekdays: '9:00 AM – 5:00 PM',
    saturday: '9:00 AM – 1:00 PM',
    sunday: 'Closed',
  },
  motto: 'Unity, Savings & Success',
};
