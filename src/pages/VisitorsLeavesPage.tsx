import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Check, X, LogOut, Download, CalendarClock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, exportRowsToCsv, formatDate } from '../lib/api';
import type { LeaveRequestItem, StudentProfile, VisitorItem } from '../types/hostel';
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

export function VisitorsLeavesPage() {
  const { user, studentProfile, pushToast } = useAuth();
  const [tab, setTab] = useState<'visitors' | 'leaves'>(user?.role === 'STUDENT' ? 'leaves' : 'visitors');
  const [visitors, setVisitors] = useState<VisitorItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestItem[]>([]);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [visModal, setVisModal] = useState(false);
  const [leaveModal, setLeaveModal] = useState(false);
  const [reviewLeave, setReviewLeave] = useState<LeaveRequestItem | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [visForm, setVisForm] = useState({
    studentId: '',
    visitorName: '',
    phoneNumber: '',
    identityDocRef: '',
    purpose: '',
  });

  const [lvForm, setLvForm] = useState({
    destination: '',
    departureDate: new Date().toISOString().slice(0, 10),
    expectedReturnDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    guardianContact: studentProfile?.guardianPhone || '',
    reason: '',
  });

  const isStaff = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vRes, lRes] = await Promise.all([
        apiRequest<{ visitors: VisitorItem[] }>('/api/ops/visitors'),
        apiRequest<{ leaveRequests: LeaveRequestItem[] }>('/api/ops/leaves'),
      ]);
      setVisitors(vRes.visitors);
      setLeaves(lRes.leaveRequests);
      if (isStaff) {
        const sRes = await apiRequest<{ students: StudentProfile[] }>('/api/students?allocated=true');
        setStudents(sRes.students);
      }
    } catch (err) {
      pushToast({ title: 'Load error', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [isStaff, pushToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegisterVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/visitors', { method: 'POST', body: visForm });
      pushToast({ title: 'Visitor registered', variant: 'success' });
      setVisModal(false);
      setVisForm({ studentId: '', visitorName: '', phoneNumber: '', identityDocRef: '', purpose: '' });
      loadData();
    } catch (err) {
      pushToast({ title: 'Error registering visitor', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVisitorAction = async (id: string, action: 'APPROVE' | 'REJECT' | 'CHECK_OUT') => {
    try {
      await apiRequest(`/api/ops/visitors/${id}`, { method: 'PATCH', body: { action } });
      pushToast({ title: `Visitor ${action.replace('_', ' ').toLowerCase()}`, variant: 'success' });
      loadData();
    } catch (err) {
      pushToast({ title: 'Action failed', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/leaves', { method: 'POST', body: lvForm });
      pushToast({ title: 'Leave application submitted', description: 'Hostel warden has been notified.', variant: 'success' });
      setLeaveModal(false);
      setLvForm({
        destination: '',
        departureDate: new Date().toISOString().slice(0, 10),
        expectedReturnDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        guardianContact: studentProfile?.guardianPhone || '',
        reason: '',
      });
      loadData();
    } catch (err) {
      pushToast({ title: 'Application rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewLeave) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/ops/leaves/${reviewLeave.id}`, {
        method: 'PATCH',
        body: { status: reviewDecision, wardenRemarks: reviewRemarks },
      });
      pushToast({ title: `Leave request ${reviewDecision.toLowerCase()}`, description: 'Student notified in real time.', variant: 'success' });
      setReviewLeave(null);
      setReviewRemarks('');
      loadData();
    } catch (err) {
      pushToast({ title: 'Review failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visitor Management & Leave Requests"
        description="Gate security visitor passes, entry/exit logs, and resident overnight leave approval workflows."
        actions={
          <>
            {isStaff && tab === 'visitors' && (
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    'aegisdorm-visitors.csv',
                    visitors.map((v) => ({
                      Visitor: v.visitorName,
                      Student: v.studentName,
                      Hostel: v.hostelName,
                      Phone: v.phoneNumber,
                      IdentityRef: v.identityDocRef,
                      Purpose: v.purpose,
                      Status: v.approvalStatus,
                      Entry: v.entryTime || '',
                      Exit: v.exitTime || '',
                    }))
                  )
                }
                className={secondaryBtnCls}
              >
                <Download className="w-4 h-4" />
                Export Report
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setVisForm((p) => ({ ...p, studentId: students[0]?.id || '' }));
                setVisModal(true);
              }}
              className={user?.role === 'STUDENT' ? secondaryBtnCls : primaryBtnCls}
            >
              <Plus className="w-4 h-4" />
              Register Visitor
            </button>
            {user?.role === 'STUDENT' && (
              <button type="button" onClick={() => setLeaveModal(true)} className={primaryBtnCls}>
                <CalendarClock className="w-4 h-4" />
                Apply for Leave
              </button>
            )}
          </>
        }
      />

      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
        <button
          type="button"
          onClick={() => setTab('visitors')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            tab === 'visitors' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Visitor Passes ({visitors.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('leaves')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            tab === 'leaves' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Leave Applications ({leaves.length})
        </button>
      </div>

      {tab === 'visitors' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {loading ? (
            <SkeletonRows rows={5} cols={6} />
          ) : visitors.length === 0 ? (
            <EmptyState title="No visitor entries" description="Register a visitor pass to track gate approvals and exit times." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Visitor & ID Ref</th>
                    <th className="py-3 px-4">Resident & Hostel</th>
                    <th className="py-3 px-4">Purpose</th>
                    <th className="py-3 px-4">Entry / Exit</th>
                    <th className="py-3 px-4">Status</th>
                    {isStaff && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {visitors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{v.visitorName}</p>
                        <p className="text-xs font-mono text-slate-500">{v.phoneNumber} · {v.identityDocRef}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{v.studentName}</p>
                        <p className="text-xs text-slate-500">{v.hostelName}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-xs">{v.purpose}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500">
                        <div>In: {v.entryTime ? new Date(v.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</div>
                        <div>Out: {v.exitTime ? new Date(v.exitTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'On premises'}</div>
                      </td>
                      <td className="py-3 px-4"><StatusText status={v.approvalStatus} /></td>
                      {isStaff && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {v.approvalStatus === 'PENDING' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleVisitorAction(v.id, 'APPROVE')}
                                  aria-label={`Approve visitor ${v.visitorName}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleVisitorAction(v.id, 'REJECT')}
                                  aria-label={`Reject visitor ${v.visitorName}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            )}
                            {v.approvalStatus === 'APPROVED' && !v.exitTime && (
                              <button
                                type="button"
                                onClick={() => handleVisitorAction(v.id, 'CHECK_OUT')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                Mark Exit
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'leaves' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {loading ? (
            <SkeletonRows rows={4} cols={5} />
          ) : leaves.length === 0 ? (
            <EmptyState title="No leave applications" description="Student overnight leave requests and warden decisions appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Student & Hostel</th>
                    <th className="py-3 px-4">Destination & Reason</th>
                    <th className="py-3 px-4">Dates & Guardian</th>
                    <th className="py-3 px-4">Status & Remarks</th>
                    {isStaff && <th className="py-3 px-4 text-right">Review</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {leaves.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{l.studentName}</p>
                        <p className="text-xs text-slate-500">{l.hostelName} · {l.studentCode}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{l.destination}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xs">{l.reason}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                        <div>{formatDate(l.departureDate)} → {formatDate(l.expectedReturnDate)}</div>
                        <div>Guardian: {l.guardianContact}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={l.status} />
                        {l.wardenRemarks && <p className="text-xs text-slate-500 mt-0.5 max-w-xs">{l.wardenRemarks}</p>}
                      </td>
                      {isStaff && (
                        <td className="py-3 px-4 text-right">
                          {l.status === 'PENDING' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewLeave(l);
                                setReviewDecision('APPROVED');
                                setReviewRemarks('Guardian contact verified; leave approved.');
                              }}
                              className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                            >
                              Review
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Reviewed</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Register Visitor Modal */}
      <Modal open={visModal} onClose={() => setVisModal(false)} title="Register Hostel Visitor">
        <form onSubmit={handleRegisterVisitor} className="space-y-4">
          {isStaff && (
            <div>
              <label htmlFor="v-stu" className={labelCls}>Resident Being Visited</label>
              <select id="v-stu" required value={visForm.studentId} onChange={(e) => setVisForm({ ...visForm, studentId: e.target.value })} className={inputCls}>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName} ({s.hostelName} · Room {s.roomNumber})</option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="v-name" className={labelCls}>Visitor Full Name</label>
              <input id="v-name" required value={visForm.visitorName} onChange={(e) => setVisForm({ ...visForm, visitorName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="v-phone" className={labelCls}>Phone Number</label>
              <input id="v-phone" required value={visForm.phoneNumber} onChange={(e) => setVisForm({ ...visForm, phoneNumber: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="v-id" className={labelCls}>Government / Identity Document Reference</label>
            <input id="v-id" required value={visForm.identityDocRef} onChange={(e) => setVisForm({ ...visForm, identityDocRef: e.target.value })} placeholder="e.g. DL-44219" className={inputCls} />
          </div>
          <div>
            <label htmlFor="v-purp" className={labelCls}>Purpose of Visit</label>
            <input id="v-purp" required value={visForm.purpose} onChange={(e) => setVisForm({ ...visForm, purpose: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setVisModal(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Submit Entry</button>
          </div>
        </form>
      </Modal>

      {/* Apply for Leave Modal */}
      <Modal open={leaveModal} onClose={() => setLeaveModal(false)} title="Apply for Overnight Leave">
        <form onSubmit={handleApplyLeave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="lv-dep" className={labelCls}>Departure Date</label>
              <input id="lv-dep" type="date" required value={lvForm.departureDate} onChange={(e) => setLvForm({ ...lvForm, departureDate: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="lv-ret" className={labelCls}>Expected Return Date</label>
              <input id="lv-ret" type="date" required value={lvForm.expectedReturnDate} onChange={(e) => setLvForm({ ...lvForm, expectedReturnDate: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="lv-dest" className={labelCls}>Destination City / Address</label>
              <input id="lv-dest" required value={lvForm.destination} onChange={(e) => setLvForm({ ...lvForm, destination: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="lv-guard" className={labelCls}>Guardian Verification Phone</label>
              <input id="lv-guard" required value={lvForm.guardianContact} onChange={(e) => setLvForm({ ...lvForm, guardianContact: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="lv-rsn" className={labelCls}>Reason for Leave</label>
            <textarea id="lv-rsn" required minLength={5} rows={3} value={lvForm.reason} onChange={(e) => setLvForm({ ...lvForm, reason: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLeaveModal(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Submit Leave Application</button>
          </div>
        </form>
      </Modal>

      {/* Warden Review Leave Modal */}
      <Modal
        open={Boolean(reviewLeave)}
        onClose={() => setReviewLeave(null)}
        title={`Review Leave — ${reviewLeave?.studentName || ''}`}
        description={`${reviewLeave?.destination || ''} (${formatDate(reviewLeave?.departureDate)} to ${formatDate(reviewLeave?.expectedReturnDate)})`}
      >
        <form onSubmit={handleReviewLeave} className="space-y-4">
          <div>
            <label htmlFor="rl-dec" className={labelCls}>Decision</label>
            <select id="rl-dec" value={reviewDecision} onChange={(e) => setReviewDecision(e.target.value as 'APPROVED' | 'REJECTED')} className={inputCls}>
              <option value="APPROVED">Approve Leave Pass</option>
              <option value="REJECTED">Reject Application</option>
            </select>
          </div>
          <div>
            <label htmlFor="rl-rem" className={labelCls}>Warden Remarks</label>
            <textarea id="rl-rem" required rows={2} value={reviewRemarks} onChange={(e) => setReviewRemarks(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewLeave(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Submit Decision</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
