import React, { useEffect, useMemo, useState } from 'react';
import {
  AttachmentFile,
  Contribution,
  EqualProfitDistribution,
  InvestmentReturnEntry,
  Loan,
  MANDATORY_INSURANCE_FEE,
  Member,
  MemberLoyaltyProfile,
  MemberRole,
  MemberTierLevel,
  REGISTRATION_FEE,
  SaccoStatementSummary,
  ShareTier,
  SHARE_TIERS,
  COMMITTEE_ROLES,
  getNextFoundingCommitteeRole,
  getShareTierAmount,
} from '../types';
import { Users, UserPlus, Search, Edit2, UserX, AlertOctagon, Lock, ShieldCheck, Trash2, PenTool, Download, Filter, X, BookOpen, CreditCard, Upload, Award, Medal, Crown, KeyRound, Sparkles, Phone, MessageSquare, Mail, Check, ChevronDown, Sun, Moon, FileText, FileSpreadsheet, Clock, Calendar, Eye, CheckCircle2, AlertCircle, QrCode } from 'lucide-react';
import { exportMembersRegisterCsv, exportMembersRegisterExcel, downloadPersonalReportPdf, downloadIndividualShareStatementPdf, downloadMembersRegisterPdf, readFileAsAttachment } from '../utils/pdfExport';
import { Cr80IdCardModal } from './Cr80IdCardModal';
import { MemberQrModal } from './MemberQrModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import { formatLastSeenOnline } from '../utils/presenceFormat';
import { computeMemberTierScore } from '../utils/memberScoring';
import { buildPrimaryMemberEmail } from '../utils/memberEmail';
import { computeMemberLoyaltyProfiles, LOYALTY_MILESTONE_CATALOG } from '../utils/loyaltyProgram';
import { composeFullName, resolveNameParts, splitFullName } from '../utils/nameParts';
import { MemberAutocompleteInput } from './MemberAutocompleteInput';
import {
  formatStatusDateHuman,
  formatStatusDateTimeHuman,
  toLocalDateInputValue,
  toLocalDateTimeInputValue,
} from '../utils/memberStatus';
import { computeMemberWalletBreakdown } from '../utils/financialYear';

interface MembersLedgerProps {
  members: Member[];
  currentMember: Member;
  isCommittee: boolean;
  contributions?: Contribution[];
  loans?: Loan[];
  loyaltyProfiles?: MemberLoyaltyProfile[];
  equalProfitDistributions?: EqualProfitDistribution[];
  investmentReturns?: InvestmentReturnEntry[];
  saccoStatementSummary?: SaccoStatementSummary | null;
  onAddMember: (newMember: Partial<Member> & { starterPassword?: string }) => Promise<boolean> | boolean | void;
  onUpdateMember?: (updatedMember: Member) => void;
  onDeleteMember?: (memberId: string) => void;
  currentMemberRole?: string;
  onOpenPassbook?: (member: Member) => void;
  onOpenCredentials?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onOpenMailbox?: () => void;
}

export const MembersLedger: React.FC<MembersLedgerProps> = ({
  members,
  currentMember,
  isCommittee,
  contributions = [],
  loans = [],
  loyaltyProfiles: loyaltyProfilesProp,
  equalProfitDistributions = [],
  investmentReturns = [],
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  currentMemberRole,
  onOpenPassbook,
  onOpenCredentials,
  theme,
  onToggleTheme,
  onOpenMailbox,
}) => {
  const [fallbackTheme, setFallbackTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'dark';
  });
  const activeTheme = theme ?? fallbackTheme;
  const isDarkTheme = activeTheme === 'dark';
  const handleProfileThemeToggle = () => {
    if (onToggleTheme) {
      onToggleTheme();
      return;
    }
    setFallbackTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
        document.documentElement.style.colorScheme = next;
      }
      return next;
    });
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Member['status']>('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | ShareTier>('ALL');
  const [presenceFilter, setPresenceFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [milestoneFilter, setMilestoneFilter] = useState<string>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [idCardMember, setIdCardMember] = useState<Member | null>(null);
  const [qrMember, setQrMember] = useState<Member | null>(null);
  const [printableCertDoc, setPrintableCertDoc] = useState<OfficialPrintableDocument | null>(null);
  const [showCsvMenu, setShowCsvMenu] = useState(false);
  const [csvFeedback, setCsvFeedback] = useState<string | null>(null);
  const [showExcelMenu, setShowExcelMenu] = useState(false);
  const [excelFeedback, setExcelFeedback] = useState<string | null>(null);
  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);

  // New/Edit member form state (matching Membership Application Form details)
  const [name, setName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [surname, setSurname] = useState('');
  const [gender, setGender] = useState('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nin, setNin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [secondaryEmail, setSecondaryEmail] = useState('');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('Single');
  const [role, setRole] = useState<Member['role']>('Member');
  const [tier, setTier] = useState<ShareTier>('BRONZE');
  const [status, setStatus] = useState<Member['status']>('Active');
  const [suspendedAt, setSuspendedAt] = useState('');
  const [suspendedUntil, setSuspendedUntil] = useState('');
  const [suspensionReason, setSuspensionReason] = useState('');
  const [blacklistedAt, setBlacklistedAt] = useState('');
  const [blacklistReason, setBlacklistReason] = useState('');
  const [statusActionModal, setStatusActionModal] = useState<{
    member: Member;
    targetStatus: 'Suspended' | 'Blacklisted';
    suspendedAt: string;
    suspendedUntil: string;
    blacklistedAt: string;
    reason: string;
  } | null>(null);
  const [admissionNo, setAdmissionNo] = useState('');
  const [registrationPaid, setRegistrationPaid] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('Mobile Money');
  const [membershipFeeReference, setMembershipFeeReference] = useState('');
  const [membershipFeePaymentDate, setMembershipFeePaymentDate] = useState(() => toLocalDateInputValue());
  const [membershipFeePopAttachment, setMembershipFeePopAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [firstWeeklyPaymentPaid, setFirstWeeklyPaymentPaid] = useState(false);
  const [firstWeeklyPaymentReference, setFirstWeeklyPaymentReference] = useState('');
  const [firstWeeklyPaymentDate, setFirstWeeklyPaymentDate] = useState(() => toLocalDateInputValue());
  const [firstWeeklyPopAttachment, setFirstWeeklyPopAttachment] = useState<AttachmentFile | undefined>(undefined);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isSubmittingMember, setIsSubmittingMember] = useState(false);
  const [popPreviewDoc, setPopPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment: AttachmentFile;
  } | null>(null);
  const [recommenderName, setRecommenderName] = useState('');
  const [recommenderId, setRecommenderId] = useState('');
  const [purposeForJoining, setPurposeForJoining] = useState('');
  const [nextOfKinName, setNextOfKinName] = useState('');
  const [nokFirstName, setNokFirstName] = useState('');
  const [nokMiddleName, setNokMiddleName] = useState('');
  const [nokSurname, setNokSurname] = useState('');
  const [nextOfKinRelation, setNextOfKinRelation] = useState('');
  const [nextOfKinPhone, setNextOfKinPhone] = useState('');
  const [nextOfKinAddress, setNextOfKinAddress] = useState('');
  const [digitalSignature, setDigitalSignature] = useState('');
  const [signatureTouched, setSignatureTouched] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [starterPassword, setStarterPassword] = useState('GoldenRay@2026');

  const isSystemAdminViewer = currentMember.id === 'SYSADMIN' || currentMemberRole === 'System Admin';
  const isTreasurerOrAdminViewer =
    isSystemAdminViewer || currentMemberRole === 'Treasurer' || currentMember.role === 'Treasurer';

  const nonAdminMembers = useMemo(
    () => members.filter((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin'),
    [members]
  );

  const nextFoundingCommitteeRole = useMemo(
    () => getNextFoundingCommitteeRole(nonAdminMembers),
    [nonAdminMembers]
  );
  const completedCommitteeCount = useMemo(
    () =>
      COMMITTEE_ROLES.filter((cRole) =>
        nonAdminMembers.some((m) => m.role === cRole)
      ).length,
    [nonAdminMembers]
  );

  const canModifyRegister = isSystemAdminViewer;
  const canEditMember =
    isSystemAdminViewer ||
    currentMemberRole === 'Chairperson' ||
    currentMemberRole === 'Secretary';

  const canRegisterMember = isSystemAdminViewer;

  const registerButtonLabel = nextFoundingCommitteeRole
    ? `Register ${nextFoundingCommitteeRole} (${completedCommitteeCount + 1}/5)`
    : 'Register New Member';

  const loyaltyByMemberId = useMemo(() => {
    const computed =
      loyaltyProfilesProp && loyaltyProfilesProp.length > 0
        ? loyaltyProfilesProp
        : computeMemberLoyaltyProfiles(nonAdminMembers, contributions, loans, []);
    const map = new Map<string, MemberLoyaltyProfile>();
    for (const p of computed) {
      map.set(p.memberId, p);
    }
    return map;
  }, [contributions, loans, loyaltyProfilesProp, nonAdminMembers]);

  const visibleMembers = isSystemAdminViewer
    ? [
        ...(nonAdminMembers.some((m) => m.id === currentMember.id)
          ? []
          : [{ ...currentMember, admissionNo: currentMember.admissionNo || 'SYS-ADMIN' }]),
        ...nonAdminMembers,
      ]
    : isCommittee
      ? nonAdminMembers
      : nonAdminMembers.filter((m) => m.id === currentMember.id || !m.isConfidentialMasked);

  const onlineMembersCount = visibleMembers.filter((m) => m.isOnline).length;
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredMembers = visibleMembers.filter((m) => {
    const matchesSearch =
      !normalizedSearch ||
      [
        m.name,
        m.role,
        m.id,
        m.admissionNo,
        m.nin,
        m.email,
        m.phone,
        m.tier,
        m.status,
        m.address,
        m.nextOfKinName,
        String(m.sharesTotal ?? ''),
        String(m.insuranceFundTotal ?? ''),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch));
    const matchesStatus = statusFilter === 'ALL' || m.status === statusFilter;
    const matchesTier = tierFilter === 'ALL' || m.tier === tierFilter;
    const matchesPresence =
      presenceFilter === 'ALL' ||
      (presenceFilter === 'ONLINE' && Boolean(m.isOnline)) ||
      (presenceFilter === 'OFFLINE' && !m.isOnline);
    const memberLoyalty = loyaltyByMemberId.get(m.id);
    const matchesMilestone =
      milestoneFilter === 'ALL' ||
      Boolean(memberLoyalty?.badges.some((b) => b.key === milestoneFilter || b.title === milestoneFilter));
    return matchesSearch && matchesStatus && matchesTier && matchesPresence && matchesMilestone;
  });

  const hasActiveFilters = Boolean(
    normalizedSearch || statusFilter !== 'ALL' || tierFilter !== 'ALL' || presenceFilter !== 'ALL' || milestoneFilter !== 'ALL'
  );
  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setTierFilter('ALL');
    setPresenceFilter('ALL');
    setMilestoneFilter('ALL');
  };

  const handleExportCsv = (recordsToExport: Member[]) => {
    if (recordsToExport.length === 0) return;
    const count = exportMembersRegisterCsv(recordsToExport, loyaltyByMemberId);
    setShowCsvMenu(false);
    setCsvFeedback(`Exported ${count} member ${count === 1 ? 'record' : 'records'} to CSV`);
    window.setTimeout(() => setCsvFeedback(null), 3500);
  };

  const handleExportExcel = (recordsToExport: Member[]) => {
    if (recordsToExport.length === 0) return;
    const count = exportMembersRegisterExcel(recordsToExport, loyaltyByMemberId);
    setShowExcelMenu(false);
    setExcelFeedback(`Exported ${count} member ${count === 1 ? 'record' : 'records'} to Excel`);
    window.setTimeout(() => setExcelFeedback(null), 3500);
  };

  const handleExportPdf = (recordsToExport: Member[], scopeLabel?: string) => {
    if (recordsToExport.length === 0) return;
    const label =
      scopeLabel ||
      (hasActiveFilters ? `Filtered View (${recordsToExport.length} of ${visibleMembers.length})` : 'All Registered Members');
    const count = downloadMembersRegisterPdf(recordsToExport, contributions, loans, loyaltyByMemberId, label);
    setShowPdfMenu(false);
    setPdfFeedback(`Saved ${count} ${count === 1 ? 'Statement' : 'Statements'} PDF`);
    window.setTimeout(() => setPdfFeedback(null), 3500);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setPhotoError('Unsupported format. Please upload PNG, JPG, WEBP, or GIF.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setPhotoError('Could not read the selected image.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          setAvatarUrl(compressed);
        } else {
          setAvatarUrl(result);
        }
      };
      img.onerror = () => setPhotoError('Failed to process the selected image file.');
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const resetMemberForm = () => {
    setName('');
    setFirstName('');
    setMiddleName('');
    setSurname('');
    setGender('Male');
    setDateOfBirth('');
    setNin('');
    setEmail('');
    setSecondaryEmail('');
    setPhone('');
    setAddress('');
    setOccupation('');
    setMaritalStatus('Single');
    setRole('Member');
    setTier('GOLD');
    setStatus('Active');
    setSuspendedAt('');
    setSuspendedUntil('');
    setSuspensionReason('');
    setBlacklistedAt('');
    setBlacklistReason('');
    setAdmissionNo('');
    setRegistrationPaid(false);
    setPaymentMethod('Mobile Money');
    const todayStr = toLocalDateInputValue();
    setMembershipFeeReference('');
    setMembershipFeePaymentDate(todayStr);
    setMembershipFeePopAttachment(undefined);
    setFirstWeeklyPaymentPaid(false);
    setFirstWeeklyPaymentReference('');
    setFirstWeeklyPaymentDate(todayStr);
    setFirstWeeklyPopAttachment(undefined);
    setPaymentError(null);
    setIsSubmittingMember(false);
    setRecommenderName('');
    setRecommenderId('');
    setPurposeForJoining('');
    setNextOfKinName('');
    setNokFirstName('');
    setNokMiddleName('');
    setNokSurname('');
    setNextOfKinRelation('Spouse');
    setNextOfKinPhone('');
    setNextOfKinAddress('');
    setDigitalSignature('');
    setSignatureTouched(false);
    setAvatarUrl(undefined);
    setPhotoError(null);
    setStarterPassword('GoldenRay@2026');
  };

  const handleStartAdd = () => {
    if (!canRegisterMember) return;
    setEditingMember(null);
    resetMemberForm();
    if (nextFoundingCommitteeRole) {
      setRole(nextFoundingCommitteeRole);
      setRegistrationPaid(false);
      setFirstWeeklyPaymentPaid(false);
    } else {
      setRole('Member');
      setRegistrationPaid(true);
    }
    setShowAddModal(true);
  };

  const handleSubmitMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingMember) return;
    setPaymentError(null);
    if (!name.trim() || !phone.trim()) return;
    if (editingMember && !canEditMember) return;
    if (!editingMember && !canRegisterMember) return;

    if (
      !isSystemAdminViewer &&
      !editingMember &&
      nextFoundingCommitteeRole &&
      role !== nextFoundingCommitteeRole
    ) {
      setPhotoError(
        `Management Committee must join first in order: Chairperson, Vice Chairperson, Secretary, Treasurer, and Coordinator/Publicity Officer. Next suggested role: ${nextFoundingCommitteeRole === 'Coordinator' ? 'Coordinator/Publicity Officer' : nextFoundingCommitteeRole}.`
      );
      return;
    }

    const isRegisteringCommitteeRole =
      !editingMember && COMMITTEE_ROLES.includes(role as MemberRole);
    const requiresStarterPassword = isRegisteringCommitteeRole;

    if (requiresStarterPassword && starterPassword.trim().length < 6) {
      setPhotoError('Starter portal password (min 6 characters) is required so this officer can sign in immediately.');
      return;
    }

    const selectedTierAmount = SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier);
    if (!editingMember) {
      if (!registrationPaid) {
        setPaymentError(
          `Confirm payment of the Membership / Onboarding Fee (UGX ${REGISTRATION_FEE.toLocaleString()}) before registering ${isRegisteringCommitteeRole ? 'a Management Committee officer' : 'a member'}.`
        );
        return;
      }
      if (!firstWeeklyPaymentPaid) {
        setPaymentError(
          `Confirm payment of the first weekly share contribution (UGX ${selectedTierAmount.toLocaleString()}) + Mandatory Weekly Insurance (UGX ${MANDATORY_INSURANCE_FEE.toLocaleString()}) before registering ${isRegisteringCommitteeRole ? 'a Management Committee officer' : 'a member'}.`
        );
        return;
      }
      if (isRegisteringCommitteeRole && !membershipFeePopAttachment) {
        setPaymentError(
          `Attach Proof of Payment (POP) for the Membership Fee (UGX ${REGISTRATION_FEE.toLocaleString()}) before completing registration.`
        );
        return;
      }
      if (isRegisteringCommitteeRole && !firstWeeklyPopAttachment) {
        setPaymentError(
          `Attach Proof of Payment (POP) for the first weekly ${tier} Tier payment (UGX ${(selectedTierAmount + MANDATORY_INSURANCE_FEE).toLocaleString()}) before completing registration.`
        );
        return;
      }
    }

    const composedMemberName = composeFullName(firstName, middleName, surname) || name.trim();
    const composedNokName =
      composeFullName(nokFirstName, nokMiddleName, nokSurname) || nextOfKinName.trim();
    const amendedSignature = digitalSignature.trim() || composedMemberName;
    if (editingMember) {
      const updated: Member = {
        ...editingMember,
        name: composedMemberName,
        firstName: firstName.trim() || undefined,
        middleName: middleName.trim() || undefined,
        surname: surname.trim() || undefined,
        gender,
        dateOfBirth: dateOfBirth || editingMember.dateOfBirth,
        nin,
        email: email || editingMember.email,
        secondaryEmail,
        phone,
        address,
        occupation,
        maritalStatus,
        role,
        tier,
        status,
        suspendedAt:
          status === 'Suspended' ? suspendedAt.trim() || toLocalDateTimeInputValue() : undefined,
        suspendedUntil: status === 'Suspended' ? suspendedUntil.trim() || undefined : undefined,
        suspensionReason: status === 'Suspended' ? suspensionReason.trim() || undefined : undefined,
        blacklistedAt:
          status === 'Blacklisted' ? blacklistedAt.trim() || toLocalDateInputValue() : undefined,
        blacklistReason: status === 'Blacklisted' ? blacklistReason.trim() || undefined : undefined,
        admissionNo: admissionNo || editingMember.admissionNo,
        registrationPaid,
        paymentMethod,
        recommenderName,
        purposeForJoining,
        nextOfKinName: composedNokName || editingMember.nextOfKinName,
        nextOfKinRelation: nextOfKinRelation || editingMember.nextOfKinRelation,
        nextOfKinPhone: nextOfKinPhone || editingMember.nextOfKinPhone,
        nextOfKinAddress,
        digitalSignature: amendedSignature,
        avatarUrl: avatarUrl || '',
      };
      if (onUpdateMember) onUpdateMember(updated);
      setEditingMember(null);
    } else {
      const autoPrimaryEmail = buildPrimaryMemberEmail(
        composedMemberName,
        members.map((m) => m.email)
      );
      const submittedPersonalEmail = email.trim();
      const resolvedSecondaryEmail =
        secondaryEmail.trim() ||
        (submittedPersonalEmail && submittedPersonalEmail.toLowerCase() !== autoPrimaryEmail
          ? submittedPersonalEmail
          : undefined);

      const weeklyShareAmt = SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier);
      const weeklyInsAmt = MANDATORY_INSURANCE_FEE;

      setIsSubmittingMember(true);
      try {
        const result = await onAddMember({
          name: composedMemberName,
          firstName: firstName.trim() || undefined,
          middleName: middleName.trim() || undefined,
          surname: surname.trim() || undefined,
          gender,
          dateOfBirth: dateOfBirth || undefined,
          nin: nin || undefined,
          email: autoPrimaryEmail,
          secondaryEmail: resolvedSecondaryEmail,
          phone: phone.trim(),
          address: address.trim() || undefined,
          occupation: occupation.trim() || undefined,
          maritalStatus,
          role,
          tier,
          status,
          suspendedAt:
            status === 'Suspended' ? suspendedAt.trim() || toLocalDateTimeInputValue() : undefined,
          suspendedUntil: status === 'Suspended' ? suspendedUntil.trim() || undefined : undefined,
          suspensionReason: status === 'Suspended' ? suspensionReason.trim() || undefined : undefined,
          blacklistedAt:
            status === 'Blacklisted' ? blacklistedAt.trim() || toLocalDateInputValue() : undefined,
          blacklistReason: status === 'Blacklisted' ? blacklistReason.trim() || undefined : undefined,
          admissionNo: admissionNo.trim() || undefined,
          registrationPaid,
          membershipFeeAmount: registrationPaid ? REGISTRATION_FEE : 0,
          membershipFeePaymentDate: membershipFeePaymentDate || toLocalDateInputValue(),
          membershipFeeReference: membershipFeeReference.trim() || undefined,
          membershipFeePopAttachment,
          firstWeeklyPaymentPaid,
          firstWeeklyPaymentAmount: firstWeeklyPaymentPaid ? weeklyShareAmt : 0,
          firstWeeklyInsuranceIncluded: firstWeeklyPaymentPaid,
          firstWeeklyInsuranceAmount: firstWeeklyPaymentPaid ? weeklyInsAmt : 0,
          firstWeeklyPaymentDate: firstWeeklyPaymentDate || toLocalDateInputValue(),
          firstWeeklyPaymentReference: firstWeeklyPaymentReference.trim() || undefined,
          firstWeeklyPopAttachment,
          paymentMethod,
          recommenderName: recommenderName.trim() || undefined,
          purposeForJoining: purposeForJoining.trim() || undefined,
          nextOfKinName: composedNokName || 'Not Declared',
          nextOfKinRelation: nextOfKinRelation || 'Next of Kin',
          nextOfKinPhone: nextOfKinPhone.trim() || phone.trim(),
          nextOfKinAddress: nextOfKinAddress.trim() || undefined,
          digitalSignature: amendedSignature,
          avatarUrl: avatarUrl || undefined,
          starterPassword: starterPassword.trim().length >= 6 ? starterPassword.trim() : undefined,
        });
        if (result === false) {
          setPaymentError('Unable to complete member registration. Verify all required payments & POP attachments and try again.');
          return;
        }
      } finally {
        setIsSubmittingMember(false);
      }
    }

    setShowAddModal(false);
    resetMemberForm();
  };

  const handleStartEdit = (m: Member) => {
    if (!canEditMember) return;
    setEditingMember(m);
    const mp = resolveNameParts(m);
    setFirstName(mp.firstName);
    setMiddleName(mp.middleName);
    setSurname(mp.surname);
    setName(m.name);
    setGender(m.gender || 'Male');
    setDateOfBirth(m.dateOfBirth || '');
    setNin(m.nin || '');
    setEmail(m.email);
    setSecondaryEmail(m.secondaryEmail || '');
    setPhone(m.phone);
    setAddress(m.address || '');
    setOccupation(m.occupation || '');
    setMaritalStatus(m.maritalStatus || 'Single');
    setRole(m.role);
    setTier(m.tier === '0' ? 'GOLD' : m.tier);
    setStatus(m.status);
    setSuspendedAt(m.suspendedAt || (m.status === 'Suspended' ? toLocalDateTimeInputValue() : ''));
    setSuspendedUntil(m.suspendedUntil || '');
    setSuspensionReason(m.suspensionReason || '');
    setBlacklistedAt(m.blacklistedAt || (m.status === 'Blacklisted' ? toLocalDateInputValue() : ''));
    setBlacklistReason(m.blacklistReason || '');
    setAdmissionNo(m.admissionNo || '');
    setRegistrationPaid(Boolean(m.registrationPaid));
    setPaymentMethod(m.paymentMethod || 'Mobile Money');
    setMembershipFeeReference(m.membershipFeeReference || '');
    setMembershipFeePaymentDate(m.membershipFeePaymentDate || toLocalDateInputValue());
    setMembershipFeePopAttachment(m.membershipFeePopAttachment);
    setFirstWeeklyPaymentPaid(Boolean(m.firstWeeklyPaymentPaid));
    setFirstWeeklyPaymentReference(m.firstWeeklyPaymentReference || '');
    setFirstWeeklyPaymentDate(m.firstWeeklyPaymentDate || toLocalDateInputValue());
    setFirstWeeklyPopAttachment(m.firstWeeklyPopAttachment);
    setPaymentError(null);
    setRecommenderName(m.recommenderName || '');
    const matchedRec = members.find((item) => item.name === m.recommenderName);
    setRecommenderId(matchedRec?.id || '');
    setPurposeForJoining(m.purposeForJoining || '');
    const np = splitFullName(m.nextOfKinName);
    setNokFirstName(np.firstName);
    setNokMiddleName(np.middleName);
    setNokSurname(np.surname);
    setNextOfKinName(m.nextOfKinName);
    setNextOfKinRelation(m.nextOfKinRelation || 'Spouse');
    setNextOfKinPhone(m.nextOfKinPhone);
    setNextOfKinAddress(m.nextOfKinAddress || '');
    setDigitalSignature(m.digitalSignature || m.name);
    setSignatureTouched(Boolean(m.digitalSignature && m.digitalSignature !== m.name));
    setAvatarUrl(m.avatarUrl);
    setPhotoError(null);
    setStarterPassword('');
    setShowAddModal(true);
  };

  const handleUpdateStatus = (m: Member, newStatus: 'Active' | 'Suspended' | 'Blacklisted') => {
    if (!canModifyRegister) return;
    if (newStatus === 'Active') {
      const updated: Member = {
        ...m,
        status: 'Active',
        suspendedAt: undefined,
        suspendedUntil: undefined,
        suspensionReason: undefined,
        blacklistedAt: undefined,
        blacklistReason: undefined,
      };
      if (onUpdateMember) onUpdateMember(updated);
      return;
    }
    setStatusActionModal({
      member: m,
      targetStatus: newStatus,
      suspendedAt: m.suspendedAt || toLocalDateTimeInputValue(),
      suspendedUntil: m.suspendedUntil || '',
      blacklistedAt: m.blacklistedAt || toLocalDateInputValue(),
      reason: newStatus === 'Suspended' ? m.suspensionReason || '' : m.blacklistReason || '',
    });
  };

  const handleConfirmStatusModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusActionModal || !onUpdateMember) return;
    const { member, targetStatus, suspendedAt: sAt, suspendedUntil: sUntil, blacklistedAt: bAt, reason } =
      statusActionModal;
    if (targetStatus === 'Suspended') {
      onUpdateMember({
        ...member,
        status: 'Suspended',
        suspendedAt: sAt.trim() || toLocalDateTimeInputValue(),
        suspendedUntil: sUntil.trim() || undefined,
        suspensionReason: reason.trim() || undefined,
        blacklistedAt: undefined,
        blacklistReason: undefined,
      });
    } else {
      onUpdateMember({
        ...member,
        status: 'Blacklisted',
        blacklistedAt: bAt.trim() || toLocalDateInputValue(),
        blacklistReason: reason.trim() || undefined,
        suspendedAt: undefined,
        suspendedUntil: undefined,
        suspensionReason: undefined,
      });
    }
    setStatusActionModal(null);
  };

  const formatUGX = (amount: number) => 'UGX ' + amount.toLocaleString();

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Users className="w-5 h-5 mr-2 text-amber-500" />
            Register of Members {isCommittee ? '(Committee Access)' : '(My Profile)'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isCommittee
              ? 'Official SACCO membership register. System Administrator registers the Management Committee and can select or change any SACCO role.'
              : 'Confidential member records are accessible only to Leadership Committee officers. Below is your personal membership record.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="inline-flex items-center space-x-2 text-xs font-semibold text-slate-600 dark:text-slate-300 px-2 py-1.5 tabular-nums">
            <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>{onlineMembersCount} of {visibleMembers.length} Online Now</span>
          </div>
          {!isSystemAdminViewer && (
            <button
              type="button"
              onClick={() => setIdCardMember(currentMember)}
              className="inline-flex items-center space-x-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
              title="Open Member Digital ID Card Generator with photo and status barcode"
            >
              <CreditCard className="w-4 h-4 text-amber-500" />
              <span>My Digital ID Card</span>
            </button>
          )}
          {canRegisterMember && (
            <button
              type="button"
              onClick={handleStartAdd}
              className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3.5 py-2 rounded-lg text-xs sm:text-sm shadow-sm transition whitespace-nowrap"
              title={registerButtonLabel}
            >
              <UserPlus className="w-4 h-4" />
              <span>{registerButtonLabel}</span>
            </button>
          )}
          {(currentMemberRole === 'Secretary' || isSystemAdminViewer) && onOpenCredentials && (
            <button
              type="button"
              onClick={onOpenCredentials}
              className="inline-flex items-center space-x-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
              title="Issue or rotate Committee Activation Codes for new members"
            >
              <KeyRound className="w-4 h-4 text-amber-500" />
              <span>Activation Codes</span>
            </button>
          )}
          {(isCommittee || isSystemAdminViewer) ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Export Consolidated Member Financial Statements PDF (Treasurer / System Admin Only) */}
              {isTreasurerOrAdminViewer && (
                <div className="relative">
                  <div className="inline-flex items-stretch rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleExportPdf(hasActiveFilters ? filteredMembers : visibleMembers)}
                      disabled={(hasActiveFilters ? filteredMembers : visibleMembers).length === 0}
                      className="inline-flex items-center space-x-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-semibold px-3.5 py-2 text-xs sm:text-sm transition whitespace-nowrap"
                      title="Download Consolidated SACCO Member Statements PDF (Treasurer Only)"
                    >
                      {pdfFeedback ? <Check className="w-4 h-4 text-emerald-500" /> : <FileText className="w-4 h-4 text-rose-500" />}
                      <span>
                        {pdfFeedback
                          ? pdfFeedback
                          : hasActiveFilters
                            ? `Export PDF (${filteredMembers.length})`
                            : `Export PDF (${visibleMembers.length})`}
                      </span>
                    </button>
                    {hasActiveFilters && visibleMembers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowPdfMenu((prev) => !prev);
                          setShowCsvMenu(false);
                          setShowExcelMenu(false);
                        }}
                        aria-label="More PDF export options"
                        className="inline-flex items-center px-2 bg-slate-200/70 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-l border-slate-200 dark:border-slate-700 transition"
                        title="Choose Filtered vs All Member Statements PDF"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {showPdfMenu && hasActiveFilters && (
                    <div className="animate-fadeIn absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 z-30 text-xs">
                      <button
                        type="button"
                        disabled={filteredMembers.length === 0}
                        onClick={() => handleExportPdf(filteredMembers, `Filtered View (${filteredMembers.length})`)}
                        className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 flex items-center justify-between transition"
                      >
                        <span>Export Filtered Statements PDF</span>
                        <span className="font-mono text-rose-600 dark:text-rose-400 tabular-nums">{filteredMembers.length}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportPdf(visibleMembers, 'All Registered Members')}
                        className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition"
                      >
                        <span>Export All Statements PDF</span>
                        <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">{visibleMembers.length}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Export CSV */}
              <div className="relative">
                <div className="inline-flex items-stretch rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleExportCsv(hasActiveFilters ? filteredMembers : visibleMembers)}
                    disabled={(hasActiveFilters ? filteredMembers : visibleMembers).length === 0}
                    className="inline-flex items-center space-x-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-semibold px-3.5 py-2 text-xs sm:text-sm transition whitespace-nowrap"
                    title="Export Member Records to CSV"
                  >
                    {csvFeedback ? <Check className="w-4 h-4 text-emerald-500" /> : <Download className="w-4 h-4 text-emerald-500" />}
                    <span>
                      {csvFeedback
                        ? csvFeedback
                        : hasActiveFilters
                          ? `Export CSV (${filteredMembers.length})`
                          : `Export CSV (${visibleMembers.length})`}
                    </span>
                  </button>
                  {hasActiveFilters && visibleMembers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCsvMenu((prev) => !prev);
                        setShowExcelMenu(false);
                        setShowPdfMenu(false);
                      }}
                      aria-label="More CSV export options"
                      className="inline-flex items-center px-2 bg-emerald-600 hover:bg-emerald-700 text-slate-950 border-l border-emerald-700/30 transition"
                      title="Choose Filtered vs All Member Records"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {showCsvMenu && hasActiveFilters && (
                  <div className="animate-fadeIn absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 z-30 text-xs">
                    <button
                      type="button"
                      disabled={filteredMembers.length === 0}
                      onClick={() => handleExportCsv(filteredMembers)}
                      className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 flex items-center justify-between transition"
                    >
                      <span>Export Filtered View</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">{filteredMembers.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportCsv(visibleMembers)}
                      className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition"
                    >
                      <span>Export All Members</span>
                      <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">{visibleMembers.length}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Export Excel (.xlsx) */}
              <div className="relative">
                <div className="inline-flex items-stretch rounded-lg border border-emerald-500/30 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleExportExcel(hasActiveFilters ? filteredMembers : visibleMembers)}
                    disabled={(hasActiveFilters ? filteredMembers : visibleMembers).length === 0}
                    className="inline-flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold px-3.5 py-2 text-xs sm:text-sm transition whitespace-nowrap"
                    title="Export Member Ledger to Excel Spreadsheet (.xlsx)"
                  >
                    {excelFeedback ? <Check className="w-4 h-4 text-white" /> : <FileSpreadsheet className="w-4 h-4 text-white" />}
                    <span>
                      {excelFeedback
                        ? excelFeedback
                        : hasActiveFilters
                          ? `Export Excel (${filteredMembers.length})`
                          : `Export Excel (${visibleMembers.length})`}
                    </span>
                  </button>
                  {hasActiveFilters && visibleMembers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowExcelMenu((prev) => !prev);
                        setShowCsvMenu(false);
                        setShowPdfMenu(false);
                      }}
                      aria-label="More Excel export options"
                      className="inline-flex items-center px-2 bg-emerald-700 hover:bg-emerald-800 text-white border-l border-emerald-500/40 transition"
                      title="Choose Filtered vs All Member Records"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {showExcelMenu && hasActiveFilters && (
                  <div className="animate-fadeIn absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 z-30 text-xs">
                    <button
                      type="button"
                      disabled={filteredMembers.length === 0}
                      onClick={() => handleExportExcel(filteredMembers)}
                      className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 flex items-center justify-between transition"
                    >
                      <span>Export Filtered View (.xlsx)</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">{filteredMembers.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportExcel(visibleMembers)}
                      className="w-full text-left px-3 py-2 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition"
                    >
                      <span>Export All Members (.xlsx)</span>
                      <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">{visibleMembers.length}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <span className="inline-flex items-center space-x-1.5 text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-3 py-2 rounded-xl">
              <Lock className="w-3.5 h-3.5" />
              <span>Committee-Only Register Protection</span>
            </span>
          )}
        </div>
      </div>

      {/* Personal User Profile Card with Ambient Glow & Dynamic Theme Transition Toggle */}
      {(() => {
        const profileStanding = computeMemberTierScore(currentMember, contributions, loans);
        const profileStandingTier: MemberTierLevel = currentMember.standingTier || profileStanding.tier;
        const profileStandingScore = currentMember.standingScore ?? profileStanding.score;
        const profileLoyalty = loyaltyByMemberId.get(currentMember.id);
        const ProfileTierIcon =
          profileStandingTier === 'Platinum' || profileStandingTier === 'Gold'
            ? Crown
            : profileStandingTier === 'Silver'
              ? Award
              : Medal;

        return (
          <section
            aria-label="My Member Profile Card"
            className={`relative overflow-hidden rounded-xl p-5 sm:p-6 border transition-colors ${
              isDarkTheme
                ? 'bg-slate-900 border-amber-500/30'
                : 'bg-white border-amber-300/80'
            }`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-amber-500/0 via-amber-400 to-emerald-400/0"
            />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              {/* Avatar & Member Identity */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                <div className="relative flex-shrink-0 w-16 h-16">
                  <div
                    aria-hidden="true"
                    className={`absolute -inset-1 rounded-2xl blur-md transition-all duration-500 ${
                      isDarkTheme
                        ? 'bg-gradient-to-br from-amber-500/45 to-emerald-500/35 opacity-80 group-hover:opacity-100'
                        : 'bg-gradient-to-br from-amber-400/55 to-emerald-400/40 opacity-75 group-hover:opacity-100'
                    }`}
                  />
                  {isSystemAdminViewer ||
                  (currentMember.avatarUrl && currentMember.avatarUrl.startsWith('data:image/')) ? (
                    <img
                      src={isSystemAdminViewer ? currentMember.avatarUrl || '/icon.svg' : currentMember.avatarUrl}
                      alt={isSystemAdminViewer ? `${resolveSaccoBrand().name} Logo` : currentMember.name}
                      className="relative w-16 h-16 rounded-2xl object-cover border-2 border-amber-400/70 shadow-md bg-slate-950"
                    />
                  ) : (
                    <div
                      className={`relative w-16 h-16 rounded-2xl font-black text-2xl flex items-center justify-center border-2 shadow-md transition-colors duration-500 ${
                        isDarkTheme
                          ? 'bg-slate-800 text-amber-400 border-amber-500/50'
                          : 'bg-white text-amber-600 border-amber-400/70'
                      }`}
                    >
                      {currentMember.name.charAt(0)}
                    </div>
                  )}
                  <span
                    title={currentMember.isOnline ? 'Online Now' : 'Offline'}
                    className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 transition-colors duration-500 ${
                      isDarkTheme ? 'border-slate-900' : 'border-white'
                    } ${currentMember.isOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-slate-400'}`}
                  />
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                      Active Profile Card
                    </span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700">
                      {currentMember.id}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                      {currentMemberRole || currentMember.role}
                    </span>
                    {!isSystemAdminViewer && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wide bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        title={`SACCO Standing Score: ${profileStandingScore}/100`}
                      >
                        <ProfileTierIcon className="w-3 h-3 flex-shrink-0" />
                        <span>{profileStandingTier} Standing · {profileStandingScore}/100</span>
                      </span>
                    )}
                  </div>

                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate transition-colors duration-500">
                    {currentMember.name}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 transition-colors duration-500">
                    <span>{currentMember.email}</span>
                    {currentMember.phone && <span>• {currentMember.phone}</span>}
                    {!isSystemAdminViewer && (
                      <span className="font-bold text-amber-600 dark:text-amber-400">
                        • {currentMember.tier} TIER
                      </span>
                    )}
                  </div>

                  {profileLoyalty && profileLoyalty.badges.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {profileLoyalty.badges.slice(0, 3).map((badge, idx) => (
                        <span
                          key={`profile-badge-${badge.key}-${idx}`}
                          title={badge.congratulatoryMessage}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                        >
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          <span>{badge.title}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Metrics + Dynamic Theme Transition Toggle */}
              <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3">
                {/* Dynamic Theme Transition Toggle inside Profile Card */}
                <button
                  type="button"
                  onClick={handleProfileThemeToggle}
                  aria-pressed={isDarkTheme}
                  aria-label={`Switch portal appearance to ${isDarkTheme ? 'Light' : 'Dark'} mode`}
                  className={`group/toggle relative inline-flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all duration-500 backdrop-blur-md ${
                    isDarkTheme
                      ? 'bg-slate-800/85 border-amber-500/40 text-amber-300 hover:bg-slate-800 hover:border-amber-400 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
                      : 'bg-white/90 border-indigo-300/80 text-slate-800 hover:bg-white hover:border-indigo-400 shadow-[0_0_20px_-6px_rgba(99,102,241,0.3)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all duration-500 ${
                        isDarkTheme
                          ? 'bg-amber-500/20 text-amber-400 rotate-0'
                          : 'bg-indigo-500/15 text-indigo-600 rotate-[360deg]'
                      }`}
                    >
                      {isDarkTheme ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                    </span>
                    <span>{isDarkTheme ? 'Dark Glow Theme' : 'Daylight Glow Theme'}</span>
                  </span>

                  {/* Animated Pill Track Switch Indicator */}
                  <span
                    aria-hidden="true"
                    className={`relative w-10 h-5 rounded-full transition-colors duration-500 flex items-center px-0.5 ${
                      isDarkTheme ? 'bg-amber-500/35' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full shadow-sm transform transition-transform duration-500 ${
                        isDarkTheme
                          ? 'translate-x-5 bg-amber-400'
                          : 'translate-x-0 bg-white'
                      }`}
                    />
                  </span>
                </button>

                {/* Member Financial Snapshot (3 Strict Pools) */}
                {!isSystemAdminViewer && (() => {
                  const selfWallet = computeMemberWalletBreakdown({
                    member: currentMember,
                    contributions,
                    loans,
                    equalProfitDistributions,
                    investmentReturns,
                  });
                  return (
                    <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                      <div
                        className={`px-3 py-2 rounded-xl border transition-colors duration-500 ${
                          isDarkTheme
                            ? 'bg-slate-950/65 border-slate-800'
                            : 'bg-white/85 border-slate-200/90'
                        }`}
                        title="Weekly Savings + Shared Investment Profits (excludes registration fees, fines & insurance)"
                      >
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                          Individual Wallet
                        </span>
                        <span className="font-black text-amber-600 dark:text-amber-400">
                          {formatUGX(selfWallet.individualWalletTotal)}
                        </span>
                        <span className="block text-[9px] text-slate-400">
                          Weekly {formatUGX(selfWallet.weeklySavings)} · Inv. Profits {formatUGX(selfWallet.sharedInvestmentProfitsTotal)}
                        </span>
                      </div>
                      <div
                        className={`px-3 py-2 rounded-xl border transition-colors duration-500 ${
                          isDarkTheme
                            ? 'bg-slate-950/65 border-slate-800'
                            : 'bg-white/85 border-slate-200/90'
                        }`}
                        title="Specific Insurance Pool (separate from Individual Wallet)"
                      >
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                          Insurance Pool
                        </span>
                        <span className="font-black text-emerald-600 dark:text-emerald-400">
                          {formatUGX(selfWallet.insurancePoolBalance)}
                        </span>
                        <span className="block text-[9px] text-slate-400">
                          Specific Insurance Pool
                        </span>
                      </div>
                      {selfWallet.saccoPoolTotalRemitted > 0 && (
                        <div
                          className={`px-3 py-2 rounded-xl border transition-colors duration-500 ${
                            isDarkTheme
                              ? 'bg-slate-950/65 border-slate-800'
                              : 'bg-white/85 border-slate-200/90'
                          }`}
                          title="Registration fees, fines, and SACCO fees belong to the institutional SACCO Pool"
                        >
                          <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                            SACCO Pool Remitted
                          </span>
                          <span className="font-bold text-purple-600 dark:text-purple-400">
                            {formatUGX(selfWallet.saccoPoolTotalRemitted)}
                          </span>
                          <span className="block text-[9px] text-slate-400">
                            Reg Fee &amp; Fines (Non-Savings)
                          </span>
                        </div>
                      )}
                      {onOpenPassbook && (
                        <button
                          type="button"
                          onClick={() => onOpenPassbook(currentMember)}
                          className="px-3 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 border border-amber-500/30 font-bold flex items-center gap-1.5 transition"
                          title="Open My Digital Passbook"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Passbook</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Founding Management Committee Onboarding Chain Banner (System Admin Exclusive) */}
      {(isCommittee || isSystemAdminViewer) && (
        <div className="bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/60 shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="font-bold text-amber-700 dark:text-amber-300">
              Management Committee Onboarding (System Admin can select or change any SACCO role)
            </p>
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {completedCommitteeCount}/5 Committee Roles Registered
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {COMMITTEE_ROLES.map((cRole, idx) => {
              const registeredMember = nonAdminMembers.find((m) => m.role === cRole);
              const isNextStep = nextFoundingCommitteeRole === cRole;
              return (
                <div
                  key={cRole}
                  className={`p-3 rounded-xl border ${
                    registeredMember
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : isNextStep
                        ? 'bg-amber-500/10 border-amber-500/40 text-amber-800 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <p className="font-bold">
                    {idx + 1}. {cRole}
                  </p>
                  <p className="text-[11px] opacity-90 mt-0.5 truncate">
                    {registeredMember
                      ? `${registeredMember.name} (${registeredMember.id})`
                      : isNextStep
                        ? 'Suggested next'
                        : 'Available to register'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Committee Search & Filter Bar */}
      {isCommittee && (
        <div className="bg-white dark:bg-slate-900/95 p-4 rounded-2xl shadow-sm dark:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.75),inset_0_1px_0_rgba(148,163,184,0.08)] border border-slate-200 dark:border-slate-700/60 space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by member name, ID, email, phone, or role..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search members by name, ID, email, or phone"
                className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-semibold">
                <Filter className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden sm:inline">Filter:</span>
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | Member['status'])}
                aria-label="Filter members by status"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Pending">Pending</option>
                <option value="Suspended">Suspended</option>
                <option value="Blacklisted">Blacklisted</option>
              </select>

              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value as 'ALL' | ShareTier)}
                aria-label="Filter members by share tier"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Share Tiers</option>
                <option value="DIAMOND">DIAMOND (UGX 50k)</option>
                <option value="PLATINUM">PLATINUM (UGX 40k)</option>
                <option value="GOLD">GOLD (UGX 30k)</option>
                <option value="SILVER">SILVER (UGX 20k)</option>
                <option value="BRONZE">BRONZE (UGX 10k)</option>
              </select>

              <select
                value={milestoneFilter}
                onChange={(e) => setMilestoneFilter(e.target.value)}
                aria-label="Filter members by loyalty milestone badge"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Loyalty Milestones</option>
                {LOYALTY_MILESTONE_CATALOG.map((spec) => (
                  <option key={spec.key} value={spec.key}>
                    {spec.title}
                  </option>
                ))}
              </select>

              <select
                value={presenceFilter}
                onChange={(e) => setPresenceFilter(e.target.value as 'ALL' | 'ONLINE' | 'OFFLINE')}
                aria-label="Filter members by online presence"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">All Connections</option>
                <option value="ONLINE">Online Now ({onlineMembersCount})</option>
                <option value="OFFLINE">Offline</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 transition whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Showing <strong className="text-slate-900 dark:text-white">{filteredMembers.length}</strong> of{' '}
              <strong className="text-slate-900 dark:text-white">{visibleMembers.length}</strong> registered members
            </span>
            {hasActiveFilters && (
              <span className="text-amber-500 font-semibold">
                Active filters applied
              </span>
            )}
          </div>
        </div>
      )}

      {!isCommittee && (
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 text-xs text-slate-300 flex items-center space-x-3">
          <ShieldCheck className="w-5 h-5 text-amber-400 flex-shrink-0" />
          <span>
            For member privacy and SACCO confidentiality, phone numbers, email addresses, Next of Kin details, and share capital totals of other members are accessible exclusively to Leadership Committee members.
          </span>
        </div>
      )}

      {/* Share Tiers Overview Banner (clickable quick-filter for committee) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {Object.values(SHARE_TIERS).map((t) => {
          const isSelected = isCommittee && tierFilter === t.name;
          return (
            <button
              key={t.name}
              type="button"
              disabled={!isCommittee}
              onClick={() => isCommittee && setTierFilter((prev) => (prev === t.name ? 'ALL' : t.name))}
              className={`bg-white dark:bg-slate-900 p-4 rounded-xl border shadow-sm text-center transition ${
                isSelected
                  ? 'border-amber-500 ring-2 ring-amber-500/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-amber-500/40'
              } ${isCommittee ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${t.color}`}>
                {t.name} Tier
              </span>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-2">{formatUGX(t.amount)}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Weekly Share</p>
            </button>
          );
        })}
      </div>

      {/* Members Grid / Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Member ID & Name</th>
                <th className="p-4">Role & Tier</th>
                <th className="p-4">Individual Wallet</th>
                <th className="p-4">Insurance Pool</th>
                <th className="p-4">Next of Kin</th>
                <th className="p-4">Digital Signature</th>
                <th className="p-4">{canModifyRegister ? 'Status & Committee Actions' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {visibleMembers.length === 0
                      ? 'No SACCO members registered yet. Click "Register Member" to add your founding officers and members, or approve submitted applications.'
                      : 'No registered members match your search or status/tier filters.'}
                  </td>
                </tr>
              ) : (
                filteredMembers.map((m) => {
                  const standingResult = computeMemberTierScore(m, contributions, loans);
                  const standingTier: MemberTierLevel = m.standingTier || standingResult.tier;
                  const standingScore = m.standingScore ?? standingResult.score;
                  const tierBadgeStyle =
                    standingTier === 'Platinum'
                      ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/40'
                      : standingTier === 'Gold'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                        : standingTier === 'Silver'
                          ? 'bg-slate-400/20 text-slate-700 dark:text-slate-200 border-slate-400/40'
                          : 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40';
                  const TierIcon =
                    standingTier === 'Platinum' || standingTier === 'Gold' ? Crown : standingTier === 'Silver' ? Award : Medal;

                  return (
                <tr key={m.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  <td className="p-4">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center">
                      {m.avatarUrl && m.avatarUrl.startsWith('data:image/') ? (
                        <img
                          src={m.avatarUrl}
                          alt={m.name}
                          className="w-10 h-10 rounded-lg object-cover mr-3 border border-amber-500/30 flex-shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-600 font-bold flex items-center justify-center mr-3 text-sm flex-shrink-0">
                          {m.name.charAt(0)}
                        </div>
                      )}
                      <div>
                        <p className="flex flex-wrap items-center gap-2">
                          <span>{m.name}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wide ${tierBadgeStyle}`}
                            title={`SACCO Standing Tier based on lifetime savings & loan repayment (${standingScore}/100)`}
                          >
                            <TierIcon className="w-3 h-3 flex-shrink-0" />
                            <span>{standingTier}</span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                              m.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                m.isOnline ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{m.isOnline ? 'Online' : 'Offline'}</span>
                          </span>
                        </p>
                        <p className="text-xs text-slate-400 font-normal flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-mono">{m.id}</span>
                          <span>•</span>
                          {m.phone && !m.isConfidentialMasked && !m.phone.toLowerCase().includes('confidential') ? (
                            <span className="inline-flex items-center gap-1.5">
                              <a
                                href={`tel:${m.phone.replace(/[^+\d]/g, '')}`}
                                className="hover:text-emerald-500 underline decoration-dotted transition"
                                title={`Call ${m.name}`}
                              >
                                {m.phone}
                              </a>
                              <a
                                href={`sms:${m.phone.replace(/[^+\d]/g, '')}`}
                                className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-500 hover:bg-sky-500 hover:text-white transition"
                                title={`Text ${m.name}`}
                              >
                                SMS
                              </a>
                            </span>
                          ) : (
                            <span>{m.phone}</span>
                          )}
                          {m.email && !m.email.toLowerCase().includes('confidential') && (
                            <>
                              <span>•</span>
                              <a
                                href="#mailbox"
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpenMailbox?.();
                                }}
                                className="hover:text-amber-500 underline decoration-dotted transition"
                                title={`Open App Mailbox for ${m.name}`}
                              >
                                {m.email}
                              </a>
                            </>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-normal font-mono tabular-nums mt-0.5">
                          {formatLastSeenOnline(m.lastSeenAt, m.isOnline, nowTick)}
                        </p>
                        {(() => {
                          const lp = loyaltyByMemberId.get(m.id);
                          if (!lp || lp.badges.length === 0) return null;
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {lp.badges.slice(0, 3).map((badge, idx) => (
                                <span
                                  key={`${m.id}-${badge.key}-${idx}`}
                                  title={badge.congratulatoryMessage}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                    badge.tier === 'Diamond'
                                      ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border-cyan-500/30'
                                      : badge.tier === 'Platinum'
                                        ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/30'
                                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                  <span>{badge.title}</span>
                                </span>
                              ))}
                              {lp.badges.length > 3 && (
                                <span
                                  title={lp.congratulatoryHeadline}
                                  className="text-[10px] font-mono text-slate-500 dark:text-slate-400 px-1"
                                >
                                  +{lp.badges.length - 3} more
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <span className="inline-block px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 mb-1">
                      {m.role}
                    </span>
                    <div>
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        {m.tier} TIER
                      </span>
                    </div>
                  </td>
                  {(() => {
                    const rowWallet = computeMemberWalletBreakdown({
                      member: m,
                      contributions,
                      loans,
                      equalProfitDistributions,
                      investmentReturns,
                    });
                    return (
                      <>
                        <td className="p-4 font-semibold text-slate-900 dark:text-white tabular-nums">
                          <span>{formatUGX(rowWallet.individualWalletTotal)}</span>
                          <span className="block text-[10px] font-normal text-slate-400">
                            Wk Savings {formatUGX(rowWallet.weeklySavings)}
                            {rowWallet.sharedInvestmentProfitsTotal > 0
                              ? ` · Profit ${formatUGX(rowWallet.sharedInvestmentProfitsTotal)}`
                              : ''}
                          </span>
                        </td>
                        <td className="p-4 text-slate-600 dark:text-slate-300 tabular-nums">
                          <span>{formatUGX(rowWallet.insurancePoolBalance)}</span>
                          <span className="block text-[10px] text-slate-400">Specific Pool</span>
                        </td>
                      </>
                    );
                  })()}
                  <td className="p-4 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-medium text-slate-900 dark:text-white">{m.nextOfKinName} ({m.nextOfKinRelation})</p>
                    {m.nextOfKinPhone && !m.nextOfKinPhone.toLowerCase().includes('confidential') ? (
                      <a
                        href={`tel:${m.nextOfKinPhone.replace(/[^+\d]/g, '')}`}
                        className="text-slate-400 hover:text-emerald-500 underline decoration-dotted transition"
                      >
                        {m.nextOfKinPhone}
                      </a>
                    ) : (
                      <p className="text-slate-400">{m.nextOfKinPhone}</p>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="inline-flex flex-col bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 min-w-[140px]">
                      <span className="font-serif italic text-sm text-amber-600 dark:text-amber-300 leading-tight flex items-center space-x-1">
                        <PenTool className="w-3 h-3 flex-shrink-0 text-amber-500" />
                        <span>{m.digitalSignature || m.name}</span>
                      </span>
                      <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {m.digitalSignatureHash || `SIG-${m.id.replace(/[^A-Z0-9]/gi, '')}`}
                      </span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        m.status === 'Active' ? 'bg-emerald-500/10 text-emerald-600' :
                        m.status === 'Suspended' ? 'bg-amber-500/10 text-amber-600' :
                        m.status === 'Pending' ? 'bg-sky-500/10 text-sky-600' : 'bg-rose-500/10 text-rose-600'
                      }`}>
                        {m.status}
                      </span>
                      <span
                        className={`text-[11px] font-medium font-mono tabular-nums ${
                          m.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        · {formatLastSeenOnline(m.lastSeenAt, m.isOnline, nowTick)}
                      </span>
                    </div>
                    {m.status === 'Suspended' && (
                      <div className="mt-1 space-y-0.5 text-[11px] font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        <p className="flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>Suspended: {formatStatusDateTimeHuman(m.suspendedAt || m.joinedDate)}</span>
                        </p>
                        {m.suspendedUntil && (
                          <p className="pl-4 text-[10px] text-amber-500">
                            Until: {formatStatusDateTimeHuman(m.suspendedUntil)}
                          </p>
                        )}
                      </div>
                    )}
                    {m.status === 'Blacklisted' && (
                      <p className="mt-1 text-[11px] font-mono text-rose-600 dark:text-rose-400 flex items-center gap-1 tabular-nums">
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>Effective: {formatStatusDateHuman(m.blacklistedAt || m.joinedDate)}</span>
                      </p>
                    )}
                    {m.status === 'Pending' && (
                      <p className="mt-1 text-[11px] text-sky-600 dark:text-sky-400">
                        Pending activation (login blocked)
                      </p>
                    )}
                    {/* Member Digital ID & Committee Actions */}
                    {(isCommittee || m.id === currentMember.id) && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <button
                          type="button"
                          onClick={() => setIdCardMember(m)}
                          className="px-2 py-1 rounded bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500 hover:text-white text-[11px] font-semibold flex items-center space-x-1 transition whitespace-nowrap shrink-0"
                          title="Generate Member Digital ID Card with Photo & Status Barcode"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Digital ID</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrMember(m)}
                          className="px-2 py-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold flex items-center space-x-1 transition whitespace-nowrap shrink-0"
                          title="Generate Scannable Member QR Code for Quick Verification"
                        >
                          <QrCode className="w-3 h-3" />
                          <span>QR</span>
                        </button>
                        {m.id !== 'SYSADMIN' && m.role !== 'System Admin' && (
                          <button
                            type="button"
                            onClick={() =>
                              setPrintableCertDoc({
                                type: 'membership_certificate',
                                member: m,
                                variant: 'membership',
                              })
                            }
                            className="px-2 py-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold flex items-center space-x-1 transition whitespace-nowrap shrink-0"
                            title="Preview & Print Official SACCO Membership Certificate"
                          >
                            <Award className="w-3 h-3" />
                            <span>Certificate</span>
                          </button>
                        )}
                        {(m.id === currentMember.id || isSystemAdminViewer) && (
                          <button
                            type="button"
                            onClick={() => {
                              const mContribs = contributions.filter((c) => c.memberId === m.id);
                              const mLoans = loans.filter(
                                (l) =>
                                  l.borrowerId === m.id ||
                                  l.borrowerName.toLowerCase() === m.name.toLowerCase()
                              );
                              const mWallet = computeMemberWalletBreakdown({
                                member: m,
                                contributions,
                                loans,
                                equalProfitDistributions,
                                investmentReturns,
                              });
                              downloadPersonalReportPdf(
                                m,
                                mContribs,
                                mLoans,
                                Math.round(mWallet.individualWalletTotal * 0.145),
                                {
                                  totalFines: mWallet.finesPaid,
                                  weeklySavings: mWallet.weeklySavings,
                                  sharedInvestmentProfits: mWallet.sharedInvestmentProfitsTotal,
                                  individualWalletTotal: mWallet.individualWalletTotal,
                                  insurancePoolBalance: mWallet.insurancePoolBalance,
                                  registrationFeePaid: mWallet.registrationFeePaid,
                                  saccoPoolTotalRemitted: mWallet.saccoPoolTotalRemitted,
                                }
                              );
                            }}
                            className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-white text-[11px] font-semibold flex items-center space-x-1 whitespace-nowrap shrink-0"
                            title="Export Personal Member Statement PDF"
                          >
                            <Download className="w-3 h-3" />
                            <span>Statement PDF</span>
                          </button>
                        )}
                        {(m.id === currentMember.id || isSystemAdminViewer || currentMemberRole === 'Treasurer') && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadIndividualShareStatementPdf({
                                member: m,
                                allMembers: members,
                                contributions,
                                equalProfitDistributions,
                              })
                            }
                            className="px-2 py-1 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold flex items-center space-x-1 whitespace-nowrap shrink-0"
                            title={`Export Official Share Statement PDF for ${m.name}`}
                          >
                            <Download className="w-3 h-3" />
                            <span>Share PDF</span>
                          </button>
                        )}
                        {m.phone && !m.isConfidentialMasked && !m.phone.toLowerCase().includes('confidential') && (
                          <>
                            <a
                              href={`tel:${m.phone.replace(/[^+\d]/g, '')}`}
                              className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-slate-950 text-[11px] font-bold flex items-center space-x-1 transition"
                              title={`Call ${m.name} (${m.phone})`}
                            >
                              <Phone className="w-3 h-3" />
                              <span>Call</span>
                            </a>
                            <a
                              href={`sms:${m.phone.replace(/[^+\d]/g, '')}`}
                              className="px-2 py-1 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500 hover:text-white text-[11px] font-bold flex items-center space-x-1 transition"
                              title={`Send SMS text to ${m.name} (${m.phone})`}
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>Text</span>
                            </a>
                          </>
                        )}
                        {isCommittee && onOpenPassbook && (
                          <button
                            type="button"
                            onClick={() => onOpenPassbook(m)}
                            className="px-2 py-1 rounded bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold flex items-center space-x-1"
                            title="View Member Digital Passbook & QR ID"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Passbook</span>
                          </button>
                        )}
                        {canEditMember && m.id !== 'SYSADMIN' && m.role !== 'System Admin' && (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(m)}
                            className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold flex items-center space-x-1"
                            title="Edit Member Record & Photo"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canModifyRegister && m.id !== 'SYSADMIN' && m.role !== 'System Admin' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(m, m.status === 'Suspended' ? 'Active' : 'Suspended')}
                              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center space-x-1 ${
                                m.status === 'Suspended' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400 hover:bg-amber-500 hover:text-slate-950'
                              }`}
                            >
                              <UserX className="w-3 h-3" />
                              <span>{m.status === 'Suspended' ? 'Unsuspend' : 'Suspend'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(m, m.status === 'Blacklisted' ? 'Active' : 'Blacklisted')}
                              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center space-x-1 ${
                                m.status === 'Blacklisted' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400 hover:bg-rose-500 hover:text-white'
                              }`}
                            >
                              <AlertOctagon className="w-3 h-3" />
                              <span>{m.status === 'Blacklisted' ? 'Restore' : 'Blacklist'}</span>
                            </button>
                            {isSystemAdminViewer && onDeleteMember && m.id !== currentMember.id && (
                              confirmDeleteId === m.id ? (
                                <div className="flex items-center space-x-1 bg-rose-500/15 border border-rose-500/40 rounded px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteMember(m.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="text-[11px] font-bold text-rose-400 hover:text-white hover:bg-rose-600 px-1.5 py-0.5 rounded"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[11px] font-semibold text-slate-400 hover:text-white px-1 py-0.5"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(m.id)}
                                  className="px-2 py-1 rounded bg-rose-500/15 text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-semibold flex items-center space-x-1"
                                  title="Delete Member from Register"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Member Modal — Full Membership & Photo Form */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                  {editingMember
                    ? 'EDIT MEMBER REGISTER RECORD (APPLICATION DETAILS)'
                    : 'REGISTER NEW SACCO MEMBER / COMMITTEE OFFICER'}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingMember ? (
                    <>
                      Member ID: <strong className="text-amber-500 font-mono">{editingMember.id}</strong> • Authorized Committee Rights (Admin, Secretary &amp; Chairperson)
                    </>
                  ) : (
                    'Member ID & digital signature hash are auto-generated upon registration.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white text-lg px-2"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitMember} className="space-y-6 text-xs sm:text-sm">
              {/* System / Register Metadata & Member Photo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Member ID</label>
                  <input
                    type="text"
                    readOnly
                    value={editingMember ? editingMember.id : 'Auto-Assigned (GRCH-...)'}
                    className="w-full px-3 py-1.5 bg-slate-200/70 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-amber-500 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Admission No.</label>
                  <input
                    type="text"
                    value={admissionNo}
                    onChange={(e) => setAdmissionNo(e.target.value)}
                    placeholder="Auto-assigned or e.g. M0001"
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Register Status</label>
                  <select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as Member['status'];
                      setStatus(next);
                      if (next === 'Suspended' && !suspendedAt) {
                        setSuspendedAt(toLocalDateTimeInputValue());
                      } else if (next === 'Blacklisted' && !blacklistedAt) {
                        setBlacklistedAt(toLocalDateInputValue());
                      }
                    }}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Pending">Pending</option>
                    <option value="Blacklisted">Blacklisted</option>
                  </select>
                </div>
              </div>

              {status === 'Suspended' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-500/10 border border-amber-500/35 p-3.5 rounded-xl text-xs">
                  <div>
                    <label className="block font-bold text-amber-700 dark:text-amber-300 mb-1">
                      Suspension Date &amp; Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={suspendedAt}
                      onChange={(e) => setSuspendedAt(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-400/50 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-amber-700 dark:text-amber-300 mb-1">
                      Suspension Until (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={suspendedUntil}
                      onChange={(e) => setSuspendedUntil(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-400/50 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-amber-700 dark:text-amber-300 mb-1">
                      Suspension Reason
                    </label>
                    <input
                      type="text"
                      value={suspensionReason}
                      onChange={(e) => setSuspensionReason(e.target.value)}
                      placeholder="Optional disciplinary reason"
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-400/50 rounded-lg text-xs"
                    />
                  </div>
                </div>
              )}

              {status === 'Blacklisted' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-rose-500/10 border border-rose-500/35 p-3.5 rounded-xl text-xs">
                  <div>
                    <label className="block font-bold text-rose-700 dark:text-rose-300 mb-1">
                      Effective Date of Blacklisting *
                    </label>
                    <input
                      type="date"
                      required
                      value={blacklistedAt}
                      onChange={(e) => setBlacklistedAt(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-rose-400/50 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-rose-700 dark:text-rose-300 mb-1">
                      Blacklisting Reason
                    </label>
                    <input
                      type="text"
                      value={blacklistReason}
                      onChange={(e) => setBlacklistReason(e.target.value)}
                      placeholder="Optional formal reason"
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-rose-400/50 rounded-lg text-xs"
                    />
                  </div>
                </div>
              )}

              {status === 'Pending' && (
                <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-3.5 py-2.5 text-xs text-sky-700 dark:text-sky-300">
                  Pending members cannot log in to the SACCO portal until set to <strong>Active</strong>.
                </div>
              )}

              {/* Member Photo Upload */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                {avatarUrl && avatarUrl.startsWith('data:image/') ? (
                  <img
                    src={avatarUrl}
                    alt={name || 'Member photo preview'}
                    className="w-16 h-16 rounded-xl object-cover border-2 border-amber-500/50 flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-amber-500/15 text-amber-500 font-black text-xl flex items-center justify-center border border-amber-500/30 flex-shrink-0">
                    {(name || 'M').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 space-y-1.5 text-xs">
                  <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center space-x-1.5">
                    <Upload className="w-3.5 h-3.5 text-amber-500" />
                    <span>Member Passport Photo (Members Register &amp; Management Committee)</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handlePhotoUpload}
                      className="text-[11px] text-slate-400 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold"
                    />
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(undefined)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-bold transition"
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>
                  {photoError && <p className="text-rose-400 font-semibold">{photoError}</p>}
                </div>
              </div>

              {/* Section 1: Applicant Details */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  1. Applicant Details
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
                          const composed = composeFullName(val, middleName, surname);
                          setName(composed);
                          if (!editingMember) {
                            const existingOtherEmails = members.map((m) => m.email);
                            setEmail(composed ? buildPrimaryMemberEmail(composed, existingOtherEmails) : '');
                          }
                          if (!signatureTouched) setDigitalSignature(composed);
                        }}
                        placeholder="e.g. Sarah"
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
                          const composed = composeFullName(firstName, val, surname);
                          setName(composed);
                          if (!editingMember) {
                            const existingOtherEmails = members.map((m) => m.email);
                            setEmail(composed ? buildPrimaryMemberEmail(composed, existingOtherEmails) : '');
                          }
                          if (!signatureTouched) setDigitalSignature(composed);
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
                          const composed = composeFullName(firstName, middleName, val);
                          setName(composed);
                          if (!editingMember) {
                            const existingOtherEmails = members.map((m) => m.email);
                            setEmail(composed ? buildPrimaryMemberEmail(composed, existingOtherEmails) : '');
                          }
                          if (!signatureTouched) setDigitalSignature(composed);
                        }}
                        placeholder="e.g. Namukasa"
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
                      placeholder="e.g. CM95012345ABCD"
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
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block font-bold text-slate-700 dark:text-slate-300">
                        Primary SACCO Email
                      </label>
                      {editingMember ? (
                        <button
                          type="button"
                          onClick={() =>
                            setEmail(
                              buildPrimaryMemberEmail(
                                name,
                                members.filter((m) => m.id !== editingMember.id).map((m) => m.email)
                              )
                            )
                          }
                          className="text-[11px] font-semibold text-amber-500 hover:text-amber-400"
                        >
                          Reset to Auto
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Auto-generated
                        </span>
                      )}
                    </div>
                    <input
                      type="email"
                      readOnly={!editingMember}
                      value={
                        !editingMember
                          ? name.trim()
                            ? buildPrimaryMemberEmail(name, members.map((m) => m.email))
                            : ''
                          : email
                      }
                      onChange={(e) => {
                        if (editingMember) setEmail(e.target.value);
                      }}
                      placeholder="firstname.surname@goldenray.com"
                      className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs ${
                        !editingMember
                          ? 'bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                          : 'bg-slate-50 dark:bg-slate-800'
                      }`}
                    />
                    {!editingMember && (
                      <p className="text-[11px] text-slate-400 mt-1">
                        System automatically creates primary email as firstname.surname@goldenray.com.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Residential Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={`e.g. ${resolveSaccoBrand().location}`}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Occupation</label>
                    <input
                      type="text"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      placeholder="e.g. Entrepreneur"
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
                      <option value="Widowed">Widowed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email (Secondary)</label>
                    <input
                      type="email"
                      value={secondaryEmail}
                      onChange={(e) => setSecondaryEmail(e.target.value)}
                      placeholder="Optional alternate email"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Next of Kin Details */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  2. Next of Kin Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">First Name *</label>
                      <input
                        type="text"
                        required
                        value={nokFirstName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNokFirstName(val);
                          setNextOfKinName(composeFullName(val, nokMiddleName, nokSurname));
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
                          setNextOfKinName(composeFullName(nokFirstName, val, nokSurname));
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
                        value={nokSurname}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNokSurname(val);
                          setNextOfKinName(composeFullName(nokFirstName, nokMiddleName, val));
                        }}
                        placeholder="Surname"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Relationship</label>
                    <select
                      value={nextOfKinRelation}
                      onChange={(e) => setNextOfKinRelation(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Spouse">Spouse</option>
                      <option value="Wife">Wife</option>
                      <option value="Husband">Husband</option>
                      <option value="Parent">Parent</option>
                      <option value="Mother">Mother</option>
                      <option value="Father">Father</option>
                      <option value="Child">Child</option>
                      <option value="Sibling">Sibling</option>
                      <option value="Brother">Brother</option>
                      <option value="Sister">Sister</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number *</label>
                    <input
                      type="text"
                      required
                      value={nextOfKinPhone}
                      onChange={(e) => setNextOfKinPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Next of Kin Address</label>
                    <input
                      type="text"
                      value={nextOfKinAddress}
                      onChange={(e) => setNextOfKinAddress(e.target.value)}
                      placeholder="Residential address of Next of Kin"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Membership, Role & Payment Details */}
              <div>
                <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3 rounded">
                  3. Membership, Role &amp; Payment Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">SACCO Role</label>
                    <select
                      value={role}
                      disabled={
                        isSystemAdminViewer
                          ? false
                          : (!editingMember && Boolean(nextFoundingCommitteeRole)) ||
                            Boolean(editingMember)
                      }
                      onChange={(e) => setRole(e.target.value as Member['role'])}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl disabled:opacity-75"
                    >
                      {!editingMember && nextFoundingCommitteeRole && !isSystemAdminViewer ? (
                        COMMITTEE_ROLES.map((cRole, idx) => {
                          const exists = nonAdminMembers.some((m) => m.role === cRole);
                          const isNext = cRole === nextFoundingCommitteeRole;
                          return (
                            <option key={cRole} value={cRole} disabled={!isNext}>
                              {idx + 1}. {cRole} {exists ? '(Registered)' : isNext ? '(Next Required)' : '(Locked)'}
                            </option>
                          );
                        })
                      ) : (
                        <>
                          {isSystemAdminViewer && (
                            <>
                              {COMMITTEE_ROLES.map((cRole, idx) => {
                                const exists = nonAdminMembers.some((m) => m.role === cRole);
                                const isNext = !editingMember && cRole === nextFoundingCommitteeRole;
                                return (
                                  <option key={cRole} value={cRole}>
                                    {idx + 1}. {cRole}
                                    {exists ? ' (Registered)' : isNext ? ' (Suggested Next)' : ''}
                                  </option>
                                );
                              })}
                            </>
                          )}
                          <option value="Member">Member</option>
                          {!isSystemAdminViewer && editingMember && COMMITTEE_ROLES.includes(editingMember.role as MemberRole) && (
                            <option value={editingMember.role}>{editingMember.role}</option>
                          )}
                        </>
                      )}
                    </select>
                    {!editingMember && nextFoundingCommitteeRole && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 font-medium">
                        {isSystemAdminViewer
                          ? `${completedCommitteeCount}/5 committee roles registered. Defaulting to ${nextFoundingCommitteeRole}, or choose any SACCO role above.`
                          : `Step ${completedCommitteeCount + 1} of 5: Management Committee must be registered before general members.`}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Share Tier *</label>
                    <select
                      value={tier}
                      onChange={(e) => setTier(e.target.value as ShareTier)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="DIAMOND">DIAMOND (UGX 50,000/wk)</option>
                      <option value="PLATINUM">PLATINUM (UGX 40,000/wk)</option>
                      <option value="GOLD">GOLD (UGX 30,000/wk)</option>
                      <option value="SILVER">SILVER (UGX 20,000/wk)</option>
                      <option value="BRONZE">BRONZE (UGX 10,000/wk)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Mode of Payment</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <option value="Mobile Money">Mobile Money</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <MemberAutocompleteInput
                      label="Recommender Member"
                      members={nonAdminMembers}
                      valueName={recommenderName}
                      valueId={recommenderId}
                      onSelectMember={(m) => {
                        setRecommenderName(m.name);
                        setRecommenderId(m.id);
                      }}
                      placeholder="Type member name to search..."
                      filterStatus="Active"
                      showIdInput={true}
                    />
                  </div>
                  {!editingMember ? (
                    <div className="sm:col-span-2 bg-amber-500/5 dark:bg-slate-800/60 border border-amber-500/35 dark:border-amber-500/30 rounded-2xl p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2.5">
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-amber-500" />
                            <span>
                              {COMMITTEE_ROLES.includes(role as MemberRole)
                                ? 'Management Committee Payment Confirmation & POP Attachments *'
                                : 'Member Onboarding Remittance & Mandatory Weekly Insurance *'}
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            Confirm receipt of the Membership Fee and First Weekly Share + Mandatory UGX{' '}
                            {MANDATORY_INSURANCE_FEE.toLocaleString()} Weekly Insurance. Funds reflect immediately in the SACCO database upon registration.
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                            registrationPaid &&
                            firstWeeklyPaymentPaid &&
                            (!COMMITTEE_ROLES.includes(role as MemberRole) ||
                              (membershipFeePopAttachment && firstWeeklyPopAttachment))
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                              : 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {[membershipFeePopAttachment, firstWeeklyPopAttachment].filter(Boolean).length}/2 POPs Attached
                        </span>
                      </div>

                      {paymentError && (
                        <div className="bg-rose-500/10 border border-rose-500/35 text-rose-600 dark:text-rose-300 text-xs rounded-xl p-3 flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{paymentError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        {/* Payment 1: Membership / Registration Fee */}
                        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/75 rounded-xl p-3.5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                              <input
                                type="checkbox"
                                checked={registrationPaid}
                                onChange={(e) => {
                                  setRegistrationPaid(e.target.checked);
                                  setPaymentError(null);
                                }}
                                className="w-4 h-4 mt-0.5 accent-amber-500 shrink-0"
                              />
                              <span>
                                1. Confirm Membership Fee Paid
                                <span className="block font-mono text-amber-600 dark:text-amber-400 text-[11px] mt-0.5 tabular-nums">
                                  UGX {REGISTRATION_FEE.toLocaleString()}
                                </span>
                              </span>
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                Ref / Receipt No.
                              </label>
                              <input
                                type="text"
                                value={membershipFeeReference}
                                onChange={(e) => setMembershipFeeReference(e.target.value)}
                                placeholder="e.g. MM-REG-001"
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                Date Paid
                              </label>
                              <input
                                type="date"
                                value={membershipFeePaymentDate}
                                onChange={(e) => setMembershipFeePaymentDate(e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px]"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              Attach Membership Fee POP (Image / PDF) *
                            </label>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setPaymentError(null);
                                try {
                                  const att = await readFileAsAttachment(file, 'Membership Fee POP');
                                  setMembershipFeePopAttachment(att);
                                } catch {
                                  setMembershipFeePopAttachment({
                                    name: file.name,
                                    mimeType: file.type || 'application/pdf',
                                    category: 'Membership Fee POP',
                                  });
                                }
                              }}
                              className="w-full text-[11px] text-slate-500 dark:text-slate-400 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-amber-500/20 file:text-amber-700 dark:file:text-amber-300 file:font-bold"
                            />
                            {membershipFeePopAttachment ? (
                              <div className="flex items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPopPreviewDoc({
                                      title: membershipFeePopAttachment.name,
                                      type: 'Membership Fee POP (UGX 100,000)',
                                      applicant: name || role,
                                      date: membershipFeePaymentDate || toLocalDateInputValue(),
                                      attachment: membershipFeePopAttachment,
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 hover:underline font-semibold truncate"
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{membershipFeePopAttachment.name}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMembershipFeePopAttachment(undefined)}
                                  className="text-rose-500 hover:text-rose-400 text-[11px] font-bold shrink-0"
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                Required: Upload receipt, MoMo SMS screenshot, or bank deposit slip.
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Payment 2: First Weekly Payment for Selected Share Tier */}
                        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/75 rounded-xl p-3.5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                              <input
                                type="checkbox"
                                checked={firstWeeklyPaymentPaid}
                                onChange={(e) => {
                                  setFirstWeeklyPaymentPaid(e.target.checked);
                                  setPaymentError(null);
                                }}
                                className="w-4 h-4 mt-0.5 accent-amber-500 shrink-0"
                              />
                              <span>
                                2. Confirm First Weekly {tier} Share + Mandatory Insurance
                                <span className="block font-mono text-emerald-600 dark:text-emerald-400 text-[11px] mt-0.5 tabular-nums">
                                  UGX {(SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier)).toLocaleString()} Shares + {MANDATORY_INSURANCE_FEE.toLocaleString()} Insurance = UGX{' '}
                                  {((SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier)) + MANDATORY_INSURANCE_FEE).toLocaleString()}
                                </span>
                              </span>
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5">
                            <span>Mandatory Weekly Insurance (Required)</span>
                            <span className="font-mono tabular-nums">+UGX {MANDATORY_INSURANCE_FEE.toLocaleString()}</span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                Ref / Receipt No.
                              </label>
                              <input
                                type="text"
                                value={firstWeeklyPaymentReference}
                                onChange={(e) => setFirstWeeklyPaymentReference(e.target.value)}
                                placeholder="e.g. MM-WK1-001"
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                Date Paid
                              </label>
                              <input
                                type="date"
                                value={firstWeeklyPaymentDate}
                                onChange={(e) => setFirstWeeklyPaymentDate(e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px]"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              Attach First Weekly Payment POP ({tier} Tier + Insurance){COMMITTEE_ROLES.includes(role as MemberRole) ? ' *' : ''}
                            </label>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setPaymentError(null);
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
                              className="w-full text-[11px] text-slate-500 dark:text-slate-400 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-emerald-500/20 file:text-emerald-700 dark:file:text-emerald-300 file:font-bold"
                            />
                            {firstWeeklyPopAttachment ? (
                              <div className="flex items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPopPreviewDoc({
                                      title: firstWeeklyPopAttachment.name,
                                      type: `First Weekly ${tier} Share Payment POP`,
                                      applicant: name || role,
                                      date: firstWeeklyPaymentDate || toLocalDateInputValue(),
                                      attachment: firstWeeklyPopAttachment,
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 hover:underline font-semibold truncate"
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{firstWeeklyPopAttachment.name}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setFirstWeeklyPopAttachment(undefined)}
                                  className="text-rose-500 hover:text-rose-400 text-[11px] font-bold shrink-0"
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                {COMMITTEE_ROLES.includes(role as MemberRole) ? 'Required: ' : 'Optional: '}Upload POP for UGX{' '}
                                {(
                                  (SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier)) +
                                  MANDATORY_INSURANCE_FEE
                                ).toLocaleString()}.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-500/20 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          Total Confirmed Onboarding &amp; First Week Remittance ({tier}):
                        </span>
                        <span className="font-mono font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                          UGX{' '}
                          {(
                            REGISTRATION_FEE +
                            (SHARE_TIERS[tier]?.amount ?? getShareTierAmount(tier)) +
                            MANDATORY_INSURANCE_FEE
                          ).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="flex items-center space-x-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={registrationPaid}
                          onChange={(e) => setRegistrationPaid(e.target.checked)}
                          className="w-4 h-4 accent-amber-500"
                        />
                        <span>Registration Fee (UGX 100,000) Paid</span>
                      </label>
                      {(editingMember?.membershipFeePopAttachment || editingMember?.firstWeeklyPopAttachment) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {editingMember.membershipFeePopAttachment && (
                            <button
                              type="button"
                              onClick={() =>
                                setPopPreviewDoc({
                                  title: editingMember.membershipFeePopAttachment!.name,
                                  type: 'Membership Fee POP',
                                  applicant: editingMember.name,
                                  date: editingMember.membershipFeePaymentDate || editingMember.joinedDate,
                                  attachment: editingMember.membershipFeePopAttachment!,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:underline font-semibold"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Membership Fee POP</span>
                            </button>
                          )}
                          {editingMember.firstWeeklyPopAttachment && (
                            <button
                              type="button"
                              onClick={() =>
                                setPopPreviewDoc({
                                  title: editingMember.firstWeeklyPopAttachment!.name,
                                  type: 'First Weekly Contribution POP',
                                  applicant: editingMember.name,
                                  date: editingMember.firstWeeklyPaymentDate || editingMember.joinedDate,
                                  attachment: editingMember.firstWeeklyPopAttachment!,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:underline font-semibold"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View First Weekly POP</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Purpose for Joining</label>
                    <textarea
                      rows={2}
                      value={purposeForJoining}
                      onChange={(e) => setPurposeForJoining(e.target.value)}
                      placeholder={`Objectives for joining ${resolveSaccoBrand().name}...`}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block font-bold text-slate-700 dark:text-slate-300">
                        Official Member Digital Signature (Auto-synced or Amended)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setDigitalSignature(name);
                          setSignatureTouched(false);
                        }}
                        className="text-[11px] font-semibold text-amber-500 hover:text-amber-400"
                      >
                        Sync to Name
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <input
                        type="text"
                        value={digitalSignature}
                        onChange={(e) => {
                          setDigitalSignature(e.target.value);
                          setSignatureTouched(true);
                        }}
                        placeholder="Member digital signature"
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                      />
                      <div className="px-3 py-2 bg-slate-900 border border-amber-500/30 rounded-xl">
                        <p className="font-serif italic text-sm text-amber-300 leading-tight">
                          {digitalSignature || name || 'Signature Preview'}
                        </p>
                        <p className="text-[10px] font-mono text-emerald-400 mt-0.5">
                          {editingMember?.digitalSignatureHash || 'Auto-generated SIG Hash'}
                        </p>
                      </div>
                    </div>
                  </div>
                  {!editingMember && (
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        First Default Temporary Password * (Admin Issued)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={starterPassword}
                        onChange={(e) => setStarterPassword(e.target.value)}
                        placeholder="e.g. GoldenRay@2026"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-sm text-slate-900 dark:text-white"
                      />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Member will log in using their <strong className="text-amber-600 dark:text-amber-400">Member ID</strong> as username and this default temporary password. On first sign-in, they will be prompted to set their personal permanent password.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md"
                >
                  {editingMember ? 'Save Member Details' : 'Register Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Suspension Date/Time or Blacklist Effective Date Modal */}
      {statusActionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {statusActionModal.targetStatus === 'Suspended'
                    ? 'Suspend Member Account'
                    : 'Blacklist Member Account'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {statusActionModal.member.name} ({statusActionModal.member.id})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatusActionModal(null)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmStatusModal} className="space-y-4 text-xs">
              {statusActionModal.targetStatus === 'Suspended' ? (
                <>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Suspended members are blocked from logging in during the period of suspension. Set the suspension start date &amp; time and optional end date &amp; time below.
                  </p>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Suspension Date &amp; Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={statusActionModal.suspendedAt}
                      onChange={(e) =>
                        setStatusActionModal({ ...statusActionModal, suspendedAt: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Suspension End Date &amp; Time (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={statusActionModal.suspendedUntil}
                      onChange={(e) =>
                        setStatusActionModal({ ...statusActionModal, suspendedUntil: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xs"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Leave blank for an indefinite suspension until manually restored.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Blacklisted members are blocked from logging into the SACCO portal. Specify the official effective date of blacklisting.
                  </p>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Effective Date of Blacklisting *
                    </label>
                    <input
                      type="date"
                      required
                      value={statusActionModal.blacklistedAt}
                      onChange={(e) =>
                        setStatusActionModal({ ...statusActionModal, blacklistedAt: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xs"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={statusActionModal.reason}
                  onChange={(e) =>
                    setStatusActionModal({ ...statusActionModal, reason: e.target.value })
                  }
                  placeholder={
                    statusActionModal.targetStatus === 'Suspended'
                      ? 'e.g. Arrears review / Disciplinary suspension'
                      : 'e.g. Defaulted loan / Constitutional expulsion'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setStatusActionModal(null)}
                  className="px-3.5 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-xl font-bold text-xs shadow-sm ${
                    statusActionModal.targetStatus === 'Suspended'
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }`}
                >
                  {statusActionModal.targetStatus === 'Suspended'
                    ? 'Confirm Suspension'
                    : 'Confirm Blacklisting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member Digital ID Card Generator Modal */}
      {idCardMember && (
        <Cr80IdCardModal
          member={idCardMember}
          isOpen={true}
          onClose={() => setIdCardMember(null)}
        />
      )}

      {/* Member QR Verification Modal */}
      <MemberQrModal
        member={qrMember}
        isOpen={Boolean(qrMember)}
        onClose={() => setQrMember(null)}
      />

      {/* Official Membership Certificate Print Preview Modal */}
      <OfficialPrintPreviewModal
        document={printableCertDoc}
        members={members}
        onClose={() => setPrintableCertDoc(null)}
      />

      {/* Proof of Payment (POP) Preview Modal */}
      <DocumentPreviewModal
        isOpen={Boolean(popPreviewDoc)}
        onClose={() => setPopPreviewDoc(null)}
        documentTitle={popPreviewDoc?.title || ''}
        documentType={popPreviewDoc?.type || 'Proof of Payment'}
        applicantName={popPreviewDoc?.applicant || ''}
        date={popPreviewDoc?.date || ''}
        attachment={popPreviewDoc?.attachment}
      />
    </div>
  );
};
