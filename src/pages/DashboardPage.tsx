import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { ArrowRight, BookOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency, formatDate } from '../lib/api';
import {
  Modal,
  PageHeader,
  primaryBtnCls,
  secondaryBtnCls,
  SkeletonRows,
  StatCard,
  StatusText,
} from '../components/ui/Primitives';

interface AdminDashboardData {
  role: 'SUPER_ADMIN' | 'WARDEN' | 'ACCOUNTANT';
  stats: {
    totalHostels: number;
    totalRooms: number;
    occupiedRooms: number;
    availableRooms: number;
    totalStudents: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    occupancyRate: number;
    pendingFeeAmount: number;
    pendingInvoicesCount: number;
    overdueInvoicesCount: number;
    totalCollected: number;
    pendingComplaints: number;
    pendingMaintenance: number;
    todaysVisitors: number;
    pendingLeaves: number;
  };
  charts: {
    hostelOccupancyChart: Array<{ name: string; fullName: string; occupied: number; available: number; rate: number }>;
    monthlyFeeChart: Array<{ month: string; collected: number; pending: number }>;
    registrationGrowthChart: Array<{ month: string; students: number }>;
    complaintResolutionChart: Array<{ name: string; value: number }>;
    maintenanceExpenseChart: Array<{ category: string; expense: number }>;
  };
  recentAnnouncements: Array<{ id: string; title: string; category: string; publishedByName: string; createdAt: string }>;
  recentAuditLogs: Array<{ id: string; actorName: string; action: string; details: string; createdAt: string }>;
}

interface StudentDashboardData {
  role: 'STUDENT';
  student: {
    fullName: string;
    studentIdCode: string;
    course: string;
    department: string;
    academicYear: string;
    hostelName: string;
    hostelAddress: string;
    roomNumber: string;
    roomType: string;
    bedLabel: string;
    facilities: string[];
  } | null;
  stats: {
    pendingDues: number;
    totalPaid: number;
    activeComplaints: number;
    resolvedComplaints: number;
    attendanceRate: number;
    pendingLeaves: number;
  };
  announcements: Array<{ id: string; title: string; content: string; category: string; publishedByName: string; createdAt: string }>;
  recentComplaints: Array<{ id: string; ticketNumber: string; title: string; status: string; submittedAt: string }>;
  recentInvoices: Array<{ id: string; invoiceNumber: string; billingPeriod: string; totalAmount: number; balanceDue: number; status: string; dueDate: string }>;
  hostelRules: string[];
}

const PIE_COLORS = ['#16A34A', '#6D28D9', '#0891B2'];

export function DashboardPage() {
  const { user, theme } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<AdminDashboardData | StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<AdminDashboardData | StudentDashboardData>('/api/ops/dashboard')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#334155' : '#CBD5E1',
    borderRadius: '10px',
    fontSize: '12px',
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Loading live university hostel metrics..." />
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4">
          <SkeletonRows rows={6} cols={4} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-6 text-sm text-rose-800 dark:text-rose-200">
        Unable to load dashboard analytics: {error || 'Unknown error'}
      </div>
    );
  }

  // ==================== STUDENT PORTAL ====================
  if (data.role === 'STUDENT') {
    const s = data.student;
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome back, ${user?.fullName}`}
          description={
            s
              ? `${s.studentIdCode} · ${s.course} (${s.department}, ${s.academicYear})`
              : 'Resident Student Portal'
          }
          actions={
            <>
              <button type="button" onClick={() => setRulesOpen(true)} className={secondaryBtnCls}>
                <BookOpen className="w-4 h-4" />
                Hostel Rules
              </button>
              <button type="button" onClick={() => navigate('/complaints')} className={primaryBtnCls}>
                Log Complaint
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          }
        />

        {/* Room Assignment Banner */}
        <section className="rounded-xl bg-gradient-to-r from-slate-900 via-blue-950 to-violet-950 text-white p-6 border border-slate-800">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-cyan-300">Assigned Residence</p>
              <h2 className="mt-1 text-2xl font-display font-bold">{s?.hostelName || 'Pending Room Allocation'}</h2>
              <p className="mt-1 text-sm text-slate-300">
                {s?.roomNumber !== '—'
                  ? `Room ${s?.roomNumber} · ${s?.bedLabel} · ${s?.roomType.replace('_', ' ')} Sharing`
                  : 'Your hostel wardens have not allocated a bed yet.'}
              </p>
              {s?.facilities && s.facilities.length > 0 && (
                <p className="mt-3 text-xs text-slate-300">
                  Included Facilities: {s.facilities.join(' · ')}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/fees')}
                className="px-4 py-2 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                View Invoices
              </button>
              <button
                type="button"
                onClick={() => navigate('/visitors')}
                className="px-4 py-2 rounded-lg bg-white/15 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Apply for Leave
              </button>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            index={0}
            label="Pending Fee Dues"
            value={formatCurrency(data.stats.pendingDues)}
            subtext={data.stats.pendingDues === 0 ? 'All invoices cleared' : 'Action required before due date'}
            accent={data.stats.pendingDues > 0 ? 'rose' : 'emerald'}
          />
          <StatCard
            index={1}
            label="Total Fees Paid"
            value={formatCurrency(data.stats.totalPaid)}
            subtext="Verified receipts available"
            accent="navy"
          />
          <StatCard
            index={2}
            label="Attendance Rate"
            value={`${data.stats.attendanceRate}%`}
            subtext="Recorded daily roll call"
            accent="cyan"
          />
          <StatCard
            index={3}
            label="Active Complaints"
            value={data.stats.activeComplaints}
            subtext={`${data.stats.resolvedComplaints} resolved · ${data.stats.pendingLeaves} pending leave`}
            accent="violet"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Recent Fee Invoices
              </h3>
              <button
                type="button"
                onClick={() => navigate('/fees')}
                className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                All Invoices
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.recentInvoices.map((inv) => (
                <div key={inv.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white font-mono">{inv.invoiceNumber}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {inv.billingPeriod} · Due {formatDate(inv.dueDate)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(inv.balanceDue > 0 ? inv.balanceDue : inv.totalAmount)}
                    </p>
                    <StatusText status={inv.status} />
                  </div>
                </div>
              ))}
              {data.recentInvoices.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">No invoices issued yet.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white pb-4 border-b border-slate-200 dark:border-slate-800">
              Hostel Announcements
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.announcements.map((a) => (
                <div key={a.id} className="py-3.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{a.title}</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{a.content}</p>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-500">
                    {a.category.replace('_', ' ')} · {a.publishedByName} · {formatDate(a.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title="University Hostel Code of Conduct">
          <ol className="space-y-3 list-decimal list-inside text-sm text-slate-700 dark:text-slate-300">
            {data.hostelRules.map((rule, idx) => (
              <li key={idx} className="leading-relaxed">
                {rule}
              </li>
            ))}
          </ol>
        </Modal>
      </div>
    );
  }

  // ==================== SUPER ADMIN / WARDEN / ACCOUNTANT DASHBOARDS ====================
  const st = data.stats;
  const isAdmin = data.role === 'SUPER_ADMIN';
  const isWarden = data.role === 'WARDEN';
  const isAccountant = data.role === 'ACCOUNTANT';

  const headingTitle = isAdmin
    ? 'University Hostel Command Overview'
    : isWarden
      ? 'Hostel Warden Operations'
      : 'Hostel Finance & Billing Overview';

  const headingDesc = isAdmin
    ? 'Live campus-wide occupancy, revenue collections, resident growth, complaints, and maintenance analytics.'
    : isWarden
      ? 'Scoped exclusively to your assigned residential halls — allocations, visitors, leave approvals, and daily roll call.'
      : 'Invoices, verified fee collections, overdue accounts, refunds, and hostel-wise revenue ledgers.';

  return (
    <div className="space-y-6">
      <PageHeader
        title={headingTitle}
        description={headingDesc}
        actions={
          <>
            {(isAdmin || isWarden) && (
              <button type="button" onClick={() => navigate('/allocations')} className={primaryBtnCls}>
                Allocate Room
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {isAccountant && (
              <button type="button" onClick={() => navigate('/fees')} className={primaryBtnCls}>
                Record Payment
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </>
        }
      />

      {/* Animated KPI Grid */}
      {isAdmin && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard index={0} label="Total Hostels" value={st.totalHostels} subtext={`${st.occupancyRate}% overall bed occupancy`} accent="navy" />
          <StatCard index={1} label="Total Rooms" value={st.totalRooms} subtext={`${st.occupiedRooms} active · ${st.availableRooms} with openings`} accent="violet" />
          <StatCard index={2} label="Total Students" value={st.totalStudents} subtext="Registered university residents" accent="cyan" />
          <StatCard index={3} label="Occupied Beds" value={st.occupiedBeds} subtext={`Out of ${st.totalBeds} configured beds`} accent="emerald" />
          <StatCard index={4} label="Available Beds" value={st.availableBeds} subtext="Ready for atomic allocation" accent="cyan" />
          <StatCard index={5} label="Pending Fee Payments" value={formatCurrency(st.pendingFeeAmount)} subtext={`${st.pendingInvoicesCount} open · ${st.overdueInvoicesCount} overdue`} accent="amber" />
          <StatCard index={6} label="Pending Complaints" value={st.pendingComplaints} subtext="Submitted or in progress" accent="rose" />
          <StatCard index={7} label="Maintenance Requests" value={st.pendingMaintenance} subtext="Open & active work orders" accent="violet" />
        </div>
      )}

      {isWarden && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard index={0} label="Assigned Hostels" value={st.totalHostels} subtext={`${st.occupancyRate}% occupancy rate`} accent="navy" />
          <StatCard index={1} label="Total Students" value={st.totalStudents} subtext="In your assigned hostels" accent="cyan" />
          <StatCard index={2} label="Occupied Rooms" value={st.occupiedRooms} subtext={`${st.occupiedBeds} occupied beds`} accent="emerald" />
          <StatCard index={3} label="Available Rooms" value={st.availableRooms} subtext={`${st.availableBeds} available beds`} accent="violet" />
          <StatCard index={4} label="Pending Complaints" value={st.pendingComplaints} subtext="Requiring warden review" accent="rose" />
          <StatCard index={5} label="Pending Maintenance" value={st.pendingMaintenance} subtext="Active facility tickets" accent="amber" />
          <StatCard index={6} label="Today's Visitor Entries" value={st.todaysVisitors} subtext="Gate logs & pending passes" accent="cyan" />
          <StatCard index={7} label="Pending Leave Requests" value={st.pendingLeaves} subtext="Awaiting warden approval" accent="violet" />
        </div>
      )}

      {isAccountant && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard index={0} label="Total Fees Collected" value={formatCurrency(st.totalCollected)} subtext="Verified receipts recorded" accent="emerald" />
          <StatCard index={1} label="Pending Dues" value={formatCurrency(st.pendingFeeAmount)} subtext={`${st.pendingInvoicesCount} unpaid or partial invoices`} accent="amber" />
          <StatCard index={2} label="Overdue Invoices" value={st.overdueInvoicesCount} subtext="Past billing due date" accent="rose" />
          <StatCard index={3} label="Active Residents" value={st.totalStudents} subtext={`${st.totalHostels} campus hostels`} accent="navy" />
        </div>
      )}

      {/* Interactive Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
          <div className="mb-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Hostel-wise Bed Occupancy
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Occupied versus available bed capacity across active halls
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.hostelOccupancyChart} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
                <Bar dataKey="occupied" name="Occupied Beds" fill={theme === 'dark' ? '#3B82F6' : '#1E3A8A'} radius={[4, 4, 0, 0]} animationDuration={350} />
                <Bar dataKey="available" name="Available Beds" fill="#06B6D4" radius={[4, 4, 0, 0]} animationDuration={350} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
          <div className="mb-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Monthly Fee Collection Trend
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Collected hostel fees versus pending receivables (INR)
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.monthlyFeeChart}>
                <defs>
                  <linearGradient id="feeCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="month" stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
                <Area type="monotone" dataKey="collected" name="Collected (₹)" stroke="#8B5CF6" strokeWidth={2.2} fill="url(#feeCollectedGrad)" animationDuration={350} />
                <Area type="monotone" dataKey="pending" name="Pending (₹)" stroke="#F59E0B" strokeWidth={2.2} fillOpacity={0} animationDuration={350} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {!isAccountant && (
          <>
            <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Student Registration Growth
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Cumulative residents this semester</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.charts.registrationGrowthChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="month" stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke={axisColor} fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="students" name="Residents" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.18} strokeWidth={2} animationDuration={350} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Complaint Resolution Mix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Current distribution across ticket states</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.complaintResolutionChart}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                      animationDuration={350}
                    >
                      {data.charts.complaintResolutionChart.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
              <div className="mb-4">
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Maintenance Expenses
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Cost breakdown by facility category (INR)</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.maintenanceExpenseChart} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                    <XAxis type="number" stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis dataKey="category" type="category" stroke={axisColor} fontSize={11} width={92} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="expense" name="Expense (₹)" fill="#8B5CF6" radius={[0, 4, 4, 0]} animationDuration={350} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Activity Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${isAdmin ? 'lg:col-span-5' : 'lg:col-span-12'} rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6`}>
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Recent Campus Notices
            </h3>
            <button
              type="button"
              onClick={() => navigate('/attendance')}
              className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              Manage Notices
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.recentAnnouncements.map((a) => (
              <div key={a.id} className="py-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {a.category.replace('_', ' ')} · {a.publishedByName} · {formatDate(a.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {isAdmin && (
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Immutable Security Audit Stream
              </h3>
              <button
                type="button"
                onClick={() => navigate('/reports')}
                className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                Full Audit Log
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.recentAuditLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-semibold text-violet-700 dark:text-cyan-400">
                      {log.action}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">{log.details}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-white">{log.actorName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{formatDate(log.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
