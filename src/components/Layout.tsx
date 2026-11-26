import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Building2,
  DoorOpen,
  Users,
  BedDouble,
  CreditCard,
  MessageSquareWarning,
  Wrench,
  UserCheck,
  CalendarCheck2,
  BarChart3,
  Bell,
  Settings,
  UserCircle,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Sun,
  Moon,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/hostel';

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'] },
  { label: 'Hostel Management', path: '/hostels', icon: Building2, roles: ['SUPER_ADMIN', 'WARDEN'] },
  { label: 'Room Management', path: '/rooms', icon: DoorOpen, roles: ['SUPER_ADMIN', 'WARDEN', 'STUDENT'] },
  { label: 'Student Management', path: '/students', icon: Users, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT'] },
  { label: 'Room Allocation', path: '/allocations', icon: BedDouble, roles: ['SUPER_ADMIN', 'WARDEN'] },
  { label: 'Fee Management', path: '/fees', icon: CreditCard, roles: ['SUPER_ADMIN', 'ACCOUNTANT', 'WARDEN', 'STUDENT'] },
  { label: 'Complaints', path: '/complaints', icon: MessageSquareWarning, roles: ['SUPER_ADMIN', 'WARDEN', 'STUDENT'] },
  { label: 'Maintenance', path: '/maintenance', icon: Wrench, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT'] },
  { label: 'Visitor Management', path: '/visitors', icon: UserCheck, roles: ['SUPER_ADMIN', 'WARDEN', 'STUDENT'] },
  { label: 'Attendance', path: '/attendance', icon: CalendarCheck2, roles: ['SUPER_ADMIN', 'WARDEN', 'STUDENT'] },
  { label: 'Reports', path: '/reports', icon: BarChart3, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT'] },
  { label: 'Notifications', path: '/notifications', icon: Bell, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'] },
  { label: 'Settings', path: '/settings', icon: Settings, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'] },
  { label: 'Profile', path: '/profile', icon: UserCircle, roles: ['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT'] },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, theme, toggleTheme, logout, unreadCount } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const visibleNav = useMemo(
    () => (user ? NAV_ITEMS.filter((item) => item.roles.includes(user.role)) : []),
    [user]
  );

  const currentNav = visibleNav.find((n) => n.path === location.pathname) || visibleNav[0];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const roleLabel = user?.role
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            navigate('/');
            if (isMobile) setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-blue-900 via-violet-700 to-cyan-600 text-white shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          {(!collapsed || isMobile) && (
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              AegisDorm
            </span>
          )}
        </button>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main Navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const isNotifications = item.path === '/notifications';
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={() => isMobile && setMobileOpen(false)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-violet-600/20 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </span>
              {isNotifications && unreadCount > 0 && (!collapsed || isMobile) && (
                <span className="text-xs font-mono tabular-nums font-semibold text-cyan-600 dark:text-cyan-300">
                  {unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
        {(!collapsed || isMobile) && user && (
          <div className="px-3 py-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{roleLabel}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 transition-all duration-200 sticky top-0 h-screen ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[264px] max-w-[85vw] bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 h-full"
            >
              <SidebarContent isMobile />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 sticky top-0 z-30 bg-white/90 dark:bg-[#0F172A]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">AegisDorm</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {currentNav?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-violet-600 dark:bg-cyan-500 text-[10px] font-mono font-bold text-white dark:text-slate-950 flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-900 to-violet-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {user?.fullName?.slice(0, 2).toUpperCase() || 'AD'}
                </span>
              )}
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">{user?.fullName}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">{roleLabel}</p>
              </div>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
