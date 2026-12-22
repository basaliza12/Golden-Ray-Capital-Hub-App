import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  X,
  User,
  ArrowRight,
  BookOpen,
  Receipt,
  CreditCard,
  Building2,
  Wallet,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Member, Contribution, Loan } from '../types';

export interface QuickSearchActionItem {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  keywords?: string;
}

interface QuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  contributions: Contribution[];
  loans: Loan[];
  isCommittee?: boolean;
  currentMemberId?: string;
  includeSystemAdmin?: boolean;
  currentMemberProfile?: Member;
  quickActions?: QuickSearchActionItem[];
  onSelectQuickAction?: (actionId: string) => void;
  onSelectMember: (member: Member) => void;
  onSelectContribution: (contrib: Contribution) => void;
  onSelectLoan?: (loan: Loan) => void;
  onOpenPassbook?: (member: Member) => void;
}

type SearchCategory = 'all' | 'actions' | 'members' | 'contributions' | 'loans';

interface SearchResultItem {
  id: string;
  type: 'action' | 'member' | 'contribution' | 'loan';
  title: string;
  subtitle: string;
  meta: string;
  amount?: string;
  badge?: string;
  badgeColor?: string;
  actionId?: string;
  rawMember?: Member;
  rawContribution?: Contribution;
  rawLoan?: Loan;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  isOpen,
  onClose,
  members,
  contributions,
  loans,
  isCommittee = false,
  currentMemberId,
  includeSystemAdmin = false,
  currentMemberProfile,
  quickActions = [],
  onSelectQuickAction,
  onSelectMember,
  onSelectContribution,
  onSelectLoan,
  onOpenPassbook,
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<SearchCategory>('all');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Auto-focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setActiveCategory('all');
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
    }
  }, [isOpen]);

  const formatUGX = (val: number) => `UGX ${Math.round(val).toLocaleString()}`;

  const searchableMembers = useMemo(() => {
    const base = members.filter(
      (m) => includeSystemAdmin || (m.id !== 'SYSADMIN' && m.role !== 'System Admin')
    );
    if (
      includeSystemAdmin &&
      currentMemberProfile &&
      !base.some((m) => m.id === currentMemberProfile.id)
    ) {
      return [
        { ...currentMemberProfile, admissionNo: currentMemberProfile.admissionNo || 'SYS-ADMIN' },
        ...base,
      ];
    }
    return base;
  }, [members, includeSystemAdmin, currentMemberProfile]);

  // Filtered & Ranked Results
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    // Quick Action / Navigation matches (strictly scoped to user's permitted actions passed in)
    const actionItems: SearchResultItem[] = quickActions
      .filter((a) => {
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          a.subtitle.toLowerCase().includes(q) ||
          (a.badge || '').toLowerCase().includes(q) ||
          (a.keywords || '').toLowerCase().includes(q)
        );
      })
      .map((a) => ({
        id: `action-${a.id}`,
        type: 'action' as const,
        title: a.title,
        subtitle: a.subtitle,
        meta: 'Shortcut · Jump directly to this tool',
        badge: a.badge || 'GO TO',
        badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
        actionId: a.id,
      }));

    // Member matches
    const memberItems: SearchResultItem[] = searchableMembers
      .filter((m) => {
        if (!q) return true;
        const nameMatch = (m.name || '').toLowerCase().includes(q);
        const idMatch = (m.id || '').toLowerCase().includes(q);
        const roleMatch = (m.role || '').toLowerCase().includes(q);
        const tierMatch = (m.tier || '').toLowerCase().includes(q);
        const phoneMatch = (m.phone || '').toLowerCase().includes(q);
        const emailMatch = (m.email || '').toLowerCase().includes(q);
        const statusMatch = (m.status || '').toLowerCase().includes(q);
        return nameMatch || idMatch || roleMatch || tierMatch || phoneMatch || emailMatch || statusMatch;
      })
      .map((m) => {
        const canSeeShares = isCommittee || m.id === currentMemberId || !m.isConfidentialMasked;
        return {
          id: `member-${m.id}`,
          type: 'member' as const,
          title: m.name,
          subtitle: `${m.role} · ${m.tier || 'STANDARD'} TIER · ID: ${m.id}`,
          meta: `${m.status || 'Active'} · ${m.phone || 'Directory Profile'}`,
          amount: canSeeShares && m.sharesTotal ? formatUGX(m.sharesTotal) : undefined,
          badge: m.tier || 'MEMBER',
          badgeColor:
            m.tier === 'DIAMOND'
              ? 'text-cyan-500 bg-cyan-500/10'
              : m.tier === 'PLATINUM'
                ? 'text-purple-500 bg-purple-500/10'
                : m.tier === 'GOLD'
                  ? 'text-amber-500 bg-amber-500/10'
                  : 'text-slate-500 bg-slate-500/10',
          rawMember: m,
        };
      });

    // Contribution Ledger matches
    const contributionItems: SearchResultItem[] = contributions
      .filter((c) => {
        if (!q) return true;
        const totalAmount = c.amountPaid ?? ((c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0));
        const nameMatch = (c.memberName || '').toLowerCase().includes(q);
        const memberIdMatch = (c.memberId || '').toLowerCase().includes(q);
        const idMatch = (c.id || '').toLowerCase().includes(q);
        const receiptMatch = (c.receiptNumber || '').toLowerCase().includes(q);
        const trxMatch = (c.transactionId || '').toLowerCase().includes(q);
        const dateMatch = (c.date || '').toLowerCase().includes(q);
        const modeMatch = (c.paymentMode || '').toLowerCase().includes(q);
        const statusMatch = (c.status || '').toLowerCase().includes(q);
        const descMatch = (c.paymentDescription || '').toLowerCase().includes(q);
        const voucherMatch = (c.voucherCategory || '').toLowerCase().includes(q);
        const amountMatch = totalAmount.toString().includes(q);
        return (
          nameMatch ||
          memberIdMatch ||
          idMatch ||
          receiptMatch ||
          trxMatch ||
          dateMatch ||
          modeMatch ||
          statusMatch ||
          descMatch ||
          voucherMatch ||
          amountMatch
        );
      })
      .map((c) => {
        const totalAmount = c.amountPaid ?? ((c.shareAmount || 0) + (c.insuranceAmount || 0) + (c.penaltyAmount || 0));
        return {
          id: `contrib-${c.id}`,
          type: 'contribution' as const,
          title: `${c.memberName} · ${c.date}`,
          subtitle: `Receipt: ${c.receiptNumber || c.id} · ${c.paymentMode || 'Direct Mobile Money'}`,
          meta: `Shares: ${formatUGX(c.shareAmount || 0)} · Insurance: ${formatUGX(c.insuranceAmount || 0)}${
            c.penaltyAmount ? ` · Penalty: ${formatUGX(c.penaltyAmount)}` : ''
          }`,
          amount: formatUGX(totalAmount),
          badge: c.status,
          badgeColor:
            c.status === 'Verified'
              ? 'text-emerald-500 bg-emerald-500/10'
              : c.status === 'Late'
                ? 'text-rose-500 bg-rose-500/10'
                : 'text-amber-500 bg-amber-500/10',
          rawContribution: c,
        };
      });

    // Loan matches
    const loanItems: SearchResultItem[] = loans
      .filter((l) => {
        if (!q) return true;
        const nameMatch = (l.borrowerName || '').toLowerCase().includes(q);
        const borrowerIdMatch = (l.borrowerId || '').toLowerCase().includes(q);
        const idMatch = (l.id || '').toLowerCase().includes(q);
        const purposeMatch = (l.purpose || '').toLowerCase().includes(q);
        const stageMatch = (l.workflowStage || '').toLowerCase().includes(q);
        const amountMatch = (l.amountRequested || 0).toString().includes(q);
        return nameMatch || borrowerIdMatch || idMatch || purposeMatch || stageMatch || amountMatch;
      })
      .map((l) => ({
        id: `loan-${l.id}`,
        type: 'loan' as const,
        title: `${l.borrowerName} · Loan ${l.id}`,
        subtitle: `${l.purpose || 'Personal Loan'} · ${l.workflowStage.replace(/_/g, ' ')}`,
        meta: `Requested: ${formatUGX(l.amountRequested || 0)} · Repaid: ${formatUGX(l.totalRepaid || 0)}`,
        amount: formatUGX(l.amountRequested || 0),
        badge: l.workflowStage.replace(/_/g, ' '),
        badgeColor:
          l.workflowStage === 'Completed'
            ? 'text-emerald-500 bg-emerald-500/10'
            : l.workflowStage === 'Processing_Form_Issued'
              ? 'text-purple-500 bg-purple-500/10'
              : 'text-amber-500 bg-amber-500/10',
        rawLoan: l,
      }));

    if (activeCategory === 'actions') return actionItems;
    if (activeCategory === 'members') return memberItems;
    if (activeCategory === 'contributions') return contributionItems;
    if (activeCategory === 'loans') return loanItems;

    // 'all' category: interleaved or grouped
    if (!q) {
      return [
        ...actionItems.slice(0, 5),
        ...memberItems.slice(0, 4),
        ...contributionItems.slice(0, 4),
        ...loanItems.slice(0, 3),
      ];
    }

    return [...actionItems, ...memberItems, ...contributionItems, ...loanItems];
  }, [query, activeCategory, quickActions, searchableMembers, contributions, loans, isCommittee, currentMemberId]);

  // Keep selected index within bounds
  useEffect(() => {
    if (selectedIndex >= results.length) {
      setSelectedIndex(Math.max(0, results.length - 1));
    }
  }, [results.length, selectedIndex]);

  // Scroll selected item into view
  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector(`[data-index="${selectedIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedIndex]);

  const handleSelectItem = (item: SearchResultItem) => {
    if (item.type === 'action' && item.actionId) {
      if (onSelectQuickAction) onSelectQuickAction(item.actionId);
      onClose();
    } else if (item.type === 'member' && item.rawMember) {
      onSelectMember(item.rawMember);
      onClose();
    } else if (item.type === 'contribution' && item.rawContribution) {
      onSelectContribution(item.rawContribution);
      onClose();
    } else if (item.type === 'loan' && item.rawLoan) {
      if (onSelectLoan) onSelectLoan(item.rawLoan);
      onClose();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : Math.max(0, results.length - 1)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handleSelectItem(results[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  const memberCount = searchableMembers.length;
  const contribCount = contributions.length;
  const loanCount = loans.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-start justify-center pt-12 sm:pt-20 p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl flex flex-col max-h-[85vh] overflow-hidden text-slate-900 dark:text-white"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Header Bar */}
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center space-x-3">
          <Search className="w-5 h-5 text-amber-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Jump to any page or search members, IDs, receipts, loans..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="flex-1 bg-transparent border-0 text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-0"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <div className="flex items-center space-x-1 shrink-0">
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                Esc
              </kbd>
            </div>
          )}
        </div>

        {/* Category Tabs */}
        <div className="px-3 sm:px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center space-x-1 overflow-x-auto text-xs">
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setSelectedIndex(0);
            }}
            className={`px-3 py-1.5 rounded-lg font-medium transition shrink-0 ${
              activeCategory === 'all'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Results
          </button>
          {quickActions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveCategory('actions');
                setSelectedIndex(0);
              }}
              className={`px-3 py-1.5 rounded-lg font-medium transition shrink-0 ${
                activeCategory === 'actions'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Shortcuts ({quickActions.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveCategory('members');
              setSelectedIndex(0);
            }}
            className={`px-3 py-1.5 rounded-lg font-medium transition shrink-0 ${
              activeCategory === 'members'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Members ({memberCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('contributions');
              setSelectedIndex(0);
            }}
            className={`px-3 py-1.5 rounded-lg font-medium transition shrink-0 ${
              activeCategory === 'contributions'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ledger ({contribCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('loans');
              setSelectedIndex(0);
            }}
            className={`px-3 py-1.5 rounded-lg font-medium transition shrink-0 ${
              activeCategory === 'loans'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Loans ({loanCount})
          </button>
        </div>

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 sm:p-3 divide-y divide-slate-100 dark:divide-slate-800/60 max-h-[55vh]">
          {results.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-2">
              <Search className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No matching records found
              </p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Try searching for a member name (e.g. Kato, Grace), member ID (e.g. GRCH-001), tier (Diamond, Gold), or transaction amount.
              </p>
            </div>
          ) : (
            results.map((item, index) => {
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={item.id}
                  data-index={index}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onClick={() => handleSelectItem(item)}
                  className={`p-3 rounded-xl cursor-pointer transition flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-amber-500/10 dark:bg-amber-500/15 border-amber-500/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start space-x-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        item.type === 'action'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : item.type === 'member'
                            ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                            : item.type === 'contribution'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                      }`}
                    >
                      {item.type === 'action' ? (
                        <Sparkles className="w-4 h-4" />
                      ) : item.type === 'member' ? (
                        <User className="w-4 h-4" />
                      ) : item.type === 'contribution' ? (
                        <Receipt className="w-4 h-4" />
                      ) : (
                        <CreditCard className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {item.title}
                        </span>
                        {item.badge && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 ${
                              item.badgeColor || 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.subtitle}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                        {item.meta}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    {item.amount && (
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {item.amount}
                      </span>
                    )}

                    {item.type === 'member' &&
                      item.rawMember &&
                      onOpenPassbook &&
                      (isCommittee || item.rawMember.id === currentMemberId) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPassbook(item.rawMember!);
                          onClose();
                        }}
                        className="hidden sm:inline-flex p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 transition"
                        title="Open Digital Passbook"
                      >
                        <BookOpen className="w-4 h-4" />
                      </button>
                    )}

                    <div
                      className={`p-1 rounded-lg text-slate-400 transition ${
                        isSelected ? 'text-amber-500 translate-x-0.5' : 'opacity-0 sm:opacity-40'
                      }`}
                    >
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Keyboard Navigation Footer */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-3">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {results.length} result{results.length === 1 ? '' : 's'}
            </span>
            <span className="hidden sm:inline text-slate-400">·</span>
            <span className="hidden sm:inline">Use shortcut anytime anywhere in portal</span>
          </div>
          <div className="flex items-center space-x-2.5 font-mono text-[10px]">
            <span className="flex items-center space-x-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold shadow-xs">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold shadow-xs">
                ↓
              </kbd>
              <span>navigate</span>
            </span>
            <span className="flex items-center space-x-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold shadow-xs">
                ↵
              </kbd>
              <span>select</span>
            </span>
            <span className="flex items-center space-x-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold shadow-xs">
                esc
              </kbd>
              <span>close</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
