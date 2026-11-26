import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, exportRowsToCsv, formatCurrency, formatDate } from '../lib/api';
import type { AuditLogItem } from '../types/hostel';
import {
  PageHeader,
  secondaryBtnCls,
  SkeletonRows,
  StatCard,
  StatusText,
} from '../components/ui/Primitives';

interface ReportsData {
  occupancy: Array<{
    hostelName: string;
    code: string;
    genderEligibility: string;
    rooms: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    occupancyPercent: number;
  }>;
  financial: Array<{
    hostelName: string;
    invoicesCount: number;
    billed: number;
    collected: number;
    pending: number;
  }>;
  maintenance: Array<{
    id: string;
    hostelName: string;
    roomNumber: string;
    title: string;
    category: string;
    priority: string;
    status: string;
    estimatedCost: number;
    actualCost: number;
    assignedStaffName: string;
  }>;
  avgResolutionHours: number;
}

export function ReportsPage() {
  const { user, pushToast } = useAuth();
  const [data, setData] = useState<ReportsData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [tab, setTab] = useState<'occupancy' | 'financial' | 'maintenance' | 'audit'>(
    user?.role === 'ACCOUNTANT' ? 'financial' : 'occupancy'
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const reqs: Promise<unknown>[] = [apiRequest<ReportsData>('/api/ops/reports/summary')];
    if (user?.role === 'SUPER_ADMIN') {
      reqs.push(apiRequest<{ auditLogs: AuditLogItem[] }>('/api/ops/audit-logs'));
    }
    Promise.all(reqs)
      .then(([rep, aud]) => {
        if (!active) return;
        setData(rep as ReportsData);
        if (aud) setAuditLogs((aud as { auditLogs: AuditLogItem[] }).auditLogs);
      })
      .catch((err) => {
        if (active) pushToast({ title: 'Could not load reports', description: (err as Error).message, variant: 'error' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.role, pushToast]);

  const totalBilled = data?.financial.reduce((s, f) => s + f.billed, 0) || 0;
  const totalCollected = data?.financial.reduce((s, f) => s + f.collected, 0) || 0;
  const totalPending = data?.financial.reduce((s, f) => s + f.pending, 0) || 0;

  const exportCurrentTab = () => {
    if (!data) return;
    if (tab === 'occupancy') exportRowsToCsv('aegisdorm-occupancy-report.csv', data.occupancy);
    else if (tab === 'financial') exportRowsToCsv('aegisdorm-financial-report.csv', data.financial);
    else if (tab === 'maintenance') exportRowsToCsv('aegisdorm-maintenance-report.csv', data.maintenance);
    else if (tab === 'audit') exportRowsToCsv('aegisdorm-audit-logs.csv', auditLogs as unknown as Array<Record<string, unknown>>);
    pushToast({ title: 'Report CSV downloaded', variant: 'info' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports, Analytics & Audit Trail"
        description="Hostel-wise occupancy breakdowns, financial collection ledgers, maintenance cost analysis, and immutable security audit logs."
        actions={
          <button type="button" onClick={exportCurrentTab} className={secondaryBtnCls}>
            <Download className="w-4 h-4" />
            Export Active Report
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Billed (Scoped)" value={formatCurrency(totalBilled)} accent="navy" />
        <StatCard label="Total Collected" value={formatCurrency(totalCollected)} accent="emerald" />
        <StatCard label="Outstanding Receivables" value={formatCurrency(totalPending)} accent="amber" />
        <StatCard label="Avg Complaint Resolution" value={`${data?.avgResolutionHours || 0}h`} subtext="Submission to verified close" accent="cyan" />
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
        {user?.role !== 'ACCOUNTANT' && (
          <button
            type="button"
            onClick={() => setTab('occupancy')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'occupancy' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Hostel Occupancy
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('financial')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'financial' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Financial Ledger
        </button>
        <button
          type="button"
          onClick={() => setTab('maintenance')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'maintenance' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Maintenance Spend
        </button>
        {user?.role === 'SUPER_ADMIN' && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'audit' ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Security Audit Logs ({auditLogs.length})
          </button>
        )}
      </div>

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading || !data ? (
          <SkeletonRows rows={5} cols={5} />
        ) : tab === 'occupancy' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Hostel</th>
                  <th className="py-3 px-4">Eligibility</th>
                  <th className="py-3 px-4 text-right">Rooms</th>
                  <th className="py-3 px-4 text-right">Total Beds</th>
                  <th className="py-3 px-4 text-right">Occupied</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Occupancy %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.occupancy.map((row) => (
                  <tr key={row.code}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{row.hostelName} ({row.code})</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{row.genderEligibility.replace('_', '-')}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.rooms}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.totalBeds}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{row.occupiedBeds}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{row.availableBeds}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-violet-700 dark:text-cyan-400">{row.occupancyPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'financial' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Hostel</th>
                  <th className="py-3 px-4 text-right">Invoices</th>
                  <th className="py-3 px-4 text-right">Total Billed</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4 text-right">Pending Dues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.financial.map((row) => (
                  <tr key={row.hostelName}>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{row.hostelName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.invoicesCount}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(row.billed)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatCurrency(row.collected)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">{formatCurrency(row.pending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'maintenance' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Task & Location</th>
                  <th className="py-3 px-4">Technician</th>
                  <th className="py-3 px-4 text-right">Estimated</th>
                  <th className="py-3 px-4 text-right">Actual</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.maintenance.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-white">{m.title}</p>
                      <p className="text-xs text-slate-500">{m.hostelName} · Room {m.roomNumber}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{m.assignedStaffName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(m.estimatedCost)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatCurrency(m.actualCost)}</td>
                    <td className="py-3 px-4"><StatusText status={m.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor & Role</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-violet-700 dark:text-cyan-400">{log.action}</td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-slate-900 dark:text-white">{log.actorName}</p>
                      <p className="text-slate-500">{log.actorRole.replace('_', ' ')}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 max-w-lg">{log.details}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 whitespace-nowrap">{formatDate(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
