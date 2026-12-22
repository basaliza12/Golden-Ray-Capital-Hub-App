import React, { useMemo, useState, useEffect } from 'react';
import { Member, SACCONotification, Investment, Loan, WelfareExpenditure } from '../types';
import {
  Coins,
  DollarSign,
  TrendingUp,
  Download,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Users,
  ShieldCheck,
  Check,
  Percent,
  Calculator,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { downloadDividendSchedulePdf } from '../utils/pdfExport';
import { FormattedNumberInput } from './FormattedNumberInput';

interface DividendEngineModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  investments: Investment[];
  loans: Loan[];
  welfareExpenditures?: WelfareExpenditure[];
  onDispatchNotification?: (notification: SACCONotification) => void;
  onBatchCreditDividends?: (allocatedMembers: { memberId: string; amount: number }[]) => void;
}

export const DividendEngineModal: React.FC<DividendEngineModalProps> = ({
  isOpen,
  onClose,
  members,
  investments,
  loans,
  welfareExpenditures = [],
  onDispatchNotification,
  onBatchCreditDividends,
}) => {
  const currentYear = String(new Date().getFullYear());

  const totalWelfareExpenditures = useMemo(() => {
    return welfareExpenditures
      .filter((e) => e.offsetFromYearEndPool !== false)
      .reduce((sum, e) => sum + (e.amount || 0), 0);
  }, [welfareExpenditures]);

  // Calculate default annual net profit from investments + loans interest minus welfare/conviviality expenditures
  const defaultTotalSurplus = useMemo(() => {
    const invProfit = investments.reduce((sum, inv) => sum + (inv.profit || 0), 0);
    const loanProfit = loans.reduce((sum, l) => {
      // 2.5% monthly interest over duration
      const monthlyRate = (l.interestRateMonthly || 2.5) / 100;
      const duration = l.repaymentPeriodMonths || 6;
      return sum + (l.amountRequested || 0) * monthlyRate * duration;
    }, 0);
    return Math.max(0, Math.round(invProfit + loanProfit - totalWelfareExpenditures));
  }, [investments, loans, totalWelfareExpenditures]);

  const [totalSurplusInput, setTotalSurplusInput] = useState<number>(defaultTotalSurplus);

  useEffect(() => {
    setTotalSurplusInput(defaultTotalSurplus);
  }, [defaultTotalSurplus]);
  const [distributableRatio, setDistributableRatio] = useState<number>(70); // 70% to members, 20% Reserve, 10% Retained
  const [shareRatio, setShareRatio] = useState<number>(60); // 60% of member pool to Share Dividend, 40% to Patronage Bonus
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [executionNotice, setExecutionNotice] = useState<string | null>(null);

  // Statutory Allocations
  const reserveFund20 = Math.round(totalSurplusInput * 0.20);
  const retainedEarnings10 = Math.round(totalSurplusInput * 0.10);
  const distributableSurplus = Math.round(totalSurplusInput * (distributableRatio / 100));

  const shareDividendPool = Math.round(distributableSurplus * (shareRatio / 100));
  const patronageBonusPool = Math.round(distributableSurplus * ((100 - shareRatio) / 100));

  // Active Members
  const activeMembers = useMemo(() => {
    return members.filter((m) => m.status === 'Active' && m.id !== 'SYSADMIN');
  }, [members]);

  const totalMemberShares = useMemo(() => {
    return activeMembers.reduce((sum, m) => sum + (m.sharesTotal || 0), 0) || 1;
  }, [activeMembers]);

  // Compute Allocation for each Member
  const memberAllocations = useMemo(() => {
    const activeCount = activeMembers.length || 1;
    const basePatronagePerMember = Math.round(patronageBonusPool / activeCount);

    return activeMembers.map((m) => {
      const sharePct = (m.sharesTotal || 0) / totalMemberShares;
      const shareDividend = Math.round(shareDividendPool * sharePct);
      // Patronage bonus weighted slightly by member tier compliance
      const tierWeight =
        m.tier === 'DIAMOND'
          ? 1.2
          : m.tier === 'PLATINUM'
          ? 1.1
          : m.tier === 'GOLD'
          ? 1.0
          : m.tier === 'SILVER'
          ? 0.9
          : 0.8;
      const patronageBonus = Math.round(basePatronagePerMember * tierWeight);
      const netDividend = shareDividend + patronageBonus;

      return {
        id: m.id,
        name: m.name,
        tier: m.tier,
        sharesTotal: m.sharesTotal || 0,
        sharePct: (sharePct * 100).toFixed(1),
        shareDividend,
        patronageBonus,
        netDividend,
      };
    });
  }, [activeMembers, totalMemberShares, shareDividendPool, patronageBonusPool]);

  const totalAllocated = useMemo(() => {
    return memberAllocations.reduce((sum, a) => sum + a.netDividend, 0);
  }, [memberAllocations]);

  // Export PDF Schedule
  const handleDownloadPdf = () => {
    downloadDividendSchedulePdf({
      financialYear: currentYear,
      totalSurplus: totalSurplusInput,
      reserveFund20,
      retainedEarnings10,
      distributableSurplus,
      shareDividendPool,
      patronageBonusPool,
      members: memberAllocations,
    });
  };

  // Execute Batch Dividend Allocation
  const handleExecuteBatchCredit = () => {
    setIsExecuting(true);

    if (onBatchCreditDividends) {
      onBatchCreditDividends(
        memberAllocations.map((m) => ({ memberId: m.id, amount: m.netDividend }))
      );
    }

    // Dispatch in-app notifications
    if (onDispatchNotification) {
      onDispatchNotification({
        id: `NOTIF-DIV-${Date.now().toString().slice(-4)}`,
        title: `🎉 FY${currentYear} SACCO Dividend & Patronage Distribution Credited!`,
        message: `The Executive Committee has credited annual surplus dividends to member accounts. Total distributed: UGX ${totalAllocated.toLocaleString()}. Check your passbook statement.`,
        date: new Date().toISOString().split('T')[0],
        read: false,
        type: 'general',
        audience: 'all',
      });
    }

    confetti({
      particleCount: 100,
      spread: 80,
      origin: { y: 0.6 },
      colors: ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
    });

    setIsExecuting(false);
    setExecutionNotice(
      `✓ Successfully executed automated dividend allocation of UGX ${totalAllocated.toLocaleString()} across ${memberAllocations.length} active members.`
    );
    setTimeout(() => setExecutionNotice(null), 6000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-xl font-black text-slate-900 dark:text-white flex items-center">
              <Coins className="w-6 h-6 mr-2 text-amber-500" />
              Automated Annual Dividend &amp; Patronage Bonus Engine
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Cooperative Societies Statutory Formula: 20% Reserve Fund, 10% Retained Surplus, 70% Member Distributable Pool.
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

        {executionNotice && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold px-4 py-3 rounded-2xl flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{executionNotice}</span>
          </div>
        )}

        {/* Input Parameters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Audited Net Annual Surplus (UGX)
            </label>
            <FormattedNumberInput
              value={totalSurplusInput}
              onValueChange={(num) => setTotalSurplusInput(Math.max(0, num || 0))}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-black text-slate-900 dark:text-white"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Investments &amp; Loan Interest{totalWelfareExpenditures > 0 ? ` (offset -UGX ${totalWelfareExpenditures.toLocaleString()} welfare/conviviality)` : ''}
            </span>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="flex justify-between items-center mb-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Member Pool Ratio: {distributableRatio}%
              </label>
            </div>
            <input
              type="range"
              min="50"
              max="80"
              value={distributableRatio}
              onChange={(e) => setDistributableRatio(Number(e.target.value))}
              className="w-full accent-amber-500 mt-2"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Reserve: 20%</span>
              <span>Distributable: {distributableRatio}%</span>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="flex justify-between items-center mb-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Share Div vs Patronage: {shareRatio}/{100 - shareRatio}%
              </label>
            </div>
            <input
              type="range"
              min="40"
              max="80"
              value={shareRatio}
              onChange={(e) => setShareRatio(Number(e.target.value))}
              className="w-full accent-emerald-500 mt-2"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Shares: {shareRatio}%</span>
              <span>Patronage: {100 - shareRatio}%</span>
            </div>
          </div>
        </div>

        {/* Breakdown Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 bg-blue-500/10 border border-blue-500/30 rounded-2xl">
            <span className="text-blue-500 font-semibold">Reserve Fund (20%)</span>
            <p className="text-base font-black text-blue-600 dark:text-blue-400 mt-1">
              UGX {reserveFund20.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400">Statutory retention</span>
          </div>

          <div className="p-3.5 bg-purple-500/10 border border-purple-500/30 rounded-2xl">
            <span className="text-purple-500 font-semibold">Retained Buffer (10%)</span>
            <p className="text-base font-black text-purple-600 dark:text-purple-400 mt-1">
              UGX {retainedEarnings10.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400">Emergency &amp; AGM buffer</span>
          </div>

          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl">
            <span className="text-amber-500 font-semibold">Share Dividend Pool</span>
            <p className="text-base font-black text-amber-600 dark:text-amber-400 mt-1">
              UGX {shareDividendPool.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400">{shareRatio}% of member pool</span>
          </div>

          <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
            <span className="text-emerald-500 font-semibold">Patronage Bonus Pool</span>
            <p className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-1">
              UGX {patronageBonusPool.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400">{100 - shareRatio}% of member pool</span>
          </div>
        </div>

        {/* Member Allocation Simulation Table */}
        <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden space-y-2">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
            <h4 className="font-extrabold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
              Individual Member Allocation Schedule ({memberAllocations.length} Members)
            </h4>
            <span className="text-xs font-bold text-emerald-500">
              Total Distributable: UGX {totalAllocated.toLocaleString()}
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-white dark:bg-slate-900 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Member</th>
                  <th className="p-3">Tier</th>
                  <th className="p-3">Share Capital</th>
                  <th className="p-3">Share Div</th>
                  <th className="p-3">Patronage</th>
                  <th className="p-3 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {memberAllocations.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-100/60 dark:hover:bg-slate-800/60">
                    <td className="p-3 font-bold text-slate-900 dark:text-white">
                      <span>{m.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 block">{m.id}</span>
                    </td>
                    <td className="p-3 font-semibold text-amber-500">{m.tier}</td>
                    <td className="p-3 font-mono">
                      UGX {m.sharesTotal.toLocaleString()} <span className="text-[10px] text-slate-400">({m.sharePct}%)</span>
                    </td>
                    <td className="p-3 font-mono text-slate-600 dark:text-slate-300">
                      UGX {m.shareDividend.toLocaleString()}
                    </td>
                    <td className="p-3 font-mono text-slate-600 dark:text-slate-300">
                      UGX {m.patronageBonus.toLocaleString()}
                    </td>
                    <td className="p-3 font-mono font-bold text-emerald-500 text-right">
                      +UGX {m.netDividend.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs shadow transition flex items-center justify-center space-x-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Dividend Schedule PDF</span>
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
              disabled={isExecuting}
              onClick={handleExecuteBatchCredit}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow flex items-center justify-center space-x-1.5 transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>Execute Batch Credit &amp; Notify</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
