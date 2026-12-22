import React, { useState } from 'react';
import {
  AttachmentFile,
  AuthStatusBlockDetails,
  AuthUser,
  MANDATORY_INSURANCE_FEE,
  REGISTRATION_FEE,
  SHARE_TIERS,
  SaccoContactInfo,
  getShareTierAmount,
} from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import { readFileAsAttachment } from '../utils/pdfExport';
import {
  ShieldCheck,
  Lock,
  UserCheck,
  KeyRound,
  UserPlus,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  WifiOff,
  HardDrive,
  Fingerprint,
  ExternalLink,
  Search,
  Sun,
  Moon,
  CheckCircle2,
  ArrowLeft,
  Clock,
  Calendar,
  Ban,
} from 'lucide-react';
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import { buildPrimaryMemberEmail } from '../utils/memberEmail';
import { composeFullName } from '../utils/nameParts';
import { saveOfflineAuthCredential } from '../services/offlineSyncService';
import { FloatingAiAssistant } from './FloatingAiAssistant';

interface CachedProfileSummary {
  userId: string;
  userName: string;
  userRole: string;
  savedAt: string;
}

interface AuthScreenProps {
  adminClaimed: boolean;
  passcodeConfigured: boolean;
  hasMembers?: boolean;
  isOnline?: boolean;
  pendingSyncCount?: number;
  cachedProfiles?: CachedProfileSummary[];
  theme?: 'dark' | 'light';
  externalError?: string | null;
  externalStatusDetails?: AuthStatusBlockDetails | null;
  saccoContactInfo?: SaccoContactInfo;
  onToggleTheme?: () => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
  onEnterPublicPortal: (tab: 'membership_app' | 'status_tracker') => void;
  onEnterOfflineProfile?: (userId: string) => void;
  onOfflineLogin?: (
    identifier: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; statusDetails?: AuthStatusBlockDetails | null }>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  adminClaimed,
  passcodeConfigured,
  hasMembers = false,
  isOnline = true,
  pendingSyncCount = 0,
  cachedProfiles = [],
  theme = 'dark',
  externalError = null,
  externalStatusDetails = null,
  saccoContactInfo,
  onToggleTheme,
  onAuthSuccess,
  onEnterPublicPortal,
  onEnterOfflineProfile,
  onOfflineLogin,
}) => {
  const brand = resolveSaccoBrand(saccoContactInfo);
  const [mode, setMode] = useState<'login' | 'activate' | 'setup' | 'forgot'>(
    adminClaimed ? 'login' : 'setup'
  );
  React.useEffect(() => {
    if (adminClaimed && mode === 'setup') {
      setMode('login');
    }
  }, [adminClaimed, mode]);

  // Login state
  const [loginAccountType, setLoginAccountType] = useState<'member' | 'admin'>(
    hasMembers ? 'member' : 'admin'
  );
  const [memberDigits, setMemberDigits] = useState('');
  React.useEffect(() => {
    setLoginAccountType((prev) => {
      if (!hasMembers && !memberDigits.trim()) return 'admin';
      return prev;
    });
  }, [hasMembers, memberDigits]);
  const [adminIdentifier, setAdminIdentifier] = useState('SYSADMIN');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Format and normalize Member ID from digits
  const getFullMemberId = (rawDigits: string): string => {
    const cleaned = rawDigits.trim().replace(/^GRCH-?/i, '');
    if (!cleaned) return '';
    if (/^\d+$/.test(cleaned)) {
      return `GRCH-${cleaned.padStart(Math.max(3, cleaned.length), '0')}`;
    }
    return `GRCH-${cleaned.toUpperCase()}`;
  };

  const getEffectiveIdentifier = (): string => {
    if (loginAccountType === 'admin') {
      return adminIdentifier.trim();
    }
    return getFullMemberId(memberDigits);
  };

  const handleMemberDigitsChange = (val: string) => {
    const trimmed = val.trim();
    // Auto-switch to admin mode if user types SYSADMIN or email
    if (trimmed.toUpperCase() === 'SYSADMIN' || trimmed.toLowerCase() === 'admin' || trimmed.includes('@')) {
      setLoginAccountType('admin');
      setAdminIdentifier(trimmed.toUpperCase() === 'SYSADMIN' ? 'SYSADMIN' : trimmed);
      return;
    }
    // Clean out prefix if user typed or pasted GRCH-
    const clean = val.replace(/^GRCH-?/i, '').replace(/[^0-9a-zA-Z]/g, '');
    setMemberDigits(clean);
  };

  // Activate state
  const [actMemberId, setActMemberId] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [actNewPassword, setActNewPassword] = useState('');

  // First-run setup state (System Admin first, optional Founding Chairperson)
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [createFoundingChair, setCreateFoundingChair] = useState(false);
  const [chairName, setChairName] = useState('');
  const [chairFirstName, setChairFirstName] = useState('');
  const [chairMiddleName, setChairMiddleName] = useState('');
  const [chairSurname, setChairSurname] = useState('');
  const [chairEmail, setChairEmail] = useState('');
  const [chairPhone, setChairPhone] = useState('');
  const [chairTier, setChairTier] = useState<'DIAMOND' | 'PLATINUM' | 'GOLD' | 'SILVER' | 'BRONZE'>('GOLD');
  const [chairPassword, setChairPassword] = useState('');
  const [chairConfirm, setChairConfirm] = useState('');
  const [chairMembershipFeeConfirmed, setChairMembershipFeeConfirmed] = useState(false);
  const [chairMembershipFeePop, setChairMembershipFeePop] = useState<AttachmentFile | undefined>(undefined);
  const [chairFirstWeeklyConfirmed, setChairFirstWeeklyConfirmed] = useState(false);
  const [chairFirstWeeklyPop, setChairFirstWeeklyPop] = useState<AttachmentFile | undefined>(undefined);
  const [testMembersPassword, setTestMembersPassword] = useState('');

  // Forgot password state
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const [iframeBlockedBio, setIframeBlockedBio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusDetails, setStatusDetails] = useState<AuthStatusBlockDetails | null>(null);

  const displayedError = error || externalError || null;
  const displayedStatusDetails = error ? statusDetails : statusDetails || externalStatusDetails || null;

  const handleBiometricLogin = async () => {
    setError(null);
    setStatusDetails(null);
    setIframeBlockedBio(false);
    if (!browserSupportsWebAuthn()) {
      setError('This browser does not support Biometric Passkeys (WebAuthn).');
      return;
    }

    setBioLoading(true);
    try {
      const effId = getEffectiveIdentifier();
      const optRes = await fetch('/api/auth/biometric/login/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: effId || undefined,
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setError(optData.error || 'Could not start biometric sign-in.');
        setStatusDetails(optData.statusDetails || null);
        return;
      }

      const authResponse = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/biometric/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: authResponse,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error || 'Biometric sign-in failed.');
        setStatusDetails(verifyData.statusDetails || null);
        return;
      }

      onAuthSuccess(verifyData.token, verifyData.user);
    } catch (err) {
      const errObj = err as { name?: string; message?: string };
      const msg = errObj?.message || '';
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (
        inIframe &&
        (errObj?.name === 'NotAllowedError' || errObj?.name === 'SecurityError' || /publickey-credentials|not allowed|feature policy/i.test(msg))
      ) {
        setIframeBlockedBio(true);
        setError('Biometric prompts are blocked inside embedded preview frames. Open in a dedicated browser tab to sign in with Touch ID / Face ID / Fingerprint.');
      } else if (errObj?.name === 'NotAllowedError') {
        setError('Biometric verification was cancelled or no passkey was selected.');
      } else {
        setError(msg || 'Network or device error during biometric sign-in.');
      }
    } finally {
      setBioLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusDetails(null);
    setIframeBlockedBio(false);

    const effId = getEffectiveIdentifier();
    if (!effId) {
      setError(
        loginAccountType === 'member'
          ? 'Please enter your Member ID digits (e.g. 001).'
          : 'Please enter your System Administrator username or email.'
      );
      return;
    }

    setLoading(true);
    const attemptOfflineFallback = async (fallbackNotice?: string) => {
      if (!onOfflineLogin) {
        setError(fallbackNotice || 'Network error while signing in. Please try again.');
        return;
      }
      const offlineRes = await onOfflineLogin(effId, password);
      if (!offlineRes.ok) {
        setError(offlineRes.error || fallbackNotice || 'Offline login failed.');
        setStatusDetails(offlineRes.statusDetails || null);
      }
    };

    if (!isOnline || !navigator.onLine) {
      try {
        await attemptOfflineFallback('Offline sign-in is unavailable on this browser until you sign in online once.');
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: effId, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Sign in failed.');
        setStatusDetails(data.statusDetails || null);
        return;
      }
      await saveOfflineAuthCredential(
        {
          userId: data.user.id,
          userName: data.user.name,
          userRole: data.user.role,
          email: data.user.email,
        },
        password
      );
      onAuthSuccess(data.token, data.user);
    } catch {
      await attemptOfflineFallback('Network unreachable and no matching offline profile was cached on this device.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusDetails(null);
    setForgotSuccess(null);

    const identifier = forgotIdentifier.trim();
    if (!identifier) {
      setError('Please enter your Member ID (e.g. GRCH-001 or 001), Admission Number, or Email.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          note: forgotNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not submit your password reset request.');
        setStatusDetails(data.statusDetails || null);
        return;
      }
      setForgotSuccess(
        data.message ||
          'Your password reset request has been sent to the System Administrator inbox. Once a temporary password is issued, sign in with it and you will be prompted to set a new password immediately.'
      );
      setForgotNote('');
    } catch {
      setError('Network error while sending reset request. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusDetails(null);
    if (actNewPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: actMemberId,
          activationCode,
          newPassword: actNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Activation failed.');
        setStatusDetails(data.statusDetails || null);
        return;
      }
      await saveOfflineAuthCredential(
        {
          userId: data.user.id,
          userName: data.user.name,
          userRole: data.user.role,
          email: data.user.email,
        },
        actNewPassword
      );
      onAuthSuccess(data.token, data.user);
    } catch {
      setError('Network error while activating account.');
    } finally {
      setLoading(false);
    }
  };

  const handleFirstRunSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 6) {
      setError('System Admin password must be at least 6 characters.');
      return;
    }
    if (adminPassword !== adminConfirm) {
      setError('System Admin passwords do not match.');
      return;
    }
    if (!hasMembers && createFoundingChair) {
      if (!chairName.trim()) {
        setError('Founding Chairperson full name is required.');
        return;
      }
      if (chairPassword.length < 6) {
        setError('Founding Chairperson password must be at least 6 characters.');
        return;
      }
      if (chairPassword !== chairConfirm) {
        setError('Founding Chairperson passwords do not match.');
        return;
      }
      if (adminPassword === chairPassword) {
        setError('System Admin password and Founding Chairperson password must be different.');
        return;
      }
      if (!chairMembershipFeeConfirmed || !chairMembershipFeePop) {
        setError(`Confirm the Membership Fee (UGX ${REGISTRATION_FEE.toLocaleString()}) payment and attach its POP for the Founding Chairperson.`);
        return;
      }
      const chairTierAmt = SHARE_TIERS[chairTier]?.amount ?? getShareTierAmount(chairTier);
      if (!chairFirstWeeklyConfirmed || !chairFirstWeeklyPop) {
        setError(`Confirm the First Weekly ${chairTier} Share payment (UGX ${chairTierAmt.toLocaleString()}) and attach its POP for the Founding Chairperson.`);
        return;
      }
    }
    if (testMembersPassword.trim() && testMembersPassword.trim().length < 6) {
      setError('Starter password for seeded test members must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const chairTierAmt = SHARE_TIERS[chairTier]?.amount ?? getShareTierAmount(chairTier);
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminPassword,
          testMembersPassword: testMembersPassword.trim() || undefined,
          createFoundingChair: !hasMembers && createFoundingChair,
          ...(!hasMembers && createFoundingChair
            ? {
                chairName: composeFullName(chairFirstName, chairMiddleName, chairSurname) || chairName.trim(),
                chairFirstName: chairFirstName.trim() || undefined,
                chairMiddleName: chairMiddleName.trim() || undefined,
                chairSurname: chairSurname.trim() || undefined,
                chairEmail: chairEmail.trim(),
                chairPhone: chairPhone.trim(),
                chairTier,
                chairPassword,
                chairMembershipFeeConfirmed,
                chairMembershipFeePop,
                chairFirstWeeklyConfirmed,
                chairFirstWeeklyAmount: chairTierAmt,
                chairFirstWeeklyInsuranceIncluded: true,
                chairFirstWeeklyInsuranceAmount: MANDATORY_INSURANCE_FEE,
                chairFirstWeeklyPop,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Initial setup failed.');
        return;
      }
      await saveOfflineAuthCredential(
        {
          userId: data.user.id,
          userName: data.user.name,
          userRole: data.user.role,
          email: data.user.email,
        },
        adminPassword
      );
      if (!hasMembers && createFoundingChair && chairPassword) {
        const composedChairName =
          composeFullName(chairFirstName, chairMiddleName, chairSurname) || chairName.trim();
        await saveOfflineAuthCredential(
          {
            userId: 'GRCH-001',
            userName: composedChairName,
            userRole: 'Chairperson',
            email: chairEmail.trim() || 'chairperson@goldenray.com',
            admissionNo: 'M0001',
          },
          chairPassword
        );
      }
      onAuthSuccess(data.token, data.user);
    } catch {
      setError('Network error during initial setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-[#070d19] text-slate-900 dark:text-slate-100 flex flex-col justify-center px-4 sm:px-8 lg:px-14 py-8 relative overflow-x-hidden transition-colors">
      {onToggleTheme && (
        <div className="w-full max-w-[1360px] mx-auto flex justify-end mb-4 relative z-20">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0d1526] border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-amber-300 hover:border-amber-500 transition shadow-sm"
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      )}

      <div className="w-full max-w-[1220px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start relative z-10">
        {/* Left Brand Identity & Non-Member Access Column */}
        <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
          <div className="bg-white dark:bg-[#0d1526] border border-slate-200 dark:border-slate-700/60 rounded-2xl p-6 shadow-sm dark:shadow-[0_12px_30px_-14px_rgba(15,23,42,0.78),inset_0_1px_0_rgba(148,163,184,0.08)] space-y-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-500 via-amber-400 to-amber-200 flex items-center justify-center shadow-md shadow-amber-500/20 text-slate-950 font-black text-xl tracking-tighter shrink-0">
                {brand.monogram}
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {brand.shortName}
                </h1>
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  {brand.motto}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Official member savings, governance hub, and digital ledger portal for {brand.displayTitle}.
            </p>
          </div>

          <div className="bg-white dark:bg-[#0d1526] border border-slate-200 dark:border-slate-700/60 rounded-2xl p-6 space-y-4 shadow-sm dark:shadow-[0_12px_30px_-14px_rgba(15,23,42,0.78),inset_0_1px_0_rgba(148,163,184,0.08)]">
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                PROSPECTIVE MEMBER ACCESS
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Not yet registered? Apply for SACCO Membership or track your submitted membership application status without viewing member records.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onEnterPublicPortal('membership_app')}
                className="w-full flex items-center justify-between bg-slate-50 dark:bg-[#141e33] hover:bg-amber-500/10 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold py-3 px-4 rounded-xl border border-slate-200 dark:border-slate-700/75 hover:border-amber-500/40 transition"
              >
                <span className="flex items-center space-x-2.5">
                  <UserPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Apply for Membership</span>
                </span>
                <span className="text-xs text-slate-400">→</span>
              </button>
            </div>

            <div className="pt-2 flex flex-col items-center gap-1 border-t border-slate-100 dark:border-slate-800/80 text-center">
              <button
                type="button"
                onClick={() => onEnterPublicPortal('status_tracker')}
                className="inline-flex items-center space-x-1.5 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Track Membership Application Status</span>
              </button>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Track submitted membership applications using your APP ID, email, or phone.
              </p>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth Column */}
        <div className="lg:col-span-7 w-full space-y-5 order-1 lg:order-2">
        {/* Offline Banner & Cached Offline Workspace Resume */}
        {(!isOnline || (cachedProfiles.length > 0 && pendingSyncCount > 0)) && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex items-start space-x-2.5 text-xs">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-amber-800 dark:text-amber-300">
                  {!isOnline
                    ? 'You Are Currently Offline — Local Cache & Auto-Sync Active'
                    : `${pendingSyncCount} Offline Change(s) Ready to Sync`}
                </p>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {!isOnline
                    ? 'Sign in below using your Member ID & Password (for accounts synced on this device) or open a cached profile right below. All actions save safely and sync automatically when online.'
                    : 'Sign in with your account below to push queued offline updates to the SACCO server.'}
                </p>
              </div>
            </div>

            {!isOnline && cachedProfiles.length > 0 && onEnterOfflineProfile && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Open Cached Offline Portal</span>
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {cachedProfiles.map((profile) => (
                    <button
                      key={profile.userId}
                      type="button"
                      onClick={() => onEnterOfflineProfile(profile.userId)}
                      className="w-full text-left bg-slate-900 hover:bg-slate-800 border border-slate-700/75 hover:border-amber-500/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between transition"
                    >
                      <div>
                        <p className="text-xs font-bold text-white">
                          {profile.userName}{' '}
                          <span className="font-mono text-amber-400">({profile.userId})</span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {profile.userRole} • Synced {new Date(profile.savedAt).toLocaleString()}
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-400">Open Offline →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Auth Card */}
        <div className="bg-white dark:bg-[#0d1526] border border-slate-200 dark:border-slate-700/60 rounded-2xl shadow-xl shadow-slate-900/5 dark:shadow-[0_18px_42px_-16px_rgba(15,23,42,0.82),inset_0_1px_0_rgba(148,163,184,0.09)] p-6 sm:p-7 space-y-5">
          {/* Brand Header: Logo & Tagline */}
          <div className="flex flex-col items-center text-center space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-400 to-amber-200 flex items-center justify-center shadow-lg shadow-amber-500/25 text-slate-950 font-black text-2xl tracking-tighter ring-1 ring-amber-400/50">
              {brand.monogram}
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                {brand.shortName}
              </h2>
              <p className="text-xs font-bold text-amber-600 dark:text-amber-400 font-serif italic mt-0.5">
                {brand.motto}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Member &amp; Governance Portal
              </p>
            </div>
          </div>

          {!adminClaimed && (
            <div className="flex rounded-xl bg-slate-100 dark:bg-[#070d19] p-1 border border-slate-200 dark:border-slate-800 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className={`flex-1 py-2 px-3 rounded-lg transition ${
                  mode === 'login'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('setup');
                }}
                className={`flex-1 py-2 px-3 rounded-lg transition ${
                  mode === 'setup'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                First-Run Setup
              </button>
            </div>
          )}

          {displayedError && (
            <div
              className={`text-xs rounded-xl p-3.5 space-y-2 border ${
                displayedStatusDetails?.status === 'Suspended'
                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
                  : displayedStatusDetails?.status === 'Pending'
                    ? 'bg-sky-50 dark:bg-sky-500/10 border-sky-300 dark:border-sky-500/40 text-sky-900 dark:text-sky-200'
                    : 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              {displayedStatusDetails ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                      {displayedStatusDetails.status === 'Suspended' ? (
                        <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : displayedStatusDetails.status === 'Blacklisted' ? (
                        <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      )}
                      <span>
                        {displayedStatusDetails.status === 'Suspended'
                          ? 'Account Suspended — Login Restricted'
                          : displayedStatusDetails.status === 'Blacklisted'
                            ? 'Account Blacklisted — Access Blocked'
                            : 'Account Pending — Activation Required'}
                      </span>
                    </span>
                    <span className="font-mono font-bold text-[11px] opacity-80">
                      {displayedStatusDetails.memberId}
                    </span>
                  </div>

                  {displayedStatusDetails.status === 'Suspended' && (
                    <div className="bg-white/60 dark:bg-slate-950/50 rounded-lg px-3 py-2 space-y-1 font-mono text-[11px] border border-amber-300/40 dark:border-amber-500/20">
                      <p>
                        <strong>Suspended Date &amp; Time:</strong>{' '}
                        {displayedStatusDetails.suspendedAt}
                      </p>
                      <p>
                        <strong>Suspension Until:</strong>{' '}
                        {displayedStatusDetails.suspendedUntil || 'Indefinite (until lifted by System Admin)'}
                      </p>
                      {displayedStatusDetails.reason && (
                        <p className="font-sans">
                          <strong>Reason:</strong> {displayedStatusDetails.reason}
                        </p>
                      )}
                    </div>
                  )}

                  {displayedStatusDetails.status === 'Blacklisted' && (
                    <div className="bg-white/60 dark:bg-slate-950/50 rounded-lg px-3 py-2 space-y-1 font-mono text-[11px] border border-rose-300/40 dark:border-rose-500/20">
                      <p className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          <strong>Effective Date of Blacklisting:</strong>{' '}
                          {displayedStatusDetails.blacklistedAt}
                        </span>
                      </p>
                      {displayedStatusDetails.reason && (
                        <p className="font-sans">
                          <strong>Reason:</strong> {displayedStatusDetails.reason}
                        </p>
                      )}
                    </div>
                  )}

                  <p className="leading-relaxed">{displayedError}</p>
                </div>
              ) : (
                <div className="flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>{displayedError}</span>
                </div>
              )}
              {iframeBlockedBio && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-[11px] transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Browser Tab for Biometric Sign-In</span>
                </a>
              )}
            </div>
          )}

          {/* Mode 1: First-Run Setup */}
          {mode === 'setup' && !adminClaimed && (
            <form onSubmit={handleFirstRunSetup} className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <p className="font-bold text-amber-700 dark:text-amber-400 flex items-center">
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  Claim System Administrator Access
                </p>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  Set your <strong className="text-slate-900 dark:text-white">System Admin</strong> password (<span className="font-mono text-amber-700 dark:text-amber-300">SYSADMIN</span> / <span className="font-mono text-amber-700 dark:text-amber-300">admin@goldenray.com</span>) and register the Founding <strong className="text-amber-700 dark:text-amber-300">Chairperson</strong>, who will then register the <strong className="text-slate-900 dark:text-white">Secretary</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    System Admin Password (SYSADMIN) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Min 6 characters"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Confirm System Admin Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Re-enter admin password"
                    value={adminConfirm}
                    onChange={(e) => setAdminConfirm(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {hasMembers ? (
                <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    <strong className="text-emerald-700 dark:text-emerald-400">Registered SACCO Members Found:</strong> Active member records are loaded in the ledger. You may optionally set an initial login password for those accounts below.
                  </p>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Optional: Set a Starter Login Password for Existing Members (or activate individually via Secretary codes)
                    </label>
                    <input
                      type="password"
                      minLength={6}
                      placeholder="Optional starter password for registered members (min 6 chars)"
                      value={testMembersPassword}
                      onChange={(e) => setTestMembersPassword(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              ) : (
              <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
                <label className="flex items-start space-x-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createFoundingChair}
                    onChange={(e) => setCreateFoundingChair(e.target.checked)}
                    className="mt-0.5 rounded text-amber-500"
                  />
                  <span className="text-slate-700 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-white block">Also create Founding Chairperson account (optional)</strong>
                    You can also register the Chairperson and members anytime later from the Members Register.
                  </span>
                </label>

                {createFoundingChair && (
                  <div className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            First Name *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="First name"
                            value={chairFirstName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setChairFirstName(val);
                              const composed = composeFullName(val, chairMiddleName, chairSurname);
                              setChairName(composed);
                              setChairEmail(composed ? buildPrimaryMemberEmail(composed) : '');
                            }}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Middle Name
                          </label>
                          <input
                            type="text"
                            placeholder="Optional"
                            value={chairMiddleName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setChairMiddleName(val);
                              const composed = composeFullName(chairFirstName, val, chairSurname);
                              setChairName(composed);
                              setChairEmail(composed ? buildPrimaryMemberEmail(composed) : '');
                            }}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Surname *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Surname"
                            value={chairSurname}
                            onChange={(e) => {
                              const val = e.target.value;
                              setChairSurname(val);
                              const composed = composeFullName(chairFirstName, chairMiddleName, val);
                              setChairName(composed);
                              setChairEmail(composed ? buildPrimaryMemberEmail(composed) : '');
                            }}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Primary SACCO Email (Auto-Created)
                        </label>
                        <input
                          type="email"
                          readOnly
                          placeholder="firstname.surname@goldenray.com"
                          value={chairName.trim() ? buildPrimaryMemberEmail(chairName) : chairEmail}
                          className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-amber-700 dark:text-amber-300 font-mono focus:outline-none cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Phone Number
                        </label>
                        <input
                          type="text"
                          placeholder="+256 7XX XXXXXX"
                          value={chairPhone}
                          onChange={(e) => setChairPhone(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Share Tier
                        </label>
                        <select
                          value={chairTier}
                          onChange={(e) => setChairTier(e.target.value as typeof chairTier)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="DIAMOND">DIAMOND (50k/wk)</option>
                          <option value="PLATINUM">PLATINUM (40k/wk)</option>
                          <option value="GOLD">GOLD (30k/wk)</option>
                          <option value="SILVER">SILVER (20k/wk)</option>
                          <option value="BRONZE">BRONZE (10k/wk)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Chairperson Password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="Different from Admin password"
                          value={chairPassword}
                          onChange={(e) => setChairPassword(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Confirm Chairperson Password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="Re-enter password"
                          value={chairConfirm}
                          onChange={(e) => setChairConfirm(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      {/* Founding Chairperson Payment Confirmation & POPs */}
                      <div className="sm:col-span-2 bg-amber-500/5 dark:bg-slate-900/80 border border-amber-500/30 rounded-xl p-3 space-y-3 text-xs">
                        <p className="font-bold text-amber-700 dark:text-amber-300">
                          Confirm Onboarding Payments &amp; Attach POPs *
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/75 rounded-lg p-2.5">
                            <label className="flex items-start gap-2 cursor-pointer font-semibold text-slate-800 dark:text-slate-100">
                              <input
                                type="checkbox"
                                checked={chairMembershipFeeConfirmed}
                                onChange={(e) => setChairMembershipFeeConfirmed(e.target.checked)}
                                className="mt-0.5 accent-amber-500"
                              />
                              <span>
                                Membership Fee Paid (UGX {REGISTRATION_FEE.toLocaleString()})
                              </span>
                            </label>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                try {
                                  const att = await readFileAsAttachment(file, 'Membership Fee POP');
                                  setChairMembershipFeePop(att);
                                } catch {
                                  setChairMembershipFeePop({
                                    name: file.name,
                                    mimeType: file.type || 'application/pdf',
                                    category: 'Membership Fee POP',
                                  });
                                }
                              }}
                              className="w-full text-[11px] text-slate-500 dark:text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-amber-500/20 file:text-amber-700 dark:file:text-amber-300 file:font-bold"
                            />
                            {chairMembershipFeePop && (
                              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                                POP: {chairMembershipFeePop.name}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/75 rounded-lg p-2.5">
                            <label className="flex items-start gap-2 cursor-pointer font-semibold text-slate-800 dark:text-slate-100">
                              <input
                                type="checkbox"
                                checked={chairFirstWeeklyConfirmed}
                                onChange={(e) => setChairFirstWeeklyConfirmed(e.target.checked)}
                                className="mt-0.5 accent-amber-500"
                              />
                              <span>
                                1st Weekly {chairTier} Share (UGX {(SHARE_TIERS[chairTier]?.amount ?? getShareTierAmount(chairTier)).toLocaleString()}) + Mandatory Insurance (UGX {MANDATORY_INSURANCE_FEE.toLocaleString()})
                              </span>
                            </label>
                            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded px-2 py-1 tabular-nums">
                              Total Required: UGX {((SHARE_TIERS[chairTier]?.amount ?? getShareTierAmount(chairTier)) + MANDATORY_INSURANCE_FEE).toLocaleString()} (Fixed Weekly Insurance Included)
                            </p>
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                try {
                                  const att = await readFileAsAttachment(file, 'First Weekly Contribution POP');
                                  setChairFirstWeeklyPop(att);
                                } catch {
                                  setChairFirstWeeklyPop({
                                    name: file.name,
                                    mimeType: file.type || 'application/pdf',
                                    category: 'First Weekly Contribution POP',
                                  });
                                }
                              }}
                              className="w-full text-[11px] text-slate-500 dark:text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-emerald-500/20 file:text-emerald-700 dark:file:text-emerald-300 file:font-bold"
                            />
                            {chairFirstWeeklyPop && (
                              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                                POP: {chairFirstWeeklyPop.name}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold py-2.5 rounded-xl text-sm shadow-lg flex items-center justify-center space-x-2 transition"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Activate Credentials &amp; Enter Portal</span>
              </button>
            </form>
          )}

          {/* Mode 2: Member / Committee Sign In */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              {/* Account Type Selector Tab */}
              <div className="flex rounded-xl bg-slate-100 dark:bg-[#070d19] p-1 border border-slate-200 dark:border-slate-800 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setLoginAccountType('member');
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center space-x-2 transition ${
                    loginAccountType === 'member'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>SACCO Member Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginAccountType('admin');
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center space-x-2 transition ${
                    loginAccountType === 'admin'
                      ? 'bg-slate-900 text-amber-400 dark:bg-amber-400 dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>System Administrator</span>
                </button>
              </div>

              {/* Identifier Input */}
              {loginAccountType === 'member' ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="member-id-digits" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      Member ID (Last Digits Only) *
                    </label>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Prefix <span className="font-mono font-bold text-amber-600 dark:text-amber-400">GRCH-</span> is shown automatically
                    </span>
                  </div>

                  <div className="relative flex rounded-xl border border-slate-300 dark:border-slate-700/90 bg-slate-50 dark:bg-[#070d19] focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20 overflow-hidden transition shadow-sm">
                    {/* Fixed GRCH- Prefix Box */}
                    <div className="bg-slate-200/80 dark:bg-slate-800/90 px-3.5 py-3 border-r border-slate-300 dark:border-slate-700/90 flex items-center space-x-2 text-slate-900 dark:text-amber-400 font-mono font-black text-sm tracking-wider select-none shrink-0">
                      <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>GRCH-</span>
                    </div>

                    {/* Digits Input */}
                    <input
                      id="member-id-digits"
                      type="text"
                      inputMode="numeric"
                      autoComplete="username"
                      required
                      placeholder="001"
                      value={memberDigits}
                      onChange={(e) => handleMemberDigitsChange(e.target.value)}
                      className="w-full px-3.5 py-3 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none font-mono font-bold tracking-widest"
                    />

                    {/* Live Preview Badge */}
                    {memberDigits.trim() && (
                      <div className="flex items-center pr-3 shrink-0">
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                          {getFullMemberId(memberDigits)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 px-0.5">
                    <span>
                      Signing in as: <strong className="font-mono text-slate-800 dark:text-slate-200">{getFullMemberId(memberDigits) || 'GRCH-___'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginAccountType('admin');
                        setAdminIdentifier('SYSADMIN');
                        setError(null);
                      }}
                      className="text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                    >
                      Login as System Admin →
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="admin-id-input" className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                      System Administrator ID / Email *
                    </label>
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      Admin Console
                    </span>
                  </div>

                  <div className="relative">
                    <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3.5 top-3.5" />
                    <input
                      id="admin-id-input"
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="SYSADMIN or admin@goldenray.com"
                      value={adminIdentifier}
                      onChange={(e) => setAdminIdentifier(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-[#070d19] border border-slate-300 dark:border-slate-700/90 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500 font-mono font-bold tracking-wide"
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 px-0.5">
                    <span>System Administrator master governance access</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginAccountType('member');
                        setError(null);
                      }}
                      className="text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                    >
                      ← Switch to Member login (GRCH-)
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    Password *
                  </label>
                  {loginAccountType === 'member' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setForgotSuccess(null);
                        const prefill = getFullMemberId(memberDigits);
                        setForgotIdentifier(prefill || '');
                        setMode('forgot');
                      }}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-3 bg-slate-50 dark:bg-[#070d19] border border-slate-300 dark:border-slate-700/90 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-3.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <button
                  type="submit"
                  disabled={loading || bioLoading}
                  className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold py-3 rounded-xl text-sm shadow-lg flex items-center justify-center space-x-2 transition"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : loginAccountType === 'admin' ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {!isOnline
                      ? loginAccountType === 'admin'
                        ? 'Sign In Offline as System Admin'
                        : `Sign In Offline as Member (${getFullMemberId(memberDigits) || 'GRCH-...'})`
                      : loginAccountType === 'admin'
                        ? 'Sign In as System Administrator'
                        : `Sign In as Member (${getFullMemberId(memberDigits) || 'GRCH-...'})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleBiometricLogin}
                  disabled={loading || bioLoading || !isOnline}
                  className="w-full bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 disabled:opacity-50 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 font-bold py-3 rounded-xl text-sm flex items-center justify-center space-x-2 transition"
                >
                  {bioLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                  <span>{isOnline ? 'Sign In with Biometrics (Fingerprint / Face ID)' : 'Biometrics Require Online Connection'}</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed pt-1">
                {!isOnline
                  ? 'Offline Login Enabled: Enter your Member ID & Password (for any account synced on this device) or tap Open Cached Offline Portal above.'
                  : 'Members can enroll Fingerprint / Face ID under Credentials after their first password sign-in. Offline login is enabled automatically once signed in on a device.'}
              </p>
            </form>
          )}

          {/* Mode 3: Forgot Password Request (Notifies System Admin Inbox) */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <p className="font-bold text-amber-700 dark:text-amber-400 flex items-center">
                  <KeyRound className="w-4 h-4 mr-1.5" />
                  Request a Temporary Password
                </p>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  Submitting this form sends an alert directly to the <strong className="text-slate-900 dark:text-white">System Administrator</strong> inbox. Once your temporary password is issued, sign in with it and you will be prompted to create a new personal password right away.
                </p>
              </div>

              {forgotSuccess && (
                <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-400/50 text-emerald-800 dark:text-emerald-300 text-xs rounded-xl p-3.5 flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{forgotSuccess}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="forgot-identifier-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Member ID, Admission Number, or Email *
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3.5 top-3.5" />
                  <input
                    id="forgot-identifier-input"
                    type="text"
                    required
                    placeholder="e.g. GRCH-001, 001, or your SACCO email"
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-[#070d19] border border-slate-300 dark:border-slate-700/90 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="forgot-note-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Optional Contact Phone or Note for Admin
                </label>
                <textarea
                  id="forgot-note-input"
                  rows={2}
                  maxLength={250}
                  placeholder="Optional: How the Admin should send your temporary password (e.g. WhatsApp / Phone number)"
                  value={forgotNote}
                  onChange={(e) => setForgotNote(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#070d19] border border-slate-300 dark:border-slate-700/90 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={loading || !isOnline}
                  className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold py-3 rounded-xl text-sm shadow-lg flex items-center justify-center space-x-2 transition"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  <span>Notify Admin &amp; Request Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setForgotSuccess(null);
                    setMode('login');
                  }}
                  className="w-full bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            </form>
          )}
        </div>
        </div>
      </div>

      {/* Floating AI Assistant & Contact Management (Login Page) */}
      <FloatingAiAssistant
        context="login"
        saccoContactInfo={saccoContactInfo}
        isOnline={isOnline}
      />
    </div>
  );
};
