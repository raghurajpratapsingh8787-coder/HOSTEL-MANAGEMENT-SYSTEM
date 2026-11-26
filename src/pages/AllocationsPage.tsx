import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BedDouble, ArrowRightLeft, LogIn, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, formatCurrency, formatDate } from '../lib/api';
import type { AllocationItem, HostelItem, RoomItem, StudentProfile } from '../types/hostel';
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

export function AllocationsPage() {
  const { pushToast } = useAuth();
  const [allocations, setAllocations] = useState<AllocationItem[]>([]);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [allocOpen, setAllocOpen] = useState(false);
  const [transferAlloc, setTransferAlloc] = useState<AllocationItem | null>(null);
  const [checkoutAlloc, setCheckoutAlloc] = useState<AllocationItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // New Allocation Wizard State
  const [form, setForm] = useState({
    studentId: '',
    hostelId: '',
    roomId: '',
    bedId: '',
    allocationDate: new Date().toISOString().slice(0, 10),
    expectedCheckoutDate: '2027-05-31',
    securityDeposit: 10000,
  });

  // Transfer State
  const [trForm, setTrForm] = useState({
    targetHostelId: '',
    targetRoomId: '',
    targetBedId: '',
    reason: '',
  });

  // Checkout State
  const [damageDeduction, setDamageDeduction] = useState(0);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, sRes, hRes, rRes] = await Promise.all([
        apiRequest<{ allocations: AllocationItem[] }>('/api/students/allocations/list'),
        apiRequest<{ students: StudentProfile[] }>('/api/students'),
        apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
        apiRequest<{ rooms: RoomItem[] }>('/api/hostels/rooms'),
      ]);
      setAllocations(aRes.allocations);
      setStudents(sRes.students);
      setHostels(hRes.hostels);
      setRooms(rRes.rooms);
    } catch (err) {
      pushToast({ title: 'Failed to load allocations', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const unassignedStudents = useMemo(() => students.filter((s) => !s.roomId), [students]);

  const roomsForHostel = useMemo(
    () => rooms.filter((r) => r.hostelId === form.hostelId && r.availableBeds > 0 && r.status !== 'UNDER_MAINTENANCE'),
    [rooms, form.hostelId]
  );

  const availableBedsForRoom = useMemo(() => {
    const r = rooms.find((item) => item.id === form.roomId);
    return r ? r.beds.filter((b) => b.status === 'AVAILABLE') : [];
  }, [rooms, form.roomId]);

  const transferRooms = useMemo(
    () => rooms.filter((r) => r.hostelId === trForm.targetHostelId && r.availableBeds > 0 && r.status !== 'UNDER_MAINTENANCE'),
    [rooms, trForm.targetHostelId]
  );
  const transferBeds = useMemo(() => {
    const r = rooms.find((item) => item.id === trForm.targetRoomId);
    return r ? r.beds.filter((b) => b.status === 'AVAILABLE') : [];
  }, [rooms, trForm.targetRoomId]);

  const openAllocModal = () => {
    const firstStu = unassignedStudents[0]?.id || '';
    const firstHostel = hostels[0]?.id || '';
    const firstRoom = rooms.find((r) => r.hostelId === firstHostel && r.availableBeds > 0);
    const firstBed = firstRoom?.beds.find((b) => b.status === 'AVAILABLE');
    setForm({
      studentId: firstStu,
      hostelId: firstHostel,
      roomId: firstRoom?.id || '',
      bedId: firstBed?.id || '',
      allocationDate: new Date().toISOString().slice(0, 10),
      expectedCheckoutDate: '2027-05-31',
      securityDeposit: 10000,
    });
    setAllocOpen(true);
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/students/allocations', {
        method: 'POST',
        body: { ...form, securityDeposit: Number(form.securityDeposit) },
      });
      pushToast({ title: 'Bed allocated atomically', description: 'Room occupancy and resident records updated.', variant: 'success' });
      setAllocOpen(false);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Allocation rejected', description: err instanceof ApiError ? err.message : 'Conflict', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckIn = async (alloc: AllocationItem) => {
    try {
      await apiRequest(`/api/students/allocations/${alloc.id}/check-in`, { method: 'POST' });
      pushToast({ title: 'Check-in recorded', description: `${alloc.studentName} checked into Room ${alloc.roomNumber}.`, variant: 'success' });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Check-in error', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAlloc) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/students/allocations/${transferAlloc.id}/transfer`, {
        method: 'POST',
        body: trForm,
      });
      pushToast({ title: 'Room transfer completed', description: `${transferAlloc.studentName} moved to new room atomically.`, variant: 'success' });
      setTransferAlloc(null);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Transfer rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutAlloc) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        settlement: { depositAppliedToDues: number; refundableDeposit: number; finalPendingDues: number };
      }>(`/api/students/allocations/${checkoutAlloc.id}/check-out`, {
        method: 'POST',
        body: { damageDeduction: Number(damageDeduction) },
      });
      pushToast({
        title: 'Check-out completed',
        description: `Refundable deposit: ${formatCurrency(res.settlement.refundableDeposit)} · Final dues: ${formatCurrency(res.settlement.finalPendingDues)}`,
        variant: 'success',
      });
      setCheckoutAlloc(null);
      setDamageDeduction(0);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Checkout failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  // Live checkout settlement calculation preview
  const checkoutPreview = checkoutAlloc
    ? (() => {
        const totalOwed = checkoutAlloc.currentPendingDues + Math.max(0, Number(damageDeduction || 0));
        const applied = Math.min(checkoutAlloc.securityDeposit, totalOwed);
        return {
          applied,
          refundable: Math.max(0, checkoutAlloc.securityDeposit - applied),
          finalDues: Math.max(0, totalOwed - applied),
        };
      })()
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Room Allocation & Check-In / Out"
        description="Atomic, conflict-free bed assignment with hostel gender eligibility validation, transfers, and security deposit settlement."
        actions={
          <button type="button" onClick={openAllocModal} className={primaryBtnCls}>
            <BedDouble className="w-4 h-4" />
            Allocate Room
          </button>
        }
      />

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows rows={6} cols={6} />
        ) : allocations.length === 0 ? (
          <EmptyState
            title="No room allocations recorded"
            description="Assign an unallocated student to an available bed to begin tracking residency."
            action={
              <button type="button" onClick={openAllocModal} className={primaryBtnCls}>
                Allocate First Bed
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Hostel · Room · Bed</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Deposit / Dues</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {allocations.map((a) => {
                  const isLive = a.status === 'ACTIVE' || a.status === 'CHECKED_IN';
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{a.studentName}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{a.studentCode}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{a.hostelName}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          Room {a.roomNumber} · {a.bedLabel} · {a.floorLabel}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 font-mono">
                        <div>Alloc: {formatDate(a.allocationDate)}</div>
                        <div>{a.actualCheckoutDate ? `Out: ${formatDate(a.actualCheckoutDate)}` : `Exp: ${formatDate(a.expectedCheckoutDate)}`}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <div className="text-slate-900 dark:text-white font-semibold">Dep: {formatCurrency(a.securityDeposit)}</div>
                        <div className={a.currentPendingDues > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                          Due: {formatCurrency(a.status === 'CHECKED_OUT' ? a.finalPendingDues : a.currentPendingDues)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={a.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isLive ? (
                          <div className="inline-flex items-center gap-1.5">
                            {a.status === 'ACTIVE' && (
                              <button
                                type="button"
                                onClick={() => handleCheckIn(a)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                              >
                                <LogIn className="w-3.5 h-3.5" />
                                Check In
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setTransferAlloc(a);
                                const nextRoom = rooms.find((r) => r.hostelId === a.hostelId && r.availableBeds > 0 && r.id !== a.roomId);
                                setTrForm({
                                  targetHostelId: a.hostelId,
                                  targetRoomId: nextRoom?.id || '',
                                  targetBedId: nextRoom?.beds.find((b) => b.status === 'AVAILABLE')?.id || '',
                                  reason: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Transfer
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCheckoutAlloc(a);
                                setDamageDeduction(0);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Check Out
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Archived</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Allocate Room Modal */}
      <Modal
        open={allocOpen}
        onClose={() => setAllocOpen(false)}
        title="Allocate Room & Bed"
        description="Server-side transaction prevents duplicate active allocations, gender mismatches, and bed double-booking."
      >
        <form onSubmit={handleAllocate} className="space-y-4">
          <div>
            <label htmlFor="al-stu" className={labelCls}>Select Unassigned Student</label>
            <select id="al-stu" required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className={inputCls}>
              <option value="">Choose student...</option>
              {unassignedStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentIdCode}) · {s.gender} · {s.department}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="al-hst" className={labelCls}>Hostel</label>
              <select
                id="al-hst"
                required
                value={form.hostelId}
                onChange={(e) => {
                  const hId = e.target.value;
                  const firstR = rooms.find((r) => r.hostelId === hId && r.availableBeds > 0 && r.status !== 'UNDER_MAINTENANCE');
                  const firstB = firstR?.beds.find((b) => b.status === 'AVAILABLE');
                  setForm({ ...form, hostelId: hId, roomId: firstR?.id || '', bedId: firstB?.id || '' });
                }}
                className={inputCls}
              >
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.genderEligibility})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="al-rm" className={labelCls}>Available Room</label>
              <select
                id="al-rm"
                required
                value={form.roomId}
                onChange={(e) => {
                  const r = rooms.find((item) => item.id === e.target.value);
                  const b = r?.beds.find((bed) => bed.status === 'AVAILABLE');
                  setForm({ ...form, roomId: e.target.value, bedId: b?.id || '' });
                }}
                className={inputCls}
              >
                <option value="">Select room...</option>
                {roomsForHostel.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomNumber} ({r.availableBeds} avail · {formatCurrency(r.monthlyFee)})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="al-bed" className={labelCls}>Available Bed</label>
              <select id="al-bed" required value={form.bedId} onChange={(e) => setForm({ ...form, bedId: e.target.value })} className={inputCls}>
                <option value="">Select bed...</option>
                {availableBedsForRoom.map((b) => (
                  <option key={b.id} value={b.id}>{b.bedLabel}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="al-dep" className={labelCls}>Security Deposit (₹)</label>
              <input id="al-dep" type="number" min={0} required value={form.securityDeposit} onChange={(e) => setForm({ ...form, securityDeposit: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="al-date" className={labelCls}>Allocation Date</label>
              <input id="al-date" type="date" required value={form.allocationDate} onChange={(e) => setForm({ ...form, allocationDate: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="al-exp" className={labelCls}>Expected Checkout</label>
              <input id="al-exp" type="date" required value={form.expectedCheckoutDate} onChange={(e) => setForm({ ...form, expectedCheckoutDate: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAllocOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>
              {submitting ? 'Allocating...' : 'Confirm Allocation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal
        open={Boolean(transferAlloc)}
        onClose={() => setTransferAlloc(null)}
        title={`Transfer Room — ${transferAlloc?.studentName || ''}`}
        description={`Currently in ${transferAlloc?.hostelName || ''} Room ${transferAlloc?.roomNumber || ''} (${transferAlloc?.bedLabel || ''})`}
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tr-hst" className={labelCls}>Target Hostel</label>
              <select
                id="tr-hst"
                required
                value={trForm.targetHostelId}
                onChange={(e) => {
                  const hId = e.target.value;
                  const r = rooms.find((rm) => rm.hostelId === hId && rm.availableBeds > 0);
                  setTrForm({ ...trForm, targetHostelId: hId, targetRoomId: r?.id || '', targetBedId: r?.beds.find((b) => b.status === 'AVAILABLE')?.id || '' });
                }}
                className={inputCls}
              >
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-rm" className={labelCls}>Target Room</label>
              <select
                id="tr-rm"
                required
                value={trForm.targetRoomId}
                onChange={(e) => {
                  const r = rooms.find((rm) => rm.id === e.target.value);
                  setTrForm({ ...trForm, targetRoomId: e.target.value, targetBedId: r?.beds.find((b) => b.status === 'AVAILABLE')?.id || '' });
                }}
                className={inputCls}
              >
                <option value="">Select room...</option>
                {transferRooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.roomNumber} ({r.availableBeds} avail)</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-bed" className={labelCls}>Target Bed</label>
              <select id="tr-bed" required value={trForm.targetBedId} onChange={(e) => setTrForm({ ...trForm, targetBedId: e.target.value })} className={inputCls}>
                <option value="">Select bed...</option>
                {transferBeds.map((b) => (
                  <option key={b.id} value={b.id}>{b.bedLabel}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="tr-reason" className={labelCls}>Transfer Reason (recorded in audit log)</label>
            <input id="tr-reason" required value={trForm.reason} onChange={(e) => setTrForm({ ...trForm, reason: e.target.value })} placeholder="e.g. Medical ground floor request" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTransferAlloc(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Complete Transfer</button>
          </div>
        </form>
      </Modal>

      {/* Check-Out & Deposit Settlement Modal */}
      <Modal
        open={Boolean(checkoutAlloc)}
        onClose={() => setCheckoutAlloc(null)}
        title={`Hostel Check-Out — ${checkoutAlloc?.studentName || ''}`}
        description="Atomically releases the bed and computes security deposit adjustment against outstanding fee dues."
      >
        {checkoutAlloc && checkoutPreview && (
          <form onSubmit={handleCheckout} className="space-y-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Security Deposit Held</span>
                <span className="font-mono font-semibold">{formatCurrency(checkoutAlloc.securityDeposit)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Unpaid Fee Invoices</span>
                <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">{formatCurrency(checkoutAlloc.currentPendingDues)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="text-slate-600 dark:text-slate-400">Deposit Applied to Dues</span>
                <span className="font-mono font-semibold">{formatCurrency(checkoutPreview.applied)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">Refundable Security Deposit</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(checkoutPreview.refundable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-700 dark:text-rose-400 font-medium">Final Balance Owed by Student</span>
                <span className="font-mono font-bold text-rose-700 dark:text-rose-400">{formatCurrency(checkoutPreview.finalDues)}</span>
              </div>
            </div>

            <div>
              <label htmlFor="co-dmg" className={labelCls}>Room Inspection / Damage Deduction (₹)</label>
              <input
                id="co-dmg"
                type="number"
                min={0}
                value={damageDeduction}
                onChange={(e) => setDamageDeduction(Number(e.target.value))}
                className={inputCls}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCheckoutAlloc(null)} className={secondaryBtnCls}>Cancel</button>
              <button type="submit" disabled={submitting} className={primaryBtnCls}>
                {submitting ? 'Processing...' : 'Finalize Check-Out'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
