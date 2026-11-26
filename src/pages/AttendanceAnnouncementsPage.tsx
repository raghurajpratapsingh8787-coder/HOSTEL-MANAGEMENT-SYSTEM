import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, Download, CheckCircle2, XCircle, Edit3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, exportRowsToCsv, formatDate } from '../lib/api';
import type { AnnouncementItem, AttendanceItem, HostelItem, StudentProfile } from '../types/hostel';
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

export function AttendanceAnnouncementsPage() {
  const { user, pushToast } = useAuth();
  const [date, setDate] = useState('2026-11-26');
  const [hostelFilter, setHostelFilter] = useState('');
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [annOpen, setAnnOpen] = useState(false);
  const [correctModal, setCorrectModal] = useState<AttendanceItem | null>(null);
  const [correctStatus, setCorrectStatus] = useState<'PRESENT' | 'ABSENT' | 'ON_LEAVE'>('PRESENT');
  const [correctReason, setCorrectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [annForm, setAnnForm] = useState({
    hostelId: '',
    title: '',
    category: 'HOSTEL_NOTICE',
    content: '',
    pinned: false,
  });

  const isStaff = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (isStaff && date) qs.set('date', date);
      if (hostelFilter) qs.set('hostelId', hostelFilter);

      const [attRes, annRes] = await Promise.all([
        apiRequest<{ attendance: AttendanceItem[] }>(`/api/ops/attendance?${qs.toString()}`),
        apiRequest<{ announcements: AnnouncementItem[] }>('/api/ops/announcements'),
      ]);
      setAttendance(attRes.attendance);
      setAnnouncements(annRes.announcements);

      if (isStaff) {
        const [hRes, sRes] = await Promise.all([
          apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
          apiRequest<{ students: StudentProfile[] }>('/api/students?allocated=true'),
        ]);
        setHostels(hRes.hostels);
        setStudents(sRes.students);
      }
    } catch (err) {
      pushToast({ title: 'Failed to load attendance & notices', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [date, hostelFilter, isStaff, pushToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const markAttendance = async (studentId: string, status: 'PRESENT' | 'ABSENT') => {
    try {
      await apiRequest('/api/ops/attendance', {
        method: 'POST',
        body: { studentId, date, status },
      });
      pushToast({ title: `Marked ${status.toLowerCase()}`, variant: 'success' });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Could not mark attendance', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    }
  };

  const handleCorrectAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctModal) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/attendance', {
        method: 'POST',
        body: {
          studentId: correctModal.studentId,
          date: correctModal.date,
          status: correctStatus,
          correctionReason: correctReason,
        },
      });
      pushToast({ title: 'Attendance corrected with audit record', variant: 'success' });
      setCorrectModal(null);
      setCorrectReason('');
      loadAll();
    } catch (err) {
      pushToast({ title: 'Correction rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/announcements', {
        method: 'POST',
        body: {
          ...annForm,
          hostelId: annForm.hostelId || (user?.role === 'WARDEN' ? hostels[0]?.id || null : null),
        },
      });
      pushToast({ title: 'Announcement broadcast', description: 'Residents notified via Socket.IO & notification center.', variant: 'success' });
      setAnnOpen(false);
      setAnnForm({ hostelId: '', title: '', category: 'HOSTEL_NOTICE', content: '', pinned: false });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Broadcast failed', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const unmarkedStudents = isStaff
    ? students.filter(
        (s) =>
          (!hostelFilter || s.hostelId === hostelFilter) &&
          !attendance.some((a) => a.studentId === s.id && a.date === date)
      )
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance & Campus Announcements"
        description={
          isStaff
            ? 'Record daily resident roll call, log audited attendance corrections, and broadcast real-time hostel notices.'
            : 'Review your daily hostel attendance record and official residential hall announcements.'
        }
        actions={
          isStaff && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    `aegisdorm-attendance-${date}.csv`,
                    attendance.map((a) => ({
                      Date: a.date,
                      Student: a.studentName,
                      StudentID: a.studentCode,
                      Hostel: a.hostelName,
                      Room: a.roomNumber,
                      Status: a.status,
                      CorrectionReason: a.correctionReason || '',
                    }))
                  )
                }
                className={secondaryBtnCls}
              >
                <Download className="w-4 h-4" />
                Export Roll Call
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnnForm((p) => ({
                    ...p,
                    hostelId: user?.role === 'WARDEN' ? hostels[0]?.id || '' : '',
                  }));
                  setAnnOpen(true);
                }}
                className={primaryBtnCls}
              >
                <Megaphone className="w-4 h-4" />
                Publish Notice
              </button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Attendance Ledger */}
        <section className="lg:col-span-7 space-y-4">
          {isStaff && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
              <div>
                <label htmlFor="att-date" className={labelCls}>Roll Call Date</label>
                <input id="att-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label htmlFor="att-hst" className={labelCls}>Hostel</label>
                <select id="att-hst" value={hostelFilter} onChange={(e) => setHostelFilter(e.target.value)} className={inputCls}>
                  <option value="">All Accessible Hostels</option>
                  {hostels.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Unmarked Students Quick Roll Call */}
          {isStaff && unmarkedStudents.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white mb-3">
                Pending Roll Call for {formatDate(date)} ({unmarkedStudents.length})
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {unmarkedStudents.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{s.fullName}</p>
                      <p className="text-xs font-mono text-slate-500">{s.hostelName} · Room {s.roomNumber}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => markAttendance(s.id, 'PRESENT')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() => markAttendance(s.id, 'ABSENT')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Absent
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recorded Attendance Table */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            {loading ? (
              <SkeletonRows rows={5} cols={4} />
            ) : attendance.length === 0 ? (
              <EmptyState title="No attendance entries" description="No attendance records logged for the selected date." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Resident</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Status</th>
                      {isStaff && <th className="py-3 px-4 text-right">Correction</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {attendance.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-white">{a.studentName}</p>
                          <p className="text-xs font-mono text-slate-500">{a.hostelName} · Room {a.roomNumber}</p>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">{formatDate(a.date)}</td>
                        <td className="py-3 px-4">
                          <StatusText status={a.status} />
                          {a.correctionReason && (
                            <p className="text-[11px] text-slate-500 mt-0.5">Audit: {a.correctionReason}</p>
                          )}
                        </td>
                        {isStaff && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectModal(a);
                                setCorrectStatus(a.status === 'PRESENT' ? 'ABSENT' : 'PRESENT');
                                setCorrectReason('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Correct
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Announcements Board */}
        <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 self-start">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white pb-4 border-b border-slate-200 dark:border-slate-800">
            Hostel Announcements & Notices
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {announcements.map((a) => (
              <article key={a.id} className="py-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-violet-700 dark:text-cyan-400">
                    {a.category.replace('_', ' ')}
                  </span>
                  <span className="font-mono">{formatDate(a.createdAt)}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{a.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{a.content}</p>
                <p className="text-[11px] text-slate-500">
                  Scope: {a.hostelName} · Published by {a.publishedByName}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>

      {/* Audit Correction Modal */}
      <Modal
        open={Boolean(correctModal)}
        onClose={() => setCorrectModal(null)}
        title={`Correct Attendance — ${correctModal?.studentName || ''}`}
        description="Every post-roll-call modification requires a mandatory audit justification."
      >
        <form onSubmit={handleCorrectAttendance} className="space-y-4">
          <div>
            <label htmlFor="ac-st" className={labelCls}>Corrected Status</label>
            <select id="ac-st" value={correctStatus} onChange={(e) => setCorrectStatus(e.target.value as 'PRESENT' | 'ABSENT' | 'ON_LEAVE')} className={inputCls}>
              <option value="PRESENT">Present</option>
              <option value="ABSENT">Absent</option>
              <option value="ON_LEAVE">On Approved Leave</option>
            </select>
          </div>
          <div>
            <label htmlFor="ac-rsn" className={labelCls}>Mandatory Audit Reason</label>
            <input id="ac-rsn" required minLength={3} value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} placeholder="e.g. Late arrival from university lab verified by advisor" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrectModal(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Save Audited Correction</button>
          </div>
        </form>
      </Modal>

      {/* Publish Announcement Modal */}
      <Modal open={annOpen} onClose={() => setAnnOpen(false)} title="Publish Hostel Announcement">
        <form onSubmit={handlePublishAnnouncement} className="space-y-4">
          <div>
            <label htmlFor="an-title" className={labelCls}>Announcement Headline</label>
            <input id="an-title" required minLength={4} value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="an-cat" className={labelCls}>Category</label>
              <select id="an-cat" value={annForm.category} onChange={(e) => setAnnForm({ ...annForm, category: e.target.value })} className={inputCls}>
                <option value="HOSTEL_NOTICE">Hostel Notice</option>
                <option value="MAINTENANCE">Maintenance Announcement</option>
                <option value="FEE_REMINDER">Fee Reminder</option>
                <option value="EVENT">Campus Event</option>
                <option value="EMERGENCY">Emergency Notification</option>
                <option value="RULE_UPDATE">Rule Update</option>
              </select>
            </div>
            <div>
              <label htmlFor="an-hst" className={labelCls}>Target Hostel</label>
              <select id="an-hst" value={annForm.hostelId} onChange={(e) => setAnnForm({ ...annForm, hostelId: e.target.value })} className={inputCls}>
                {user?.role === 'SUPER_ADMIN' && <option value="">All Campus Hostels</option>}
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="an-body" className={labelCls}>Message Body</label>
            <textarea id="an-body" required minLength={8} rows={4} value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAnnOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Broadcast Notice</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
