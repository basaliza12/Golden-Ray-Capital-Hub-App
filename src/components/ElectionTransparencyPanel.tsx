import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  Download,
  Copy,
  Check,
  Fingerprint,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  Scale,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';

export interface AnonymizedBallotChainEntry {
  index: number;
  receiptCode: string;
  ballotRef: string;
  channel: 'Digital Secret Ballot' | 'Uploaded Physical Ballot' | 'Manual Audit Entry';
  status: 'Tallied' | 'Void / Spoiled';
  timestamp: string;
  officesCount: number;
  fileSha256?: string;
  returningOfficer?: string;
  scrutineerName?: string;
  voidReason?: string;
  prevHash: string;
  entryHash: string;
}

export interface ElectionTransparencySummary {
  eligibleMembersCount: number;
  totalTurnoutCount: number;
  digitalBallotsCast: number;
  manualUploadedCount: number;
  manualPendingScrutiny: number;
  manualVerifiedTallied: number;
  manualVoidCount: number;
  manualAuditVerified: number;
  digitalVotesByPosition: Record<string, number>;
  manualVotesByPosition: Record<string, number>;
  digitalVotesTotal: number;
  manualVotesTotal: number;
  candidateVotesTotal: number;
  reconciliationDelta: number;
  chainLength: number;
  latestChainHash: string;
  chainValid: boolean;
}

export interface PersonalBallotReceipt {
  receiptCode: string;
  entryHash: string;
  position: string;
  timestamp: string;
}

interface ElectionTransparencyPanelProps {
  summary: ElectionTransparencySummary | null;
  ledger: AnonymizedBallotChainEntry[];
  positions: string[];
  myReceipts: PersonalBallotReceipt[];
  electionDate: string;
  authToken?: string | null;
  onRefreshState?: () => void;
}

type ChannelFilter = 'ALL' | 'DIGITAL' | 'UPLOADED' | 'AUDIT' | 'VOID';

const shortHash = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : '—');

export const ElectionTransparencyPanel: React.FC<ElectionTransparencyPanelProps> = ({
  summary,
  ledger,
  positions,
  myReceipts,
  electionDate,
  authToken,
  onRefreshState,
}) => {
  const [verifyInput, setVerifyInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    found: boolean;
    chainValid?: boolean;
    entry?: AnonymizedBallotChainEntry;
    error?: string;
  } | null>(null);

  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const runReceiptVerification = async (codeOverride?: string) => {
    const code = (codeOverride ?? verifyInput).trim().toUpperCase();
    if (!code) return;
    if (codeOverride) setVerifyInput(code);
    setVerifying(true);
    setVerifyResult(null);

    try {
      if (navigator.onLine) {
        const res = await fetch(`/api/voting/verify-receipt/${encodeURIComponent(code)}`, {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.found) {
          setVerifyResult({ found: true, chainValid: data.chainValid, entry: data.entry });
          return;
        }
        setVerifyResult({
          found: false,
          chainValid: data.chainValid,
          error: data.error || `No sealed ballot record matched "${code}".`,
        });
        return;
      }
      // Offline check against synced ledger snapshot
      const localMatch = ledger.find(
        (e) => e.receiptCode.toUpperCase() === code || e.ballotRef.toUpperCase() === code
      );
      if (localMatch) {
        setVerifyResult({ found: true, chainValid: summary?.chainValid, entry: localMatch });
      } else {
        setVerifyResult({
          found: false,
          error: `Offline: "${code}" not found in the locally synced ledger.`,
        });
      }
    } catch {
      setVerifyResult({ found: false, error: 'Unable to reach receipt verification service.' });
    } finally {
      setVerifying(false);
    }
  };

  const breakdownChartData = useMemo(() => {
    return positions.map((pos) => ({
      position: pos === 'Vice Chairperson' ? 'Vice Chair' : pos,
      Digital: summary?.digitalVotesByPosition?.[pos] || 0,
      Manual: summary?.manualVotesByPosition?.[pos] || 0,
    }));
  }, [positions, summary]);

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledger.filter((entry) => {
      if (channelFilter === 'DIGITAL' && entry.channel !== 'Digital Secret Ballot') return false;
      if (channelFilter === 'UPLOADED' && entry.channel !== 'Uploaded Physical Ballot') return false;
      if (channelFilter === 'AUDIT' && entry.channel !== 'Manual Audit Entry') return false;
      if (channelFilter === 'VOID' && entry.status !== 'Void / Spoiled') return false;
      if (!q) return true;
      return (
        entry.receiptCode.toLowerCase().includes(q) ||
        entry.ballotRef.toLowerCase().includes(q) ||
        entry.channel.toLowerCase().includes(q) ||
        (entry.fileSha256 || '').toLowerCase().includes(q) ||
        (entry.returningOfficer || '').toLowerCase().includes(q) ||
        (entry.scrutineerName || '').toLowerCase().includes(q) ||
        (entry.voidReason || '').toLowerCase().includes(q)
      );
    });
  }, [ledger, channelFilter, searchQuery]);

  const triggerDownload = (content: string, fileName: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      electionDate,
      privacyNotice:
        'Public anonymized election transparency ledger. Voter identities are strictly separated from candidate choices.',
      summary,
      sealedLedger: ledger,
    };
    triggerDownload(
      JSON.stringify(payload, null, 2),
      `sacco-election-audit-${electionDate}.json`,
      'application/json'
    );
  };

  const handleExportCsv = () => {
    const header = [
      'Index',
      'Receipt Code',
      'Ballot Reference',
      'Channel',
      'Status',
      'Offices Tallied',
      'File SHA-256',
      'Returning Officer',
      'Independent Scrutineer',
      'Void Reason',
      'Timestamp',
      'Previous Hash',
      'Entry Hash',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = ledger.map((e) =>
      [
        e.index,
        e.receiptCode,
        e.ballotRef,
        e.channel,
        e.status,
        e.officesCount,
        e.fileSha256 || '',
        e.returningOfficer || '',
        e.scrutineerName || '',
        e.voidReason || '',
        e.timestamp,
        e.prevHash,
        e.entryHash,
      ]
        .map(esc)
        .join(',')
    );
    triggerDownload(
      [header.map(esc).join(','), ...rows].join('\n'),
      `sacco-election-audit-${electionDate}.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const eligible = summary?.eligibleMembersCount ?? 0;
  const digitalCast = summary?.digitalBallotsCast ?? 0;
  const manualTallied =
    (summary?.manualVerifiedTallied ?? 0) + (summary?.manualAuditVerified ?? 0);
  const spoiledVoid = summary?.manualVoidCount ?? 0;
  const pendingScrutiny = summary?.manualPendingScrutiny ?? 0;
  const delta = summary?.reconciliationDelta ?? 0;
  const isBalanced = delta === 0;
  const chainValid = summary?.chainValid ?? true;
  const totalChain = summary?.chainLength ?? ledger.length;

  return (
    <div className="space-y-6">
      {/* 1. Reconciliation KPI Deck (swipeable on mobile, grid on desktop) */}
      <div className="flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory lg:grid lg:grid-cols-5 lg:overflow-visible">
        <div className="min-w-[180px] snap-start flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Eligible Voters
          </p>
          <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
            {eligible}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {summary?.totalTurnoutCount ?? 0} participated
          </p>
        </div>

        <div className="min-w-[180px] snap-start flex-1 bg-sky-500/10 border border-sky-500/30 rounded-2xl p-4 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-sky-500">
            Digital Ballots
          </p>
          <p className="text-2xl font-black text-sky-600 dark:text-sky-300 tabular-nums">
            {digitalCast}
          </p>
          <p className="text-[11px] text-sky-600/80 dark:text-sky-300/80 tabular-nums">
            {summary?.digitalVotesTotal ?? 0} office vote(s)
          </p>
        </div>

        <div className="min-w-[180px] snap-start flex-1 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
            Manual Tallied
          </p>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-300 tabular-nums">
            {manualTallied}
          </p>
          <p className="text-[11px] text-amber-600/80 dark:text-amber-300/80 tabular-nums">
            {pendingScrutiny > 0 ? `${pendingScrutiny} pending scrutiny` : `${summary?.manualVotesTotal ?? 0} office vote(s)`}
          </p>
        </div>

        <div className="min-w-[180px] snap-start flex-1 bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
            Spoiled / Void
          </p>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 tabular-nums">
            {spoiledVoid}
          </p>
          <p className="text-[11px] text-rose-500/80">Rejected under dual scrutiny</p>
        </div>

        <div
          className={`min-w-[200px] snap-start flex-1 rounded-2xl p-4 space-y-1 border ${
            isBalanced
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : 'bg-rose-500/15 border-rose-500/50'
          }`}
        >
          <p
            className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
              isBalanced ? 'text-emerald-500' : 'text-rose-400'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Reconciliation</span>
          </p>
          <p
            className={`text-xl font-black tabular-nums ${
              isBalanced ? 'text-emerald-500' : 'text-rose-400'
            }`}
          >
            {isBalanced ? 'BALANCED ✓' : `DELTA ${delta > 0 ? `+${delta}` : delta}`}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-300 tabular-nums">
            Tally: {summary?.candidateVotesTotal ?? 0} vs {(summary?.digitalVotesTotal ?? 0) + (summary?.manualVotesTotal ?? 0)}
          </p>
        </div>
      </div>

      {/* 2. SHA-256 Hash Chain Banner & Public Export Controls */}
      <div
        className={`rounded-2xl p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          chainValid
            ? 'bg-slate-900 border-emerald-500/40 text-slate-200'
            : 'bg-rose-950/80 border-rose-500 text-rose-100'
        }`}
      >
        <div className="flex items-start gap-3">
          {chainValid ? (
            <ShieldCheck className="w-6 h-6 text-emerald-400 flex-shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-6 h-6 text-rose-400 flex-shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-white">
                {chainValid
                  ? 'SHA-256 Hash Chain Verified — Zero Tampering Detected'
                  : 'Hash Chain Integrity Alert — Audit Required'}
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-mono font-bold text-amber-300 tabular-nums">
                {totalChain} Sealed Records
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every digital secret ballot, uploaded paper ballot, and manual audit entry is cryptographically chained to the previous record so silent edits or deletions are immediately detectable.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono text-emerald-300/90">
              <Fingerprint className="w-3.5 h-3.5" />
              <span>Head Hash: {shortHash(summary?.latestChainHash)}</span>
              {summary?.latestChainHash && (
                <button
                  type="button"
                  onClick={() => handleCopy(summary.latestChainHash, 'head')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-sans text-[10px] font-bold transition"
                >
                  {copiedKey === 'head' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Full</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRefreshState && (
            <button
              type="button"
              onClick={onRefreshState}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportJson}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shadow transition"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Audit JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shadow transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Audit CSV</span>
          </button>
        </div>
      </div>

      {/* 3. Digital vs Manual Vote Breakdown + Secret Ballot Receipt Verifier */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Digital vs Manual Stacked Chart */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Eye className="w-4 h-4 text-amber-500" />
                <span>Digital vs Manual Votes by Office</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare electronic secret ballots with dual-scrutinized physical ballots per contested office.
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 tabular-nums">
              {(summary?.digitalVotesTotal ?? 0) + (summary?.manualVotesTotal ?? 0)} Total
            </span>
          </div>

          <div className="w-full h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={breakdownChartData} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis
                  dataKey="position"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#f59e0b',
                    borderRadius: '0.75rem',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="Digital" stackId="a" fill="#0ea5e9" radius={[0, 0, 4, 4]} />
                <Bar dataKey="Manual" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Secret Ballot Receipt Verifier */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-500" />
                <span>Verify a Ballot Receipt or Manual Serial</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Confirm your anonymous receipt code (<span className="font-mono">GRCH-BR-…</span>) or a paper ballot serial (<span className="font-mono">SN-GRCH-…</span>) is sealed in the tally chain. Candidate choices are never displayed.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runReceiptVerification();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value)}
                  placeholder="Enter receipt code or serial (e.g. GRCH-BR-A1B2C3D4)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={verifying || !verifyInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-slate-950 font-bold text-xs shadow transition whitespace-nowrap"
              >
                {verifying ? 'Verifying…' : 'Verify Seal'}
              </button>
            </form>

            {verifyResult && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  verifyResult.found && verifyResult.entry
                    ? 'bg-emerald-500/10 border-emerald-500/40'
                    : 'bg-rose-500/10 border-rose-500/40'
                }`}
              >
                {verifyResult.found && verifyResult.entry ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-emerald-500 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Sealed Record Confirmed (#{verifyResult.entry.index})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          verifyResult.entry.status === 'Tallied'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {verifyResult.entry.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                      <p>
                        <strong>Channel:</strong> {verifyResult.entry.channel}
                      </p>
                      <p className="tabular-nums">
                        <strong>Offices Counted:</strong> {verifyResult.entry.officesCount}
                      </p>
                      <p className="font-mono">
                        <strong>Ref:</strong> {verifyResult.entry.ballotRef}
                      </p>
                      <p className="font-mono">
                        <strong>Sealed:</strong> {verifyResult.entry.timestamp.replace('T', ' ').slice(0, 19)}
                      </p>
                      {verifyResult.entry.returningOfficer && (
                        <p>
                          <strong>RO:</strong> {verifyResult.entry.returningOfficer}
                        </p>
                      )}
                      {verifyResult.entry.scrutineerName && (
                        <p>
                          <strong>Scrutineer:</strong> {verifyResult.entry.scrutineerName}
                        </p>
                      )}
                      {verifyResult.entry.fileSha256 && (
                        <p className="sm:col-span-2 font-mono text-[10px] text-amber-500">
                          <strong>Scan SHA-256:</strong> {shortHash(verifyResult.entry.fileSha256)}
                        </p>
                      )}
                      {verifyResult.entry.voidReason && (
                        <p className="sm:col-span-2 text-rose-400">
                          <strong>Void Reason:</strong> {verifyResult.entry.voidReason}
                        </p>
                      )}
                      <p className="sm:col-span-2 font-mono text-[10px] text-slate-400 break-all">
                        <strong>Entry Hash:</strong> {verifyResult.entry.entryHash}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="font-bold text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>{verifyResult.error}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Saved Receipts from this browser */}
          {myReceipts.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Your Saved Ballot Receipts (Tap to Verify)
              </p>
              <div className="flex flex-wrap gap-2">
                {myReceipts.map((r) => (
                  <button
                    key={r.receiptCode}
                    type="button"
                    onClick={() => runReceiptVerification(r.receiptCode)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 border border-slate-200 dark:border-slate-700 hover:border-emerald-500/40 text-[11px] font-mono font-bold text-slate-800 dark:text-emerald-300 transition flex items-center gap-1.5"
                  >
                    <span>{r.receiptCode}</span>
                    <span className="font-sans font-normal text-slate-400">({r.position})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4. Public Anonymized Scrutiny & Ballot Ledger */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-amber-500" />
              <span>Public Anonymized Ballot &amp; Scrutiny Ledger</span>
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Visible to every member for open election verification. Zero voter identities or candidate selections are exposed.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search receipt, serial, officer..."
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: `All (${ledger.length})` },
              {
                id: 'DIGITAL',
                label: `Digital (${ledger.filter((e) => e.channel === 'Digital Secret Ballot').length})`,
              },
              {
                id: 'UPLOADED',
                label: `Uploaded Manual (${ledger.filter((e) => e.channel === 'Uploaded Physical Ballot').length})`,
              },
              {
                id: 'AUDIT',
                label: `Manual Audit (${ledger.filter((e) => e.channel === 'Manual Audit Entry').length})`,
              },
              {
                id: 'VOID',
                label: `Void / Spoiled (${ledger.filter((e) => e.status === 'Void / Spoiled').length})`,
              },
            ] as { id: ChannelFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setChannelFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
                channelFilter === f.id
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3.5">#</th>
                <th className="p-3.5">Receipt / Ballot Ref</th>
                <th className="p-3.5">Channel</th>
                <th className="p-3.5">Scan SHA-256</th>
                <th className="p-3.5">Dual-Officer Sign-Off</th>
                <th className="p-3.5">Offices</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Sealed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLedger.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-xs text-slate-400">
                    No sealed ballot records match this filter yet.
                  </td>
                </tr>
              ) : (
                filteredLedger.map((entry) => (
                  <tr key={entry.entryHash} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="p-3.5 font-mono text-slate-400 tabular-nums">{entry.index}</td>
                    <td className="p-3.5">
                      <div className="font-mono font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                        <span>{entry.receiptCode}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(entry.receiptCode, entry.receiptCode)}
                          className="text-slate-400 hover:text-emerald-500"
                          title="Copy receipt code"
                        >
                          {copiedKey === entry.receiptCode ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">{entry.ballotRef}</p>
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                          entry.channel === 'Digital Secret Ballot'
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : entry.channel === 'Uploaded Physical Ballot'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                            : 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                        }`}
                      >
                        {entry.channel}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {entry.fileSha256 ? shortHash(entry.fileSha256) : 'Digital'}
                    </td>
                    <td className="p-3.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {entry.returningOfficer || entry.scrutineerName ? (
                        <div className="space-y-0.5">
                          <p>
                            <strong className="text-slate-800 dark:text-white">RO:</strong>{' '}
                            {entry.returningOfficer || '—'}
                          </p>
                          <p className="text-slate-400">
                            <strong>Scrutineer:</strong> {entry.scrutineerName || '—'}
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Automated secret seal</span>
                      )}
                    </td>
                    <td className="p-3.5 font-bold text-slate-900 dark:text-white tabular-nums">
                      {entry.officesCount}
                    </td>
                    <td className="p-3.5">
                      {entry.status === 'Tallied' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Tallied</span>
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-500 text-[10px] font-bold">
                            <ShieldAlert className="w-3 h-3" />
                            <span>Void / Spoiled</span>
                          </span>
                          {entry.voidReason && (
                            <p className="text-[10px] text-rose-400 max-w-[180px] truncate" title={entry.voidReason}>
                              {entry.voidReason}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                      {entry.timestamp.replace('T', ' ').slice(0, 19)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
