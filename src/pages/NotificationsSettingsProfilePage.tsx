import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, UserPlus, Shield, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError, formatDate } from '../lib/api';
import type { HostelItem, PlatformSettingsItem, PublicUser } from '../types/hostel';
import {
  EmptyState,
  inputCls,
  labelCls,
  Modal,
  PageHeader,
  primaryBtnCls,
  secondaryBtnCls,
  StatusText,
} from '../components/ui/Primitives';

export function NotificationsPage() {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Real-time Socket.IO alerts and persistent operational notifications for your account."
        actions={
          notifications.some((n) => !n.isRead) && (
            <button type="button" onClick={markAllNotificationsRead} className={secondaryBtnCls}>
              <CheckCheck className="w-4 h-4" />
              Mark All Read
            </button>
          )
        }
      />

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
        {notifications.length === 0 ? (
          <EmptyState title="You're all caught up" description="New alerts for allocations, fee receipts, complaints, and leave decisions will appear here live." />
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex items-start justify-between gap-4 transition-colors ${
                !n.isRead ? 'bg-violet-50/40 dark:bg-violet-950/15' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white text-sm">{n.title}</span>
                  {!n.isRead && <span className="text-xs font-semibold text-violet-700 dark:text-cyan-400">· Unread</span>}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                <p className="mt-1.5 text-[11px] font-mono text-slate-500">{formatDate(n.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link && (
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id);
                      navigate(n.link!);
                    }}
                    className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    Open
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { user, theme, toggleTheme, pushToast } = useAuth();
  const [settings, setSettings] = useState<PlatformSettingsItem | null>(null);
  const [staffUsers, setStaffUsers] = useState<PublicUser[]>([]);
  const [hostels, setHostels] = useState<HostelItem[]>([]);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'WARDEN' as 'SUPER_ADMIN' | 'WARDEN' | 'ACCOUNTANT',
    assignedHostelIds: [] as string[],
  });

  const isAdmin = user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    apiRequest<{ settings: PlatformSettingsItem }>('/api/ops/settings')
      .then((res) => setSettings(res.settings))
      .catch(() => {});

    if (isAdmin) {
      Promise.all([
        apiRequest<{ users: PublicUser[] }>('/api/auth/users'),
        apiRequest<{ hostels: HostelItem[] }>('/api/hostels'),
      ])
        .then(([uRes, hRes]) => {
          setStaffUsers(uRes.users);
          setHostels(hRes.hostels);
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: PlatformSettingsItem }>('/api/ops/settings', {
        method: 'PATCH',
        body: {
          universityName: settings.universityName,
          academicSession: settings.academicSession,
          curfewTime: settings.curfewTime,
          visitorHours: settings.visitorHours,
          lateFeeGraceDays: Number(settings.lateFeeGraceDays),
        },
      });
      setSettings(res.settings);
      pushToast({ title: 'Platform settings saved', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Save failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/auth/users', {
        method: 'POST',
        body: staffForm,
      });
      setStaffUsers((prev) => [res.user, ...prev]);
      setAddStaffOpen(false);
      setStaffForm({ fullName: '', email: '', phone: '', password: '', role: 'WARDEN', assignedHostelIds: [] });
      pushToast({ title: 'Staff account provisioned', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Could not create staff', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: PublicUser) => {
    const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      const res = await apiRequest<{ user: PublicUser }>(`/api/auth/users/${u.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setStaffUsers((prev) => prev.map((item) => (item.id === u.id ? res.user : item)));
      pushToast({ title: `${u.fullName} set to ${nextStatus}`, variant: 'info' });
    } catch (err) {
      pushToast({ title: 'Update failed', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings & Governance"
        description="Appearance preferences, institutional policies, hostel rules, and role-based staff administration."
        actions={
          <button type="button" onClick={toggleTheme} className={secondaryBtnCls}>
            Switch to {theme === 'dark' ? 'Light' : 'Dark'} Theme
          </button>
        }
      />

      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800">
              University & Policy Configuration
            </h2>
            <div>
              <label htmlFor="st-uni" className={labelCls}>Institution Name</label>
              <input
                id="st-uni"
                disabled={!isAdmin}
                value={settings.universityName}
                onChange={(e) => setSettings({ ...settings, universityName: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-ses" className={labelCls}>Academic Session</label>
                <input
                  id="st-ses"
                  disabled={!isAdmin}
                  value={settings.academicSession}
                  onChange={(e) => setSettings({ ...settings, academicSession: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="st-grace" className={labelCls}>Late Fee Grace Period (Days)</label>
                <input
                  id="st-grace"
                  type="number"
                  disabled={!isAdmin}
                  value={settings.lateFeeGraceDays}
                  onChange={(e) => setSettings({ ...settings, lateFeeGraceDays: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-curf" className={labelCls}>Night Curfew Time</label>
                <input
                  id="st-curf"
                  disabled={!isAdmin}
                  value={settings.curfewTime}
                  onChange={(e) => setSettings({ ...settings, curfewTime: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="st-vis" className={labelCls}>Authorized Visitor Hours</label>
                <input
                  id="st-vis"
                  disabled={!isAdmin}
                  value={settings.visitorHours}
                  onChange={(e) => setSettings({ ...settings, visitorHours: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            {isAdmin && (
              <div className="flex justify-end pt-2">
                <button type="submit" disabled={saving} className={primaryBtnCls}>
                  {saving ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            )}
          </form>

          <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Shield className="w-4 h-4 text-violet-700 dark:text-cyan-400" />
              Platform Ownership & Security Posture
            </h2>
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">System Administrator</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{settings.ownerName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Contact Email</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">{settings.ownerEmail}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Authentication</dt>
                <dd className="text-slate-800 dark:text-slate-200">HttpOnly JWT + Refresh Rotation</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Payment Gateway</dt>
                <dd className="text-slate-800 dark:text-slate-200">
                  {settings.razorpayEnabled ? 'Razorpay Test Mode Active' : 'Manual Accounts Verification'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Database Engine</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {settings.mongoConnected ? 'MongoDB Atlas (Mongoose)' : 'Local Atomic Transactional Store'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Super Admin Staff & RBAC Account Management */}
      {isAdmin && (
        <section className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Staff & Role Access Control
              </h2>
              <p className="text-xs text-slate-500">Manage Wardens, Accountants, and Super Administrators.</p>
            </div>
            <button type="button" onClick={() => setAddStaffOpen(true)} className={primaryBtnCls}>
              <UserPlus className="w-4 h-4" />
              Add Staff User
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Access Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {staffUsers
                  .filter((u) => u.role !== 'STUDENT')
                  .map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{u.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {u.role.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4"><StatusText status={u.status} /></td>
                      <td className="py-3 px-4 text-right">
                        {u.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => toggleUserStatus(u)}
                            className="text-xs font-semibold text-violet-700 dark:text-cyan-400 hover:underline cursor-pointer"
                          >
                            {u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={addStaffOpen} onClose={() => setAddStaffOpen(false)} title="Provision Staff Account">
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sf-name" className={labelCls}>Full Name</label>
              <input id="sf-name" required value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="sf-role" className={labelCls}>Role</label>
              <select id="sf-role" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as typeof staffForm.role })} className={inputCls}>
                <option value="WARDEN">Hostel Warden</option>
                <option value="ACCOUNTANT">Accountant</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sf-email" className={labelCls}>Email</label>
              <input id="sf-email" type="email" required value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="sf-phone" className={labelCls}>Phone</label>
              <input id="sf-phone" required value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className={inputCls} />
            </div>
          </div>
          <div>
            <label htmlFor="sf-pass" className={labelCls}>Temporary Password (min 8 chars)</label>
            <input id="sf-pass" type="password" minLength={8} required value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className={inputCls} />
          </div>
          {staffForm.role === 'WARDEN' && (
            <div>
              <span className={labelCls}>Assigned Hostels</span>
              <div className="space-y-1.5">
                {hostels.map((h) => (
                  <label key={h.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={staffForm.assignedHostelIds.includes(h.id)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...staffForm.assignedHostelIds, h.id]
                          : staffForm.assignedHostelIds.filter((id) => id !== h.id);
                        setStaffForm({ ...staffForm, assignedHostelIds: next });
                      }}
                    />
                    {h.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddStaffOpen(false)} className={secondaryBtnCls}>Cancel</button>
            <button type="submit" disabled={saving} className={primaryBtnCls}>Create Account</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ProfilePage() {
  const { user, studentProfile, refreshUser, pushToast } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(studentProfile?.address || '');
  const [emergencyPhone, setEmergencyPhone] = useState(studentProfile?.emergencyContactPhone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: {
          fullName,
          phone,
          ...(studentProfile ? { address, emergencyContactPhone: emergencyPhone } : {}),
        },
      });
      await refreshUser();
      pushToast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Update failed', description: (err as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      pushToast({ title: 'Password updated', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Password change failed', description: err instanceof ApiError ? err.message : 'Error', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile & Account Security"
        description="Update permitted contact information and rotate your account password."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <div className="flex items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-blue-900 to-violet-700 text-white font-display font-bold text-lg flex items-center justify-center">
                {user?.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">{user?.fullName}</h2>
              <p className="text-xs font-mono text-slate-500">
                {user?.email} · {user?.role.replace('_', ' ')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pf-name" className={labelCls}>Full Name</label>
              <input id="pf-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="pf-phone" className={labelCls}>Phone Number</label>
              <input id="pf-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
          </div>

          {studentProfile && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pf-addr" className={labelCls}>Address</label>
                <input id="pf-addr" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="pf-emg" className={labelCls}>Emergency Contact Phone</label>
                <input id="pf-emg" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saving} className={primaryBtnCls}>
              Save Profile Changes
            </button>
          </div>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 space-y-4 self-start"
        >
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-700 dark:text-cyan-400" />
            Change Account Password
          </h2>
          <div>
            <label htmlFor="pw-cur" className={labelCls}>Current Password</label>
            <input id="pw-cur" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="pw-new" className={labelCls}>New Password (min 8 chars)</label>
            <input id="pw-new" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
          </div>
          <button type="submit" disabled={saving} className={`${primaryBtnCls} w-full`}>
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
