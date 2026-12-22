import React, { useCallback, useEffect, useState } from 'react';
import { AuthUser, BiometricCredentialSummary, MemberCredentialSummary } from '../types';
import {
  X,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Lock,
  Copy,
  Check,
  Fingerprint,
  Trash2,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startRegistration,
} from '@simplewebauthn/browser';
import { saveOfflineAuthCredential } from '../services/offlineSyncService';

interface CredentialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser;
  authToken: string;
  onPasswordUpdated?: (updatedUser: AuthUser) => void;
}

export const CredentialsModal: React.FC<CredentialsModalProps> = ({
  isOpen,
  onClose,
  user,
  authToken,
  onPasswordUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'my_password' | 'biometrics' | 'manage_members'>('my_password');

  // Self password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selfMessage, setSelfMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingSelf, setSavingSelf] = useState(false);

  // Committee member credentials management state
  const [memberCreds, setMemberCreds] = useState<MemberCredentialSummary[]>([]);
  const [loadingCreds, setLoadingCreds] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [committeeMessage, setCommitteeMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    copyText?: string;
    memberId?: string;
  } | null>(null);
  const [credFilter, setCredFilter] = useState<'ALL' | 'RESET_REQUESTED' | 'PENDING' | 'ACTIVE'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [generatingTempForId, setGeneratingTempForId] = useState<string | null>(null);

  // Biometric Passkey Enrollment State
  const [biometricsList, setBiometricsList] = useState<BiometricCredentialSummary[]>([]);
  const [loadingBiometrics, setLoadingBiometrics] = useState(false);
  const [enrollingBiometric, setEnrollingBiometric] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [platformBioAvailable, setPlatformBioAvailable] = useState(false);
  const [deviceLabel, setDeviceLabel] = useState(() => {
    if (typeof navigator === 'undefined') return 'My Device';
    const ua = navigator.userAgent;
    if (/iPhone|iPad/i.test(ua)) return 'Apple Face ID / Touch ID';
    if (/Android/i.test(ua)) return 'Android Fingerprint / Passkey';
    if (/Mac/i.test(ua)) return 'Mac Touch ID Passkey';
    if (/Windows/i.test(ua)) return 'Windows Hello Biometric';
    return 'Browser Biometric Passkey';
  });
  const [biometricMessage, setBiometricMessage] = useState<{ type: 'success' | 'error'; text: string; iframeBlocked?: boolean } | null>(null);

  const isSecretary = user.role === 'Secretary';
  const isSystemAdmin = user.role === 'System Admin';
  const canIssueActivationCodes =
    isSecretary ||
    isSystemAdmin ||
    Boolean(user.effectiveRights?.manageMembersRegister);
  const canManageMembers =
    isSystemAdmin ||
    user.role === 'Chairperson' ||
    user.role === 'Vice Chairperson' ||
    isSecretary ||
    Boolean(user.effectiveRights?.manageMembersRegister);

  const fetchCredentials = useCallback(async () => {
    if (!user.isCommittee) return;
    setLoadingCreds(true);
    try {
      const res = await fetch('/api/credentials', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMemberCreds(data.credentials || []);
      }
    } finally {
      setLoadingCreds(false);
    }
  }, [authToken, user.isCommittee]);

  const fetchBiometricCredentials = useCallback(async () => {
    setLoadingBiometrics(true);
    try {
      const res = await fetch('/api/auth/biometric/credentials', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBiometricsList(data.credentials || []);
      }
    } finally {
      setLoadingBiometrics(false);
    }
  }, [authToken]);

  useEffect(() => {
    const supported = browserSupportsWebAuthn();
    setBiometricSupported(supported);
    if (supported) {
      platformAuthenticatorIsAvailable()
        .then((avail) => setPlatformBioAvailable(avail))
        .catch(() => setPlatformBioAvailable(false));
    }
  }, []);

  useEffect(() => {
    if (!user.isCommittee && activeTab === 'manage_members') {
      setActiveTab('my_password');
    }
  }, [user.isCommittee, activeTab]);

  useEffect(() => {
    if (isOpen) {
      fetchBiometricCredentials();
      if (user.isCommittee) {
        fetchCredentials();
      }
    }
  }, [isOpen, user.isCommittee, fetchCredentials, fetchBiometricCredentials]);

  if (!isOpen) return null;

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSelfMessage(null);
    if (newPassword.length < 6) {
      setSelfMessage({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSelfMessage({ type: 'error', text: 'New passwords do not match.' });
      return;
    }

    setSavingSelf(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSelfMessage({ type: 'error', text: data.error || 'Could not update password.' });
        return;
      }
      setSelfMessage({ type: 'success', text: 'Your login password has been updated.' });
      await saveOfflineAuthCredential(
        {
          userId: data.user?.id || user.id,
          userName: data.user?.name || user.name,
          userRole: data.user?.role || user.role,
          email: data.user?.email || user.email,
        },
        newPassword
      );
      if (data.user && onPasswordUpdated) {
        onPasswordUpdated(data.user);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setSelfMessage({ type: 'error', text: 'Network error while updating password.' });
    } finally {
      setSavingSelf(false);
    }
  };

  const handleSetMemberPassword = async (memberId: string, regenerateCode = false) => {
    setCommitteeMessage(null);
    if (!regenerateCode && resetPasswordInput.trim().length < 6) {
      setCommitteeMessage({ type: 'error', text: 'Member password must be at least 6 characters.' });
      return;
    }

    try {
      const res = await fetch(`/api/credentials/${memberId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(
          regenerateCode
            ? { regenerateActivationCode: true }
            : { newPassword: resetPasswordInput.trim() }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setCommitteeMessage({ type: 'error', text: data.error || 'Failed to update credentials.' });
        return;
      }
      setMemberCreds((prev) =>
        prev.map((c) => (c.memberId === memberId ? data.credential : c))
      );
      if (!regenerateCode) {
        await saveOfflineAuthCredential(
          {
            userId: data.credential?.memberId || memberId,
            userName: data.credential?.name || memberId,
            userRole: data.credential?.role || 'Member',
            email: data.credential?.email,
          },
          resetPasswordInput.trim()
        );
      }
      setEditingMemberId(null);
      setResetPasswordInput('');
      setCommitteeMessage({
        type: 'success',
        text: regenerateCode
          ? `Fresh Committee Activation Code issued for ${memberId}. Share it securely with the member.`
          : `Login password updated for ${memberId}.`,
      });
    } catch {
      setCommitteeMessage({ type: 'error', text: 'Network error while updating member credentials.' });
    }
  };

  const handleGenerateTempPassword = async (memberId: string, memberName: string) => {
    setCommitteeMessage(null);
    setGeneratingTempForId(memberId);
    try {
      const res = await fetch(`/api/credentials/${memberId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ generateTempPassword: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCommitteeMessage({
          type: 'error',
          text: data.error || 'Failed to generate temporary password.',
        });
        return;
      }
      if (data.credential) {
        setMemberCreds((prev) =>
          prev.map((c) => (c.memberId === memberId ? data.credential : c))
        );
      }
      const issuedTemp = data.temporaryPassword || data.credential?.temporaryPasswordPlain || '';
      if (issuedTemp) {
        await saveOfflineAuthCredential(
          {
            userId: data.credential?.memberId || memberId,
            userName: data.credential?.name || memberName || memberId,
            userRole: data.credential?.role || 'Member',
            email: data.credential?.email,
          },
          issuedTemp
        );
      }
      const copyPayload = `Golden Ray Capital Hub SACCO Login\nMember ID: ${memberId}\nTemporary Password: ${issuedTemp}\nPlease sign in and change this password immediately.`;
      setCommitteeMessage({
        type: 'success',
        text: `Temporary password generated for ${memberName} (${memberId}): ${issuedTemp}. Share it securely — the member must change it immediately on login.`,
        copyText: issuedTemp ? copyPayload : undefined,
        memberId,
      });
    } catch {
      setCommitteeMessage({
        type: 'error',
        text: 'Network error while generating temporary password.',
      });
    } finally {
      setGeneratingTempForId(null);
    }
  };

  const handleCopyCode = (memberId: string, code: string) => {
    const text = `Member ID: ${memberId} | Committee Activation Code: ${code}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(memberId);
    window.setTimeout(() => setCopiedId((prev) => (prev === memberId ? null : prev)), 2500);
  };

  const handleCopyTempCredentials = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2500);
  };

  const nonAdminMemberCreds = memberCreds.filter(
    (c) => !c.isSystemAdmin && c.memberId !== 'SYSADMIN'
  );
  const resetRequestedCount = nonAdminMemberCreds.filter((c) => Boolean(c.resetRequestedAt)).length;

  const filteredMemberCreds = nonAdminMemberCreds.filter((c) => {
    if (credFilter === 'RESET_REQUESTED') return Boolean(c.resetRequestedAt);
    if (credFilter === 'PENDING') return !c.hasPassword;
    if (credFilter === 'ACTIVE') return c.hasPassword;
    return true;
  });

  const handleEnrollBiometric = async () => {
    setBiometricMessage(null);
    if (!browserSupportsWebAuthn()) {
      setBiometricMessage({
        type: 'error',
        text: 'This browser does not support WebAuthn / Biometric Passkeys. Try Chrome, Safari, Edge, or Firefox.',
      });
      return;
    }

    setEnrollingBiometric(true);
    try {
      const optRes = await fetch('/api/auth/biometric/register/options', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setBiometricMessage({ type: 'error', text: optData.error || 'Could not start biometric setup.' });
        return;
      }

      const registrationResponse = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/biometric/register/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: registrationResponse,
          deviceName: deviceLabel.trim() || 'Biometric Device Passkey',
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setBiometricMessage({ type: 'error', text: verifyData.error || 'Biometric enrollment could not be verified.' });
        return;
      }

      setBiometricMessage({
        type: 'success',
        text: `Biometric passkey enrolled for ${user.name}! You can now sign in with Fingerprint / Face ID.`,
      });
      await fetchBiometricCredentials();
    } catch (err) {
      const errObj = err as { name?: string; message?: string };
      const msg = errObj?.message || '';
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (
        inIframe &&
        (errObj?.name === 'NotAllowedError' || errObj?.name === 'SecurityError' || /publickey-credentials|not allowed|feature policy/i.test(msg))
      ) {
        setBiometricMessage({
          type: 'error',
          iframeBlocked: true,
          text: 'Your browser blocked biometric prompts inside this embedded preview frame. Open the app in its own browser tab (or install as PWA) to enroll Touch ID / Face ID / Fingerprint.',
        });
      } else if (errObj?.name === 'NotAllowedError') {
        setBiometricMessage({
          type: 'error',
          text: 'Biometric prompt was cancelled or timed out. Please try again when ready.',
        });
      } else {
        setBiometricMessage({
          type: 'error',
          text: msg || 'Unable to complete biometric registration on this device.',
        });
      }
    } finally {
      setEnrollingBiometric(false);
    }
  };

  const handleRevokeBiometric = async (credId: string) => {
    setBiometricMessage(null);
    try {
      const res = await fetch(`/api/auth/biometric/credentials/${encodeURIComponent(credId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setBiometricsList((prev) => prev.filter((c) => c.id !== credId));
        setBiometricMessage({ type: 'success', text: 'Biometric device passkey removed.' });
      }
    } catch {
      setBiometricMessage({ type: 'error', text: 'Network error removing biometric passkey.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-5">
        <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Member Login Credentials, Biometrics &amp; Access Control
              </h3>
              <p className="text-xs text-slate-500">
                Signed in as {user.name} ({user.id} • {user.role})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('my_password')}
            className={`px-4 py-2 rounded-xl transition ${
              activeTab === 'my_password'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            My Login Password
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('biometrics')}
            className={`px-4 py-2 rounded-xl transition flex items-center space-x-1.5 ${
              activeTab === 'biometrics'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5" />
            <span>Biometric Sign-In ({biometricsList.length})</span>
          </button>
          {user.isCommittee && (
            <button
              type="button"
              onClick={() => setActiveTab('manage_members')}
              className={`px-4 py-2 rounded-xl transition flex items-center space-x-1.5 ${
                activeTab === 'manage_members'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Committee: All Members Credentials</span>
            </button>
          )}
        </div>

        {/* Tab 1: Change Own Password */}
        {activeTab === 'my_password' && (
          <form onSubmit={handleChangeOwnPassword} className="space-y-4 max-w-md">
            {selfMessage && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center space-x-2 border ${
                  selfMessage.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                }`}
              >
                {selfMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span>{selfMessage.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                New Password (min 6 chars)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={savingSelf}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-5 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Update My Password</span>
            </button>
          </form>
        )}

        {/* Tab 2: Biometric Passkey Enrollment (Face ID / Touch ID / Fingerprint) */}
        {activeTab === 'biometrics' && (
          <div className="space-y-4">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start space-x-3 text-xs">
                <Fingerprint className="w-6 h-6 text-emerald-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-slate-900 dark:text-white text-sm">
                    Passwordless Biometric Sign-In (WebAuthn Passkey)
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Enroll Face ID, Touch ID, Windows Hello, or Android Fingerprint on this device for instant one-tap sign-in.
                    {!platformBioAvailable && biometricSupported && ' External passkeys / security keys are also supported.'}
                  </p>
                </div>
              </div>
            </div>

            {biometricMessage && (
              <div
                className={`p-3 rounded-xl text-xs space-y-2 border ${
                  biometricMessage.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                <div className="flex items-start space-x-2">
                  {biometricMessage.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  )}
                  <span>{biometricMessage.text}</span>
                </div>
                {biometricMessage.iframeBlocked && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-[11px] transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open App in Dedicated Browser Tab</span>
                  </a>
                )}
              </div>
            )}

            <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Device Label (e.g. Samsung Fingerprint, iPhone Face ID, Office Laptop)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="My Device Biometric Passkey"
                  className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={handleEnrollBiometric}
                  disabled={enrollingBiometric || !biometricSupported}
                  className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs shadow flex items-center justify-center space-x-1.5 transition"
                >
                  <Fingerprint className="w-4 h-4" />
                  <span>{enrollingBiometric ? 'Waiting for Biometric...' : 'Enroll This Device Biometric'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Enrolled Biometric Devices ({biometricsList.length})
              </h4>
              {loadingBiometrics ? (
                <p className="text-xs text-slate-400 py-3">Checking enrolled passkeys...</p>
              ) : biometricsList.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  No biometric passkeys enrolled for {user.name} yet. Click &quot;Enroll This Device Biometric&quot; above to activate Face ID / Fingerprint login.
                </p>
              ) : (
                <div className="space-y-2">
                  {biometricsList.map((cred) => (
                    <div
                      key={cred.id}
                      className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                          <Smartphone className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{cred.deviceName}</p>
                          <p className="text-[11px] text-slate-500">
                            Enrolled {new Date(cred.createdAt).toLocaleDateString()}
                            {cred.lastUsedAt ? ` • Last used ${new Date(cred.lastUsedAt).toLocaleString()}` : ''}
                          </p>
                        </div>
                      </div>
                      {(user.role === 'System Admin' || user.id === 'SYSADMIN') && (
                        <button
                          type="button"
                          onClick={() => handleRevokeBiometric(cred.id)}
                          className="text-rose-500 hover:bg-rose-500/15 px-2.5 py-1.5 rounded-lg font-semibold flex items-center space-x-1 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Committee Credentials Manager */}
        {activeTab === 'manage_members' && user.isCommittee && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <p>
                System Admin (<span className="font-mono font-bold">SYSADMIN</span>) registers the Founding Chairperson; the Chairperson registers the <strong className="text-amber-500">Secretary</strong>; and strictly the <strong className="text-emerald-500">Secretary</strong> issues and rotates <strong className="text-amber-500">Committee Activation Codes</strong> for new members.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {(['ALL', 'RESET_REQUESTED', 'PENDING', 'ACTIVE'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCredFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      credFilter === f
                        ? f === 'RESET_REQUESTED'
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-500 text-slate-950'
                        : f === 'RESET_REQUESTED' && resetRequestedCount > 0
                        ? 'bg-rose-500/15 border border-rose-500/40 text-rose-500'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    {f === 'ALL'
                      ? `All (${nonAdminMemberCreds.length})`
                      : f === 'RESET_REQUESTED'
                      ? `Reset Requested (${resetRequestedCount})`
                      : f === 'PENDING'
                      ? 'Pending Activation (New Members)'
                      : 'Password Active'}
                  </button>
                ))}
              </div>
            </div>

            {committeeMessage && (
              <div
                className={`p-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 border ${
                  committeeMessage.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                }`}
              >
                <div className="flex items-center space-x-2 min-w-0 flex-1">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span className="break-words">{committeeMessage.text}</span>
                </div>
                {committeeMessage.copyText && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyTempCredentials(
                        `banner-${committeeMessage.memberId || 'temp'}`,
                        committeeMessage.copyText!
                      )
                    }
                    className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-[11px] shrink-0 transition"
                  >
                    {copiedId === `banner-${committeeMessage.memberId || 'temp'}` ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Login Details</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                    <th className="p-3">Member & ID</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Login Status</th>
                    <th className="p-3">One-Time Activation Code</th>
                    {canManageMembers && <th className="p-3">Credential Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loadingCreds ? (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-slate-400">
                        Loading member credentials...
                      </td>
                    </tr>
                  ) : filteredMemberCreds.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        No members match this credential filter.
                      </td>
                    </tr>
                  ) : (
                    filteredMemberCreds.map((c) => (
                      <tr key={c.memberId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <td className="p-3">
                          <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
                          <div className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                            {c.memberId} • {c.email}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                            {c.role}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                                  c.hasPassword
                                    ? 'bg-emerald-500/10 text-emerald-500'
                                    : 'bg-amber-500/10 text-amber-500'
                                }`}
                              >
                                {c.hasPassword ? 'Password Active' : 'Pending Activation'}
                              </span>
                              {c.resetRequestedAt && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 font-bold text-[10px]">
                                  Reset Requested
                                </span>
                              )}
                              {c.mustChangePassword && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold text-[10px]">
                                  Must Change on Login
                                </span>
                              )}
                              {(c.biometricCount || 0) > 0 && (
                                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-500 font-bold text-[10px]">
                                  <Fingerprint className="w-3 h-3" />
                                  <span>{c.biometricCount}</span>
                                </span>
                              )}
                            </div>
                            {c.resetRequestedAt && c.resetRequestNote && (
                              <p className="text-[10px] text-rose-400 leading-snug">
                                Note: {c.resetRequestNote}
                              </p>
                            )}
                            {isSystemAdmin && c.temporaryPasswordPlain && (
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-500">
                                  Temp: {c.temporaryPasswordPlain}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyTempCredentials(
                                      `temp-${c.memberId}`,
                                      `Golden Ray Capital Hub SACCO Login\nMember ID: ${c.memberId}\nTemporary Password: ${c.temporaryPasswordPlain}\nPlease sign in and change this password immediately.`
                                    )
                                  }
                                  className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                  title="Copy Member ID & Temporary Password"
                                >
                                  {copiedId === `temp-${c.memberId}` ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {c.isSystemAdmin ? (
                            <span className="text-slate-400 font-sans italic">N/A</span>
                          ) : canIssueActivationCodes ? (
                            c.activationCode ? (
                              <div className="space-y-1">
                                <div className="flex items-center space-x-1.5">
                                  <span
                                    className={`border px-2 py-0.5 rounded font-bold ${
                                      c.activationCodeStatus === 'Expired'
                                        ? 'line-through bg-rose-500/10 border-rose-500/30 text-rose-400'
                                        : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                                    }`}
                                  >
                                    {c.activationCode}
                                  </span>
                                  {c.activationCodeStatus !== 'Expired' && c.activationCodeStatus !== 'Used' && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyCode(c.memberId, c.activationCode!)}
                                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                      title="Copy Member ID & Committee Activation Code"
                                    >
                                      {copiedId === c.memberId ? (
                                        <Check className="w-3 h-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                </div>
                                {c.activationCodeStatus && (
                                  <div className="text-[10px] font-sans text-slate-400">
                                    Status: {c.activationCodeStatus.replace(/_/g, ' ')}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 font-sans">Not yet issued</span>
                            )
                          ) : (
                            <span className="inline-flex items-center space-x-1 text-slate-400 font-sans italic">
                              <Lock className="w-3 h-3" />
                              <span>Secretary Only</span>
                            </span>
                          )}
                        </td>
                        {canManageMembers && (
                          <td className="p-3">
                            {c.isSystemAdmin ? (
                              <span className="text-[11px] font-semibold text-slate-400 italic">
                                Managed via System Admin login / Secrets
                              </span>
                            ) : editingMemberId === c.memberId ? (
                              <div className="flex items-center space-x-1.5">
                                <input
                                  type="password"
                                  placeholder="New password..."
                                  value={resetPasswordInput}
                                  onChange={(e) => setResetPasswordInput(e.target.value)}
                                  className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-xs w-28"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSetMemberPassword(c.memberId, false)}
                                  className="bg-emerald-500 text-slate-950 font-bold px-2 py-1 rounded text-[11px]"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMemberId(null);
                                    setResetPasswordInput('');
                                  }}
                                  className="text-slate-400 px-1"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {canIssueActivationCodes && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetMemberPassword(c.memberId, true)}
                                    className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-500 hover:text-slate-950 font-bold px-2.5 py-1 rounded-lg flex items-center space-x-1 transition"
                                    title="Issue or rotate one-time Committee Activation Code for this member"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    <span>{c.activationCode ? 'Rotate Code' : 'Issue Code'}</span>
                                  </button>
                                )}
                                {isSystemAdmin && (
                                  <button
                                    type="button"
                                    disabled={generatingTempForId === c.memberId}
                                    onClick={() => handleGenerateTempPassword(c.memberId, c.name)}
                                    className="bg-sky-500/15 hover:bg-sky-500 text-sky-500 hover:text-slate-950 font-bold px-2.5 py-1 rounded-lg flex items-center space-x-1 transition disabled:opacity-50"
                                    title="Generate and issue a one-time temporary password (member must change on login)"
                                  >
                                    <KeyRound className="w-3 h-3" />
                                    <span>
                                      {generatingTempForId === c.memberId
                                        ? 'Generating...'
                                        : 'Issue Temp Password'}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMemberId(c.memberId);
                                    setResetPasswordInput('');
                                  }}
                                  className="bg-amber-500/15 hover:bg-amber-500 text-amber-600 hover:text-slate-950 font-semibold px-2.5 py-1 rounded-lg transition"
                                >
                                  Set Password
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
