import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, formatCurrency } from '../lib/api';
import type { StudentProfile } from '../types/hostel';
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

export function StudentsPage() {
  const { user, pushToast } = useAuth();
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [allocFilter, setAllocFilter] = useState<'all' | 'true' | 'false'>('all');

  const [addOpen, setAddOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentProfile | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    studentIdCode: '',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    course: 'B.Tech',
    department: 'Computer Science',
    academicYear: '1st Year',
    emergencyContactName: '',
    emergencyContactPhone: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelation: 'Parent',
    address: '',
    identityDocType: 'University Enrollment Card',
    identityDocRef: '',
  });

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (allocFilter !== 'all') qs.set('allocated', allocFilter);
      const res = await apiRequest<{ students: StudentProfile[] }>(`/api/students?${qs.toString()}`);
      setStudents(res.students);
    } catch (err) {
      pushToast({ title: 'Could not load students', description: (err as Error).message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [search, allocFilter, pushToast]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const canRegister = user?.role === 'SUPER_ADMIN' || user?.role === 'WARDEN';

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/students', { method: 'POST', body: form });
      pushToast({ title: 'Student registered', description: `${form.fullName} (${form.studentIdCode}) added.`, variant: 'success' });
      setAddOpen(false);
      setForm({
        fullName: '',
        email: '',
        phone: '',
        studentIdCode: '',
        gender: 'MALE',
        course: 'B.Tech',
        department: 'Computer Science',
        academicYear: '1st Year',
        emergencyContactName: '',
        emergencyContactPhone: '',
        guardianName: '',
        guardianPhone: '',
        guardianRelation: 'Parent',
        address: '',
        identityDocType: 'University Enrollment Card',
        identityDocRef: '',
      });
      loadStudents();
    } catch (err) {
      pushToast({ title: 'Registration failed', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Management"
        description="University resident directory, academic enrollment records, guardian details, and allocation status."
        actions={
          canRegister && (
            <button type="button" onClick={() => setAddOpen(true)} className={primaryBtnCls}>
              <Plus className="w-4 h-4" />
              Register Student
            </button>
          )
        }
      />

      {/* Search & Segmented Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, student ID, email, or department..."
            aria-label="Search students"
            className={`${inputCls} pl-9`}
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
          {([
            ['all', 'All Students'],
            ['true', 'Allocated'],
            ['false', 'Unallocated'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setAllocFilter(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                allocFilter === val
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <SkeletonRows rows={6} cols={6} />
        ) : students.length === 0 ? (
          <EmptyState
            title="No students found"
            description="No student profiles match the current search or allocation filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Academic Program</th>
                  <th className="py-3 px-4">Hostel & Room</th>
                  <th className="py-3 px-4 text-right">Pending Dues</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">{s.fullName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {s.studentIdCode} · {s.email}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-800 dark:text-slate-200">{s.course} · {s.department}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{s.academicYear}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{s.hostelName}</p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Room {s.roomNumber} · {s.bedLabel}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      <span className={(s.pendingDues || 0) > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {formatCurrency(s.pendingDues || 0)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={s.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedStudent(s)}
                        aria-label={`View profile of ${s.fullName}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register Student Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Register New Student"
        description="Creates both a university student profile and Student Portal login account."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="st-name" className={labelCls}>Full Name</label>
              <input id="st-name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-code" className={labelCls}>Student ID</label>
              <input id="st-code" required value={form.studentIdCode} onChange={(e) => setForm({ ...form, studentIdCode: e.target.value })} placeholder="AD-2026-410" className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="st-email" className={labelCls}>Email</label>
              <input id="st-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-phone" className={labelCls}>Phone</label>
              <input id="st-phone" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-gender" className={labelCls}>Gender</label>
              <select id="st-gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER' })} className={inputCls}>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="st-course" className={labelCls}>Course</label>
              <input id="st-course" required value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-dept" className={labelCls}>Department</label>
              <input id="st-dept" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-year" className={labelCls}>Academic Year</label>
              <input id="st-year" required value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-gname" className={labelCls}>Parent / Guardian Name</label>
              <input id="st-gname" required value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value, emergencyContactName: form.emergencyContactName || e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-gphone" className={labelCls}>Parent / Guardian Phone</label>
              <input id="st-gphone" required value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value, emergencyContactPhone: form.emergencyContactPhone || e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-ename" className={labelCls}>Emergency Contact Name</label>
              <input id="st-ename" required value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-ephone" className={labelCls}>Emergency Contact Phone</label>
              <input id="st-ephone" required value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-addr" className={labelCls}>Permanent Address</label>
              <input id="st-addr" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="st-idref" className={labelCls}>Identity Document Reference</label>
              <input id="st-idref" required value={form.identityDocRef} onChange={(e) => setForm({ ...form, identityDocRef: e.target.value })} placeholder="e.g. UID-99320" className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={submitting} className={primaryBtnCls}>
              {submitting ? 'Registering...' : 'Register Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Profile Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.fullName || 'Student Profile'}
        description={`${selectedStudent?.studentIdCode || ''} · ${selectedStudent?.course || ''} (${selectedStudent?.department || ''})`}
      >
        {selectedStudent && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Email & Phone</dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-white">{selectedStudent.email}</dd>
              <dd className="text-xs font-mono text-slate-600 dark:text-slate-400">{selectedStudent.phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Hostel Assignment</dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-white">{selectedStudent.hostelName}</dd>
              <dd className="text-xs font-mono text-slate-600 dark:text-slate-400">Room {selectedStudent.roomNumber} · {selectedStudent.bedLabel}</dd>
            </div>
            {selectedStudent.guardianName && (
              <div>
                <dt className="text-xs text-slate-500">Parent / Guardian</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-white">{selectedStudent.guardianName}</dd>
                <dd className="text-xs font-mono text-slate-600 dark:text-slate-400">{selectedStudent.guardianPhone}</dd>
              </div>
            )}
            {selectedStudent.emergencyContactName && (
              <div>
                <dt className="text-xs text-slate-500">Emergency Contact</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-white">{selectedStudent.emergencyContactName}</dd>
                <dd className="text-xs font-mono text-slate-600 dark:text-slate-400">{selectedStudent.emergencyContactPhone}</dd>
              </div>
            )}
            {selectedStudent.address && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Address & ID Reference</dt>
                <dd className="mt-1 text-slate-800 dark:text-slate-200">{selectedStudent.address}</dd>
                <dd className="text-xs font-mono text-slate-500 mt-0.5">{selectedStudent.identityDocType}: {selectedStudent.identityDocRef}</dd>
              </div>
            )}
          </dl>
        )}
      </Modal>
    </div>
  );
}
