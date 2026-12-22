import React from 'react';
import { X, ShieldCheck, CheckCircle2, Lock, Sparkles, User } from 'lucide-react';
import { AccountModeContext, Member, PortalAccountMode } from '../types';
import {
  MEMBER_RIGHT_DEFINITIONS,
  PortalAccessFlags,
  countEnabledRights,
  getPortalAccessFlags,
} from '../utils/memberRights';

interface MyAccessRightsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentMember: Member;
  accessFlags?: PortalAccessFlags;
  onOpenMemberRightsPanel?: () => void;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void;
  isSwitchingAccountMode?: boolean;
}

export const MyAccessRightsModal: React.FC<MyAccessRightsModalProps> = ({
  isOpen,
  onClose,
  currentMember,
  accessFlags,
  onOpenMemberRightsPanel,
  accountModeContext,
  onSwitchAccountMode,
  isSwitchingAccountMode = false,
}) => {
  if (!isOpen) return null;

  const resolved =
    accessFlags ||
    getPortalAccessFlags(
      currentMember.role,
      currentMember.effectiveRights,
      currentMember.id
    );

  const enabledDefs = MEMBER_RIGHT_DEFINITIONS.filter((def) =>
    Boolean(resolved.effectiveRights[def.key])
  );
  const restrictedDefs = MEMBER_RIGHT_DEFINITIONS.filter(
    (def) => !resolved.effectiveRights[def.key]
  );

  const canToggleMode = Boolean(accountModeContext?.canToggle && onSwitchAccountMode);
  const activeMode = accountModeContext?.activeMode || 'management';
  const committeeRightsCount = accountModeContext
    ? countEnabledRights(accountModeContext.committeeRights)
    : enabledDefs.length;
  const memberRightsCount = accountModeContext
    ? countEnabledRights(accountModeContext.memberRights)
    : 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                My Role &amp; Portal Access Rights
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {currentMember.name} ·{' '}
                {activeMode === 'member' && accountModeContext
                  ? `Member View (Office: ${accountModeContext.committeeRole})`
                  : currentMember.role}
                {!resolved.isSystemAdmin ? ` · ID ${currentMember.id}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1.5 rounded-lg"
            aria-label="Close access rights dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {canToggleMode && accountModeContext && onSwitchAccountMode && (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Committee Officer Account Toggle
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Switch between your personal SACCO member account and your {accountModeContext.committeeRole} management account.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                disabled={isSwitchingAccountMode}
                onClick={() => onSwitchAccountMode('member')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-semibold transition disabled:opacity-60 ${
                  activeMode === 'member'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>Member Account ({memberRightsCount}/10)</span>
              </button>
              <button
                type="button"
                disabled={isSwitchingAccountMode}
                onClick={() => onSwitchAccountMode('management')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-semibold transition disabled:opacity-60 ${
                  activeMode === 'management'
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{accountModeContext.committeeRole} ({committeeRightsCount}/10)</span>
              </button>
            </div>
          </div>
        )}

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>How Navigation Works for Your Account</span>
          </div>
          <p>
            {resolved.isSystemAdmin
              ? 'Your System Administrator account has full access to manage member rights, approvals, finances, and governance settings.'
              : resolved.isCommittee
                ? 'As a SACCO Leadership Committee officer, you can use all personal member tools (savings, loans, passbook, welfare, voting) plus the committee review duties assigned to your role.'
                : canToggleMode
                  ? 'You are currently in your Personal Member Account. You can manage your own savings, loans, welfare claims, voting, and individual reports while management permissions are paused.'
                  : 'Your member portal lets you save, apply for loans, submit welfare claims, vote, inspect investments, and download your personal statements while protecting private member records.'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono">Ctrl+K</kbd> or{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono">⌘K</kbd> anytime to search records or jump straight to a tool.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Enabled for You ({enabledDefs.length})
            </h4>
            <div className="space-y-2">
              {enabledDefs.map((def) => (
                <div
                  key={def.key}
                  className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs"
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{def.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    {def.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Restricted to Authorized Officers ({restrictedDefs.length})
            </h4>
            {restrictedDefs.length === 0 ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                All SACCO administrative and governance permissions are enabled for your account.
              </div>
            ) : (
              <div className="space-y-2">
                {restrictedDefs.map((def) => (
                  <div
                    key={def.key}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 text-xs"
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{def.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {def.description}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          {resolved.isSystemAdmin && onOpenMemberRightsPanel ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMemberRightsPanel();
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 transition"
            >
              Manage Member Rights Panel
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Access permissions are managed by the SACCO System Administrator.
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
