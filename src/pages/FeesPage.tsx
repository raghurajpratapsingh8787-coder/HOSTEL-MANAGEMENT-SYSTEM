import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Receipt, Download, Percent, RotateCcw, CreditCard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, exportRowsToCsv, formatCurrency, formatDate } from '../lib/api';
import type { FeeStructureItem, HostelItem, InvoiceItem, PaymentItem, StudentProfile } from '../types/hostel';
import {
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  primaryBtnCls,
  secondaryBtnCls,
  SkeletonRows,
  StatusText,
} from '../components/ui/Primitives';

export function FeesPage() {
  const { user, pushToast } = useAuth();
  const [tab, setTab] = useState<'invoices' | 'structures' | 'payments'>('invoices');
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [structures, setStructures] = useState<FeeStructureItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals
  const [newInvOpen, setNewInvOpen] = useState(false);
  const [newStructOpen, setNewStructOpen] = useState(false);
  const [payInvoice, setPayInvoice] = useState<InvoiceItem | null>(null);
  const [discountInvoice, setDiscountInvoice] = useState<InvoiceItem | null>(null);
  const [refundInvoice, setRefundInvoice] = useState<InvoiceItem | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canManageFinance = user?.role === 'SUPER_ADMIN' || user?.role === 'ACCOUNTANT';

  // Forms
  const [invForm, setInvForm] = useState({
    studentId: '',
    billingPeriod: 'December 2026',
    dueDate: '2026-12-10',
    rentAmount: 6800,
    messAmount: 3600,
    utilAmount: 650,
    discountAmount: 0,
    discountReason: '',
  });
  const [payForm, setPayForm] = useState({
    amount: 0,
    method: 'UPI' as 'MANUAL_CASH' | 'BANK_TRANSFER' | 'UPI' | 'CHEQUE',
    referenceId: '',
    notes: '',
  });
  const [discForm, setDiscForm] = useState({ discountAmount: 0, discountReason: '' });
  const [refForm, setRefForm] = useState({ amount: 0, method: 'BANK_TRANSFER' as const, referenceId: '', notes: '' });
  const [structForm, setStructForm] = useState({
    hostelId: '',
    name: '',
    category: 'MONTHLY_HOSTEL',
    roomType: 'DOUBLE',
    amount: 6800,
    frequency: 'MONTHLY',
    dueDayOfMonth: 10,
    lateFeePerDay: 50,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, payRes] = await Promise.all([
        apiRequest<{ invoices: InvoiceItem[]; razorpayConfigured: boolean }>('/api/fees/invoices'),
        apiRequest<{ payments: PaymentItem[] }>('/api/fees/payments'),
      ]);
      setInvoices(invRes.invoices);
      setRazorpayConfigured(invRes.razorpayConfigured);
      setPayments(payRes.payments);

      if (user?.role !== 'STUDENT') {
        const [stRes, stuRes, hRes] = await Promise.all([
          apiRequest<{ structures: FeeStructureItem[] }>('/api/fees/structures'),
          apiRequest<{ students: StudentProfile[] }>('/api/students'),
          apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
        ]);
        setStructures(stRes.structures);
        setStudents(stuRes.students);
        setHostels(hRes.hostels);
      }
    } catch (err) {
      pushToast({ title: 'Failed to load fee data', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [user?.role, pushToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredInvoices = statusFilter ? invoices.filter((i) => i.status === statusFilter) : invoices;

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const items = [
        { category: 'MONTHLY_HOSTEL', description: `Hostel Room Rent (${invForm.billingPeriod})`, amount: Number(invForm.rentAmount) },
        ...(Number(invForm.messAmount) > 0
          ? [{ category: 'MESS', description: `Mess Charges (${invForm.billingPeriod})`, amount: Number(invForm.messAmount) }]
          : []),
        ...(Number(invForm.utilAmount) > 0
          ? [{ category: 'ELECTRICITY', description: 'Electricity & Maintenance Share', amount: Number(invForm.utilAmount) }]
          : []),
      ];
      await apiRequest('/api/fees/invoices', {
        method: 'POST',
        body: {
          studentId: invForm.studentId,
          billingPeriod: invForm.billingPeriod,
          dueDate: invForm.dueDate,
          items,
          discountAmount: Number(invForm.discountAmount || 0),
          discountReason: invForm.discountReason || undefined,
        },
      });
      pushToast({ title: 'Invoice generated', description: 'Student notified with billing details.', variant: 'success' });
      setNewInvOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: 'Invoice error', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/fees/payments', {
        method: 'POST',
        body: {
          invoiceId: payInvoice.id,
          amount: Number(payForm.amount),
          method: payForm.method,
          referenceId: payForm.referenceId,
          notes: payForm.notes,
        },
      });
      pushToast({ title: 'Payment recorded', description: `Receipt issued for ${payInvoice.invoiceNumber}.`, variant: 'success' });
      setPayInvoice(null);
      loadData();
    } catch (err) {
      pushToast({ title: 'Payment rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discountInvoice) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/fees/invoices/${discountInvoice.id}/discount`, {
        method: 'PATCH',
        body: { discountAmount: Number(discForm.discountAmount), discountReason: discForm.discountReason },
      });
      pushToast({ title: 'Authorized discount applied', variant: 'success' });
      setDiscountInvoice(null);
      loadData();
    } catch (err) {
      pushToast({ title: 'Discount failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundInvoice) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/fees/refunds', {
        method: 'POST',
        body: { invoiceId: refundInvoice.id, ...refForm, amount: Number(refForm.amount) },
      });
      pushToast({ title: 'Refund recorded', variant: 'success' });
      setRefundInvoice(null);
      loadData();
    } catch (err) {
      pushToast({ title: 'Refund failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/fees/structures', {
        method: 'POST',
        body: {
          ...structForm,
          amount: Number(structForm.amount),
          dueDayOfMonth: Number(structForm.dueDayOfMonth),
          lateFeePerDay: Number(structForm.lateFeePerDay),
        },
      });
      pushToast({ title: 'Fee structure saved', variant: 'success' });
      setNewStructOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: 'Error saving fee structure', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'aegisdorm-invoices.csv',
      invoices.map((i) => ({
        InvoiceNumber: i.invoiceNumber,
        Student: i.studentName,
        StudentID: i.studentCode,
        Hostel: i.hostelName,
        Period: i.billingPeriod,
        Total: i.totalAmount,
        Paid: i.paidAmount,
        BalanceDue: i.balanceDue,
        DueDate: i.dueDate,
        Status: i.status,
      }))
    );
    pushToast({ title: 'Financial CSV exported', variant: 'info' });
  };

  const downloadReceiptTxt = (p: PaymentItem) => {
    const content = [
      'AEGISDORM UNIVERSITY HOSTEL MANAGEMENT SYSTEM',
      'OFFICIAL FEE PAYMENT RECEIPT',
      '---------------------------------------------',
      `Receipt No:     ${p.receiptNumber}`,
      `Transaction ID: ${p.referenceId}`,
      `Date:           ${formatDate(p.paidAt)}`,
      `Student:        ${p.studentName || 'Resident'} (${p.studentCode || ''})`,
      `Hostel:         ${p.hostelName || ''}`,
      `Invoice:        ${p.invoiceNumber || p.invoiceId} (${p.billingPeriod || ''})`,
      `Entry Type:     ${p.type}`,
      `Payment Method: ${p.method}`,
      `Amount:         ${formatCurrency(p.amount)}`,
      `Notes:          ${p.notes || 'Verified Hostel Accounts Office Receipt'}`,
      '---------------------------------------------',
      'System Owner: Raghuraj Pratap Singh (raghurajpratapsingh8787@gmail.com)',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${p.receiptNumber}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee Management & Billing"
        description={
          canManageFinance
            ? 'Configure fee structures, generate student invoices, record verified payments, apply authorized discounts, and issue refunds.'
            : 'View your hostel fee invoices, track pending dues, and download official payment receipts.'
        }
        actions={
          <>
            {canManageFinance && (
              <>
                <button type="button" onClick={handleExportCsv} className={secondaryBtnCls}>
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInvForm((p) => ({ ...p, studentId: students[0]?.id || '' }));
                    setNewInvOpen(true);
                  }}
                  className={primaryBtnCls}
                >
                  <Plus className="w-4 h-4" />
                  Generate Invoice
                </button>
              </>
            )}
          </>
        }
      />

      {!razorpayConfigured && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            Online Razorpay Test Mode is inactive until <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
            <span className="font-mono">RAZORPAY_KEY_SECRET</span> are configured. Manual Accounts Office payment recording (UPI, Bank Transfer, Cash, Cheque) is active.
          </span>
        </div>
      )}

      {/* Tabs + Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              tab === 'invoices' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Invoices ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              tab === 'payments' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Payment History & Receipts ({payments.length})
          </button>
          {user?.role !== 'STUDENT' && (
            <button
              type="button"
              onClick={() => setTab('structures')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                tab === 'structures' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Fee Structures ({structures.length})
            </button>
          )}
        </div>

        {tab === 'invoices' && (
          <select
            aria-label="Filter invoices by payment status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${inputCls} sm:w-48`}
          >
            <option value="">All Payment Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="REFUNDED">Refunded</option>
          </select>
        )}

        {tab === 'structures' && canManageFinance && (
          <button
            type="button"
            onClick={() => {
              setStructForm((p) => ({ ...p, hostelId: hostels[0]?.id || '' }));
              setNewStructOpen(true);
            }}
            className={secondaryBtnCls}
          >
            <Plus className="w-4 h-4" />
            Add Fee Structure
          </button>
        )}
      </div>

      {/* INVOICES TAB */}
      {tab === 'invoices' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {loading ? (
            <SkeletonRows rows={6} cols={6} />
          ) : filteredInvoices.length === 0 ? (
            <EmptyState title="No invoices found" description="No billing records match your selected filter." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Invoice & Period</th>
                    <th className="py-3 px-4">Student & Hostel</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4 text-right">Balance Due</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-slate-900 dark:text-white">{inv.invoiceNumber}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {inv.billingPeriod} · Due {formatDate(inv.dueDate)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{inv.studentName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {inv.studentCode} · {inv.hostelName}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(inv.totalAmount)}
                        {inv.discountAmount > 0 && (
                          <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                            -{formatCurrency(inv.discountAmount)} disc
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(inv.paidAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(inv.balanceDue)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canManageFinance && inv.balanceDue > 0 && inv.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayForm({
                                  amount: inv.balanceDue,
                                  method: 'UPI',
                                  referenceId: `UTR-${Date.now().toString().slice(-6)}`,
                                  notes: `Fee payment for ${inv.billingPeriod}`,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-violet-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <CreditCard className="w-3.5 h-3.5 shrink-0" />
                              Record Payment
                            </button>
                          )}
                          {canManageFinance && inv.balanceDue > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDiscountInvoice(inv);
                                setDiscForm({ discountAmount: inv.discountAmount, discountReason: inv.discountReason || '' });
                              }}
                              aria-label={`Apply discount to ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              title="Apply authorized discount"
                            >
                              <Percent className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageFinance && inv.paidAmount > inv.refundedAmount && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundInvoice(inv);
                                setRefForm({
                                  amount: inv.paidAmount - inv.refundedAmount,
                                  method: 'BANK_TRANSFER',
                                  referenceId: `RFD-${Date.now().toString().slice(-6)}`,
                                  notes: '',
                                });
                              }}
                              aria-label={`Issue refund for ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                              title="Record refund"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {inv.payments.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setReceiptPayment({
                                  ...inv.payments[0],
                                  studentName: inv.studentName,
                                  studentCode: inv.studentCode,
                                  hostelName: inv.hostelName,
                                  invoiceNumber: inv.invoiceNumber,
                                  billingPeriod: inv.billingPeriod,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Receipt className="w-3.5 h-3.5 shrink-0" />
                              Receipt
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PAYMENTS TAB */}
      {tab === 'payments' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Receipt & Reference</th>
                  <th className="py-3 px-4">Student & Invoice</th>
                  <th className="py-3 px-4">Method & Type</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-mono font-semibold text-slate-900 dark:text-white">{p.receiptNumber}</p>
                      <p className="text-xs font-mono text-slate-500">{p.referenceId}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{p.studentName}</p>
                      <p className="text-xs text-slate-500 font-mono">{p.invoiceNumber} · {p.billingPeriod}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{p.method.replace('_', ' ')}</span>
                      <span className="text-slate-400"> · </span>
                      <StatusText status={p.type === 'REFUND' ? 'REFUNDED' : 'PAID'} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span className={p.type === 'REFUND' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {p.type === 'REFUND' ? '-' : '+'}
                        {formatCurrency(p.amount)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">{formatDate(p.paidAt)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => downloadReceiptTxt(p)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FEE STRUCTURES TAB */}
      {tab === 'structures' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Structure Name</th>
                  <th className="py-3 px-4">Hostel & Room Type</th>
                  <th className="py-3 px-4">Category & Cadence</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Late Fee / Day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {structures.map((fs) => (
                  <tr key={fs.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{fs.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {fs.hostelName} · {fs.roomType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {fs.category.replace('_', ' ')} · {fs.frequency}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(fs.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                      {formatCurrency(fs.lateFeePerDay)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Generate Invoice Modal */}
      <Modal open={newInvOpen} onClose={() => setNewInvOpen(false)} title="Generate Fee Invoice">
        <form onSubmit={handleGenerateInvoice} className="space-y-4">
          <div>
            <label htmlFor="gi-stu" className={labelCls}>Student</label>
            <select id="gi-stu" required value={invForm.studentId} onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })} className={inputCls}>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.studentIdCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gi-per" className={labelCls}>Billing Period</label>
              <input id="gi-per" required value={invForm.billingPeriod} onChange={(e) => setInvForm({ ...invForm, billingPeriod: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="gi-due" className={labelCls}>Due Date</label>
              <input id="gi-due" type="date" required value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="gi-rent" className={labelCls}>Hostel Fee (₹)</label>
              <input id="gi-rent" type="number" min={1} required value={invForm.rentAmount} onChange={(e) => setInvForm({ ...invForm, rentAmount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="gi-mess" className={labelCls}>Mess Fee (₹)</label>
              <input id="gi-mess" type="number" min={0} value={invForm.messAmount} onChange={(e) => setInvForm({ ...invForm, messAmount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="gi-util" className={labelCls}>Electricity/Other (₹)</label>
              <input id="gi-util" type="number" min={0} value={invForm.utilAmount} onChange={(e) => setInvForm({ ...invForm, utilAmount: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gi-disc" className={labelCls}>Scholarship Discount (₹)</label>
              <input id="gi-disc" type="number" min={0} value={invForm.discountAmount} onChange={(e) => setInvForm({ ...invForm, discountAmount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="gi-dres" className={labelCls}>Discount Authorization</label>
              <input id="gi-dres" value={invForm.discountReason} onChange={(e) => setInvForm({ ...invForm, discountReason: e.target.value })} placeholder="Optional" className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewInvOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Issue Invoice</button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={`Record Payment — ${payInvoice?.invoiceNumber || ''}`}
        description={`Student: ${payInvoice?.studentName || ''} · Remaining Balance: ${formatCurrency(payInvoice?.balanceDue || 0)}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rp-amt" className={labelCls}>Amount Received (₹)</label>
              <input id="rp-amt" type="number" min={1} max={payInvoice?.balanceDue} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="rp-mth" className={labelCls}>Payment Method</label>
              <select id="rp-mth" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value as typeof payForm.method })} className={inputCls}>
                <option value="UPI">UPI Transfer</option>
                <option value="BANK_TRANSFER">Bank NEFT / IMPS</option>
                <option value="MANUAL_CASH">Accounts Office Cash</option>
                <option value="CHEQUE">Cheque / Demand Draft</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="rp-ref" className={labelCls}>Unique Transaction / Receipt Reference</label>
            <input id="rp-ref" required value={payForm.referenceId} onChange={(e) => setPayForm({ ...payForm, referenceId: e.target.value })} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label htmlFor="rp-notes" className={labelCls}>Remarks</label>
            <input id="rp-notes" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayInvoice(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Confirm Payment</button>
          </div>
        </form>
      </Modal>

      {/* Discount Modal */}
      <Modal open={Boolean(discountInvoice)} onClose={() => setDiscountInvoice(null)} title={`Apply Discount — ${discountInvoice?.invoiceNumber || ''}`}>
        <form onSubmit={handleApplyDiscount} className="space-y-4">
          <div>
            <label htmlFor="dc-amt" className={labelCls}>Discount Amount (₹)</label>
            <input id="dc-amt" type="number" min={0} max={discountInvoice?.subtotal} required value={discForm.discountAmount} onChange={(e) => setDiscForm({ ...discForm, discountAmount: Number(e.target.value) })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="dc-rsn" className={labelCls}>Authorization Reason</label>
            <input id="dc-rsn" required value={discForm.discountReason} onChange={(e) => setDiscForm({ ...discForm, discountReason: e.target.value })} placeholder="e.g. Dean Merit Scholarship 2026" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDiscountInvoice(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Apply Discount</button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal open={Boolean(refundInvoice)} onClose={() => setRefundInvoice(null)} title={`Record Refund — ${refundInvoice?.invoiceNumber || ''}`}>
        <form onSubmit={handleRecordRefund} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rf-amt" className={labelCls}>Refund Amount (₹)</label>
              <input id="rf-amt" type="number" min={1} max={(refundInvoice?.paidAmount || 0) - (refundInvoice?.refundedAmount || 0)} required value={refForm.amount} onChange={(e) => setRefForm({ ...refForm, amount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="rf-ref" className={labelCls}>Refund Reference</label>
              <input id="rf-ref" required value={refForm.referenceId} onChange={(e) => setRefForm({ ...refForm, referenceId: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>
          <div>
            <label htmlFor="rf-notes" className={labelCls}>Refund Reason</label>
            <input id="rf-notes" required value={refForm.notes} onChange={(e) => setRefForm({ ...refForm, notes: e.target.value })} placeholder="e.g. Overpayment adjustment / semester withdrawal" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRefundInvoice(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Issue Refund</button>
          </div>
        </form>
      </Modal>

      {/* Create Fee Structure Modal */}
      <Modal open={newStructOpen} onClose={() => setNewStructOpen(false)} title="Create Fee Structure">
        <form onSubmit={handleCreateStructure} className="space-y-4">
          <div>
            <label htmlFor="fs-name" className={labelCls}>Fee Structure Title</label>
            <input id="fs-name" required value={structForm.name} onChange={(e) => setStructForm({ ...structForm, name: e.target.value })} placeholder="e.g. Semester Mess & Utilities" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fs-hst" className={labelCls}>Hostel</label>
              <select id="fs-hst" value={structForm.hostelId} onChange={(e) => setStructForm({ ...structForm, hostelId: e.target.value })} className={inputCls}>
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="fs-cat" className={labelCls}>Fee Category</label>
              <select id="fs-cat" value={structForm.category} onChange={(e) => setStructForm({ ...structForm, category: e.target.value })} className={inputCls}>
                <option value="ADMISSION">Admission Fee</option>
                <option value="MONTHLY_HOSTEL">Monthly Hostel Fee</option>
                <option value="SECURITY_DEPOSIT">Security Deposit</option>
                <option value="MESS">Mess Charges</option>
                <option value="ELECTRICITY">Electricity Charges</option>
                <option value="MAINTENANCE">Maintenance Charges</option>
                <option value="LATE_PAYMENT">Late Payment Charges</option>
                <option value="OTHER">Other Fees</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="fs-amt" className={labelCls}>Amount (₹)</label>
              <input id="fs-amt" type="number" min={0} required value={structForm.amount} onChange={(e) => setStructForm({ ...structForm, amount: Number(e.target.value) })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="fs-freq" className={labelCls}>Frequency</label>
              <select id="fs-freq" value={structForm.frequency} onChange={(e) => setStructForm({ ...structForm, frequency: e.target.value })} className={inputCls}>
                <option value="MONTHLY">Monthly</option>
                <option value="SEMESTER">Semester</option>
                <option value="ONE_TIME">One-Time</option>
              </select>
            </div>
            <div>
              <label htmlFor="fs-late" className={labelCls}>Late Fee/Day (₹)</label>
              <input id="fs-late" type="number" min={0} value={structForm.lateFeePerDay} onChange={(e) => setStructForm({ ...structForm, lateFeePerDay: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewStructOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Save Structure</button>
          </div>
        </form>
      </Modal>

      {/* Receipt Preview Modal */}
      <Modal open={Boolean(receiptPayment)} onClose={() => setReceiptPayment(null)} title={`Official Receipt — ${receiptPayment?.receiptNumber || ''}`}>
        {receiptPayment && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Student</span>
                <span className="font-semibold text-slate-900 dark:text-white">{receiptPayment.studentName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Invoice Number</span>
                <span className="font-mono">{receiptPayment.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction Ref</span>
                <span className="font-mono">{receiptPayment.referenceId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span>{receiptPayment.method.replace('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date Paid</span>
                <span className="font-mono">{formatDate(receiptPayment.paidAt)}</span>
              </div>
              <div className="flex justify-between pt-3 border-t border-slate-200 dark:border-slate-800 text-base font-bold">
                <span>Amount Paid</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">{formatCurrency(receiptPayment.amount)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReceiptPayment(null)} className={secondaryBtnCls}>Close</button>
              <button type="button" onClick={() => downloadReceiptTxt(receiptPayment)} className={primaryBtnCls}>
                <Download className="w-4 h-4" />
                Download Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
