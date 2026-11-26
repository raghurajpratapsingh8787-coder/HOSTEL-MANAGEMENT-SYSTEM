import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Upload, ArrowRight, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, formatCurrency, formatDate, uploadAttachment } from '../lib/api';
import type { ComplaintItem, HostelItem, MaintenanceItem } from '../types/hostel';
import {
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  primaryBtnCls,
  secondaryBtnCls,
  SkeletonRows,
  StatCard,
  StatusText,
} from '../components/ui/Primitives';

const COMPLAINT_CATEGORIES = [
  'ELECTRICITY',
  'WATER',
  'CLEANING',
  'INTERNET',
  'FURNITURE',
  'BATHROOM',
  'ROOM_MAINTENANCE',
  'SECURITY',
  'OTHER',
] as const;

export function ComplaintsPage() {
  const { user, studentProfile, pushToast } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const [newOpen, setNewOpen] = useState(false);
  const [selected, setSelected] = useState<ComplaintItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'ELECTRICITY',
    roomNumber: studentProfile?.roomNumber && studentProfile.roomNumber !== '—' ? studentProfile.roomNumber : '',
    description: '',
    attachmentUrl: '' as string | null,
  });

  const [transition, setTransition] = useState({
    status: 'UNDER_REVIEW',
    assignedStaffName: '',
    note: '',
    createMaintenanceTask: false,
    estimatedCost: 0,
  });

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ complaints: ComplaintItem[] }>('/api/ops/complaints');
      setComplaints(res.complaints);
    } catch (err) {
      pushToast({ title: 'Failed to load complaints', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadAttachment(file);
      setForm((prev) => ({ ...prev, attachmentUrl: uploaded.url }));
      pushToast({ title: 'Attachment uploaded securely', description: uploaded.filename, variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Upload rejected', description: err instanceof ApiError ? err.message : 'Invalid file', variant: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/complaints', {
        method: 'POST',
        body: {
          title: form.title.trim(),
          category: form.category,
          description: form.description.trim(),
          roomNumber: form.roomNumber.trim() || undefined,
          attachmentUrl: form.attachmentUrl || null,
        },
      });
      pushToast({ title: 'Complaint submitted', description: 'Hostel warden has been notified.', variant: 'success' });
      setNewOpen(false);
      setForm({ title: '', category: 'ELECTRICITY', roomNumber: '', description: '', attachmentUrl: null });
      loadComplaints();
    } catch (err) {
      pushToast({ title: 'Submission failed', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/ops/complaints/${selected.id}`, {
        method: 'PATCH',
        body: {
          ...transition,
          estimatedCost: Number(transition.estimatedCost || 0),
        },
      });
      pushToast({ title: `Ticket ${selected.ticketNumber} updated`, variant: 'success' });
      setSelected(null);
      loadComplaints();
    } catch (err) {
      pushToast({ title: 'Transition rejected', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = statusFilter ? complaints.filter((c) => c.status === statusFilter) : complaints;
  const isStaff = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaint Management"
        description="Structured 7-stage resident complaint workflow from submission and warden review to maintenance assignment and verified resolution."
        actions={
          <button type="button" onClick={() => setNewOpen(true)} className={primaryBtnCls}>
            <Plus className="w-4 h-4" />
            Submit Complaint
          </button>
        }
      />

      <div className="flex items-center justify-between gap-3">
        <select
          aria-label="Filter complaints by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputCls} max-w-xs`}
        >
          <option value="">All Ticket Statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="ASSIGNED">Assigned</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="REJECTED">Rejected</option>
          <option value="REOPENED">Reopened</option>
        </select>
        <p className="text-xs font-mono text-slate-500">{filtered.length} ticket(s)</p>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows rows={5} cols={6} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No complaints found" description="All hostel tickets matching this filter are clear." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Ticket & Issue</th>
                  <th className="py-3 px-4">Resident & Room</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Assigned Staff</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{c.title}</p>
                      <p className="text-xs font-mono text-slate-500">{c.ticketNumber} · {formatDate(c.submittedAt)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.studentName}</p>
                      <p className="text-xs text-slate-500">{c.hostelName} · Room {c.roomNumber}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {c.category.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {c.assignedStaffName || 'Unassigned'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={c.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(c);
                          setTransition({
                            status: isStaff
                              ? c.status === 'SUBMITTED'
                                ? 'UNDER_REVIEW'
                                : c.status === 'UNDER_REVIEW'
                                  ? 'ASSIGNED'
                                  : c.status === 'ASSIGNED'
                                    ? 'IN_PROGRESS'
                                    : 'RESOLVED'
                              : 'REOPENED',
                            assignedStaffName: c.assignedStaffName || '',
                            note: '',
                            createMaintenanceTask: false,
                            estimatedCost: 0,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        {isStaff ? 'Review / Update' : 'Track Details'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submit Complaint Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Submit Hostel Complaint">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="cmp-title" className={labelCls}>Complaint Title</label>
            <input id="cmp-title" required minLength={4} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Study desk lamp power socket sparks" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cmp-cat" className={labelCls}>Category</label>
              <select id="cmp-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cmp-rm" className={labelCls}>Room Number</label>
              <input id="cmp-rm" value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="e.g. N-101" className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="cmp-desc" className={labelCls}>Detailed Description</label>
            <textarea id="cmp-desc" required minLength={8} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="cmp-file" className={labelCls}>Optional Photo / Supporting Document (JPG, PNG, PDF · max 5MB)</label>
            <div className="flex items-center gap-3">
              <label
                htmlFor="cmp-file"
                className={`${secondaryBtnCls} text-xs px-3 py-2`}
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Attach File'}
              </label>
              <input id="cmp-file" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={handleFileChange} className="sr-only" />
              {form.attachmentUrl && <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">Attached securely</span>}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting || uploading} className={primaryBtnCls}>
              {submitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complaint Timeline & Workflow Update Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`${selected?.ticketNumber || ''} — ${selected?.title || ''}`}
        description={`${selected?.hostelName || ''} · Room ${selected?.roomNumber || ''} · Logged by ${selected?.studentName || ''}`}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 rounded-lg p-4 border border-slate-200 dark:border-slate-800">
              <p>{selected.description}</p>
              {selected.attachmentUrl && selected.attachmentUrl.startsWith('/api/ops/uploads/') && (
                <a
                  href={selected.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-2 text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline"
                >
                  View private attachment
                </a>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-2">Ticket Audit Timeline</h4>
              <ol className="space-y-2 border-l border-slate-200 dark:border-slate-800 pl-4">
                {selected.history.map((h, i) => (
                  <li key={i} className="text-xs">
                    <div className="flex items-center gap-2">
                      <StatusText status={h.status} />
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{h.actorName}</span>
                      <span className="text-slate-400 font-mono">{formatDate(h.timestamp)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">{h.note}</p>
                  </li>
                ))}
              </ol>
            </div>

            {(isStaff || (user?.role === 'STUDENT' && ['RESOLVED', 'REJECTED'].includes(selected.status))) && (
              <form onSubmit={handleUpdateStatus} className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="tr-st" className={labelCls}>Next Status</label>
                    <select id="tr-st" value={transition.status} onChange={(e) => setTransition({ ...transition, status: e.target.value })} className={inputCls}>
                      {isStaff ? (
                        <>
                          <option value="UNDER_REVIEW">Under Review</option>
                          <option value="ASSIGNED">Assigned to Maintenance</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="RESOLVED">Resolved & Verified</option>
                          <option value="REJECTED">Rejected</option>
                        </>
                      ) : (
                        <option value="REOPENED">Reopen Complaint</option>
                      )}
                    </select>
                  </div>
                  {isStaff && (
                    <div>
                      <label htmlFor="tr-staff" className={labelCls}>Assigned Maintenance Staff</label>
                      <input id="tr-staff" value={transition.assignedStaffName} onChange={(e) => setTransition({ ...transition, assignedStaffName: e.target.value })} placeholder="e.g. Ramesh Electrical Tech" className={inputCls} />
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="tr-note" className={labelCls}>Resolution / Progress Note</label>
                  <input id="tr-note" required minLength={2} value={transition.note} onChange={(e) => setTransition({ ...transition, note: e.target.value })} placeholder="Describe inspection or resolution steps" className={inputCls} />
                </div>
                {isStaff && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={transition.createMaintenanceTask}
                      onChange={(e) => setTransition({ ...transition, createMaintenanceTask: e.target.checked })}
                    />
                    Also generate linked Maintenance Work Order
                  </label>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSelected(null)} className={secondaryBtnCls}>Close</button>
                  <button type="submit" disabled={submitting} className={primaryBtnCls}>Update Ticket</button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function MaintenancePage() {
  const { user, pushToast } = useAuth();
  const [tasks, setTasks] = useState<MaintenanceItem[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [editTask, setEditTask] = useState<MaintenanceItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    hostelId: '',
    roomNumber: '',
    title: '',
    category: 'ROOM_MAINTENANCE',
    priority: 'MEDIUM' as MaintenanceItem['priority'],
    assignedStaffName: '',
    estimatedCost: 1500,
    notes: '',
  });
  const [updateForm, setUpdateForm] = useState({ status: 'IN_PROGRESS', actualCost: 0, notes: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, hRes] = await Promise.all([
        apiRequest<{ maintenanceRequests: MaintenanceItem[] }>('/api/ops/maintenance'),
        apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
      ]);
      setTasks(mRes.maintenanceRequests);
      setHostels(hRes.hostels);
      if (hRes.hostels.length > 0 && !form.hostelId) {
        setForm((p) => ({ ...p, hostelId: hRes.hostels[0].id }));
      }
    } catch (err) {
      pushToast({ title: 'Failed to load maintenance queue', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast, form.hostelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/ops/maintenance', {
        method: 'POST',
        body: { ...form, estimatedCost: Number(form.estimatedCost || 0) },
      });
      pushToast({ title: 'Maintenance work order created', variant: 'success' });
      setNewOpen(false);
      loadData();
    } catch (err) {
      pushToast({ title: 'Error creating task', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/ops/maintenance/${editTask.id}`, {
        method: 'PATCH',
        body: { ...updateForm, actualCost: Number(updateForm.actualCost || 0) },
      });
      pushToast({ title: 'Maintenance order updated', variant: 'success' });
      setEditTask(null);
      loadData();
    } catch (err) {
      pushToast({ title: 'Update error', description: (err as Error).message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const totalEstimated = tasks.reduce((s, t) => s + t.estimatedCost, 0);
  const totalActual = tasks.reduce((s, t) => s + t.actualCost, 0);
  const openCount = tasks.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length;
  const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;
  const canEdit = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maintenance Operations"
        description="Assign technicians, track preventive repairs, monitor actual vs. estimated maintenance spend, and verify completion."
        actions={
          canEdit && (
            <button type="button" onClick={() => setNewOpen(true)} className={primaryBtnCls}>
              <Wrench className="w-4 h-4" />
              New Work Order
            </button>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Open / Active Orders" value={openCount} accent="amber" />
        <StatCard label="Completed Orders" value={completedCount} accent="emerald" />
        <StatCard label="Estimated Spend" value={formatCurrency(totalEstimated)} accent="navy" />
        <StatCard label="Actual Recorded Cost" value={formatCurrency(totalActual)} accent="violet" />
      </div>

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows rows={5} cols={6} />
        ) : tasks.length === 0 ? (
          <EmptyState title="No maintenance orders" description="All facilities are currently nominal." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Work Order</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Technician</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4 text-right">Est / Actual Cost</th>
                  <th className="py-3 px-4">Status</th>
                  {canEdit && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {tasks.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{m.title}</p>
                      <p className="text-xs text-slate-500">{m.category.replace('_', ' ')} · {formatDate(m.createdAt)}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{m.hostelName}</p>
                      <p className="font-mono text-slate-500">Room {m.roomNumber}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{m.assignedStaffName}</td>
                    <td className="py-3 px-4"><StatusText status={m.priority} /></td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <div>Est: {formatCurrency(m.estimatedCost)}</div>
                      <div className="text-slate-500">Act: {formatCurrency(m.actualCost)}</div>
                    </td>
                    <td className="py-3 px-4"><StatusText status={m.status} /></td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditTask(m);
                            setUpdateForm({ status: m.status, actualCost: m.actualCost || m.estimatedCost, notes: m.notes });
                          }}
                          className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          Update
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

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Create Maintenance Work Order">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="mn-title" className={labelCls}>Task Title</label>
            <input id="mn-title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="mn-hst" className={labelCls}>Hostel</label>
              <select id="mn-hst" value={form.hostelId} onChange={(e) => setForm({ ...form, hostelId: e.target.value })} className={inputCls}>
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mn-rm" className={labelCls}>Room / Wing</label>
              <input id="mn-rm" required value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="N-203" className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="mn-cat" className={labelCls}>Category</label>
              <select id="mn-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mn-pri" className={labelCls}>Priority</label>
              <select id="mn-pri" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as MaintenanceItem['priority'] })} className={inputCls}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label htmlFor="mn-cost" className={labelCls}>Estimated Cost (₹)</label>
              <input id="mn-cost" type="number" min={0} value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="mn-staff" className={labelCls}>Assigned Maintenance Technician</label>
            <input id="mn-staff" required value={form.assignedStaffName} onChange={(e) => setForm({ ...form, assignedStaffName: e.target.value })} placeholder="Campus Electrical Team" className={inputCls} />
          </div>
          <div>
            <label htmlFor="mn-notes" className={labelCls}>Scope Notes</label>
            <textarea id="mn-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Create Order</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editTask)} onClose={() => setEditTask(null)} title={`Update Work Order — ${editTask?.title || ''}`}>
        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="mu-st" className={labelCls}>Status</label>
              <select id="mu-st" value={updateForm.status} onChange={(e) => setUpdateForm({ ...updateForm, status: e.target.value })} className={inputCls}>
                <option value="OPEN">Open</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <div>
              <label htmlFor="mu-cost" className={labelCls}>Actual Cost (₹)</label>
              <input id="mu-cost" type="number" min={0} value={updateForm.actualCost} onChange={(e) => setUpdateForm({ ...updateForm, actualCost: Number(e.target.value) })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="mu-notes" className={labelCls}>Technician Notes</label>
            <textarea id="mu-notes" rows={2} value={updateForm.notes} onChange={(e) => setUpdateForm({ ...updateForm, notes: e.target.value })} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTask(null)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>Save Update</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
