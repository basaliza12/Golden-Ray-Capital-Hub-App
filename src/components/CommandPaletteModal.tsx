import React, { useEffect, useState } from 'react';
import { Member } from '../types';
import {
  Search,
  LayoutDashboard,
  Users,
  DollarSign,
  TrendingUp,
  Award,
  Vote,
  HeartHandshake,
  BookOpen,
  Calendar,
  Mail,
  FileText,
  Coins,
  ShieldAlert,
  ShieldCheck,
  QrCode,
  X,
  ArrowRight,
  FileSearch,
  Contact,
} from 'lucide-react';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tab: string) => void;
  onOpenDividendEngine: () => void;
  onOpenComplianceScanner: () => void;
  onOpenPassbook: (member: Member) => void;
  members: Member[];
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onSelectTab,
  onOpenDividendEngine,
  onOpenComplianceScanner,
  onOpenPassbook,
  members,
}) => {
  const [query, setQuery] = useState('');

  // Keyboard shortcut listener for Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const quickNavTabs = [
    { id: 'dashboard', label: 'Dashboard & Portfolio Overview', icon: LayoutDashboard },
    { id: 'performance', label: 'Member Activity Dashboard & Health Index', icon: TrendingUp },
    { id: 'loyalty', label: 'Member Loyalty Program & Milestone Badges', icon: Award },
    { id: 'members', label: 'Members Register & Digital QR IDs', icon: Users },
    { id: 'directory', label: 'Members Directory (Call, SMS & Email Contacts)', icon: Contact },
    { id: 'management_committee', label: 'Management Committee Directory', icon: Users },
    { id: 'member_rights', label: 'Member Rights Control Panel (SysAdmin)', icon: ShieldCheck },
    { id: 'membership_app', label: 'Membership Applications Desk', icon: Users },
    { id: 'status_tracker', label: 'Application Status Tracker (Membership & Loans)', icon: FileSearch },
    { id: 'contributions', label: 'Contributions, Savings & Mandates', icon: DollarSign },
    { id: 'vouchers', label: 'Payment Vouchers & Receipts', icon: FileText },
    { id: 'statements', label: 'Member & Full SACCO Financial Statements', icon: FileText },
    { id: 'investments', label: 'Investments, ROI & Equal Profit Distribution', icon: TrendingUp },
    { id: 'loans', label: 'Loans, Repayment Trends & Scenario Planner', icon: Award },
    { id: 'meetings', label: 'Meetings, QR Attendance Roll & 24h Alerts', icon: Calendar },
    { id: 'voting', label: 'Voting & Committee Elections (Secret Ballot)', icon: Vote },
    { id: 'welfare', label: 'Welfare Support Scheme & Expenditures', icon: HeartHandshake },
    { id: 'documents', label: 'Document Vault & Archives', icon: FileText },
    { id: 'constitution', label: 'SACCO Constitution & By-Laws', icon: BookOpen },
    { id: 'mailbox', label: 'Internal Member & Committee Mailbox', icon: Mail },
  ];

  const quickAutomations = [
    {
      id: 'compliance',
      label: 'Run Monthly Standing Order & Compliance Audit',
      desc: 'Monthly deadline check, grace period status, automated fine detection',
      icon: ShieldAlert,
      action: () => {
        onClose();
        onOpenComplianceScanner();
      },
    },
    {
      id: 'dividend',
      label: 'Open Annual Dividend & Patronage Distribution Engine',
      desc: 'Statutory 20% reserve, 10% retained, 70% member surplus allocation',
      icon: Coins,
      action: () => {
        onClose();
        onOpenDividendEngine();
      },
    },
  ];

  const filteredTabs = quickNavTabs.filter((t) =>
    t.label.toLowerCase().includes(query.toLowerCase())
  );

  const filteredMembers = query.trim().length > 1
    ? members
        .filter((m) => m.id !== 'SYSADMIN' && m.role !== 'System Admin')
        .filter(
          (m) =>
            m.name.toLowerCase().includes(query.toLowerCase()) ||
            m.id.toLowerCase().includes(query.toLowerCase()) ||
            m.phone.includes(query)
        )
        .slice(0, 5)
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-start justify-center pt-20 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Search Input Box */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center space-x-3">
          <Search className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, member name, or tab (e.g. 'Voting', 'Dividend')..."
            className="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-white focus:outline-none placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono"
          >
            ESC
          </button>
        </div>

        {/* Results Body */}
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
          {/* Section 1: Automations */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 mb-2 block">
              Automated SACCO Operations
            </span>
            <div className="space-y-1.5">
              {quickAutomations.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={a.action}
                    className="w-full p-2.5 rounded-xl hover:bg-amber-500/10 hover:border-amber-500/30 border border-transparent transition flex items-center justify-between group text-left"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="p-2 rounded-lg bg-amber-500/15 text-amber-500">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-500 transition">
                          {a.label}
                        </p>
                        <p className="text-[11px] text-slate-400">{a.desc}</p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-500 transition flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Member Quick Search & Digital Passbook */}
          {filteredMembers.length > 0 && (
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 block">
                Members &amp; Passbooks ({filteredMembers.length})
              </span>
              <div className="space-y-1">
                {filteredMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPassbook(m);
                    }}
                    className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center justify-between group text-left"
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-500 font-bold flex items-center justify-center text-xs">
                        {m.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-500">
                          {m.name}
                        </span>
                        <span className="text-[11px] text-slate-400 ml-2 font-mono">
                          {m.id} • Tier: {m.tier}
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-500 flex items-center space-x-1">
                      <QrCode className="w-3.5 h-3.5" />
                      <span>View Passbook</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Section 3: Navigation Tabs */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 block">
              Portal Tabs &amp; Services
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filteredTabs.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectTab(t.id);
                    }}
                    className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center space-x-2.5 text-left group"
                  >
                    <Icon className="w-4 h-4 text-slate-400 group-hover:text-amber-500 transition flex-shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white truncate">
                      {t.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Hint */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 flex justify-between items-center px-4">
          <span>Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono text-[10px]">Ctrl+K</kbd> anywhere to open Quick Search</span>
          <span>Golden Ray SACCO Portal</span>
        </div>
      </div>
    </div>
  );
};
