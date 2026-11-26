import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/Layout';
import { ToastViewport } from './components/ui/Primitives';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { HostelsPage } from './pages/HostelsPage';
import { RoomsPage } from './pages/RoomsPage';
import { StudentsPage } from './pages/StudentsPage';
import { AllocationsPage } from './pages/AllocationsPage';
import { FeesPage } from './pages/FeesPage';
import { ComplaintsPage, MaintenancePage } from './pages/ComplaintsMaintenancePage';
import { VisitorsLeavesPage } from './pages/VisitorsLeavesPage';
import { AttendanceAnnouncementsPage } from './pages/AttendanceAnnouncementsPage';
import { ReportsPage } from './pages/ReportsPage';
import { NotificationsPage, ProfilePage, SettingsPage } from './pages/NotificationsSettingsProfilePage';
import type { UserRole } from './types/hostel';

function RoleRoute({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AnimatedRoutes() {
  const { user, loading, toasts, dismissToast } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 mx-auto rounded-lg border-2 border-violet-600 border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {!user ? (
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      ) : (
        <AppLayout>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              <Routes location={location}>
                <Route path="/" element={<DashboardPage />} />
                <Route
                  path="/hostels"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN']}>
                      <HostelsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/rooms"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'STUDENT']}>
                      <RoomsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/students"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT']}>
                      <StudentsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/allocations"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN']}>
                      <AllocationsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/fees"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'ACCOUNTANT', 'WARDEN', 'STUDENT']}>
                      <FeesPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/complaints"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'STUDENT']}>
                      <ComplaintsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/maintenance"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT']}>
                      <MaintenancePage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/visitors"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'STUDENT']}>
                      <VisitorsLeavesPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/attendance"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'STUDENT']}>
                      <AttendanceAnnouncementsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <RoleRoute roles={['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT']}>
                      <ReportsPage />
                    </RoleRoute>
                  }
                />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </AppLayout>
      )}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AnimatedRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
