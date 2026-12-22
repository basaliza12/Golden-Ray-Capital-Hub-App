import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AttachmentFile,
  DirectoryMemberEntry,
  MANDATORY_INSURANCE_FEE,
  MembershipApplication,
  Member,
  SHARE_TIERS,
  ShareTier,
} from '../types';
import { buildPrimaryMemberEmail } from '../utils/memberEmail';
import {
  UserPlus,
  CheckCircle2,
  ArrowRight,
  Eye,
  FileSearch,
  Copy,
  Check,
  X,
  Award,
  Printer,
  Receipt,
  FileSignature,
  ShieldCheck,
} from 'lucide-react';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import confetti from 'canvas-confetti';
import { readFileAsAttachment } from '../utils/pdfExport';
import { composeFullName } from '../utils/nameParts';
import { CODE_OF_CONDUCT_DOCUMENT, CONFLICT_OF_INTEREST_DOCUMENT } from '../data/complianceDocs';

interface MembershipTabProps {
  applications: MembershipApplication[];
  members: Member[];
  directoryMembers?: DirectoryMemberEntry[];
  currentMember?: Member | null;
  isPublicMode?: boolean;
  publicRecommenders?: DirectoryMemberEntry[];
  onAddApplication: (newApp: MembershipApplication) => Promise<string | null> | void;
  onOpenTracker?: () => void;
}

export const MembershipTab: React.FC<MembershipTabProps> = ({
  applications,
  members,
  directoryMembers = [],
  currentMember = null,
  isPublicMode = false,
  publicRecommenders = [],
  onAddApplication,
  onOpenTracker,
}) => {
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);
  const [lastSubmittedApp, setLastSubmittedApp] = useState<MembershipApplication | null>(null);
  const [showIssuedAppModal, setShowIssuedAppModal] = useState(false);
  const [copiedAppId, setCopiedAppId] = useState(false);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [printableCertDoc, setPrintableCertDoc] = useState<OfficialPrintableDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);

  // Form State matching exact user specification
  const [fullName, setFullName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [surname, setSurname] = useState('');
  const [gender, setGender] = useState('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nin, setNin] = useState('');
  const [phone, setPhone] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('Single');
  const [emailSecondary, setEmailSecondary] = useState('');

  // Next of Kin
  const [nokFullName, setNokFullName] = useState('');
  const [nokFirstName, setNokFirstName] = useState('');
  const [nokMiddleName, setNokMiddleName] = useState('');
  const [nokSurname, setNokSurname] = useState('');
  const [nokRelationship, setNokRelationship] = useState('Spouse');
  const [nokPhone, setNokPhone] = useState('');
  const [nokAddress, setNokAddress] = useState('');

  // Membership details & Onboarding Fee POP
  const [registrationFeePaid, setRegistrationFeePaid] = useState(true);
  const [shareTier, setShareTier] = useState<ShareTier>('GOLD');
  const [modeOfPayment, setModeOfPayment] = useState('MTN Mobile Money');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [depositingAccountName, setDepositingAccountName] = useState('');
  const [popAttachment, setPopAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [firstWeeklyPopAttachment, setFirstWeeklyPopAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [docPassport, setDocPassport] = useState(true);
  const [docNationalId, setDocNationalId] = useState(true);
  const [docLcLetter, setDocLcLetter] = useState(false);
  const [docOther, setDocOther] = useState(false);

  // Digital file attachments state
  const [passportAttachment, setPassportAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [nationalIdAttachment, setNationalIdAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [lcLetterAttachment, setLcLetterAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [otherDocAttachment, setOtherDocAttachment] = useState<AttachmentFile | undefined>(undefined);

  // Declaration, Onboarding Code of Conduct & Conflict of Interest, & Recommender
  const [declarationAgreed, setDeclarationAgreed] = useState(true);
  const [onboardingCodeOfConductAgreed, setOnboardingCodeOfConductAgreed] = useState(false);
  const [onboardingConflictAgreed, setOnboardingConflictAgreed] = useState(false);
  const [onboardingConflictDeclared, setOnboardingConflictDeclared] = useState(false);
  const [onboardingConflictDetails, setOnboardingConflictDetails] = useState('');
  const [onboardingSignatureText, setOnboardingSignatureText] = useState('');
  const [showOnboardingDocPreview, setShowOnboardingDocPreview] = useState<'NONE' | 'COC' | 'COI'>('NONE');
  const recommenderOptions: DirectoryMemberEntry[] = useMemo(() => {
    const base: DirectoryMemberEntry[] = isPublicMode
      ? [...publicRecommenders]
      : directoryMembers.length > 0
        ? [...directoryMembers]
        : members
            .filter((m) => m.status === 'Active')
            .map((m) => ({
              id: m.id,
              name: m.name,
              role: m.role,
              tier: m.tier,
              admissionNo: m.admissionNo,
              phone: m.phone,
              email: m.email,
            }));
    if (!base.some((m) => m.id === 'SYSADMIN')) {
      const adminMember = members.find((m) => m.id === 'SYSADMIN' || m.role === 'System Admin');
      base.push({
        id: 'SYSADMIN',
        name: adminMember?.name || 'System Administrator',
        role: 'System Admin',
        tier: adminMember?.tier || '0',
        admissionNo: adminMember?.admissionNo || 'SYS-ADMIN',
        phone: adminMember?.phone || '+256 700 000000',
        email: adminMember?.email || 'admin@goldenray.com',
        status: 'Active',
      });
    }
    return base;
  }, [isPublicMode, publicRecommenders, directoryMembers, members]);

  const [recommenderId, setRecommenderId] = useState<string>('');
  const [recommenderName, setRecommenderName] = useState<string>('');
  const [recommenderPhone, setRecommenderPhone] = useState<string>('');
  const [recommenderEmail, setRecommenderEmail] = useState<string>('');
  const [recommenderRole, setRecommenderRole] = useState<string>('');
  const [recommenderAdmissionNo, setRecommenderAdmissionNo] = useState<string>('');
  const [recommenderTier, setRecommenderTier] = useState<ShareTier | undefined>(undefined);

  const applyRecommenderSelection = (entry: DirectoryMemberEntry | null) => {
    if (!entry) {
      setRecommenderId('');
      setRecommenderName('');
      setRecommenderPhone('');
      setRecommenderEmail('');
      setRecommenderRole('');
      setRecommenderAdmissionNo('');
      setRecommenderTier(undefined);
      return;
    }
    setRecommenderId(entry.id);
    setRecommenderName(entry.name);
    setRecommenderPhone(entry.phone || '');
    setRecommenderEmail(entry.email || '');
    setRecommenderRole(entry.role || 'Member');
    setRecommenderAdmissionNo(entry.admissionNo || '');
    setRecommenderTier(entry.tier === '0' ? undefined : entry.tier);
  };

  const recommenderTouchedRef = useRef<boolean>(false);

  useEffect(() => {
    if (recommenderTouchedRef.current) return;
    if (recommenderOptions.length === 0) return;
    if (!recommenderId && !recommenderName) {
      applyRecommenderSelection(recommenderOptions[0]);
    }
  }, [recommenderOptions, recommenderId, recommenderName]);

  const handleUploadAttachment = async (
    e: React.ChangeEvent<HTMLInputElement>,
    category: string,
    setter: React.Dispatch<React.SetStateAction<AttachmentFile | undefined>>,
    checkSetter: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    checkSetter(true);
    try {
      const att = await readFileAsAttachment(file, category);
      setter(att);
    } catch {
      setter({ name: file.name, mimeType: file.type || 'application/pdf', category });
    }
  };

  const handleApplicationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const resolvedFullName = composeFullName(firstName, middleName, surname) || fullName.trim();
    if (!resolvedFullName || !phone.trim() || !declarationAgreed) {
      setSubmitError('Please fill in your First Name, Surname, Phone Number, and accept the Declaration.');
      return;
    }
    if (!onboardingCodeOfConductAgreed || !onboardingConflictAgreed) {
      setSubmitError(
        'New applicants must read and digitally accept both the Members Code of Conduct and the Conflict of Interest Declaration.'
      );
      return;
    }
    const cleanOnboardingSig = onboardingSignatureText.trim() || resolvedFullName;
    if (!cleanOnboardingSig) {
      setSubmitError('Please enter your legal full name as your digital signature for onboarding governance agreements.');
      return;
    }
    if (onboardingConflictDeclared && !onboardingConflictDetails.trim()) {
      setSubmitError('Please specify the conflict of interest details you are declaring.');
      return;
    }
    if (!popAttachment) {
      setSubmitError('Please attach the Proof of Payment (POP) for the SACCO Membership Application & Onboarding Fee before submitting.');
      return;
    }
    if (!firstWeeklyPopAttachment) {
      setSubmitError('Please attach the Proof of Payment (POP) for your First Weekly Contribution before submitting.');
      return;
    }

    const collectedAttachments: AttachmentFile[] = [];
    if (passportAttachment) {
      collectedAttachments.push(passportAttachment);
    } else if (docPassport) {
      collectedAttachments.push({ name: 'Passport_Photo.png', mimeType: 'image/png', category: 'Passport Photo' });
    }
    if (nationalIdAttachment) {
      collectedAttachments.push(nationalIdAttachment);
    } else if (docNationalId) {
      collectedAttachments.push({ name: 'National_ID_Copy.pdf', mimeType: 'application/pdf', category: 'National ID Copy' });
    }
    if (lcLetterAttachment) {
      collectedAttachments.push(lcLetterAttachment);
    } else if (docLcLetter) {
      collectedAttachments.push({ name: 'LC_Recommendation_Letter.pdf', mimeType: 'application/pdf', category: "LC's Letter" });
    }
    if (popAttachment) {
      collectedAttachments.push({ ...popAttachment, category: 'Onboarding Fee POP' });
    }
    if (firstWeeklyPopAttachment) {
      collectedAttachments.push({ ...firstWeeklyPopAttachment, category: 'First Weekly Contribution POP' });
    }
    if (otherDocAttachment) {
      collectedAttachments.push(otherDocAttachment);
    } else if (docOther) {
      collectedAttachments.push({ name: 'Supporting_Documents.pdf', mimeType: 'application/pdf', category: 'Other Documents' });
    }

    const matchedCommitteeMember = members.find(
      (m) =>
        (emailAddress && m.email && m.email.trim().toLowerCase() === emailAddress.trim().toLowerCase()) ||
        m.name.trim().toLowerCase() === fullName.trim().toLowerCase()
    );

    const resolvedNokName = composeFullName(nokFirstName, nokMiddleName, nokSurname) || nokFullName.trim();
    const signedAtIso = new Date().toISOString();
    const newApp: MembershipApplication = {
      id: `APP-${Date.now().toString().slice(-4)}`,
      fullName: resolvedFullName,
      firstName: firstName.trim() || undefined,
      middleName: middleName.trim() || undefined,
      surname: surname.trim() || undefined,
      applicantRole: matchedCommitteeMember?.role,
      gender,
      dateOfBirth,
      nin,
      phone,
      email:
        emailAddress ||
        emailSecondary ||
        buildPrimaryMemberEmail(resolvedFullName, members.map((m) => m.email)),
      address,
      occupation,
      maritalStatus,
      nokName: resolvedNokName || 'Not Declared',
      nokRelation: nokRelationship,
      nokPhone: nokPhone || '+256 700 000000',
      shareTier,
      registrationFeePaid,
      registrationFeeAmount: 100000,
      proofOfPaymentsConfirmed: Boolean(popAttachment),
      initialSavingsPaid: Boolean(firstWeeklyPopAttachment),
      applicantSignature: cleanOnboardingSig,
      paymentMethod: modeOfPayment,
      paymentReference: paymentReference.trim() || undefined,
      paymentDate: paymentDate || undefined,
      depositingAccountName: depositingAccountName.trim() || fullName,
      proofOfPaymentAttachment: popAttachment
        ? { ...popAttachment, category: 'Onboarding Fee POP' }
        : undefined,
      firstWeeklyContributionPopAttachment: firstWeeklyPopAttachment
        ? { ...firstWeeklyPopAttachment, category: 'First Weekly Contribution POP' }
        : undefined,
      firstWeeklyContributionAmount:
        (SHARE_TIERS[shareTier]?.amount ?? 30000) + MANDATORY_INSURANCE_FEE,
      purposeForJoining: 'To comply with Golden Ray Capital Hub objectives.',
      recommenderName,
      recommenderId: recommenderId || undefined,
      recommenderPhone: recommenderPhone || undefined,
      recommenderEmail: recommenderEmail || undefined,
      recommenderRole: recommenderRole || undefined,
      recommenderAdmissionNo: recommenderAdmissionNo || undefined,
      recommenderTier,
      workflowStage: 'Pending_Recommender',
      recommenderApproved: false,
      treasurerValidated: false,
      chairpersonApproved: false,
      receiptIssued: false,
      receiptDispatchedToApplicant: false,
      receiptDispatchedToRecommender: false,
      applicationDate: new Date().toISOString().split('T')[0],
      attachments: collectedAttachments,
      codeOfConductSigned: onboardingCodeOfConductAgreed,
      codeOfConductSignatureText: cleanOnboardingSig,
      codeOfConductSignedAt: signedAtIso,
      conflictOfInterestSigned: onboardingConflictAgreed,
      conflictDeclared: onboardingConflictDeclared,
      conflictDetails: onboardingConflictDeclared ? onboardingConflictDetails.trim() : undefined,
      conflictOfInterestSignatureText: cleanOnboardingSig,
      conflictOfInterestSignedAt: signedAtIso,
    };

    const resId = await onAddApplication(newApp);
    if (resId === null) return;
    const issuedId = resId || newApp.id;
    setSubmittedAppId(issuedId);
    setLastSubmittedApp({ ...newApp, id: issuedId });
    setShowIssuedAppModal(true);
    setCopiedAppId(false);
    setShowApplyModal(false);

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#f59e0b', '#10b981', '#3b82f6'],
    });

    // Reset
    setFullName('');
    setFirstName('');
    setMiddleName('');
    setSurname('');
    setEmailAddress('');
    setNokFullName('');
    setPaymentReference('');
    setDepositingAccountName('');
    setPopAttachment(undefined);
    setFirstWeeklyPopAttachment(undefined);
    setSubmitError(null);
    setPassportAttachment(undefined);
    setNationalIdAttachment(undefined);
    setLcLetterAttachment(undefined);
    setOtherDocAttachment(undefined);
    setOnboardingCodeOfConductAgreed(false);
    setOnboardingConflictAgreed(false);
    setOnboardingConflictDeclared(false);
    setOnboardingConflictDetails('');
    setOnboardingSignatureText('');
    setShowOnboardingDocPreview('NONE');
  };

  const activeApplications = applications.filter(
    (app) => !app.chairpersonApproved && !app.assignedMemberId && app.workflowStage !== 'Rejected'
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 print:hidden">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <UserPlus className="w-6 h-6 mr-2 text-amber-500" />
            Membership Applications &amp; Digital Intake
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Order: Applicant → Recommender (Member) → Treasurer (Fee Validation) → Chairperson (Approval) → Secretary (Auto-Issue Admission &amp; CR80 ID). All queued applications are tracked and approved exclusively in the Application Tracker tab.
          </p>
        </div>
        {isPublicMode ||
        (currentMember &&
          (currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin')) ? (
          <button
            onClick={() => setShowApplyModal(true)}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isPublicMode ? 'Apply for Membership' : 'Test Membership Application'}</span>
          </button>
        ) : (
          currentMember && (
            <button
              type="button"
              onClick={() =>
                setPrintableCertDoc({
                  type: 'membership_certificate',
                  member: currentMember,
                  variant: 'membership',
                })
              }
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" />
              <span>My Membership Certificate</span>
            </button>
          )
        )}
      </div>

      {/* Issued Membership Application ID Receipt Banner */}
      {submittedAppId && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-start space-x-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                Membership Application Submitted Successfully
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Issued Application ID:{' '}
                <span className="font-mono font-black text-sm px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  {submittedAppId}
                </span>
                {recommenderName ? ` • Routed to Recommender (${recommenderName})` : ''}. Save this ID to track progress.
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold mt-1">
                Receipt Status: Pending Validation — Your official Onboarding Fee receipt will be generated &amp; sent to you (with a copy to your Recommender) once POP is reviewed by your Recommender and validated by the Treasurer.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenTracker && (
              <button
                type="button"
                onClick={onOpenTracker}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0"
              >
                <FileSearch className="w-4 h-4" />
                <span>Track in Application Tracker</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Portal Overview / Queued Applications Redirect */}
      {isPublicMode ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 print:hidden">
          <h3 className="font-bold text-slate-900 dark:text-white text-base">
            Non-Member Membership Application Portal
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            Click &quot;Apply for Membership&quot; above to submit your digital membership form and supporting documents. You will receive an official Application ID (<span className="font-mono font-bold text-amber-500">APP-XXXX</span>) to monitor progress in Application Tracker.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <FileSearch className="w-5 h-5 text-amber-500" />
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Queued Membership Applications Viewed in Application Tracker
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              There {activeApplications.length === 1 ? 'is' : 'are'} currently{' '}
              <strong className="text-amber-500">{activeApplications.length}</strong> queued membership{' '}
              {activeApplications.length === 1 ? 'application' : 'applications'} in the pipeline. Open the{' '}
              <strong>Application Tracker</strong> tab to inspect dossiers, review attachments, and perform sequential Recommender, Treasurer, or Chairperson sign-offs. Approved members appear in the Members Register.
            </p>
          </div>
          {onOpenTracker && (
            <button
              type="button"
              onClick={onOpenTracker}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center space-x-1.5 shadow whitespace-nowrap shrink-0 transition"
            >
              <span>Open Application Tracker</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Apply Modal / Fillable Form */}
      {showApplyModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="font-application-form bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">MEMBERSHIP APPLICATION FORM</h3>
                <p className="text-xs text-slate-500">Golden Ray Capital Hub SACCO • Unity, Savings & Success</p>
              </div>
              <button type="button" onClick={() => setShowApplyModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleApplicationSubmit} className="space-y-6 text-xs sm:text-sm">
              {/* System generated info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                <div>Application ID: <span className="text-amber-600 font-mono">Auto-Issued on Submit (APP-XXXX)</span></div>
                <div>Application Date: <span className="text-amber-600 font-mono">{new Date().toISOString().split('T')[0]}</span></div>
              </div>

              {/* Applicant Details */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  Applicant Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">First Name *</label>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFirstName(val);
                          setFullName(composeFullName(val, middleName, surname));
                        }}
                        placeholder="First name"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Middle Name</label>
                      <input
                        type="text"
                        value={middleName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMiddleName(val);
                          setFullName(composeFullName(firstName, val, surname));
                        }}
                        placeholder="Optional"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Surname *</label>
                      <input
                        type="text"
                        required
                        value={surname}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSurname(val);
                          setFullName(composeFullName(firstName, middleName, val));
                        }}
                        placeholder="Surname"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Gender *</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">National ID / NIN</label>
                    <input
                      type="text"
                      value={nin}
                      onChange={(e) => setNin(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number *</label>
                    <input
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Personal / Contact Email
                    </label>
                    <input
                      type="email"
                      value={emailAddress}
                      onChange={(e) => setEmailAddress(e.target.value)}
                      placeholder="Optional — primary firstname.surname@goldenray.com auto-created on approval"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Upon approval, the system automatically creates primary SACCO email{' '}
                      <span className="font-mono text-amber-500">
                        {fullName.trim()
                          ? buildPrimaryMemberEmail(fullName, members.map((m) => m.email))
                          : 'firstname.surname@goldenray.com'}
                      </span>
                      .
                    </p>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Occupation</label>
                    <input
                      type="text"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Marital Status</label>
                    <select
                      value={maritalStatus}
                      onChange={(e) => setMaritalStatus(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Divorced">Divorced</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email (Secondary)</label>
                    <input
                      type="email"
                      value={emailSecondary}
                      onChange={(e) => setEmailSecondary(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Next of Kin */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  Next of Kin Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">First Name</label>
                      <input
                        type="text"
                        value={nokFirstName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNokFirstName(val);
                          setNokFullName(composeFullName(val, nokMiddleName, nokSurname));
                        }}
                        placeholder="First name"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Middle Name</label>
                      <input
                        type="text"
                        value={nokMiddleName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNokMiddleName(val);
                          setNokFullName(composeFullName(nokFirstName, val, nokSurname));
                        }}
                        placeholder="Optional"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Surname</label>
                      <input
                        type="text"
                        value={nokSurname}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNokSurname(val);
                          setNokFullName(composeFullName(nokFirstName, nokMiddleName, val));
                        }}
                        placeholder="Surname"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Relationship</label>
                    <select
                      value={nokRelationship}
                      onChange={(e) => setNokRelationship(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Spouse">Spouse</option>
                      <option value="Parent">Parent</option>
                      <option value="Child">Child</option>
                      <option value="Sibling">Sibling</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={nokPhone}
                      onChange={(e) => setNokPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Address</label>
                    <input
                      type="text"
                      value={nokAddress}
                      onChange={(e) => setNokAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Membership details & Digital Attachments */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  Membership Details & Digital Document Uploads
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        SACCO Membership Application &amp; Onboarding Fee (UGX 100,000) *
                      </label>
                      <div className="flex space-x-4 mt-2">
                        <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={registrationFeePaid}
                            onChange={(e) => setRegistrationFeePaid(e.target.checked)}
                          />
                          <span>Fee Paid (Attach POP below to unlock receipt after validation)</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Share Tier *{' '}
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase ml-2 ${
                            shareTier === 'DIAMOND'
                              ? 'bg-cyan-500 text-white'
                              : shareTier === 'PLATINUM'
                                ? 'bg-purple-600 text-white'
                                : shareTier === 'GOLD'
                                  ? 'bg-amber-500 text-slate-950'
                                  : shareTier === 'SILVER'
                                    ? 'bg-slate-400 text-white'
                                    : 'bg-orange-700 text-white'
                          }`}
                        >
                          {shareTier} (UGX {(SHARE_TIERS[shareTier]?.amount ?? 30000).toLocaleString()}/wk)
                        </span>
                      </label>
                      <select
                        value={shareTier}
                        onChange={(e) => setShareTier(e.target.value as ShareTier)}
                        className={`w-full px-3 py-2 font-bold rounded-xl border transition ${
                          shareTier === 'DIAMOND'
                            ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500/50 text-cyan-800 dark:text-cyan-200'
                            : shareTier === 'PLATINUM'
                              ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-500/50 text-purple-800 dark:text-purple-200'
                              : shareTier === 'GOLD'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500/50 text-amber-800 dark:text-amber-200'
                                : shareTier === 'SILVER'
                                  ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200'
                                  : 'bg-orange-50 dark:bg-orange-950/40 border-orange-500/50 text-orange-800 dark:text-orange-200'
                        }`}
                      >
                        <option value="DIAMOND" className="bg-cyan-600 text-white font-bold">💎 DIAMOND — UGX 50,000 / week</option>
                        <option value="PLATINUM" className="bg-purple-600 text-white font-bold">👑 PLATINUM — UGX 40,000 / week</option>
                        <option value="GOLD" className="bg-amber-500 text-slate-950 font-bold">⭐ GOLD — UGX 30,000 / week</option>
                        <option value="SILVER" className="bg-slate-500 text-white font-bold">🥈 SILVER — UGX 20,000 / week</option>
                        <option value="BRONZE" className="bg-orange-700 text-white font-bold">🥉 BRONZE — UGX 10,000 / week</option>
                      </select>
                    </div>
                  </div>

                  {/* Onboarding Fee Payment Details & POP Upload */}
                  <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        Proof of Payment (POP) — SACCO Membership Application &amp; Onboarding Fee
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Required before Treasurer issues official receipt
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Mode of Payment Used *
                        </label>
                        <select
                          value={modeOfPayment}
                          onChange={(e) => setModeOfPayment(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                        >
                          <option value="MTN Mobile Money">MTN Mobile Money</option>
                          <option value="Airtel Money">Airtel Money</option>
                          <option value="Mobile Money">Mobile Money</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                          <option value="Cash">Cash</option>
                          <option value="Cheque">Cheque</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Transaction / Bank Slip Ref No.
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. MM-2603-884120 or Bank Deposit Slip #"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Depositor / Account Name
                        </label>
                        <input
                          type="text"
                          placeholder="Name on MoMo / Bank Account used"
                          value={depositingAccountName}
                          onChange={(e) => setDepositingAccountName(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Date Paid
                        </label>
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700 dark:text-slate-200">
                        Attach POP of Membership Application &amp; Onboarding Fee (Screenshot / Slip / PDF) *
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const att = await readFileAsAttachment(file, 'Onboarding Fee POP');
                            setPopAttachment(att);
                          } catch {
                            setPopAttachment({
                              name: file.name,
                              mimeType: file.type || 'application/pdf',
                              category: 'Onboarding Fee POP',
                            });
                          }
                        }}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/20 file:text-amber-700 dark:file:text-amber-300 file:font-bold"
                      />
                      {popAttachment ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: popAttachment.name,
                              type: 'Onboarding Fee POP',
                              applicant: fullName || 'Applicant',
                              date: paymentDate || new Date().toISOString().split('T')[0],
                              attachment: popAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Attached Onboarding Fee POP: {popAttachment.name}</span>
                        </button>
                      ) : (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Required: Attach Onboarding Fee POP (UGX 100,000) before submission.
                        </p>
                      )}
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                      <label className="block font-bold text-slate-700 dark:text-slate-200">
                        Attach POP of First Weekly Contribution — UGX {((SHARE_TIERS[shareTier]?.amount ?? 30000) + MANDATORY_INSURANCE_FEE).toLocaleString()} ({shareTier} Tier + UGX {MANDATORY_INSURANCE_FEE.toLocaleString()} Mandatory Insurance) *
                      </label>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setSubmitError(null);
                          try {
                            const att = await readFileAsAttachment(file, 'First Weekly Contribution POP');
                            setFirstWeeklyPopAttachment(att);
                          } catch {
                            setFirstWeeklyPopAttachment({
                              name: file.name,
                              mimeType: file.type || 'application/pdf',
                              category: 'First Weekly Contribution POP',
                            });
                          }
                        }}
                        className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/20 file:text-amber-700 dark:file:text-amber-300 file:font-bold"
                      />
                      {firstWeeklyPopAttachment ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              title: firstWeeklyPopAttachment.name,
                              type: 'First Weekly Contribution POP',
                              applicant: fullName || 'Applicant',
                              date: paymentDate || new Date().toISOString().split('T')[0],
                              attachment: firstWeeklyPopAttachment,
                            })
                          }
                          className="inline-flex items-center space-x-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Attached First Weekly POP: {firstWeeklyPopAttachment.name}</span>
                        </button>
                      ) : (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          Required: Attach Proof of Payment (POP) for your first weekly contribution alongside Onboarding Fee POP.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Documents Submitted (Check & Upload Digital Scans / Photos)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="flex items-center space-x-1.5 font-semibold">
                          <input type="checkbox" checked={docPassport} onChange={(e) => setDocPassport(e.target.checked)} />
                          <span>Passport Photo (Digital)</span>
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => handleUploadAttachment(e, 'Passport Photo', setPassportAttachment, setDocPassport)}
                          className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                        />
                        {passportAttachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: passportAttachment.name,
                                type: 'Passport Photo',
                                applicant: fullName || 'Applicant',
                                date: new Date().toISOString().split('T')[0],
                                attachment: passportAttachment,
                              })
                            }
                            className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview: {passportAttachment.name}</span>
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="flex items-center space-x-1.5 font-semibold">
                          <input type="checkbox" checked={docNationalId} onChange={(e) => setDocNationalId(e.target.checked)} />
                          <span>National ID Copy</span>
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => handleUploadAttachment(e, 'National ID Copy', setNationalIdAttachment, setDocNationalId)}
                          className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                        />
                        {nationalIdAttachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: nationalIdAttachment.name,
                                type: 'National ID Copy',
                                applicant: fullName || 'Applicant',
                                date: new Date().toISOString().split('T')[0],
                                attachment: nationalIdAttachment,
                              })
                            }
                            className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview: {nationalIdAttachment.name}</span>
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="flex items-center space-x-1.5 font-semibold">
                          <input type="checkbox" checked={docLcLetter} onChange={(e) => setDocLcLetter(e.target.checked)} />
                          <span>LC's Letter</span>
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => handleUploadAttachment(e, "LC's Letter", setLcLetterAttachment, setDocLcLetter)}
                          className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                        />
                        {lcLetterAttachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: lcLetterAttachment.name,
                                type: "LC's Letter",
                                applicant: fullName || 'Applicant',
                                date: new Date().toISOString().split('T')[0],
                                attachment: lcLetterAttachment,
                              })
                            }
                            className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview: {lcLetterAttachment.name}</span>
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <label className="flex items-center space-x-1.5 font-semibold">
                          <input type="checkbox" checked={docOther} onChange={(e) => setDocOther(e.target.checked)} />
                          <span>Other Documents</span>
                        </label>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => handleUploadAttachment(e, 'Other Documents', setOtherDocAttachment, setDocOther)}
                          className="w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/15 file:text-amber-600 file:font-semibold"
                        />
                        {otherDocAttachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: otherDocAttachment.name,
                                type: 'Other Documents',
                                applicant: fullName || 'Applicant',
                                date: new Date().toISOString().split('T')[0],
                                attachment: otherDocAttachment,
                              })
                            }
                            className="inline-flex items-center space-x-1 text-amber-600 hover:underline font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview: {otherDocAttachment.name}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Declaration */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase rounded">
                  Declaration
                </div>
                <label className="flex items-start space-x-2 cursor-pointer bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <input
                    type="checkbox"
                    checked={declarationAgreed}
                    onChange={(e) => setDeclarationAgreed(e.target.checked)}
                    className="mt-1 rounded text-amber-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    I hereby declare that the information provided in this application is true and complete. I agree to comply with the rules, policies, savings requirements, share contributions, and obligations of Golden Ray Capital Hub.
                  </span>
                </label>
                <div className="space-y-3">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Recommender Name (Select SACCO Member — Details Auto-Fill)
                  </label>
                  {recommenderOptions.length > 0 ? (
                    <>
                      <select
                        value={recommenderId}
                        onChange={(e) => {
                          recommenderTouchedRef.current = true;
                          const found = recommenderOptions.find((r) => r.id === e.target.value) || null;
                          applyRecommenderSelection(found);
                        }}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
                      >
                        <option value="">-- Select Recommender Member --</option>
                        {recommenderOptions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.id} · {m.id === 'SYSADMIN' ? 'System Admin — Test Recommender' : m.role})
                          </option>
                        ))}
                      </select>

                      {recommenderId && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-emerald-500/30 text-xs">
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">Member ID &amp; Adm No.</span>
                            <span className="font-mono font-bold text-amber-500">
                              {recommenderId} {recommenderAdmissionNo ? `(${recommenderAdmissionNo})` : ''}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">SACCO Role &amp; Tier</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {recommenderRole || 'Member'} {recommenderTier ? `· ${recommenderTier}` : ''}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">Phone Contact</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {recommenderPhone || 'On SACCO File'}
                            </span>
                          </div>
                          <div className="sm:col-span-3">
                            <span className="block text-[10px] uppercase font-bold text-slate-400">Recommender Email</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {recommenderEmail || 'On SACCO File'}
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <input
                      type="text"
                      value={recommenderName}
                      onChange={(e) => {
                        recommenderTouchedRef.current = true;
                        setRecommenderName(e.target.value);
                      }}
                      placeholder="Recommending member full name (optional if founding member)"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  )}
                </div>
              </div>

              {/* Mandatory Onboarding Agreements: Code of Conduct & Conflict of Interest */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase rounded flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <FileSignature className="w-3.5 h-3.5 text-amber-400" />
                    <span>Mandatory Onboarding Governance Agreements (New Members)</span>
                  </span>
                  <span className="text-[10px] font-mono text-amber-300">Annual Renewal Required</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-500" />
                        <span>1. Members Code of Conduct</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setShowOnboardingDocPreview((prev) => (prev === 'COC' ? 'NONE' : 'COC'))
                        }
                        className="text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                      >
                        {showOnboardingDocPreview === 'COC' ? 'Hide Text' : 'Read Clauses'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {CODE_OF_CONDUCT_DOCUMENT.summary}
                    </p>
                    <label className="flex items-start space-x-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={onboardingCodeOfConductAgreed}
                        onChange={(e) => setOnboardingCodeOfConductAgreed(e.target.checked)}
                        className="mt-0.5 rounded text-amber-500"
                      />
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        I have read and agree to abide by the Members Code of Conduct (and renew annually).
                      </span>
                    </label>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <FileSignature className="w-4 h-4 text-amber-500" />
                        <span>2. Conflict of Interest Declaration</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setShowOnboardingDocPreview((prev) => (prev === 'COI' ? 'NONE' : 'COI'))
                        }
                        className="text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                      >
                        {showOnboardingDocPreview === 'COI' ? 'Hide Text' : 'Read Policy'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {CONFLICT_OF_INTEREST_DOCUMENT.summary}
                    </p>
                    <label className="flex items-start space-x-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={onboardingConflictAgreed}
                        onChange={(e) => setOnboardingConflictAgreed(e.target.checked)}
                        className="mt-0.5 rounded text-amber-500"
                      />
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        I accept the Conflict of Interest Policy and attest to the disclosure below.
                      </span>
                    </label>
                  </div>
                </div>

                {showOnboardingDocPreview !== 'NONE' && (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-950 border border-amber-500/40 space-y-2.5 max-h-56 overflow-y-auto text-xs">
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                      <h4 className="font-extrabold text-slate-900 dark:text-white">
                        {showOnboardingDocPreview === 'COC'
                          ? CODE_OF_CONDUCT_DOCUMENT.title
                          : CONFLICT_OF_INTEREST_DOCUMENT.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowOnboardingDocPreview('NONE')}
                        className="text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold"
                      >
                        Close
                      </button>
                    </div>
                    {(showOnboardingDocPreview === 'COC'
                      ? CODE_OF_CONDUCT_DOCUMENT.clauses
                      : CONFLICT_OF_INTEREST_DOCUMENT.clauses
                    ).map((clause) => (
                      <div key={clause.number} className="space-y-1">
                        <div className="font-bold text-amber-600 dark:text-amber-400">
                          {clause.number}. {clause.title}
                        </div>
                        {clause.points.map((pt, idx) => (
                          <p key={idx} className="text-[11px] text-slate-600 dark:text-slate-300 pl-3 leading-relaxed">
                            • {pt}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="onboardingConflictChoice"
                        checked={!onboardingConflictDeclared}
                        onChange={() => setOnboardingConflictDeclared(false)}
                      />
                      <span>No conflict of interest to declare</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-amber-700 dark:text-amber-300">
                      <input
                        type="radio"
                        name="onboardingConflictChoice"
                        checked={onboardingConflictDeclared}
                        onChange={() => setOnboardingConflictDeclared(true)}
                      />
                      <span>I declare a potential/actual conflict of interest</span>
                    </label>
                  </div>

                  {onboardingConflictDeclared && (
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Declared Conflict Details *
                      </label>
                      <textarea
                        rows={2}
                        value={onboardingConflictDetails}
                        onChange={(e) => setOnboardingConflictDetails(e.target.value)}
                        placeholder="Describe any family, business, vendor, or guarantor interest with Golden Ray Capital Hub SACCO..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Applicant Digital Signature (Legal Full Name for Both Agreements) *
                    </label>
                    <input
                      type="text"
                      value={onboardingSignatureText}
                      onChange={(e) => setOnboardingSignatureText(e.target.value)}
                      placeholder={
                        composeFullName(firstName, middleName, surname) ||
                        'Type your full legal name to sign Code of Conduct & Conflict of Interest'
                      }
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
                    />
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {submitError}
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowApplyModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  Submit Membership Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issued Application Number Popup Notification */}
      {showIssuedAppModal && submittedAppId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issued-membership-app-title"
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-emerald-500/40 space-y-5 text-center relative">
            <button
              type="button"
              onClick={() => setShowIssuedAppModal(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            </div>

            <div className="space-y-1.5">
              <h3
                id="issued-membership-app-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                Membership Application Submitted
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save your issued Application Number below to track review progress and approvals in Application Tracker.
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Issued Application Number
              </span>
              <div className="text-2xl font-mono font-black tracking-wider text-amber-500">
                {submittedAppId}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(submittedAppId).catch(() => {});
                  setCopiedAppId(true);
                  setTimeout(() => setCopiedAppId(false), 2500);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-amber-500/20 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
              >
                {copiedAppId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-amber-500" />}
                <span>{copiedAppId ? 'Copied Application No.' : 'Copy Application Number'}</span>
              </button>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-[11px] text-amber-800 dark:text-amber-300 text-left leading-relaxed">
              <strong>Receipt Policy:</strong> Your official Onboarding Fee receipt will be generated and sent to you (with a copy to your Recommender) once your attached POP is reviewed by{' '}
              <strong>{recommenderName || 'your Recommender'}</strong> and validated by the <strong>Treasurer</strong>.
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {lastSubmittedApp && (
                <button
                  type="button"
                  onClick={() => {
                    setShowIssuedAppModal(false);
                    setPrintableCertDoc({
                      type: 'application_status',
                      summary: {
                        id: lastSubmittedApp.id,
                        applicationType: 'Membership',
                        applicantName: lastSubmittedApp.fullName,
                        submittedDate: lastSubmittedApp.applicationDate,
                        workflowStage: lastSubmittedApp.workflowStage,
                        stageLabel: lastSubmittedApp.workflowStage.replace(/_/g, ' '),
                        step1Label: `Recommender (${lastSubmittedApp.recommenderName || 'Active Member'})`,
                        step1Done: false,
                        step2Label: 'Treasurer Validation',
                        step2Done: false,
                        step3Label: 'Chairperson & Admission',
                        step3Done: false,
                        isApproved: false,
                        isRejected: false,
                        isProbationOrWaived: false,
                        shareTier: lastSubmittedApp.shareTier,
                        registrationFeePaid: lastSubmittedApp.registrationFeePaid,
                        registrationFeeAmount: lastSubmittedApp.registrationFeeAmount ?? 100000,
                        paymentMethod: lastSubmittedApp.paymentMethod,
                        paymentReference: lastSubmittedApp.paymentReference,
                        paymentDate: lastSubmittedApp.paymentDate,
                        depositingAccountName: lastSubmittedApp.depositingAccountName,
                        hasOnboardingFeePop: Boolean(lastSubmittedApp.proofOfPaymentAttachment),
                        hasFirstWeeklyContributionPop: Boolean(lastSubmittedApp.firstWeeklyContributionPopAttachment),
                        recommenderName: lastSubmittedApp.recommenderName,
                        receiptIssued: false,
                      },
                      membershipApp: lastSubmittedApp,
                    });
                  }}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 flex items-center justify-center space-x-1.5 transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Status Slip</span>
                </button>
              )}
              {onOpenTracker && (
                <button
                  type="button"
                  onClick={() => {
                    setShowIssuedAppModal(false);
                    onOpenTracker();
                  }}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow flex items-center justify-center space-x-1.5 transition"
                >
                  <FileSearch className="w-4 h-4" />
                  <span>Track Application</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowIssuedAppModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        documentTitle={previewDoc?.title || ''}
        documentType={previewDoc?.type || ''}
        applicantName={previewDoc?.applicant || ''}
        date={previewDoc?.date || ''}
        attachment={previewDoc?.attachment}
      />

      {/* Official Membership Certificate Print Preview Modal */}
      <OfficialPrintPreviewModal
        document={printableCertDoc}
        members={members}
        onClose={() => setPrintableCertDoc(null)}
      />
    </div>
  );
};
