import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccountModeContext,
  AdminViewContext,
  Member,
  PortalAccountMode,
  SACCONotification,
  SaccoContactInfo,
} from '../types';
import { resolveSaccoBrand } from '../utils/saccoLetterhead';
import {
  User,
  Bell,
  X,
  LogOut,
  ShieldCheck,
  Wifi,
  WifiOff,
  RefreshCw,
  BookOpen,
  ArrowLeftRight,
  Sun,
  Moon,
  Search,
  ChevronDown,
  KeyRound,
  Eye,
  Check,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { formatLastSeenOnline } from '../utils/presenceFormat';
import { countEnabledRights } from '../utils/memberRights';

interface NavbarProps {
  currentMember?: Member | null;
  isCommittee?: boolean;
  isPublicMode?: boolean;
  isOnline?: boolean;
  isOfflineSession?: boolean;
  pendingSyncCount?: number;
  isSyncing?: boolean;
  onManualSync?: () => void;
  notifications: SACCONotification[];
  onOpenAiAssistant?: () => void;
  onMarkNotificationRead: (id: string) => void;
  onOpenCredentials?: () => void;
  onLogout: () => void;
  onOpenPassbook?: () => void;
  adminViewContext?: AdminViewContext | null;
  onSwitchAdminView?: (memberId: string | null) => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onOpenQuickSearch?: () => void;
  onOpenMyRights?: () => void;
  accountModeContext?: AccountModeContext | null;
  onSwitchAccountMode?: (mode: PortalAccountMode) => void | Promise<void>;
  isSwitchingAccountMode?: boolean;
  onOpenStatusTracker?: () => void;
  saccoContactInfo?: SaccoContactInfo;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentMember,
  isCommittee = false,
  isPublicMode = false,
  isOnline = true,
  isOfflineSession = false,
  pendingSyncCount = 0,
  isSyncing = false,
  onManualSync,
  notifications,
  onMarkNotificationRead,
  onOpenCredentials,
  onLogout,
  onOpenPassbook,
  adminViewContext,
  onSwitchAdminView,
  theme = 'dark',
  onToggleTheme,
  onOpenQuickSearch,
  onOpenMyRights,
  accountModeContext,
  onSwitchAccountMode,
  isSwitchingAccountMode = false,
  onOpenStatusTracker,
  saccoContactInfo,
}) => {
  const brand = resolveSaccoBrand(saccoContactInfo);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showViewAsMenu, setShowViewAsMenu] = useState(false);
  const [viewAsMemberQuery, setViewAsMemberQuery] = useState('');
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const viewAsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setShowNotifications(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setShowAccountMenu(false);
      }
      if (viewAsRef.current && !viewAsRef.current.contains(target)) {
        setShowViewAsMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowAccountMenu(false);
        setShowViewAsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isSysAdmin =
    currentMember?.id === 'SYSADMIN' || currentMember?.role === 'System Admin';

  const visibleNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (n.targetMemberId && n.targetMemberId !== currentMember?.id && !isSysAdmin) {
        return false;
      }
      if (n.audience === 'committee' && !isCommittee && !isSysAdmin) {
        return false;
      }
      return true;
    });
  }, [notifications, currentMember?.id, isCommittee, isSysAdmin]);

  const unreadCount = visibleNotifications.filter((n) => !n.read).length;
  const onlineNow = isOnline && !isOfflineSession;
  const canToggleAccountMode = Boolean(accountModeContext?.canToggle && onSwitchAccountMode);
  const activeAccountMode: PortalAccountMode = accountModeContext?.activeMode || 'management';
  const committeeRightsCount = accountModeContext
    ? countEnabledRights(accountModeContext.committeeRights)
    : 0;
  const memberRightsCount = accountModeContext
    ? countEnabledRights(accountModeContext.memberRights)
    : 1;

  return (
    <header className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700/55 shadow-sm dark:shadow-[0_8px_24px_-12px_rgba(15,23,42,0.82),inset_0_-1px_0_rgba(148,163,184,0.06)] sticky top-0 z-40 print:hidden transition-colors">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Left Zone: Brand Mark & Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-tr from-amber-500 via-amber-400 to-amber-200 flex items-center justify-center text-slate-950 font-black text-sm tracking-tighter shrink-0 ring-1 ring-amber-400/40">
              {brand.monogram}
            </div>
            <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              {brand.shortName}
            </h1>
          </div>

          {/* Right Zone: Actions */}
          {isPublicMode ? (
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 px-2 py-1">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Offline</span>
                </span>
              )}
              {isOnline && pendingSyncCount > 0 && onManualSync && (
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-500 px-2.5 py-1.5 rounded-lg transition whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Sync ({pendingSyncCount})</span>
                </button>
              )}
              <PWAInstallButton />
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition"
                  title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-700" />
                  )}
                </button>
              )}
              <span className="hidden md:inline text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Applicant Portal
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-3.5 py-2 rounded-lg text-xs sm:text-sm transition whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                <span>Member Sign In</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              {/* Conditional Connectivity / Sync Indicator (only when offline or pending sync) */}
              {!isOnline ? (
                <span
                  className="inline-flex items-center gap-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap"
                  title="Changes made offline are saved locally and sync automatically when reconnected"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">
                    Offline{pendingSyncCount > 0 ? ` · ${pendingSyncCount}` : ''}
                  </span>
                </span>
              ) : pendingSyncCount > 0 && onManualSync ? (
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-70 text-slate-950 font-semibold px-2.5 py-1.5 rounded-lg text-xs transition whitespace-nowrap"
                  title="Sync offline changes to SACCO server"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : `Sync ${pendingSyncCount}`}</span>
                </button>
              ) : isOfflineSession ? (
                <span className="hidden lg:inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg whitespace-nowrap">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Cached</span>
                </span>
              ) : null}

              {/* Committee Member vs Management Account Mode Segmented Toggle */}
              {canToggleAccountMode && accountModeContext && onSwitchAccountMode && (
                <div
                  role="group"
                  aria-label="Switch between Member Account and Management Account"
                  className="hidden md:inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <button
                    type="button"
                    disabled={isSwitchingAccountMode}
                    onClick={() => onSwitchAccountMode('member')}
                    title={`Member Account (${memberRightsCount}/10 standard member rights)`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition whitespace-nowrap disabled:opacity-60 ${
                      activeAccountMode === 'member'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>Member</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSwitchingAccountMode}
                    onClick={() => onSwitchAccountMode('management')}
                    title={`Management Account (${accountModeContext.committeeRole} · ${committeeRightsCount}/10 rights)`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition whitespace-nowrap disabled:opacity-60 ${
                      activeAccountMode === 'management'
                        ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Management</span>
                  </button>
                </div>
              )}

              {/* Quick Search Trigger */}
              {onOpenQuickSearch && (
                <button
                  type="button"
                  onClick={onOpenQuickSearch}
                  className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium transition whitespace-nowrap"
                  title="Quick Search Members & Ledger (Ctrl+K or Cmd+K)"
                  aria-label="Quick Search Members & Ledger (Ctrl+K or Cmd+K)"
                >
                  <Search className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="hidden sm:inline text-slate-600 dark:text-slate-300">Search</span>
                  <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    ⌘K
                  </kbd>
                </button>
              )}

              {/* System Admin "View As" Role & Member Access Tester */}
              {adminViewContext?.isSystemAdmin && onSwitchAdminView && !isOfflineSession && (
                <div className="relative" ref={viewAsRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowViewAsMenu((prev) => !prev);
                      setShowNotifications(false);
                      setShowAccountMenu(false);
                    }}
                    aria-expanded={showViewAsMenu}
                    aria-label="View As SACCO Role or Member"
                    title="Test access rights by viewing portal as another SACCO role or member"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                      adminViewContext.isImpersonating
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-400 shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {adminViewContext.isImpersonating
                        ? `View As: ${adminViewContext.activeViewRole}`
                        : 'View As'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        showViewAsMenu ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showViewAsMenu && (
                    <div className="animate-fadeIn absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl shadow-slate-900/15 dark:shadow-black/50 p-3 z-50 space-y-3">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Admin Access Rights Tester
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Preview exact permissions for any SACCO role or member account.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowViewAsMenu(false)}
                          className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg transition"
                          aria-label="Close View As menu"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {adminViewContext.isImpersonating && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowViewAsMenu(false);
                            onSwitchAdminView(null);
                          }}
                          className="w-full flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-2 rounded-lg text-xs transition"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>Return to System Admin View</span>
                        </button>
                      )}

                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                          Test by SACCO Role
                        </p>
                        <div className="grid grid-cols-1 gap-1">
                          {[
                            {
                              role: 'Chairperson',
                              note: 'Executive · Signed Documents Vault access',
                            },
                            {
                              role: 'Vice Chairperson',
                              note: 'Executive · Signed Documents Vault access',
                            },
                            {
                              role: 'Secretary',
                              note: 'Executive · Signed Documents Vault access',
                            },
                            {
                              role: 'Treasurer',
                              note: 'Compliance Officer · Validates CoC/COI + Vault',
                            },
                            {
                              role: 'Coordinator',
                              note: 'Committee · No Signed Documents Vault access',
                            },
                            {
                              role: 'Member',
                              note: 'Standard Member · CoC & COI signing only',
                            },
                          ].map((opt) => {
                            const roleToken = `ROLE:${opt.role}`;
                            const isActiveRole =
                              adminViewContext.isImpersonating &&
                              (adminViewContext.activeViewId === roleToken ||
                                (adminViewContext.activeViewId.startsWith('PREVIEW-') &&
                                  adminViewContext.activeViewRole === opt.role));
                            return (
                              <button
                                key={opt.role}
                                type="button"
                                onClick={() => {
                                  setShowViewAsMenu(false);
                                  onSwitchAdminView(roleToken);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition border ${
                                  isActiveRole
                                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
                                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{opt.role}</p>
                                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    {opt.note}
                                  </p>
                                </div>
                                {isActiveRole && (
                                  <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {adminViewContext.availableMembers.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <div className="flex items-center justify-between px-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Test as Registered Member ({adminViewContext.availableMembers.length})
                            </p>
                          </div>
                          {adminViewContext.availableMembers.length > 4 && (
                            <input
                              type="text"
                              value={viewAsMemberQuery}
                              onChange={(e) => setViewAsMemberQuery(e.target.value)}
                              placeholder="Filter member by name, ID, or role..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          )}
                          <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                            {adminViewContext.availableMembers
                              .filter((m) => {
                                const q = viewAsMemberQuery.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  m.name.toLowerCase().includes(q) ||
                                  m.id.toLowerCase().includes(q) ||
                                  m.role.toLowerCase().includes(q)
                                );
                              })
                              .map((m) => {
                                const isActiveMember =
                                  adminViewContext.isImpersonating &&
                                  adminViewContext.activeViewId === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                      setShowViewAsMenu(false);
                                      onSwitchAdminView(m.id);
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition border ${
                                      isActiveMember
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
                                        : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold truncate">{m.name}</p>
                                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                        {m.id} · {m.role} · {m.status}
                                      </p>
                                    </div>
                                    {isActiveMember && (
                                      <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Notification Bell */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications((prev) => !prev);
                    setShowAccountMenu(false);
                    setShowViewAsMenu(false);
                  }}
                  aria-label="Toggle SACCO notifications"
                  className="relative p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition border border-slate-200 dark:border-slate-700"
                >
                  <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="animate-fadeIn absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl shadow-slate-900/15 dark:shadow-black/50 p-4 z-50 space-y-3">
                    <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2.5">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                        Notifications
                        {unreadCount > 0 && (
                          <span className="ml-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                            ({unreadCount} unread)
                          </span>
                        )}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowNotifications(false)}
                        className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-2">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-6">No notifications yet.</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={() => onMarkNotificationRead(n.id)}
                            className={`p-3 rounded-lg border text-xs cursor-pointer transition ${
                              n.read
                                ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                : 'bg-amber-500/10 border-amber-500/30 text-slate-900 dark:text-white'
                            }`}
                          >
                            <div className="flex justify-between items-start gap-2 mb-1">
                              <span className="font-semibold text-amber-700 dark:text-amber-400">
                                {n.title}
                              </span>
                              <span className="text-[10px] text-slate-500 font-mono tabular-nums shrink-0">
                                {n.date}
                              </span>
                            </div>
                            <p className="leading-relaxed">{n.message}</p>
                            {n.meta && n.meta.amountDue !== undefined && (
                              <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700/70 grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
                                <div className="bg-slate-100 dark:bg-slate-900/70 rounded px-1.5 py-1">
                                  <span className="block text-slate-500 dark:text-slate-400">Due</span>
                                  <span className="font-bold text-amber-600 dark:text-amber-300">
                                    {Math.round(n.meta.amountDue).toLocaleString()}
                                  </span>
                                </div>
                                <div className="bg-slate-100 dark:bg-slate-900/70 rounded px-1.5 py-1">
                                  <span className="block text-slate-500 dark:text-slate-400">Interest</span>
                                  <span className="font-bold text-emerald-600 dark:text-emerald-300">
                                    {Math.round(n.meta.interestAccrued || 0).toLocaleString()}
                                  </span>
                                </div>
                                <div className="bg-slate-100 dark:bg-slate-900/70 rounded px-1.5 py-1">
                                  <span className="block text-slate-500 dark:text-slate-400">Balance</span>
                                  <span className="font-bold text-slate-900 dark:text-white">
                                    {Math.round(n.meta.remainingBalance || 0).toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            )}
                            {canToggleAccountMode &&
                              accountModeContext &&
                              onSwitchAccountMode &&
                              activeAccountMode === 'member' &&
                              (n.meta?.requiresManagementAccount || n.audience === 'committee') && (
                                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700/70 flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                    {n.meta?.requiredRole
                                      ? `Requires ${n.meta.requiredRole} account`
                                      : 'Management Committee action'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isSwitchingAccountMode}
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      onMarkNotificationRead(n.id);
                                      setShowNotifications(false);
                                      await onSwitchAccountMode('management');
                                      onOpenStatusTracker?.();
                                    }}
                                    className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-2 py-1 rounded text-[10px] transition shrink-0"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                    <span>Switch to Management &amp; Approve</span>
                                  </button>
                                </div>
                              )}
                            {activeAccountMode === 'management' &&
                              n.meta?.applicationId &&
                              onOpenStatusTracker && (
                                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700/70 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onMarkNotificationRead(n.id);
                                      setShowNotifications(false);
                                      onOpenStatusTracker();
                                    }}
                                    className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline font-bold text-[10px]"
                                  >
                                    <span>Open in Application Tracker →</span>
                                  </button>
                                </div>
                              )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Account Dropdown Menu */}
              {currentMember && (
                <div className="relative" ref={accountRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu((prev) => !prev);
                      setShowNotifications(false);
                      setShowViewAsMenu(false);
                    }}
                    aria-expanded={showAccountMenu}
                    aria-label="Open account menu"
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-left transition"
                  >
                    <div className="w-6 h-6 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      {isCommittee ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <User className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="hidden sm:flex flex-col leading-tight min-w-0">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                        {currentMember.name}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                        {currentMember.role}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        showAccountMenu ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showAccountMenu && (
                    <div className="animate-fadeIn absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl shadow-slate-900/15 dark:shadow-black/50 p-2 z-50">
                      {/* Profile Summary Header */}
                      <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {currentMember.name}
                          </span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              onlineNow
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {onlineNow ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          {isSysAdmin
                            ? `System Governance · ${formatLastSeenOnline(currentMember.lastSeenAt, onlineNow)}`
                            : `${currentMember.id} · ${
                                activeAccountMode === 'member' && accountModeContext
                                  ? `Member View (${accountModeContext.committeeRole})`
                                  : currentMember.role
                              }`}
                        </p>
                      </div>

                      {/* Account Mode Switcher inside Menu (accessible on mobile & desktop) */}
                      {canToggleAccountMode && accountModeContext && onSwitchAccountMode && (
                        <div className="px-2 py-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                          <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            <span>Account View</span>
                            <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                              {activeAccountMode === 'management'
                                ? `${committeeRightsCount}/10 rights`
                                : `${memberRightsCount}/10 rights`}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <button
                              type="button"
                              disabled={isSwitchingAccountMode}
                              onClick={() => {
                                setShowAccountMenu(false);
                                onSwitchAccountMode('member');
                              }}
                              className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition disabled:opacity-60 ${
                                activeAccountMode === 'member'
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-sm'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <User className="w-3.5 h-3.5 shrink-0" />
                              <span>Member</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSwitchingAccountMode}
                              onClick={() => {
                                setShowAccountMenu(false);
                                onSwitchAccountMode('management');
                              }}
                              className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition disabled:opacity-60 ${
                                activeAccountMode === 'management'
                                  ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Management</span>
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="py-1.5 space-y-0.5">
                        {!isSysAdmin && onOpenPassbook && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAccountMenu(false);
                              onOpenPassbook();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
                          >
                            <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />
                            <span>Digital Passbook &amp; QR ID</span>
                          </button>
                        )}

                        {onOpenMyRights && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAccountMenu(false);
                              onOpenMyRights();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
                          >
                            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>My Role &amp; Access Rights</span>
                          </button>
                        )}

                        {onOpenCredentials && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAccountMenu(false);
                              onOpenCredentials();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
                          >
                            <KeyRound className="w-4 h-4 text-sky-500 shrink-0" />
                            <span>Password &amp; Passcode Security</span>
                          </button>
                        )}

                        {onToggleTheme && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleTheme();
                            }}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
                          >
                            <span className="flex items-center gap-2.5">
                              {theme === 'dark' ? (
                                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                              ) : (
                                <Moon className="w-4 h-4 text-slate-600 shrink-0" />
                              )}
                              <span>{theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}</span>
                            </span>
                          </button>
                        )}

                        <div className="px-2 pt-1">
                          <PWAInstallButton />
                        </div>
                      </div>

                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccountMenu(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition text-left"
                        >
                          <LogOut className="w-4 h-4 shrink-0" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Impersonation Active Banner */}
      {!isPublicMode &&
        adminViewContext?.isSystemAdmin &&
        adminViewContext.isImpersonating &&
        onSwitchAdminView &&
        !isOfflineSession && (
          <div className="border-t px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Admin Preview Mode — viewing as{' '}
                <strong className="text-amber-700 dark:text-amber-300">
                  {adminViewContext.activeViewName} ({adminViewContext.activeViewId})
                </strong>{' '}
                · {adminViewContext.activeViewRole}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSwitchAdminView(null)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-3 py-1 rounded-lg text-xs transition"
            >
              Return to Admin View
            </button>
          </div>
        )}

      {/* Committee Member Account Mode Active Strip */}
      {!isPublicMode &&
        canToggleAccountMode &&
        accountModeContext &&
        activeAccountMode === 'member' &&
        onSwitchAccountMode && (
          <div className="border-t px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-sky-500/10 border-sky-500/25 text-sky-900 dark:text-sky-100">
            <div className="flex items-center gap-2">
              <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                <strong>Personal Member Account</strong> active ({memberRightsCount}/10 member rights) —{' '}
                <span className="text-sky-800/90 dark:text-sky-200/90">
                  {accountModeContext.committeeRole} management rights ({committeeRightsCount}/10) are paused.
                </span>
              </span>
            </div>
            <button
              type="button"
              disabled={isSwitchingAccountMode}
              onClick={() => onSwitchAccountMode('management')}
              className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-semibold px-3 py-1 rounded-lg text-xs transition"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Switch to {accountModeContext.committeeRole} Account</span>
            </button>
          </div>
        )}
    </header>
  );
};

