import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'motion/react';
import { ShieldCheck, Sun, Moon, ArrowRight, KeyRound, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../lib/api';
import { inputCls, labelCls, primaryBtnCls } from '../components/ui/Primitives';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email required'),
  phone: z.string().min(7, 'Phone number is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  course: z.string().min(2, 'Course required'),
  department: z.string().min(2, 'Department required'),
  academicYear: z.string().min(2, 'Academic year required'),
  guardianName: z.string().min(2, 'Guardian name required'),
  guardianPhone: z.string().min(7, 'Guardian phone required'),
  address: z.string().min(3, 'Address required'),
});

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

const DEMO_ACCOUNTS = [
  {
    role: 'Super Admin',
    name: 'Raghuraj Pratap Singh',
    email: 'raghurajpratapsingh8787@gmail.com',
    scope: 'All hostels, RBAC, finance & audit logs',
  },
  {
    role: 'Hostel Warden',
    name: 'Dr. Vikramaditya Rathore',
    email: 'warden.north@aegisdorm.edu',
    scope: 'North Horizon Hall (scoped access)',
  },
  {
    role: 'Accountant',
    name: 'Ananya Kulkarni',
    email: 'accounts@aegisdorm.edu',
    scope: 'Invoices, payments, refunds & reports',
  },
  {
    role: 'Student',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@aegisdorm.edu',
    scope: 'Room N-101 · Own fees, leaves & tickets',
  },
];

export function AuthPage() {
  const { login, register: registerUser, theme, toggleTheme, pushToast } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [showPass, setShowPass] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  // Password reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetIssuedToken, setResetIssuedToken] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'raghurajpratapsingh8787@gmail.com', password: '' },
  });

  const regForm = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      gender: 'MALE',
      course: 'B.Tech',
      department: 'Computer Science',
      academicYear: '1st Year',
      guardianName: '',
      guardianPhone: '',
      address: '',
    },
  });

  const onLoginSubmit = async (values: LoginValues) => {
    setFormError(null);
    try {
      await login(values.email, values.password);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    }
  };

  const onRegisterSubmit = async (values: RegisterValues) => {
    setFormError(null);
    try {
      await registerUser(values);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Registration failed.');
    }
  };

  const quickFillAccount = (email: string) => {
    setMode('login');
    setFormError(null);
    loginForm.setValue('email', email, { shouldValidate: true });
    loginForm.setValue('password', 'Campus@2026', { shouldValidate: true });
  };

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetBusy(true);
    try {
      const res = await apiRequest<{ message: string; devResetToken?: string }>(
        '/api/auth/password-reset/request',
        { method: 'POST', body: { email: resetEmail } }
      );
      if (res.devResetToken) {
        setResetIssuedToken(res.devResetToken);
        setResetToken(res.devResetToken);
      }
      pushToast({ title: 'Reset token issued', description: res.message, variant: 'info' });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to request reset token.');
    } finally {
      setResetBusy(false);
    }
  };

  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: { email: resetEmail, token: resetToken, newPassword: resetNewPass },
      });
      pushToast({ title: 'Password updated', description: res.message, variant: 'success' });
      setMode('login');
      loginForm.setValue('email', resetEmail);
      loginForm.setValue('password', '');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Reset confirmation failed.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-[#0B1120]">
      {/* Left Architectural Showcase */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-slate-950">
        {!imgFailed ? (
          <img
            src="/src/assets/images/campus_hostel_architecture_1795709442888.jpg"
            alt="Aegis University residential hostel courtyard at twilight"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-blue-950 to-violet-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-blue-950/40" />

        <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 backdrop-blur-md border border-white/20">
              <ShieldCheck className="w-5 h-5 text-cyan-300" />
            </span>
            <span className="font-display font-bold text-lg tracking-tight">AegisDorm</span>
          </div>

          <div className="max-w-lg space-y-6">
            <h1 className="text-4xl font-display font-bold tracking-tight leading-[1.15]">
              University hostel operations built for precision and resident trust.
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Manage multi-building residential halls, conflict-free atomic bed allocations, semester fee billing, maintenance workflows, visitor clearances, and daily roll call from one unified platform.
            </p>

            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
              <div>
                <p className="text-2xl font-mono font-bold tabular-nums text-cyan-300">4 Roles</p>
                <p className="mt-1 text-xs text-slate-300">Strict server RBAC</p>
              </div>
              <div>
                <p className="text-2xl font-mono font-bold tabular-nums text-white">19 Models</p>
                <p className="mt-1 text-xs text-slate-300">Atomic transactions</p>
              </div>
              <div>
                <p className="text-2xl font-mono font-bold tabular-nums text-violet-300">Live</p>
                <p className="mt-1 text-xs text-slate-300">Socket.IO alerts</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-300/90 pt-4 border-t border-white/10">
            <span>Aegis University Residential Operations</span>
            <span>Raghuraj Pratap Singh · raghurajpratapsingh8787@gmail.com</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Workspace */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-12 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-blue-900 via-violet-700 to-cyan-600 text-white">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span className="font-display font-bold text-base text-slate-900 dark:text-white">AegisDorm</span>
          </div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-md mx-auto my-8 space-y-6"
        >
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setFormError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setFormError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Student Registration
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setFormError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'reset'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Reset Password
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs font-medium text-rose-800 dark:text-rose-200">
              {formError}
            </div>
          )}

          {mode === 'login' && (
            <>
              <div>
                <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  Sign in to your portal
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Authenticate with your university credentials. Sessions use HttpOnly cookies with rotating refresh tokens.
                </p>
              </div>

              <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-email" className={labelCls}>
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    className={inputCls}
                    {...loginForm.register('email')}
                  />
                  {loginForm.formState.errors.email && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {loginForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="login-password" className={labelCls}>
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${inputCls} pr-10`}
                      {...loginForm.register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {loginForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loginForm.formState.isSubmitting}
                  className={`${primaryBtnCls} w-full py-2.5`}
                >
                  {loginForm.formState.isSubmitting ? 'Verifying credentials...' : 'Sign In'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {/* Demo Account Quick Fill */}
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Demo Role Accounts (click to fill)
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">Pass: Campus@2026</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => quickFillAccount(acc.email)}
                      className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-violet-500 dark:hover:border-cyan-500 px-3 py-2.5 transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{acc.role}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{acc.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{acc.scope}</p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {mode === 'register' && (
            <>
              <div>
                <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  Student Hostel Registration
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Create your resident account. Wardens will allocate your room & bed after verification.
                </p>
              </div>
              <form onSubmit={regForm.handleSubmit(onRegisterSubmit)} className="space-y-3" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-name" className={labelCls}>Full Name</label>
                    <input id="reg-name" className={inputCls} {...regForm.register('fullName')} />
                    {regForm.formState.errors.fullName && <p className="text-xs text-rose-600 mt-0.5">{regForm.formState.errors.fullName.message}</p>}
                  </div>
                  <div>
                    <label htmlFor="reg-gender" className={labelCls}>Gender</label>
                    <select id="reg-gender" className={inputCls} {...regForm.register('gender')}>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-email" className={labelCls}>Email</label>
                    <input id="reg-email" type="email" className={inputCls} {...regForm.register('email')} />
                    {regForm.formState.errors.email && <p className="text-xs text-rose-600 mt-0.5">{regForm.formState.errors.email.message}</p>}
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className={labelCls}>Phone</label>
                    <input id="reg-phone" className={inputCls} {...regForm.register('phone')} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="reg-course" className={labelCls}>Course</label>
                    <input id="reg-course" className={inputCls} {...regForm.register('course')} />
                  </div>
                  <div>
                    <label htmlFor="reg-dept" className={labelCls}>Department</label>
                    <input id="reg-dept" className={inputCls} {...regForm.register('department')} />
                  </div>
                  <div>
                    <label htmlFor="reg-year" className={labelCls}>Year</label>
                    <input id="reg-year" className={inputCls} {...regForm.register('academicYear')} />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-gname" className={labelCls}>Guardian Name</label>
                    <input id="reg-gname" className={inputCls} {...regForm.register('guardianName')} />
                  </div>
                  <div>
                    <label htmlFor="reg-gphone" className={labelCls}>Guardian Phone</label>
                    <input id="reg-gphone" className={inputCls} {...regForm.register('guardianPhone')} />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-addr" className={labelCls}>Permanent Address</label>
                  <input id="reg-addr" className={inputCls} {...regForm.register('address')} />
                </div>
                <div>
                  <label htmlFor="reg-pass" className={labelCls}>Account Password (min 8 chars)</label>
                  <input id="reg-pass" type="password" className={inputCls} {...regForm.register('password')} />
                  {regForm.formState.errors.password && <p className="text-xs text-rose-600 mt-0.5">{regForm.formState.errors.password.message}</p>}
                </div>
                <button type="submit" disabled={regForm.formState.isSubmitting} className={`${primaryBtnCls} w-full py-2.5`}>
                  {regForm.formState.isSubmitting ? 'Creating account...' : 'Create Student Account'}
                </button>
              </form>
            </>
          )}

          {mode === 'reset' && (
            <>
              <div>
                <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  Single-Use Password Reset
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Request an expiring 15-minute reset token, then set a new password.
                </p>
              </div>
              <form onSubmit={requestReset} className="space-y-3">
                <div>
                  <label htmlFor="rst-email" className={labelCls}>Registered Email</label>
                  <input
                    id="rst-email"
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="raghurajpratapsingh8787@gmail.com"
                    className={inputCls}
                  />
                </div>
                <button type="submit" disabled={resetBusy} className={`${primaryBtnCls} w-full`}>
                  <KeyRound className="w-4 h-4" />
                  Request Reset Token
                </button>
              </form>

              {resetIssuedToken && (
                <div className="rounded-lg border border-cyan-300 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/40 p-3 text-xs text-cyan-900 dark:text-cyan-200">
                  Development preview token generated: <span className="font-mono font-semibold break-all">{resetIssuedToken}</span>
                </div>
              )}

              <form onSubmit={confirmReset} className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label htmlFor="rst-token" className={labelCls}>Reset Token</label>
                  <input
                    id="rst-token"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="rst-new" className={labelCls}>New Password</label>
                  <input
                    id="rst-new"
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <button type="submit" disabled={resetBusy} className={`${primaryBtnCls} w-full`}>
                  Confirm Password Reset
                </button>
              </form>
            </>
          )}
        </motion.div>

        <footer className="text-center text-xs text-slate-500 dark:text-slate-400 pt-4">
          AegisDorm Hostel Management System · Prepared for Raghuraj Pratap Singh (raghurajpratapsingh8787@gmail.com)
        </footer>
      </div>
    </div>
  );
}
