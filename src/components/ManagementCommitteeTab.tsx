import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivationCodeStatus,
  COMMITTEE_ROLES,
  GovernanceAuditLogEntry,
  Member,
  MemberCredentialSummary,
  MemberRightKey,
  MemberRightsMap,
  MemberRightsRecord,
  MemberRole,
  PortalRole,
} from '../types';
import {
  ShieldCheck,
  UserCheck,
  Phone,
  Mail,
  Award,
  CheckCircle2,
  KeyRound,
  ScrollText,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Ban,
  Search,
  Lock,
  Download,
  AlertCircle,
} from 'lucide-react';
import { formatLastSeenOnline } from '../utils/presenceFormat';
import { MemberRightsPanel } from './MemberRightsPanel';

interface ManagementCommitteeTabProps {
  members: Member[];
  isCommittee: boolean;
  currentMemberRole?: PortalRole;
  authToken?: string | null;
  governanceAuditLogs?: GovernanceAuditLogEntry[];
  memberRights?: MemberRightsRecord[];
  onSaveMemberRights?: (
    memberId: string,
    payload: {
      rights?: Partial<MemberRightsMap>;
      role?: PortalRole;
      resetToRoleDefaults?: boolean;
    }
  ) => Promise<void>;
  requestedSubTab?: 'officers' | 'activation_codes' | 'audit_log' | 'member_rights';
  onRefreshPortal?: () => void;
  onOpenMailbox?: () => void;
}

const EXPIRY_OPTIONS = [
  { label: '24 Hours', hours: 24 },
  { label: '48 Hours', hours: 48 },
  { label: '72 Hours (Default)', hours: 72 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 },
];

export const ManagementCommitteeTab: React.FC<ManagementCommitteeTabProps> = ({
  members,
  isCommittee,
  currentMemberRole,
  authToken,
  governanceAuditLogs = [],
  memberRights = [],
  onSaveMemberRights,
  requestedSubTab,
  onRefreshPortal,
  onOpenMailbox,
}) => {
  const isSecretary = currentMemberRole === 'Secretary';
  const isSystemAdmin = currentMemberRole === 'System Admin';
  const canManageActivationCodes = isSecretary || isSystemAdmin;
  const canViewAuditLog = isSecretary || isSystemAdmin;

  const [subTab, setSubTab] = useState<'officers' | 'activation_codes' | 'audit_log' | 'member_rights'>(
    requestedSubTab === 'member_rights' && isSystemAdmin ? 'member_rights' : 'officers'
  );

  useEffect(() => {
    if (requestedSubTab === 'member_rights' && isSystemAdmin) {
      setSubTab('member_rights');
    } else if (requestedSubTab && requestedSubTab !== 'member_rights') {
      setSubTab(requestedSubTab);
    }
  }, [requestedSubTab, isSystemAdmin]);

  // Secretary Activation Code Management State
  const [credentialsList, setCredentialsList] = useState<MemberCredentialSummary[]>([]);
  const [loadingCreds, setLoadingCreds] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [expiresInHours, setExpiresInHours] = useState<number>(72);
  const [codeNote, setCodeNote] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [codeNotice, setCodeNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [codeSearch, setCodeSearch] = useState('');
  const [codeStatusFilter, setCodeStatusFilter] = useState<'ALL' | ActivationCodeStatus>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Audit Log State
  const [auditLogs, setAuditLogs] = useState<GovernanceAuditLogEntry[]>(governanceAuditLogs);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [auditActorFilter, setAuditActorFilter] = useState<'ALL' | 'System Admin' | 'Secretary'>('ALL');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  useEffect(() => {
    setAuditLogs(governanceAuditLogs);
  }, [governanceAuditLogs]);

  // System Admin is never shown as a SACCO member or committee officer
  const committeeOfficers = members.filter(
    (m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin' && COMMITTEE_ROLES.includes(m.role as MemberRole)
  );

  const loadCredentials = useCallback(async () => {
    if (!authToken || !isCommittee) return;
    setLoadingCreds(true);
    try {
      const res = await fetch('/api/credentials', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const nonAdminCreds = (data.credentials || []).filter(
          (c: MemberCredentialSummary) => !c.isSystemAdmin
        );
        setCredentialsList(nonAdminCreds);
        if (!selectedMemberId && nonAdminCreds.length > 0) {
          const firstPending = nonAdminCreds.find((c: MemberCredentialSummary) => !c.hasPassword);
          setSelectedMemberId((firstPending || nonAdminCreds[0]).memberId);
        }
      }
    } finally {
      setLoadingCreds(false);
    }
  }, [authToken, isCommittee, selectedMemberId]);

  const loadAuditLogs = useCallback(async () => {
    if (!authToken || !canViewAuditLog) return;
    setLoadingLogs(true);
    try {
      const res = await fetch('/api/audit-logs', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.logs || []);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, [authToken, canViewAuditLog]);

  useEffect(() => {
    if (subTab === 'activation_codes' && canManageActivationCodes) {
      loadCredentials();
    } else if (subTab === 'audit_log' && canViewAuditLog) {
      loadAuditLogs();
    }
  }, [subTab, canManageActivationCodes, canViewAuditLog, loadCredentials, loadAuditLogs]);

  const handleGenerateCode = async (memberId: string, customHours?: number, customNote?: string) => {
    if (!authToken || !canManageActivationCodes || !memberId) return;
    setCodeNotice(null);
    setActionBusyId(memberId);
    try {
      const res = await fetch(`/api/activation-codes/${memberId}/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          expiresInHours: customHours ?? expiresInHours,
          note: customNote !== undefined ? customNote : codeNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCodeNotice({ type: 'error', text: data.error || 'Failed to generate activation code.' });
        return;
      }
      if (data.credential) {
        setCredentialsList((prev) => {
          const exists = prev.some((c) => c.memberId === memberId);
          return exists
            ? prev.map((c) => (c.memberId === memberId ? data.credential : c))
            : [data.credential, ...prev];
        });
      }
      setCodeNote('');
      setCodeNotice({
        type: 'success',
        text: `Generated activation code ${data.credential?.activationCode} for ${data.credential?.name} (${memberId}).`,
      });
      if (onRefreshPortal) onRefreshPortal();
    } catch {
      setCodeNotice({ type: 'error', text: 'Network error while generating activation code.' });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExpireCode = async (memberId: string) => {
    if (!authToken || !canManageActivationCodes || !memberId) return;
    setCodeNotice(null);
    setActionBusyId(memberId);
    try {
      const res = await fetch(`/api/activation-codes/${memberId}/expire`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setCodeNotice({ type: 'error', text: data.error || 'Failed to expire activation code.' });
        return;
      }
      if (data.credential) {
        setCredentialsList((prev) =>
          prev.map((c) => (c.memberId === memberId ? data.credential : c))
        );
      }
      setCodeNotice({
        type: 'success',
        text: `Activation code for ${memberId} has been expired and can no longer be redeemed.`,
      });
      if (onRefreshPortal) onRefreshPortal();
    } catch {
      setCodeNotice({ type: 'error', text: 'Network error while expiring activation code.' });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCopyCode = (memberId: string, code: string) => {
    const text = `Member ID: ${memberId} | Committee Activation Code: ${code}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(memberId);
    window.setTimeout(() => setCopiedId((prev) => (prev === memberId ? null : prev)), 2500);
  };

  const filteredCredentials = useMemo(() => {
    const q = codeSearch.trim().toLowerCase();
    return credentialsList.filter((c) => {
      const status = c.activationCodeStatus || 'Not_Issued';
      if (codeStatusFilter !== 'ALL' && status !== codeStatusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.memberId.toLowerCase().includes(q) ||
        (c.activationCode || '').toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q)
      );
    });
  }, [credentialsList, codeSearch, codeStatusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditActorFilter !== 'ALL' && entry.actorRole !== auditActorFilter) return false;
      if (auditActionFilter !== 'ALL' && entry.actionType !== auditActionFilter) return false;
      if (!q) return true;
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.actorId.toLowerCase().includes(q) ||
        (entry.targetMemberName || '').toLowerCase().includes(q) ||
        (entry.targetMemberId || '').toLowerCase().includes(q) ||
        (entry.codePreview || '').toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditActorFilter, auditActionFilter, auditSearch]);

  const exportAuditCsv = () => {
    const headers = ['Audit ID', 'Timestamp', 'Actor Role', 'Actor Name', 'Actor ID', 'Action', 'Target ID', 'Target Name', 'Code', 'Summary', 'Metadata'];
    const escapeCell = (val?: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = filteredAuditLogs.map((l) =>
      [
        l.id,
        l.timestamp,
        l.actorRole,
        l.actorName,
        l.actorId,
        l.actionType,
        l.targetMemberId,
        l.targetMemberName,
        l.codePreview,
        l.summary,
        l.metadata,
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GRCH_Governance_Audit_Log_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadgeClass = (status?: ActivationCodeStatus) => {
    switch (status) {
      case 'Active':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
      case 'Expired':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
      case 'Used':
        return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
      default:
        return 'bg-slate-800 text-slate-400 border-slate-700';
    }
  };

  const activeCodesCount = credentialsList.filter((c) => c.activationCodeStatus === 'Active').length;
  const expiredCodesCount = credentialsList.filter((c) => c.activationCodeStatus === 'Expired').length;
  const pendingActivationCount = credentialsList.filter((c) => !c.hasPassword).length;

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Management Committee Sub-Navigation */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <ShieldCheck className="w-6 h-6 mr-2 text-amber-500" />
              Management Committee &amp; Accountability Desk
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Leadership Committee directory, Secretary-managed Activation Codes lifecycle, and Admin/Secretary Audit Log.
            </p>
          </div>
          <span className="inline-flex items-center space-x-1.5 text-xs font-bold bg-amber-500/10 text-amber-500 border border-amber-500/30 px-3 py-2 rounded-xl">
            <UserCheck className="w-4 h-4" />
            <span>{committeeOfficers.length} Committee Officers</span>
          </span>
        </div>

        <div className="inline-flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('officers')}
            className={`px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 transition ${
              subTab === 'officers'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Committee Officers</span>
          </button>

          {isCommittee && (
            <button
              type="button"
              onClick={() => setSubTab('activation_codes')}
              className={`px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 transition ${
                subTab === 'activation_codes'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Activation Codes (Secretary)</span>
              {canManageActivationCodes && pendingActivationCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px]">
                  {pendingActivationCount}
                </span>
              )}
            </button>
          )}

          {canViewAuditLog && (
            <button
              type="button"
              onClick={() => setSubTab('audit_log')}
              className={`px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 transition ${
                subTab === 'audit_log'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>Admin &amp; Secretary Audit Log ({auditLogs.length})</span>
            </button>
          )}

          {isSystemAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('member_rights')}
              className={`px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 transition ${
                subTab === 'member_rights'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Member Rights Control Panel</span>
            </button>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: Committee Officers Grid */}
      {subTab === 'officers' && (
        <>
          {committeeOfficers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 space-y-2">
              <ShieldCheck className="w-8 h-8 text-amber-500 mx-auto opacity-80" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Committee Officers Assigned Yet</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                The System Administrator registers Management Committee officers first to join the SACCO in strict order: Chairperson, Vice Chairperson, Secretary, Treasurer, and Coordinator.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {committeeOfficers.map((officer) => (
                <div
                  key={officer.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4 flex flex-col justify-between relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-bl-full pointer-events-none" />
                  <div className="space-y-3">
                    <div className="flex items-center space-x-3.5">
                      {officer.avatarUrl && officer.avatarUrl.startsWith('data:image/') ? (
                        <img
                          src={officer.avatarUrl}
                          alt={officer.name}
                          className="w-14 h-14 rounded-xl object-cover border-2 border-amber-500/40 flex-shrink-0 shadow-sm"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-extrabold text-lg flex items-center justify-center flex-shrink-0 border border-amber-500/20">
                          {officer.name.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 uppercase">
                          {officer.role}
                        </span>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                          {officer.name}
                        </h3>
                        <p className="text-xs font-mono text-slate-400">
                          {officer.id} • {officer.tier} Tier
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <Phone className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                          {officer.phone ? (
                            <a
                              href={`tel:${officer.phone.replace(/[^+\d]/g, '')}`}
                              className="hover:text-emerald-500 underline decoration-dotted font-mono truncate"
                              title={`Call ${officer.name}`}
                            >
                              {officer.phone}
                            </a>
                          ) : (
                            <span>Not provided</span>
                          )}
                        </div>
                        {officer.phone && (
                          <a
                            href={`sms:${officer.phone.replace(/[^+\d]/g, '')}`}
                            className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-500 hover:bg-sky-500 hover:text-white text-[10px] font-bold shrink-0 transition"
                            title={`Text ${officer.name}`}
                          >
                            Text
                          </a>
                        )}
                      </div>
                      <div className="flex items-center space-x-2">
                        <Mail className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                        {officer.email ? (
                          <a
                            href="#mailbox"
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenMailbox?.();
                            }}
                            className="truncate hover:text-amber-500 underline decoration-dotted"
                            title={`Open App Mailbox for ${officer.name}`}
                          >
                            {officer.email}
                          </a>
                        ) : (
                          <span className="truncate">Not provided</span>
                        )}
                      </div>
                      <div className="flex items-center space-x-2">
                        <Award className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                        <span>Joined: {officer.joinedDate}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold font-mono tabular-nums">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          officer.isOnline ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span className={officer.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                        {formatLastSeenOnline(officer.lastSeenAt, officer.isOnline)}
                      </span>
                    </span>
                    <span className="inline-flex items-center space-x-1 font-bold text-emerald-600">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{officer.status}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* SUB-TAB 2: Secretary & System Admin Activation Codes Desk */}
      {subTab === 'activation_codes' && (
        <div className="space-y-6">
          {!canManageActivationCodes ? (
            <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-8 text-center space-y-3">
              <Lock className="w-10 h-10 text-amber-400 mx-auto" />
              <h3 className="text-base font-extrabold text-white">Secretary &amp; System Admin Activation Code Desk</h3>
              <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
                For governance security, only the <strong>System Administrator</strong> or registered <strong>SACCO Secretary</strong> can generate, view, track, and expire Committee Activation Codes for new members.
              </p>
            </div>
          ) : (
            <>
              {/* Metrics Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <p className="text-[11px] uppercase font-bold text-slate-400">Active Unredeemed Codes</p>
                  <p className="text-2xl font-black text-emerald-500 mt-1">{activeCodesCount}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <p className="text-[11px] uppercase font-bold text-slate-400">Members Pending Activation</p>
                  <p className="text-2xl font-black text-amber-500 mt-1">{pendingActivationCount}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                  <p className="text-[11px] uppercase font-bold text-slate-400">Expired / Revoked Codes</p>
                  <p className="text-2xl font-black text-rose-500 mt-1">{expiredCodesCount}</p>
                </div>
              </div>

              {/* Generate Activation Code Card */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
                      <KeyRound className="w-4 h-4 text-amber-500" />
                      <span>Issue New Committee Activation Code</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Generate a time-limited, single-use code so a newly registered member can set their login password securely.
                    </p>
                  </div>
                </div>

                {codeNotice && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-center space-x-2 border ${
                      codeNotice.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                    }`}
                  >
                    {codeNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    )}
                    <span>{codeNotice.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs">
                  <div className="md:col-span-4">
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Target Member *
                    </label>
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      {credentialsList.length === 0 ? (
                        <option value="">No registered members available</option>
                      ) : (
                        credentialsList.map((c) => (
                          <option key={c.memberId} value={c.memberId}>
                            {c.name} ({c.memberId}) — {c.hasPassword ? 'Active Account' : 'Pending Activation'}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Expiration Window *
                    </label>
                    <select
                      value={expiresInHours}
                      onChange={(e) => setExpiresInHours(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      {EXPIRY_OPTIONS.map((opt) => (
                        <option key={opt.hours} value={opt.hours}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Issuance Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={codeNote}
                      onChange={(e) => setCodeNote(e.target.value)}
                      placeholder="e.g. Onboarding batch / Receipt #..."
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={!selectedMemberId || actionBusyId === selectedMemberId}
                      onClick={() => handleGenerateCode(selectedMemberId)}
                      className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-extrabold px-4 py-2.5 rounded-xl shadow flex items-center justify-center space-x-1.5 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${actionBusyId === selectedMemberId ? 'animate-spin' : ''}`} />
                      <span>Generate Code</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Activation Code Tracking Table */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search by member name, Member ID, or activation code..."
                      value={codeSearch}
                      onChange={(e) => setCodeSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                    {(['ALL', 'Active', 'Expired', 'Used', 'Not_Issued'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setCodeStatusFilter(status)}
                        className={`px-3 py-1.5 rounded-lg transition ${
                          codeStatusFilter === status
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        {status.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                        <th className="p-3">Member</th>
                        <th className="p-3">Activation Code</th>
                        <th className="p-3">Code Status</th>
                        <th className="p-3">Issued &amp; Expiry</th>
                        <th className="p-3">Note &amp; Issuer</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {loadingCreds ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-slate-400">
                            Loading activation code tracker...
                          </td>
                        </tr>
                      ) : filteredCredentials.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-slate-400">
                            No activation codes match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredCredentials.map((c) => {
                          const effStatus = c.activationCodeStatus || 'Not_Issued';
                          const isBusy = actionBusyId === c.memberId;
                          return (
                            <tr key={c.memberId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                              <td className="p-3">
                                <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
                                <div className="font-mono text-[11px] text-amber-500">
                                  {c.memberId} • {c.role}
                                </div>
                              </td>
                              <td className="p-3 font-mono">
                                {c.activationCode ? (
                                  <div className="flex items-center space-x-1.5">
                                    <span
                                      className={`px-2 py-0.5 rounded border font-bold ${
                                        effStatus === 'Expired'
                                          ? 'line-through text-rose-400 border-rose-500/30 bg-rose-500/10'
                                          : 'text-amber-400 border-amber-500/30 bg-amber-500/10'
                                      }`}
                                    >
                                      {c.activationCode}
                                    </span>
                                    {effStatus === 'Active' && (
                                      <button
                                        type="button"
                                        onClick={() => handleCopyCode(c.memberId, c.activationCode!)}
                                        className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                        title="Copy Member ID & Activation Code"
                                      >
                                        {copiedId === c.memberId ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400 font-sans italic">Not issued</span>
                                )}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full border font-bold text-[10px] ${statusBadgeClass(effStatus)}`}
                                >
                                  {effStatus.replace(/_/g, ' ')}
                                </span>
                                <div className="text-[10px] text-slate-400 mt-1">
                                  {c.hasPassword ? 'Password Active' : 'Pending Member Sign-In'}
                                </div>
                              </td>
                              <td className="p-3 text-[11px] text-slate-400 space-y-0.5">
                                {c.activationCodeIssuedAt ? (
                                  <div>Issued: {new Date(c.activationCodeIssuedAt).toLocaleString()}</div>
                                ) : (
                                  <div>—</div>
                                )}
                                {c.activationCodeExpiresAt && (
                                  <div className="flex items-center space-x-1 text-slate-300">
                                    <Clock className="w-3 h-3 text-amber-500" />
                                    <span>Expires: {new Date(c.activationCodeExpiresAt).toLocaleString()}</span>
                                  </div>
                                )}
                              </td>
                              <td className="p-3 text-[11px] text-slate-400">
                                <div>{c.activationCodeIssuedBy || '—'}</div>
                                {c.activationCodeNote && (
                                  <div className="text-slate-500 italic truncate max-w-[180px]">
                                    {c.activationCodeNote}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleGenerateCode(c.memberId)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 font-bold transition disabled:opacity-50"
                                  >
                                    {effStatus === 'Active' ? 'Rotate' : 'Issue Code'}
                                  </button>
                                  {effStatus === 'Active' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleExpireCode(c.memberId)}
                                      className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white font-bold flex items-center space-x-1 transition disabled:opacity-50"
                                      title="Immediately expire and invalidate this activation code"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Expire</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 3: Admin & Secretary Lightweight Governance Audit Log */}
      {subTab === 'audit_log' && canViewAuditLog && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center space-x-2">
                <ScrollText className="w-5 h-5 text-amber-500" />
                <span>System Admin &amp; Secretary Accountability Audit Log</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Immutable trace capturing who registered each member, who generated/expired Committee Activation Codes, and System Admin ledger interventions.
              </p>
            </div>
            <button
              type="button"
              onClick={exportAuditCsv}
              disabled={filteredAuditLogs.length === 0}
              className="inline-flex items-center space-x-1.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Audit CSV ({filteredAuditLogs.length})</span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row gap-3 text-xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search actor, member ID, name, code, or action summary..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <select
              value={auditActorFilter}
              onChange={(e) => setAuditActorFilter(e.target.value as 'ALL' | 'System Admin' | 'Secretary')}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
            >
              <option value="ALL">All Officers</option>
              <option value="System Admin">System Admin</option>
              <option value="Secretary">Secretary</option>
            </select>

            <select
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold"
            >
              <option value="ALL">All Action Types</option>
              <option value="MEMBER_REGISTERED">Member Registered</option>
              <option value="ACTIVATION_CODE_GENERATED">Code Generated</option>
              <option value="ACTIVATION_CODE_EXPIRED">Code Expired</option>
              <option value="MEMBER_ACTIVATED_WITH_CODE">Member Activated</option>
              <option value="MEMBER_UPDATED">Member Updated</option>
              <option value="MEMBER_DELETED">Member Deleted</option>
              <option value="CONTRIBUTION_VOUCHER_ADMIN_EDIT">Admin Voucher Edit</option>
              <option value="CONTRIBUTION_VOUCHER_ADMIN_DELETE">Admin Voucher Delete</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                  <th className="p-3">Timestamp &amp; Audit ID</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Target / Code</th>
                  <th className="p-3">Accountability Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loadingLogs && filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400">
                      Loading governance audit log...
                    </td>
                  </tr>
                ) : filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      No System Admin or Secretary accountability events recorded yet. Actions such as member registration and activation code generation will appear here automatically.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 align-top">
                      <td className="p-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        <div className="text-slate-200">{new Date(log.timestamp).toLocaleString()}</div>
                        <div className="text-[10px] text-slate-500">{log.id}</div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">{log.actorName}</div>
                        <div className="text-[11px] font-mono text-amber-500">
                          {log.actorId} • {log.actorRole}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-300 font-bold text-[10px]">
                          {log.actionType.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {log.targetMemberName && (
                          <div className="font-semibold text-slate-200">
                            {log.targetMemberName} ({log.targetMemberId})
                          </div>
                        )}
                        {log.codePreview && (
                          <div className="font-mono text-[11px] text-emerald-400 mt-0.5">
                            {log.codePreview}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-slate-300 space-y-0.5">
                        <p>{log.summary}</p>
                        {log.metadata && (
                          <p className="text-[11px] text-slate-400">{log.metadata}</p>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: System Administrator Exclusive Member Rights Access Control Panel */}
      {subTab === 'member_rights' && isSystemAdmin && (
        <MemberRightsPanel
          currentRole={currentMemberRole || 'Member'}
          memberRights={memberRights}
          onSaveMemberRights={onSaveMemberRights || (async () => {})}
        />
      )}
    </div>
  );
};
