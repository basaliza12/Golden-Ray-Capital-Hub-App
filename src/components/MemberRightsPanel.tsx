import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import {
  MemberRightKey,
  MemberRightsMap,
  MemberRightsRecord,
  PortalRole,
  getRoleDisplayLabel,
} from '../types';
import {
  ALL_MEMBER_RIGHT_KEYS,
  DEFAULT_ROLE_RIGHTS,
  FULL_RIGHTS_TRUE,
  MEMBER_RIGHT_DEFINITIONS,
  countEnabledRights,
  isDocumentVaultAuthorizedRole,
} from '../utils/memberRights';

interface MemberRightsPanelProps {
  currentRole: PortalRole;
  memberRights: MemberRightsRecord[];
  onSaveMemberRights: (
    memberId: string,
    payload: {
      rights?: Partial<MemberRightsMap>;
      role?: PortalRole;
      resetToRoleDefaults?: boolean;
    }
  ) => Promise<void>;
}

const ASSIGNABLE_ROLES: PortalRole[] = [
  'Chairperson',
  'Vice Chairperson',
  'Secretary',
  'Treasurer',
  'Coordinator',
  'Member',
];

export const MemberRightsPanel: React.FC<MemberRightsPanelProps> = ({
  currentRole,
  memberRights,
  onSaveMemberRights,
}) => {
  const isSystemAdmin = currentRole === 'System Admin';
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | PortalRole>('ALL');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [draftRights, setDraftRights] = useState<MemberRightsMap | null>(null);
  const [draftRole, setDraftRole] = useState<PortalRole | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberRights.filter((rec) => {
      if (rec.memberId === 'SYSADMIN' || rec.role === 'System Admin') return false;
      if (roleFilter !== 'ALL' && rec.role !== roleFilter) return false;
      if (!q) return true;
      return (
        rec.memberName.toLowerCase().includes(q) ||
        rec.memberId.toLowerCase().includes(q) ||
        rec.email.toLowerCase().includes(q) ||
        rec.role.toLowerCase().includes(q)
      );
    });
  }, [memberRights, roleFilter, searchQuery]);

  const activeRecord = useMemo(() => {
    if (selectedMemberId) {
      const found = filteredRecords.find((r) => r.memberId === selectedMemberId) || memberRights.find((r) => r.memberId === selectedMemberId);
      if (found) return found;
    }
    return filteredRecords[0] || memberRights[0] || null;
  }, [filteredRecords, memberRights, selectedMemberId]);

  const currentDraftRights = draftRights && activeRecord?.memberId === selectedMemberId
    ? draftRights
    : activeRecord?.rights || DEFAULT_ROLE_RIGHTS.Member;
  const currentDraftRole = draftRole && activeRecord?.memberId === selectedMemberId
    ? draftRole
    : activeRecord?.role || 'Member';

  const selectMember = (rec: MemberRightsRecord) => {
    setSelectedMemberId(rec.memberId);
    setDraftRights({ ...rec.rights });
    setDraftRole(rec.role);
    setFeedback(null);
  };

  const toggleRight = (key: MemberRightKey) => {
    if (!activeRecord) return;
    if (key === 'accessDocumentVault' && !isDocumentVaultAuthorizedRole(currentDraftRole)) {
      return;
    }
    const base = draftRights && activeRecord.memberId === selectedMemberId
      ? draftRights
      : { ...activeRecord.rights };
    setSelectedMemberId(activeRecord.memberId);
    setDraftRights({
      ...base,
      [key]: !base[key],
    });
  };

  const applyPresetRole = (nextRole: PortalRole) => {
    if (!activeRecord) return;
    setSelectedMemberId(activeRecord.memberId);
    setDraftRole(nextRole);
    setDraftRights({ ...(DEFAULT_ROLE_RIGHTS[nextRole] || DEFAULT_ROLE_RIGHTS.Member) });
  };

  const handleGrantAll = () => {
    if (!activeRecord) return;
    setSelectedMemberId(activeRecord.memberId);
    setDraftRights({
      ...FULL_RIGHTS_TRUE,
      accessDocumentVault: isDocumentVaultAuthorizedRole(currentDraftRole),
    });
  };

  const handleSave = async () => {
    if (!activeRecord || !isSystemAdmin) return;
    setSavingId(activeRecord.memberId);
    setFeedback(null);
    try {
      await onSaveMemberRights(activeRecord.memberId, {
        rights: currentDraftRights,
        role: currentDraftRole,
      });
      setFeedback({
        type: 'success',
        text: `Updated access rights for ${activeRecord.memberName} (${countEnabledRights(currentDraftRights)}/${ALL_MEMBER_RIGHT_KEYS.length} permissions enabled).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save member rights.',
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleResetDefaults = async () => {
    if (!activeRecord || !isSystemAdmin) return;
    setSavingId(activeRecord.memberId);
    setFeedback(null);
    try {
      await onSaveMemberRights(activeRecord.memberId, {
        role: currentDraftRole,
        resetToRoleDefaults: true,
      });
      setDraftRights({ ...(DEFAULT_ROLE_RIGHTS[currentDraftRole] || DEFAULT_ROLE_RIGHTS.Member) });
      setFeedback({
        type: 'success',
        text: `Reset ${activeRecord.memberName} back to standard ${currentDraftRole} role permissions.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset member rights.',
      });
    } finally {
      setSavingId(null);
    }
  };

  if (!isSystemAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center shadow-xs">
        <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3 text-slate-600 dark:text-slate-300">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          System Administrator Exclusive Governance Zone
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto mt-1.5">
          Only the System Administrator holds authority to view or modify member access rights and permission overrides across the SACCO portal.
        </p>
      </div>
    );
  }

  const customOverrideCount = memberRights.filter((r) => r.hasCustomOverrides).length;

  return (
    <div className="space-y-4">
      {/* Header Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 dark:bg-amber-500 text-amber-400 dark:text-slate-950 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Member Rights &amp; Access Control Panel
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Exclusively controlled by System Administrator. Assign SACCO roles or toggle individual module permissions per member. System Administrator retains full universal rights and is excluded from the member list.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950/60 shrink-0">
            <div className="px-3.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Managed Members</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {memberRights.length}
              </div>
            </div>
            <div className="px-3.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Custom Overrides</div>
              <div className="text-sm font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {customOverrideCount}
              </div>
            </div>
            <div className="px-3.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Permission Keys</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {ALL_MEMBER_RIGHT_KEYS.length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Split Master-Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Member List */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search member name, ID, or role..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['ALL', ...ASSIGNABLE_ROLES] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                    roleFilter === r
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {r === 'ALL' ? 'All' : getRoleDisplayLabel(r)}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filteredRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No SACCO members match this filter.
              </div>
            ) : (
              filteredRecords.map((rec) => {
                const isSelected = activeRecord?.memberId === rec.memberId;
                const enabledCount = countEnabledRights(rec.rights);
                return (
                  <button
                    key={rec.memberId}
                    type="button"
                    onClick={() => selectMember(rec)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-amber-50/70 dark:bg-amber-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rec.memberName}
                        </span>
                        {rec.hasCustomOverrides && (
                          <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded">
                            Custom
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                        {rec.memberId} · {getRoleDisplayLabel(rec.role)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {enabledCount}/{ALL_MEMBER_RIGHT_KEYS.length}
                      </div>
                      <div className="text-[10px] text-slate-400">rights</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Rights Matrix Editor */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden flex flex-col">
          {!activeRecord ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a member from the register to inspect and modify their portal access rights.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/40">
                <div>
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {activeRecord.memberName}
                    </h4>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      ({activeRecord.memberId})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeRecord.email}
                    {activeRecord.updatedAt ? ` · Last updated ${activeRecord.updatedAt}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    SACCO Role:
                  </label>
                  <select
                    value={currentDraftRole}
                    onChange={(e) => applyPresetRole(e.target.value as PortalRole)}
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    {ASSIGNABLE_ROLES.map((roleOption) => (
                      <option key={roleOption} value={roleOption}>
                        {getRoleDisplayLabel(roleOption)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Permission Switches */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {MEMBER_RIGHT_DEFINITIONS.map((def) => {
                  const lockedByGovernance =
                    def.key === 'accessDocumentVault' &&
                    !isDocumentVaultAuthorizedRole(currentDraftRole);
                  const enabled = lockedByGovernance
                    ? false
                    : Boolean(currentDraftRights[def.key]);
                  const isDefault = Boolean((DEFAULT_ROLE_RIGHTS[currentDraftRole] || DEFAULT_ROLE_RIGHTS.Member)[def.key]);
                  const overridden = enabled !== isDefault;
                  return (
                    <div
                      key={def.key}
                      className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {def.label}
                          </span>
                          <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                            {def.category}
                          </span>
                          {lockedByGovernance && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              <Lock className="w-3 h-3" />
                              <span>Executive Signatories Only</span>
                            </span>
                          )}
                          {overridden && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded">
                              Modified
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {def.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={`Toggle ${def.label}`}
                        disabled={lockedByGovernance}
                        onClick={() => toggleRight(def.key)}
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 ${
                          lockedByGovernance
                            ? 'bg-slate-200 dark:bg-slate-800 opacity-50 cursor-not-allowed'
                            : enabled
                              ? 'bg-emerald-600 dark:bg-emerald-500 cursor-pointer'
                              : 'bg-slate-200 dark:bg-slate-700 cursor-pointer'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-150 ${
                            enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Footer Actions */}
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGrantAll}
                    disabled={savingId === activeRecord.memberId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Enable All Rights
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    disabled={savingId === activeRecord.memberId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to Role Defaults
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={savingId === activeRecord.memberId}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-95 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingId === activeRecord.memberId ? 'Saving Rights...' : 'Save Member Rights'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
