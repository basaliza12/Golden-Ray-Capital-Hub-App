import React, { useMemo, useState } from 'react';
import {
  COMMITTEE_ROLES,
  DirectoryMemberEntry,
  Member,
  MemberRole,
  MemberShareTier,
  ShareTier,
  SHARE_TIERS,
} from '../types';
import {
  Contact,
  Search,
  Phone,
  MessageSquare,
  Mail,
  ShieldCheck,
  Award,
  Calendar,
  Users,
  Filter,
  Copy,
  Check,
  X,
  ArrowUpDown,
  UserCheck,
  Clock,
  PauseCircle,
  Ban,
} from 'lucide-react';
import { formatLastSeenOnline } from '../utils/presenceFormat';
import { resolveNameParts } from '../utils/nameParts';
import { formatStatusDateHuman, formatStatusDateTimeHuman } from '../utils/memberStatus';

interface MembersDirectoryTabProps {
  members: Member[];
  directoryMembers?: DirectoryMemberEntry[];
  currentMember: Member;
  onOpenMailbox?: () => void;
}

interface UnifiedDirectoryCard {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  role: Member['role'];
  tier: MemberShareTier;
  admissionNo?: string;
  phone: string;
  email: string;
  joinedDate?: string;
  status: Member['status'];
  suspendedAt?: string;
  suspendedUntil?: string;
  blacklistedAt?: string;
  avatarUrl?: string;
  isOnline?: boolean;
  lastSeenAt?: string;
  occupation?: string;
  address?: string;
}

const STATUS_GROUP_META: Array<{
  status: Member['status'];
  title: string;
  subtitle: string;
}> = [
  {
    status: 'Active',
    title: 'Active Members',
    subtitle: 'Full SACCO standing with active portal login, savings, loan, and voting access.',
  },
  {
    status: 'Pending',
    title: 'Pending Members',
    subtitle: 'Enrolled profiles awaiting activation or clearance before portal login is enabled.',
  },
  {
    status: 'Suspended',
    title: 'Suspended Members',
    subtitle: 'Temporarily restricted from portal access during the indicated suspension period.',
  },
  {
    status: 'Blacklisted',
    title: 'Blacklisted Members',
    subtitle: 'Permanently barred from SACCO portal access from the indicated effective date.',
  },
];

export const MembersDirectoryTab: React.FC<MembersDirectoryTabProps> = ({
  members,
  directoryMembers = [],
  currentMember,
  onOpenMailbox,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Member['status']>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'COMMITTEE' | 'MEMBERS'>('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | ShareTier>('ALL');
  const [sortOption, setSortOption] = useState<
    'DEFAULT' | 'TIER_DESC' | 'TIER_ASC' | 'NAME_ASC' | 'NAME_DESC'
  >('DEFAULT');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tierRank = (tier: MemberShareTier): number => {
    switch (tier) {
      case 'DIAMOND':
        return 5;
      case 'PLATINUM':
        return 4;
      case 'GOLD':
        return 3;
      case 'SILVER':
        return 2;
      case 'BRONZE':
        return 1;
      default:
        return 0;
    }
  };

  const isSystemAdminViewer =
    currentMember.id === 'SYSADMIN' || currentMember.role === 'System Admin';

  const unifiedDirectory = useMemo<UnifiedDirectoryCard[]>(() => {
    const dirById = new Map<string, DirectoryMemberEntry>();
    for (const d of directoryMembers) {
      if (isSystemAdminViewer || (d.id !== 'SYSADMIN' && d.role !== 'System Admin')) {
        dirById.set(d.id, d);
      }
    }

    const memberById = new Map<string, Member>();
    for (const m of members) {
      if (isSystemAdminViewer || (m.id !== 'SYSADMIN' && m.role !== 'System Admin')) {
        memberById.set(m.id, m);
      }
    }

    // In the Admin Console only, always surface the admin account as a member card preview
    if (isSystemAdminViewer && !memberById.has(currentMember.id)) {
      memberById.set(currentMember.id, {
        ...currentMember,
        admissionNo: currentMember.admissionNo || 'SYS-ADMIN',
      });
    }

    const allIds = Array.from(new Set([...memberById.keys(), ...dirById.keys()]));

    return allIds
      .map((id): UnifiedDirectoryCard | null => {
        const m = memberById.get(id);
        const d = dirById.get(id);
        if (!m && !d) return null;

        const rawPhone =
          m && m.phone && !m.phone.toLowerCase().includes('confidential')
            ? m.phone
            : d?.phone || m?.phone || '';
        const rawEmail =
          m && m.email && !m.email.toLowerCase().includes('confidential')
            ? m.email
            : d?.email || m?.email || '';

        return {
          id,
          name: m?.name || d?.name || id,
          firstName: m?.firstName || d?.firstName,
          middleName: m?.middleName || d?.middleName,
          surname: m?.surname || d?.surname,
          role: m?.role || d?.role || 'Member',
          tier: m?.tier || d?.tier || 'BRONZE',
          admissionNo: m?.admissionNo || d?.admissionNo,
          phone: rawPhone,
          email: rawEmail,
          joinedDate: m?.joinedDate || d?.joinedDate,
          status: m?.status || d?.status || 'Active',
          suspendedAt: m?.suspendedAt || d?.suspendedAt,
          suspendedUntil: m?.suspendedUntil || d?.suspendedUntil,
          blacklistedAt: m?.blacklistedAt || d?.blacklistedAt,
          avatarUrl: m?.avatarUrl,
          isOnline: m?.isOnline,
          lastSeenAt: m?.lastSeenAt,
          occupation: m?.occupation,
          address: m?.address,
        };
      })
      .filter((item): item is UnifiedDirectoryCard => item !== null)
      .sort((a, b) => {
        const aComm = COMMITTEE_ROLES.includes(a.role as MemberRole) ? 0 : 1;
        const bComm = COMMITTEE_ROLES.includes(b.role as MemberRole) ? 0 : 1;
        if (aComm !== bComm) return aComm - bComm;
        return a.name.localeCompare(b.name);
      });
  }, [members, directoryMembers, isSystemAdminViewer, currentMember]);

  const statusCounts = useMemo(() => {
    const counts: Record<Member['status'], number> = {
      Active: 0,
      Pending: 0,
      Suspended: 0,
      Blacklisted: 0,
    };
    for (const m of unifiedDirectory) {
      counts[m.status] = (counts[m.status] || 0) + 1;
    }
    return counts;
  }, [unifiedDirectory]);

  const tierCounts = useMemo(() => {
    const counts: Record<ShareTier, number> = {
      DIAMOND: 0,
      PLATINUM: 0,
      GOLD: 0,
      SILVER: 0,
      BRONZE: 0,
    };
    for (const m of unifiedDirectory) {
      if (m.tier in counts) {
        counts[m.tier as ShareTier] += 1;
      }
    }
    return counts;
  }, [unifiedDirectory]);

  const filteredDirectory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = unifiedDirectory.filter((entry) => {
      if (statusFilter !== 'ALL' && entry.status !== statusFilter) return false;
      const isComm = COMMITTEE_ROLES.includes(entry.role as MemberRole);
      if (roleFilter === 'COMMITTEE' && !isComm) return false;
      if (roleFilter === 'MEMBERS' && isComm) return false;
      if (tierFilter !== 'ALL' && entry.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q) ||
        entry.role.toLowerCase().includes(q) ||
        entry.status.toLowerCase().includes(q) ||
        (entry.admissionNo || '').toLowerCase().includes(q) ||
        entry.phone.toLowerCase().includes(q) ||
        entry.email.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortOption === 'TIER_DESC') {
        const diff = tierRank(b.tier) - tierRank(a.tier);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      }
      if (sortOption === 'TIER_ASC') {
        const diff = tierRank(a.tier) - tierRank(b.tier);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      }
      if (sortOption === 'NAME_ASC') {
        return a.name.localeCompare(b.name);
      }
      if (sortOption === 'NAME_DESC') {
        return b.name.localeCompare(a.name);
      }
      // DEFAULT: Committee first, then name
      const aComm = COMMITTEE_ROLES.includes(a.role as MemberRole) ? 0 : 1;
      const bComm = COMMITTEE_ROLES.includes(b.role as MemberRole) ? 0 : 1;
      if (aComm !== bComm) return aComm - bComm;
      return a.name.localeCompare(b.name);
    });
  }, [unifiedDirectory, searchTerm, statusFilter, roleFilter, tierFilter, sortOption]);

  const segregatedSections = useMemo(() => {
    const groupsToShow =
      statusFilter === 'ALL'
        ? STATUS_GROUP_META
        : STATUS_GROUP_META.filter((g) => g.status === statusFilter);

    return groupsToShow
      .map((meta) => ({
        ...meta,
        items: filteredDirectory.filter((m) => m.status === meta.status),
      }))
      .filter((section) => statusFilter !== 'ALL' || section.items.length > 0);
  }, [filteredDirectory, statusFilter]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      statusFilter !== 'ALL' ||
      roleFilter !== 'ALL' ||
      tierFilter !== 'ALL' ||
      sortOption !== 'DEFAULT'
  );

  const onlineCount = unifiedDirectory.filter((m) => m.isOnline && m.status === 'Active').length;
  const committeeCount = unifiedDirectory.filter((m) =>
    COMMITTEE_ROLES.includes(m.role as MemberRole)
  ).length;

  const sanitizeTel = (phone: string) => phone.replace(/[^+\d]/g, '');

  const handleCopyContact = (entry: UnifiedDirectoryCard) => {
    const text = `${entry.name} (${entry.id}) [${entry.status}] | Phone: ${entry.phone || 'N/A'} | Email: ${entry.email || 'N/A'}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(entry.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === entry.id ? null : prev));
    }, 2200);
  };

  const renderStatusIcon = (status: Member['status']) => {
    switch (status) {
      case 'Active':
        return <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'Pending':
        return <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'Suspended':
        return <PauseCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'Blacklisted':
        return <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    }
  };

  const renderStatusBadgeClass = (status: Member['status']) => {
    switch (status) {
      case 'Active':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
      case 'Pending':
        return 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30';
      case 'Suspended':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';
      case 'Blacklisted':
        return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
              <Contact className="w-5 h-5 mr-2 text-amber-500" />
              <span>SACCO Members Directory</span>
            </h2>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              · {statusCounts.Active} Active
            </span>
            {statusCounts.Pending > 0 && (
              <span className="text-xs font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                · {statusCounts.Pending} Pending
              </span>
            )}
            {statusCounts.Suspended > 0 && (
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                · {statusCounts.Suspended} Suspended
              </span>
            )}
            {statusCounts.Blacklisted > 0 && (
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                · {statusCounts.Blacklisted} Blacklisted
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Members are segregated by account standing (Active, Pending, Suspended, Blacklisted). Tap any active phone or email link to reach a member.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="grid grid-cols-3 gap-2.5 text-center shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Total</span>
              <span className="text-sm font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                {unifiedDirectory.length}
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Committee</span>
              <span className="text-sm font-extrabold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                {committeeCount}
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Online</span>
              <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {onlineCount}
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const escapeCsv = (val: string) => {
                  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
                  return `"${safe.replace(/"/g, '""')}"`;
                };
                const headers = [
                  'Member ID',
                  'First Name',
                  'Middle Name',
                  'Surname',
                  'Role',
                  'Tier',
                  'Admission No',
                  'Phone',
                  'Email',
                  'Status',
                  'Suspension / Blacklist Date',
                  'Joined Date',
                ];
                const rows = filteredDirectory.map((m) => {
                  const nameParts = resolveNameParts(m);
                  const statusDateNote =
                    m.status === 'Suspended'
                      ? `${m.suspendedAt || ''}${m.suspendedUntil ? ` until ${m.suspendedUntil}` : ''}`
                      : m.status === 'Blacklisted'
                        ? m.blacklistedAt || ''
                        : '';
                  return [
                    escapeCsv(m.id),
                    escapeCsv(nameParts.firstName),
                    escapeCsv(nameParts.middleName),
                    escapeCsv(nameParts.surname),
                    escapeCsv(m.role),
                    escapeCsv(m.tier),
                    escapeCsv(m.admissionNo || ''),
                    escapeCsv(m.phone || ''),
                    escapeCsv(m.email || ''),
                    escapeCsv(m.status),
                    escapeCsv(statusDateNote),
                    escapeCsv(m.joinedDate || ''),
                  ];
                });
                const csvContent =
                  'data:text/csv;charset=utf-8,' +
                  [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
                const encodedUri = encodeURI(csvContent);
                const link = document.createElement('a');
                link.setAttribute('href', encodedUri);
                link.setAttribute(
                  'download',
                  `Golden_Ray_Members_Directory_${new Date().toISOString().split('T')[0]}.csv`
                );
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center space-x-1 shadow transition whitespace-nowrap"
              title="Export filtered directory to CSV"
            >
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Status Segregation Tabs + Search & Filters */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
        {/* Segregated Account Status Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
            Account Status:
          </span>
          {(
            [
              { id: 'ALL', label: 'All Segregated', count: unifiedDirectory.length },
              { id: 'Active', label: 'Active', count: statusCounts.Active },
              { id: 'Pending', label: 'Pending', count: statusCounts.Pending },
              { id: 'Suspended', label: 'Suspended', count: statusCounts.Suspended },
              { id: 'Blacklisted', label: 'Blacklisted', count: statusCounts.Blacklisted },
            ] as const
          ).map((tab) => {
            const isSelected = statusFilter === tab.id;
            const selectedStyle =
              tab.id === 'Active'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : tab.id === 'Pending'
                  ? 'bg-sky-600 text-white border-sky-600'
                  : tab.id === 'Suspended'
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : tab.id === 'Blacklisted'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white';

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition whitespace-nowrap ${
                  isSelected
                    ? selectedStyle
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                }`}
              >
                {tab.id !== 'ALL' && !isSelected && renderStatusIcon(tab.id)}
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected ? 'opacity-90' : 'text-slate-400'
                  }`}
                >
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by member name, ID, role, status, phone, or email..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center space-x-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'COMMITTEE', label: 'Committee' },
                  { id: 'MEMBERS', label: 'General Members' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRoleFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    roleFilter === opt.id
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center space-x-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <select
                aria-label="Sort members"
                value={sortOption}
                onChange={(e) =>
                  setSortOption(
                    e.target.value as 'DEFAULT' | 'TIER_DESC' | 'TIER_ASC' | 'NAME_ASC' | 'NAME_DESC'
                  )
                }
                className="bg-transparent font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="DEFAULT">Sort: Committee First</option>
                <option value="TIER_DESC">Tier: Highest First</option>
                <option value="TIER_ASC">Tier: Lowest First</option>
                <option value="NAME_ASC">Name: A → Z</option>
                <option value="NAME_DESC">Name: Z → A</option>
              </select>
            </div>
          </div>
        </div>

        {/* Savings Tier Filter Chips */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
              <Filter className="w-3.5 h-3.5 text-amber-500" />
              <span>Savings Tier:</span>
            </span>
            <button
              type="button"
              onClick={() => setTierFilter('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                tierFilter === 'ALL'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
              }`}
            >
              All Tiers ({unifiedDirectory.length})
            </button>
            {(['PLATINUM', 'GOLD', 'SILVER', 'BRONZE', 'DIAMOND'] as ShareTier[]).map((t) => {
              const isSelected = tierFilter === t;
              const dotClass =
                t === 'DIAMOND'
                  ? 'bg-cyan-500'
                  : t === 'PLATINUM'
                    ? 'bg-purple-500'
                    : t === 'GOLD'
                      ? 'bg-amber-500'
                      : t === 'SILVER'
                        ? 'bg-slate-400'
                        : 'bg-orange-600';
              const activeClass =
                t === 'DIAMOND'
                  ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                  : t === 'PLATINUM'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                    : t === 'GOLD'
                      ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                      : t === 'SILVER'
                        ? 'bg-slate-500 text-white border-slate-500 shadow-sm'
                        : 'bg-orange-700 text-white border-orange-700 shadow-sm';
              const label = t.charAt(0) + t.slice(1).toLowerCase();
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition ${
                    isSelected
                      ? activeClass
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-500/40'
                  }`}
                  title={`${label} Tier — UGX ${SHARE_TIERS[t].amount.toLocaleString()} / week`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white/90' : dotClass}`}
                  />
                  <span>{label}</span>
                  <span className={`font-mono text-[11px] tabular-nums ${isSelected ? 'opacity-90' : 'text-slate-400'}`}>
                    ({tierCounts[t]})
                  </span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setRoleFilter('ALL');
                setTierFilter('ALL');
                setSortOption('DEFAULT');
              }}
              className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Segregated Directory Sections */}
      {filteredDirectory.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl p-12 text-center border border-slate-200 dark:border-slate-800 space-y-2">
          <Users className="w-9 h-9 text-amber-500/70 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            No Matching Members Found
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adjust your search text or status/role/tier filter to view directory contacts.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {segregatedSections.map((section) => (
            <section key={section.status} className="space-y-3.5">
              {/* Segregated Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="flex items-start sm:items-center gap-2.5">
                  <div className="mt-0.5 sm:mt-0 shrink-0">{renderStatusIcon(section.status)}</div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {section.title}
                      </h3>
                      <span
                        className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border tabular-nums ${renderStatusBadgeClass(
                          section.status
                        )}`}
                      >
                        {section.items.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {section.subtitle}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cards Grid for Status Group */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {section.items.map((entry) => {
                  const isComm = COMMITTEE_ROLES.includes(entry.role as MemberRole);
                  const hasCallablePhone =
                    Boolean(entry.phone) && !entry.phone.toLowerCase().includes('confidential');
                  const hasEmailable =
                    Boolean(entry.email) && !entry.email.toLowerCase().includes('confidential');
                  const isMe = entry.id === currentMember.id;
                  const telValue = sanitizeTel(entry.phone);

                  return (
                    <div
                      key={entry.id}
                      className={`bg-white dark:bg-slate-900 rounded-xl p-5 border transition flex flex-col justify-between space-y-4 ${
                        entry.status === 'Blacklisted'
                          ? 'border-rose-300 dark:border-rose-900/60'
                          : entry.status === 'Suspended'
                            ? 'border-amber-300 dark:border-amber-900/60'
                            : entry.status === 'Pending'
                              ? 'border-sky-300 dark:border-sky-900/60'
                              : 'border-slate-200 dark:border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Identity Row */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center space-x-3 min-w-0">
                            {entry.avatarUrl && entry.avatarUrl.startsWith('data:image/') ? (
                              <img
                                src={entry.avatarUrl}
                                alt={entry.name}
                                referrerPolicy="no-referrer"
                                className="w-12 h-12 rounded-xl object-cover border border-amber-500/40 shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black text-base flex items-center justify-center shrink-0 border border-amber-500/25">
                                {entry.name
                                  .split(' ')
                                  .slice(0, 2)
                                  .map((w) => w.charAt(0))
                                  .join('')
                                  .toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                  {entry.name}
                                </h4>
                                {isMe && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300">
                                    You
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono text-slate-400 truncate tabular-nums">
                                {entry.id}
                                {entry.admissionNo ? ` • Adm ${entry.admissionNo}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${renderStatusBadgeClass(
                                entry.status
                              )}`}
                            >
                              {renderStatusIcon(entry.status)}
                              <span>{entry.status}</span>
                            </span>
                            {entry.status === 'Active' && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  entry.isOnline
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {entry.isOnline ? 'Online now' : 'Offline'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Role & Tier Metadata */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center space-x-1 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                              isComm
                                ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/25'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {isComm && <ShieldCheck className="w-3 h-3" />}
                            <span>{entry.role}</span>
                          </span>
                          <span className="inline-flex items-center space-x-1 text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            <Award className="w-3 h-3" />
                            <span>{entry.tier === '0' ? 'Admin Preview' : `${entry.tier} Tier`}</span>
                          </span>
                          {entry.joinedDate && (
                            <span className="inline-flex items-center space-x-1 text-[11px] text-slate-500 dark:text-slate-400 ml-auto font-mono tabular-nums">
                              <Calendar className="w-3 h-3" />
                              <span>{entry.joinedDate}</span>
                            </span>
                          )}
                        </div>

                        {/* Status Period / Effective Date Notice for Restricted Accounts */}
                        {entry.status === 'Suspended' && (
                          <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                            <div className="font-bold">Portal Access Suspended</div>
                            <div className="font-mono text-[10px] tabular-nums">
                              From: {entry.suspendedAt ? formatStatusDateTimeHuman(entry.suspendedAt) : 'Active suspension'}
                              {entry.suspendedUntil
                                ? ` · Until: ${formatStatusDateTimeHuman(entry.suspendedUntil)}`
                                : ' · Indefinite'}
                            </div>
                          </div>
                        )}
                        {entry.status === 'Blacklisted' && (
                          <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-800 dark:text-rose-300 space-y-0.5">
                            <div className="font-bold">Account Blacklisted</div>
                            <div className="font-mono text-[10px] tabular-nums">
                              Effective Date: {entry.blacklistedAt ? formatStatusDateHuman(entry.blacklistedAt) : 'On record'}
                            </div>
                          </div>
                        )}
                        {entry.status === 'Pending' && (
                          <div className="px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-800 dark:text-sky-300">
                            Pending activation — login disabled until status is set to Active.
                          </div>
                        )}

                        {/* Direct Hyperlinked Contact Details */}
                        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-2 min-w-0">
                              <Phone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              {hasCallablePhone ? (
                                <a
                                  href={`tel:${telValue}`}
                                  className="font-mono font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-500 underline decoration-dotted truncate"
                                  title={`Call ${entry.name}`}
                                >
                                  {entry.phone}
                                </a>
                              ) : (
                                <span className="text-slate-400 italic">Phone confidential</span>
                              )}
                            </div>
                            {hasCallablePhone && (
                              <button
                                type="button"
                                onClick={() => handleCopyContact(entry)}
                                className="text-slate-400 hover:text-amber-500 p-1 rounded transition"
                                title="Copy contact info"
                              >
                                {copiedId === entry.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          <div className="flex items-center space-x-2 min-w-0">
                            <Mail className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            {hasEmailable ? (
                              <a
                                href={`mailto:${entry.email}`}
                                className="text-slate-600 dark:text-slate-300 hover:text-amber-500 underline decoration-dotted truncate"
                                title={`Email ${entry.name}`}
                              >
                                {entry.email}
                              </a>
                            ) : (
                              <span className="text-slate-400 italic">Email not listed</span>
                            )}
                          </div>

                          {entry.lastSeenAt && entry.status === 'Active' && (
                            <p className="text-[10px] font-mono text-slate-400">
                              {formatLastSeenOnline(entry.lastSeenAt, entry.isOnline)}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* System Redirect Contact Actions */}
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2">
                        {hasCallablePhone ? (
                          <a
                            href={`tel:${telValue}`}
                            className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 text-xs font-bold transition"
                            title={`Dial ${entry.phone}`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call</span>
                          </a>
                        ) : (
                          <span className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/50 text-slate-400 text-xs font-semibold cursor-not-allowed">
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call</span>
                          </span>
                        )}

                        {hasCallablePhone ? (
                          <a
                            href={`sms:${telValue}`}
                            className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500 text-sky-600 dark:text-sky-400 hover:text-white text-xs font-bold transition"
                            title={`Send SMS to ${entry.phone}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Text</span>
                          </a>
                        ) : (
                          <span className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/50 text-slate-400 text-xs font-semibold cursor-not-allowed">
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Text</span>
                          </span>
                        )}

                        {hasEmailable ? (
                          <button
                            type="button"
                            onClick={() => onOpenMailbox?.()}
                            className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-600 dark:text-amber-300 hover:text-slate-950 text-xs font-bold transition"
                            title={`Open App Mailbox for ${entry.email}`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </button>
                        ) : (
                          <span className="flex items-center justify-center space-x-1.5 py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/50 text-slate-400 text-xs font-semibold cursor-not-allowed">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
