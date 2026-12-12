import React, { useEffect, useState } from 'react';
import { KeyRound, QrCode, ShieldCheck, UserCheck, X } from 'lucide-react';
import {
  getPublicOlaQr,
  loginAdmin,
  loginDriver,
  setupAdminPassword,
} from '../api/client';
import type { AuthStatusResponse, OlaQrConfig } from '../types/driver';
import { OlaQrSection } from './OlaQrSection';

interface LoginScreenProps {
  authStatus: AuthStatusResponse;
  onAdminAuthenticated: (token: string) => void;
  onDriverAuthenticated: (token: string, driverId: string) => void;
  onRefreshAuthStatus: () => Promise<void>;
}

export function LoginScreen({
  authStatus,
  onAdminAuthenticated,
  onDriverAuthenticated,
  onRefreshAuthStatus,
}: LoginScreenProps) {
  const [roleTab, setRoleTab] = useState<'driver' | 'admin'>('driver');

  // Driver form state
  const [driverId, setDriverId] = useState('');
  const [driverPassword, setDriverPassword] = useState('');

  // Admin login / setup state
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [olaQr, setOlaQr] = useState<OlaQrConfig | null>(null);
  const [isOlaQrModalOpen, setIsOlaQrModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPublicOlaQr()
      .then((res) => {
        if (!cancelled) setOlaQr(res.olaQr);
      })
      .catch(() => {
        // Ignore silent fetch error on login screen
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDriverSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginDriver(driverId.trim(), driverPassword);
      onDriverAuthenticated(res.token, res.driverId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Driver login failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAdminLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginAdmin(adminUsername.trim(), adminPassword);
      onAdminAuthenticated(res.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Admin login failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAdminSetupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (setupUsername.trim().length < 2) {
      setErrorMsg('Admin Name must be at least 2 characters.');
      return;
    }
    if (setupPassword.length < 6) {
      setErrorMsg('Master Admin Password must be at least 6 characters.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await setupAdminPassword(setupUsername.trim(), setupPassword);
      await onRefreshAuthStatus();
      onAdminAuthenticated(res.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0D12] text-[#F1F5F9] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="font-display text-3xl font-bold tracking-tight text-amber-400">
            CabLoop
          </div>
          <h1 className="font-display text-2xl font-bold text-white text-balance">
            Driver &amp; Fleet Loyalty Portal
          </h1>
          <p className="text-sm text-slate-400">
            Ola QR customer scan · 10-stamp Spin-the-Wheel rewards
          </p>
        </div>

        <div className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-6">
          {/* Role Switcher Tabs */}
          <div
            role="tablist"
            aria-label="Account role"
            className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#0A0D12] border border-white/10 rounded-2xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'driver'}
              onClick={() => {
                setRoleTab('driver');
                setErrorMsg(null);
              }}
              className={`min-h-[48px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                roleTab === 'driver'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>Driver Login</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={roleTab === 'admin'}
              onClick={() => {
                setRoleTab('admin');
                setErrorMsg(null);
              }}
              className={`min-h-[48px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                roleTab === 'admin'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Admin Login</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-sm text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          {roleTab === 'driver' ? (
            <form onSubmit={handleDriverSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="driver-id-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Driver ID
                </label>
                <input
                  id="driver-id-input"
                  type="text"
                  required
                  autoComplete="username"
                  value={driverId}
                  onChange={(e) => setDriverId(e.target.value.toUpperCase())}
                  placeholder="e.g. DRV-101"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white font-mono-tabular text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="driver-password-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Password
                </label>
                <input
                  id="driver-password-input"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={driverPassword}
                  onChange={(e) => setDriverPassword(e.target.value)}
                  placeholder="Enter driver password"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[54px] px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-base active:scale-[0.98] transition-all"
              >
                {isSubmitting ? 'Signing In...' : 'Sign In as Driver'}
              </button>

              <p className="text-xs text-slate-400 text-center pt-1">
                Driver accounts are created by your Admin. Self-registration is disabled for fleet privacy.
              </p>
            </form>
          ) : !authStatus.adminClaimed ? (
            <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
              <div className="bg-[#0A0D12] border border-amber-400/30 rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>First-Time Admin Setup</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Choose your Admin Name and Master Password to initialize fleet management and create driver accounts.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-setup-name"
                  className="block text-xs font-medium text-slate-300"
                >
                  Admin Name
                </label>
                <input
                  id="admin-setup-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  autoComplete="username"
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  placeholder="Choose admin name"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-setup-pass"
                  className="block text-xs font-medium text-slate-300"
                >
                  Create Master Password
                </label>
                <input
                  id="admin-setup-pass"
                  type="password"
                  required
                  minLength={6}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-setup-confirm"
                  className="block text-xs font-medium text-slate-300"
                >
                  Confirm Master Password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[54px] px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-base active:scale-[0.98] transition-all"
              >
                {isSubmitting ? 'Saving Credentials...' : 'Save Admin & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-username-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Admin Name
                </label>
                <input
                  id="admin-username-input"
                  type="text"
                  required
                  autoComplete="username"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="Enter admin name"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Password
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-base focus:outline-none focus:border-amber-400"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[54px] px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-base active:scale-[0.98] transition-all"
              >
                {isSubmitting ? 'Verifying...' : 'Sign In as Admin'}
              </button>
            </form>
          )}
        </div>

        {olaQr && (
          <div className="bg-[#121720] border border-white/10 rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-amber-400">
                Customer Direct Scan
              </div>
              <div className="text-sm font-semibold text-white truncate">
                {olaQr.title}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOlaQrModalOpen(true)}
              className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>Scan Ola QR</span>
            </button>
          </div>
        )}
      </div>

      {isOlaQrModalOpen && olaQr && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Customer Ola QR Code"
        >
          <div className="w-full max-w-md space-y-3 my-auto">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsOlaQrModalOpen(false)}
                aria-label="Close Ola QR modal"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#121720] border border-white/15 text-slate-200 hover:text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <OlaQrSection olaQr={olaQr} />
          </div>
        </div>
      )}
    </div>
  );
}
