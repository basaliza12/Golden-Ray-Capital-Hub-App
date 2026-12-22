import React, { useMemo, useState } from 'react';
import { Member, Contribution, SACCONotification } from '../types';
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Send,
  Download,
  Users,
  Search,
  Filter,
  Check,
  RefreshCw,
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface ComplianceScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  contributions: Contribution[];
  onDispatchNotification?: (notification: SACCONotification) => void;
  onAddContribution?: (contribution: Contribution) => void;
}

export const ComplianceScannerModal: React.FC<ComplianceScannerModalProps> = ({
  isOpen,
  onClose,
  members,
  contributions,
  onDispatchNotification,
}) => {
  const currentDate = new Date();
  const currentMonthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const currentMonthPrefix = currentDate.toISOString().slice(0, 7); // e.g. "2026-12"

  const [filterStatus, setFilterStatus] = useState<'ALL' | 'COMPLIANT' | 'GRACE' | 'OVERDUE'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Active Members Analysis
  const memberAudit = useMemo(() => {
    const active = members.filter((m) => m.status === 'Active' && m.id !== 'SYSADMIN');

    return active.map((m) => {
      const monthContribs = contributions.filter(
        (c) => c.memberId === m.id && c.date.startsWith(currentMonthPrefix)
      );

      const totalSharePaid = monthContribs.reduce((sum, c) => sum + (c.shareAmount || 0), 0);
      const totalInsurancePaid = monthContribs.reduce((sum, c) => sum + (c.insuranceAmount || 0), 0);
      const hasPaidFullShare = totalSharePaid >= 50000;
      const hasPaidInsurance = totalInsurancePaid >= 20000;

      const isFullyCompliant = hasPaidFullShare && hasPaidInsurance;
      // In first 10 days of the month = Grace period, after 15th = Overdue
      const dayOfMonth = currentDate.getDate();
      const status: 'COMPLIANT' | 'GRACE' | 'OVERDUE' = isFullyCompliant
        ? 'COMPLIANT'
        : dayOfMonth <= 15
        ? 'GRACE'
        : 'OVERDUE';

      const penaltyDue = status === 'OVERDUE' ? 20000 : 0;

      return {
        member: m,
        totalSharePaid,
        totalInsurancePaid,
        status,
        penaltyDue,
        lastPaymentDate: monthContribs[0]?.date || 'None this cycle',
      };
    });
  }, [members, contributions, currentMonthPrefix, currentDate]);

  const compliantCount = memberAudit.filter((a) => a.status === 'COMPLIANT').length;
  const graceCount = memberAudit.filter((a) => a.status === 'GRACE').length;
  const overdueCount = memberAudit.filter((a) => a.status === 'OVERDUE').length;
  const healthIndex = Math.round((compliantCount / (memberAudit.length || 1)) * 100);

  // Filtered list
  const filteredAudit = useMemo(() => {
    return memberAudit.filter((a) => {
      const matchesFilter = filterStatus === 'ALL' || a.status === filterStatus;
      const matchesSearch =
        a.member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.member.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.member.phone.includes(searchTerm);
      return matchesFilter && matchesSearch;
    });
  }, [memberAudit, filterStatus, searchTerm]);

  // Batch Dispatch Payment Reminders
  const handleBatchDispatchReminders = () => {
    setIsDispatching(true);
    const nonCompliant = memberAudit.filter((a) => a.status !== 'COMPLIANT');

    if (onDispatchNotification) {
      onDispatchNotification({
        id: `NOTIF-COMPLIANCE-${Date.now().toString().slice(-4)}`,
        title: `⏰ Monthly Contribution Reminder (${currentMonthName})`,
        message: `Friendly SACCO compliance notice: Monthly share savings (UGX 50,000) and welfare fund (UGX 20,000) are due by the 10th to avoid late penalty fees.`,
        date: new Date().toISOString().split('T')[0],
        read: false,
        type: 'general',
        audience: 'all',
      });
    }

    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.7 },
      colors: ['#f59e0b', '#3b82f6'],
    });

    setIsDispatching(false);
    setActionNotice(
      `✓ Automated payment reminder alert successfully broadcast to all ${nonCompliant.length} pending members.`
    );
    setTimeout(() => setActionNotice(null), 5000);
  };

  // Export Compliance Audit CSV
  const handleDownloadCsv = () => {
    const headers = ['Member ID', 'Name', 'Phone', 'Tier', 'Share Paid (UGX)', 'Insurance Paid (UGX)', 'Compliance Status', 'Fine Due (UGX)', 'Last Payment Date'];
    const rows = memberAudit.map((a) => [
      a.member.id,
      `"${a.member.name}"`,
      a.member.phone,
      a.member.tier,
      a.totalSharePaid,
      a.totalInsurancePaid,
      a.status,
      a.penaltyDue,
      a.lastPaymentDate,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `GRCH_Compliance_Audit_${currentMonthPrefix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center">
              <ShieldAlert className="w-6 h-6 mr-2 text-amber-500" />
              Automated Monthly Standing Order &amp; Compliance Scanner
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Active cycle: <strong>{currentMonthName}</strong> • Due on 10th • Late fine UGX 20,000 beyond 15th
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white text-base p-1"
          >
            ✕
          </button>
        </div>

        {actionNotice && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold px-4 py-3 rounded-2xl flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Top Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800">
            <span className="text-slate-400 font-semibold uppercase text-[10px]">SACCO Health Score</span>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{healthIndex}%</p>
            <span className="text-[11px] text-emerald-500 font-semibold">{compliantCount} of {memberAudit.length} Compliant</span>
          </div>

          <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
            <span className="text-emerald-500 font-semibold uppercase text-[10px]">Fully Compliant</span>
            <p className="text-2xl font-black text-emerald-500 mt-1">{compliantCount}</p>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400">Paid Savings &amp; Welfare</span>
          </div>

          <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl">
            <span className="text-amber-500 font-semibold uppercase text-[10px]">Grace Period (Due 10th-15th)</span>
            <p className="text-2xl font-black text-amber-500 mt-1">{graceCount}</p>
            <span className="text-[11px] text-amber-600 dark:text-amber-400">Payment pending</span>
          </div>

          <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl">
            <span className="text-rose-500 font-semibold uppercase text-[10px]">Overdue &amp; Fined</span>
            <p className="text-2xl font-black text-rose-500 mt-1">{overdueCount}</p>
            <span className="text-[11px] text-rose-600 dark:text-rose-400">+UGX 20,000 fine incurred</span>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setFilterStatus('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filterStatus === 'ALL'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              All ({memberAudit.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('COMPLIANT')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filterStatus === 'COMPLIANT'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Compliant ({compliantCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('GRACE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filterStatus === 'GRACE'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Grace ({graceCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('OVERDUE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                filterStatus === 'OVERDUE'
                  ? 'bg-rose-500 text-white shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              Overdue ({overdueCount})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search member name or ID..."
              className="w-full sm:w-64 pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Audit Results Table */}
        <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-white dark:bg-slate-900 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Member</th>
                  <th className="p-3">Tier</th>
                  <th className="p-3">Share Paid</th>
                  <th className="p-3">Insurance Paid</th>
                  <th className="p-3">Compliance Status</th>
                  <th className="p-3">Fine Due</th>
                  <th className="p-3 text-right">Last Payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredAudit.map((a) => (
                  <tr key={a.member.id} className="hover:bg-slate-100/60 dark:hover:bg-slate-800/60">
                    <td className="p-3 font-bold text-slate-900 dark:text-white">
                      <span>{a.member.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 block">{a.member.id}</span>
                    </td>
                    <td className="p-3 font-semibold text-amber-500">{a.member.tier}</td>
                    <td className="p-3 font-mono">
                      UGX {a.totalSharePaid.toLocaleString()}
                    </td>
                    <td className="p-3 font-mono">
                      UGX {a.totalInsurancePaid.toLocaleString()}
                    </td>
                    <td className="p-3">
                      {a.status === 'COMPLIANT' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500">
                          <Check className="w-3 h-3" />
                          <span>100% Compliant</span>
                        </span>
                      ) : a.status === 'GRACE' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500">
                          <Clock className="w-3 h-3" />
                          <span>Grace Period</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Overdue</span>
                        </span>
                      )}
                    </td>
                    <td className="p-3 font-mono">
                      {a.penaltyDue > 0 ? (
                        <span className="text-rose-500 font-bold">UGX {a.penaltyDue.toLocaleString()}</span>
                      ) : (
                        <span className="text-slate-400">UGX 0</span>
                      )}
                    </td>
                    <td className="p-3 font-mono text-slate-400 text-right">
                      {a.lastPaymentDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs shadow transition flex items-center justify-center space-x-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Compliance Audit (CSV)</span>
          </button>

          <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isDispatching}
              onClick={handleBatchDispatchReminders}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow flex items-center justify-center space-x-1.5 transition"
            >
              <Send className="w-4 h-4" />
              <span>Batch Dispatch Payment Reminders</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
