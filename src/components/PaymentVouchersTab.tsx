import React, { useMemo, useState } from 'react';
import { AttachmentFile, Contribution, Loan, Member, VoucherSourceCategory } from '../types';
import { FileText, Printer, Search, Download, Paperclip, Edit2, Trash2, X, Eye, Tag, Receipt } from 'lucide-react';
import { downloadPaymentVoucherPdf, resolveVoucherSourceCategory } from '../utils/pdfExport';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { OfficialPrintPreviewModal, type OfficialPrintableDocument } from './OfficialPrintPreviewModal';
import { FormattedNumberInput } from './FormattedNumberInput';

interface PaymentVouchersTabProps {
  contributions: Contribution[];
  loans?: Loan[];
  members: Member[];
  isCommittee: boolean;
  isSystemAdmin?: boolean;
  onUpdateContribution?: (contribId: string, updates: Partial<Contribution>) => Promise<boolean> | void;
  onDeleteContribution?: (contribId: string) => Promise<boolean> | void;
}

type CategorizedVoucher = Contribution & {
  voucherCategory: VoucherSourceCategory;
  isLoanRepaymentDerived?: boolean;
};

const ALL_VOUCHER_CATEGORIES: VoucherSourceCategory[] = [
  'Share Contribution',
  'Insurance Fund',
  'Share & Insurance',
  'Loan Repayment',
  'Annual Retainer Fee',
  'Registration Fee',
  'Loan Processing Fee',
  'Meeting & Late Fine',
  'Other Payment',
];

const getCategoryBadgeClasses = (cat: VoucherSourceCategory): string => {
  switch (cat) {
    case 'Share Contribution':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
    case 'Insurance Fund':
      return 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30';
    case 'Share & Insurance':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
    case 'Loan Repayment':
      return 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30';
    case 'Annual Retainer Fee':
      return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30';
    case 'Registration Fee':
      return 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30';
    case 'Loan Processing Fee':
      return 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30';
    case 'Meeting & Late Fine':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
    default:
      return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
  }
};

export const PaymentVouchersTab: React.FC<PaymentVouchersTabProps> = ({
  contributions,
  loans = [],
  members,
  isCommittee,
  isSystemAdmin = false,
  onUpdateContribution,
  onDeleteContribution,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | VoucherSourceCategory>('ALL');
  const [printableDoc, setPrintableDoc] = useState<OfficialPrintableDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    type: string;
    applicant: string;
    date: string;
    attachment?: AttachmentFile;
  } | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<Contribution | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editExpectedPayDate, setEditExpectedPayDate] = useState('');
  const [editPaymentTime, setEditPaymentTime] = useState('');
  const [editShareAmount, setEditShareAmount] = useState<number>(0);
  const [editInsuranceAmount, setEditInsuranceAmount] = useState<number>(0);
  const [editPenaltyAmount, setEditPenaltyAmount] = useState<number>(0);
  const [editPaymentMode, setEditPaymentMode] = useState<Contribution['paymentMode']>('MTN Mobile Money');
  const [editDepositingAccountName, setEditDepositingAccountName] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editPhoneNumber, setEditPhoneNumber] = useState('');
  const [editReceiverName, setEditReceiverName] = useState('');
  const [editReceiptNumber, setEditReceiptNumber] = useState('');
  const [editTransactionId, setEditTransactionId] = useState('');
  const [editStatus, setEditStatus] = useState<Contribution['status']>('Verified');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const treasurerName =
    members.find((m) => m.role === 'Treasurer')?.name || 'SACCO Treasurer';

  const openEditModal = (v: Contribution) => {
    const matchedMember = members.find((m) => m.id === v.memberId);
    setEditingVoucher(v);
    setEditDate(v.date);
    setEditExpectedPayDate(v.expectedPayDate || '');
    setEditPaymentTime(v.paymentTime || '10:00');
    setEditShareAmount(v.shareAmount);
    setEditInsuranceAmount(v.insuranceAmount);
    setEditPenaltyAmount(v.penaltyAmount || 0);
    setEditPaymentMode(v.paymentMode);
    setEditDepositingAccountName(v.depositingAccountName || v.memberName);
    setEditBankName(v.bankName || '');
    setEditPhoneNumber(v.phoneNumber || matchedMember?.phone || '');
    setEditReceiverName(v.receiverName || treasurerName);
    setEditReceiptNumber(v.receiptNumber);
    setEditTransactionId(v.transactionId || '');
    setEditStatus(v.status);
  };

  const allVouchers: CategorizedVoucher[] = useMemo(() => {
    const contribVouchers: CategorizedVoucher[] = contributions.map((c) => ({
      ...c,
      voucherCategory: resolveVoucherSourceCategory(c),
    }));

    const loanRepaymentVouchers: CategorizedVoucher[] = [];
    for (const loan of loans) {
      const matchedBorrower = members.find(
        (m) =>
          (loan.borrowerId && m.id === loan.borrowerId) ||
          m.name.toLowerCase() === loan.borrowerName.toLowerCase()
      );
      if (loan.repayments && loan.repayments.length > 0) {
        for (const r of loan.repayments) {
          loanRepaymentVouchers.push({
            id: r.id,
            memberId: loan.borrowerId || matchedBorrower?.id || loan.id,
            memberName: loan.borrowerName,
            date: r.date,
            paymentTime: r.paymentTime,
            shareAmount: 0,
            insuranceAmount: 0,
            penaltyAmount: 0,
            amountPaid: r.amount,
            paymentMode: r.paymentMode || 'Cash',
            depositingAccountName: r.depositingAccountName || loan.borrowerName,
            bankName: r.bankName,
            phoneNumber: r.phoneNumber || matchedBorrower?.phone,
            receiverName: r.receiverName || r.recordedBy || treasurerName,
            receiptNumber: r.receiptNumber,
            proofOfPaymentUrl: 'Loan_Repayment_Ledger.pdf',
            status: 'Verified',
            voucherCategory: 'Loan Repayment',
            loanId: loan.id,
            isLoanRepaymentDerived: true,
          });
        }
      } else if ((loan.totalRepaid || 0) > 0) {
        loanRepaymentVouchers.push({
          id: `LREP-SUMMARY-${loan.id}`,
          memberId: loan.borrowerId || matchedBorrower?.id || loan.id,
          memberName: loan.borrowerName,
          date: loan.applicationDate,
          shareAmount: 0,
          insuranceAmount: 0,
          penaltyAmount: 0,
          amountPaid: loan.totalRepaid,
          paymentMode: 'Bank Transfer',
          depositingAccountName: loan.borrowerName,
          bankName: 'SACCO Designated Bank',
          phoneNumber: matchedBorrower?.phone,
          receiverName: treasurerName,
          receiptNumber: `LREP-${loan.id}`,
          proofOfPaymentUrl: 'Loan_Repayment_Ledger.pdf',
          status: 'Verified',
          voucherCategory: 'Loan Repayment',
          loanId: loan.id,
          isLoanRepaymentDerived: true,
        });
      }
    }

    return [...contribVouchers, ...loanRepaymentVouchers];
  }, [contributions, loans, members, treasurerName]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: allVouchers.length };
    for (const cat of ALL_VOUCHER_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const v of allVouchers) {
      counts[v.voucherCategory] = (counts[v.voucherCategory] || 0) + 1;
    }
    return counts;
  }, [allVouchers]);

  const q = searchTerm.trim().toLowerCase();
  const filteredVouchers = allVouchers.filter((c) => {
    if (selectedCategory !== 'ALL' && c.voucherCategory !== selectedCategory) return false;
    if (!q) return true;
    return [
      c.memberName,
      c.memberId,
      c.receiptNumber,
      c.date,
      c.paymentMode,
      c.voucherCategory,
      c.status,
      c.loanId,
      c.depositingAccountName,
      c.bankName,
      c.phoneNumber,
      c.receiverName,
      c.transactionId,
      c.paymentDescription,
      c.retainerYear,
      String(c.amountPaid ?? (c.shareAmount + c.insuranceAmount + c.penaltyAmount)),
    ]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(q));
  });

  const sortedFilteredVouchers = [...filteredVouchers].sort((a, b) => {
    const kA = `${a.date}T${a.paymentTime || '00:00'}`;
    const kB = `${b.date}T${b.paymentTime || '00:00'}`;
    return kB.localeCompare(kA);
  });

  const formatUGX = (amount: number) => 'UGX ' + Math.round(amount).toLocaleString();

  const handlePrintVoucher = (v: CategorizedVoucher) => {
    setPrintableDoc({
      type: 'payment_voucher',
      voucher: v,
      voucherCategory: v.voucherCategory,
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 print:hidden">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <FileText className="w-6 h-6 mr-2 text-amber-500" />
            Official Payment Vouchers (Categorized by Source)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Automatically categorized payment vouchers across Share Contributions, Insurance Funds, Annual Retainer Fees, Loan Repayments, Registration Fees, Processing Fees, and Fines.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search receipt, category, or member..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 px-5 py-3.5 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 print:hidden">
        <span className="inline-flex items-center space-x-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
          <Tag className="w-3.5 h-3.5 text-amber-500" />
          <span>Source Category:</span>
        </span>
        <button
          type="button"
          onClick={() => setSelectedCategory('ALL')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
            selectedCategory === 'ALL'
              ? 'bg-amber-500 text-slate-950 border-amber-500 shadow'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
          }`}
        >
          All ({categoryCounts.ALL || 0})
        </button>
        {ALL_VOUCHER_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
              selectedCategory === cat
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
            }`}
          >
            {cat} ({categoryCounts[cat] || 0})
          </button>
        ))}
      </div>

      {/* Vouchers Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden print:hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <h3 className="font-bold text-slate-900 dark:text-white">
            {isCommittee ? 'Generated Payment Vouchers (All Members)' : 'My Payment Vouchers'}
          </h3>
          <span className="text-xs text-slate-400 font-medium">
            Showing {sortedFilteredVouchers.length} of {allVouchers.length} vouchers
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="p-4">Voucher / Receipt #</th>
                <th className="p-4">Member &amp; Depositing Acct</th>
                <th className="p-4">Date &amp; Time</th>
                <th className="p-4">Amount Breakdown</th>
                <th className="p-4">Bank / Phone &amp; Receiver</th>
                <th className="p-4">Payment Mode & Proof</th>
                <th className="p-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {sortedFilteredVouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                    No payment vouchers match your filter yet.
                  </td>
                </tr>
              ) : (
                sortedFilteredVouchers.map((c) => {
                  const matchedMember = members.find((m) => m.id === c.memberId);
                  const totalPaid =
                    c.amountPaid ?? (c.shareAmount + c.insuranceAmount + c.penaltyAmount);
                  const depositorAcct = c.depositingAccountName || c.memberName;
                  const bankDisplay =
                    c.bankName ||
                    (c.paymentMode === 'Bank Transfer' ? 'SACCO Designated Bank' : c.paymentMode);
                  const phoneDisplay = c.phoneNumber || matchedMember?.phone || 'N/A';
                  const receiverDisplay = c.receiverName || treasurerName;
                  return (
                  <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-4 space-y-1.5">
                      <div className="font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                        {c.receiptNumber}
                      </div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${getCategoryBadgeClasses(c.voucherCategory)}`}
                      >
                        {c.voucherCategory}
                      </span>
                      {c.loanId && (
                        <div className="text-[10px] font-mono text-purple-400">Ref: {c.loanId}</div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.memberName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Depositor: <span className="font-medium text-slate-700 dark:text-slate-300">{depositorAcct}</span>
                      </div>
                    </td>
                    <td className="p-4 text-xs text-slate-500">
                      <div className="font-mono text-slate-800 dark:text-slate-200">{c.date}</div>
                      {c.paymentTime && <div className="text-[11px] text-slate-400">{c.paymentTime}</div>}
                      {c.expectedPayDate && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                          Expected PAY: {c.expectedPayDate}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-xs">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatUGX(totalPaid)}</div>
                      {c.voucherCategory === 'Loan Repayment' ? (
                        <div className="text-[11px] text-purple-500 dark:text-purple-400">
                          Loan Repayment {c.loanId ? `(${c.loanId})` : ''}
                        </div>
                      ) : c.voucherCategory === 'Annual Retainer Fee' ||
                        c.voucherCategory === 'Registration Fee' ||
                        c.voucherCategory === 'Loan Processing Fee' ||
                        c.voucherCategory === 'Meeting & Late Fine' ||
                        c.voucherCategory === 'Other Payment' ? (
                        <div className="text-[11px] text-slate-500">
                          {c.paymentDescription || c.voucherCategory}
                          {c.retainerYear ? ` (FY ${c.retainerYear})` : ''}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          Shares: {formatUGX(c.shareAmount)} • Ins: {formatUGX(c.insuranceAmount)}
                          {c.penaltyAmount > 0 ? ` • Pen: ${formatUGX(c.penaltyAmount)}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                      <div>
                        <span className="text-slate-400">Bank:</span>{' '}
                        <span className="font-medium">{bankDisplay}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Phone:</span>{' '}
                        <span className="font-mono">{phoneDisplay}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Receiver:</span>{' '}
                        <span className="font-medium">{receiverDisplay}</span>
                      </div>
                    </td>
                    <td className="p-4 text-xs text-slate-500">
                      <div>{c.paymentMode}</div>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            title: c.proofAttachment?.name || c.proofOfPaymentUrl || 'Payment_Receipt_Proof.pdf',
                            type: c.voucherCategory === 'Loan Repayment' ? 'Loan Repayment Ledger' : 'Proof of Payment',
                            applicant: c.memberName,
                            date: c.paymentTime ? `${c.date} at ${c.paymentTime}` : c.date,
                            attachment: c.proofAttachment || {
                              name: c.proofOfPaymentUrl || 'Payment_Receipt_Proof.pdf',
                              mimeType: 'application/pdf',
                              category: 'Proof of Payment',
                            },
                          })
                        }
                        className="inline-flex items-center space-x-1 text-[11px] font-semibold text-amber-600 hover:underline mt-1"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{c.proofAttachment?.name || c.proofOfPaymentUrl || 'Payment_Proof.pdf'}</span>
                      </button>
                      {c.proofTallied && (
                        <div className="text-[10px] font-semibold text-emerald-500 mt-0.5">
                          ✓ Proof Timestamp Tallied
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintableDoc({
                              type: 'payment_voucher',
                              voucher: c,
                              voucherCategory: c.voucherCategory,
                            })
                          }
                          className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 border border-slate-200 dark:border-slate-700 shadow-sm whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500" />
                          <span>Preview Voucher</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPrintableDoc({
                              type: 'receipt',
                              receipt: c,
                              voucherCategory: c.voucherCategory,
                            })
                          }
                          className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 transition whitespace-nowrap shrink-0"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Receipt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadPaymentVoucherPdf(c, { members, treasurerName })}
                          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 shadow whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintVoucher(c)}
                          className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1 shadow whitespace-nowrap shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        {isSystemAdmin && !c.isLoanRepaymentDerived && onUpdateContribution && (
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="bg-amber-500/15 hover:bg-amber-500 text-amber-500 hover:text-slate-950 font-semibold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 transition"
                            title="Admin: Edit payment voucher"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isSystemAdmin && !c.isLoanRepaymentDerived && onDeleteContribution && (
                          confirmDeleteId === c.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === c.id}
                                onClick={async () => {
                                  setDeletingId(c.id);
                                  try {
                                    await onDeleteContribution(c.id);
                                  } finally {
                                    setDeletingId(null);
                                    setConfirmDeleteId(null);
                                  }
                                }}
                                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-50"
                              >
                                {deletingId === c.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(c.id)}
                              className="bg-rose-500/15 hover:bg-rose-600 text-rose-500 hover:text-white font-semibold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 transition"
                              title="Admin: Delete payment voucher"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )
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

      <OfficialPrintPreviewModal
        document={printableDoc}
        members={members}
        treasurerName={treasurerName}
        onClose={() => setPrintableDoc(null)}
      />

      {/* Admin-Only Edit Payment Voucher Modal */}
      {isSystemAdmin && editingVoucher && onUpdateContribution && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Official Payment Voucher
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  System Admin correction for {editingVoucher.memberName} ({editingVoucher.receiptNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingEdit(true);
                try {
                  const nextShare = Math.max(0, editShareAmount);
                  const nextIns = Math.max(0, editInsuranceAmount);
                  const nextPen = Math.max(0, editPenaltyAmount);
                  const ok = await onUpdateContribution(editingVoucher.id, {
                    date: editDate,
                    expectedPayDate: editExpectedPayDate || undefined,
                    paymentTime: editPaymentTime || undefined,
                    shareAmount: nextShare,
                    insuranceAmount: nextIns,
                    penaltyAmount: nextPen,
                    amountPaid: nextShare + nextIns + nextPen,
                    paymentMode: editPaymentMode,
                    depositingAccountName: editDepositingAccountName.trim() || undefined,
                    bankName: editBankName.trim() || undefined,
                    phoneNumber: editPhoneNumber.trim() || undefined,
                    receiverName: editReceiverName.trim() || undefined,
                    receiptNumber: editReceiptNumber.trim() || editingVoucher.receiptNumber,
                    transactionId: editTransactionId.trim() || undefined,
                    status: editStatus,
                  });
                  if (ok !== false) {
                    setEditingVoucher(null);
                  }
                } finally {
                  setSavingEdit(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Date Paid *</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Expected Weekly Pay Date</label>
                  <input
                    type="date"
                    value={editExpectedPayDate}
                    onChange={(e) => setEditExpectedPayDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Time</label>
                  <input
                    type="time"
                    value={editPaymentTime}
                    onChange={(e) => setEditPaymentTime(e.target.value)}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Status *</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as Contribution['status'])}
                    className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Late">Late</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Share Fee (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editShareAmount}
                    onValueChange={(num) => setEditShareAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Insurance (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editInsuranceAmount}
                    onValueChange={(num) => setEditInsuranceAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Penalty (UGX)</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    value={editPenaltyAmount}
                    onValueChange={(num) => setEditPenaltyAmount(Math.max(0, num || 0))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Mode *</label>
                <select
                  value={editPaymentMode}
                  onChange={(e) => setEditPaymentMode(e.target.value as Contribution['paymentMode'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                >
                  <option value="MTN Mobile Money">MTN Mobile Money</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Depositing Acct Name</label>
                  <input
                    type="text"
                    value={editDepositingAccountName}
                    onChange={(e) => setEditDepositingAccountName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Receiver Name</label>
                  <input
                    type="text"
                    value={editReceiverName}
                    onChange={(e) => setEditReceiverName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={editBankName}
                    onChange={(e) => setEditBankName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={editPhoneNumber}
                    onChange={(e) => setEditPhoneNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Voucher / Receipt #</label>
                  <input
                    type="text"
                    required
                    value={editReceiptNumber}
                    onChange={(e) => setEditReceiptNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Transaction ID</label>
                  <input
                    type="text"
                    value={editTransactionId}
                    onChange={(e) => setEditTransactionId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingVoucher(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 shadow disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        documentTitle={previewDoc?.title || ''}
        documentType={previewDoc?.type || ''}
        applicantName={previewDoc?.applicant || ''}
        date={previewDoc?.date || ''}
        attachment={previewDoc?.attachment}
      />
    </div>
  );
};
