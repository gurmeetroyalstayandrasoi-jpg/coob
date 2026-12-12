import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  Gift,
  ImageUp,
  KeyRound,
  LogOut,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  changeAdminPassword,
  createDriverAccount,
  deleteDriverAccount,
  getAdminOverview,
  markPrizeClaimDelivered,
  resetDriverPassword,
  updateOlaQrConfig,
} from '../api/client';
import type {
  AdminDriverSummary,
  OlaQrConfig,
  PrizeClaimAlert,
} from '../types/driver';

interface AdminDashboardProps {
  token: string;
  onSignOut: () => void;
}

type AdminTab = 'drivers' | 'ola-qr' | 'claims' | 'security';

function formatClaimDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminDashboard({ token, onSignOut }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('drivers');
  const [drivers, setDrivers] = useState<AdminDriverSummary[]>([]);
  const [olaQr, setOlaQr] = useState<OlaQrConfig | null>(null);
  const [prizeClaims, setPrizeClaims] = useState<PrizeClaimAlert[]>([]);
  const [deliveringClaimId, setDeliveringClaimId] = useState<string | null>(
    null
  );
  const [generatedQrUrl, setGeneratedQrUrl] = useState<string>('');
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create Driver Form
  const [newDriverId, setNewDriverId] = useState('');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('');
  const [newDriverPassword, setNewDriverPassword] = useState('');
  const [isCreatingDriver, setIsCreatingDriver] = useState(false);

  // Reset Driver Password & Delete Driver state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [deletingDriverId, setDeletingDriverId] = useState<string | null>(null);

  // Ola QR Editor Form
  const [olaTitle, setOlaTitle] = useState('');
  const [olaSubtitle, setOlaSubtitle] = useState('');
  const [olaQrValue, setOlaQrValue] = useState('');
  const [olaCustomImage, setOlaCustomImage] = useState<string | null>(null);
  const [isSavingOlaQr, setIsSavingOlaQr] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const olaFileInputRef = useRef<HTMLInputElement | null>(null);

  // Change Admin Password Form
  const [adminUsername, setAdminUsername] = useState('');
  const [nextAdminName, setNextAdminName] = useState('');
  const [curAdminPass, setCurAdminPass] = useState('');
  const [nextAdminPass, setNextAdminPass] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) {
        setErrorMsg(null);
      }
      try {
        const data = await getAdminOverview(token);
        setDrivers(data.drivers);
        setPrizeClaims(data.prizeClaims || []);
        setEnvPasscodeConfigured(data.envPasscodeConfigured);
        if (data.olaQr && !silent) {
          setOlaQr(data.olaQr);
          setOlaTitle(data.olaQr.title);
          setOlaSubtitle(data.olaQr.subtitle);
          setOlaQrValue(data.olaQr.qrValue);
          setOlaCustomImage(data.olaQr.customImageDataUrl);
        }
        if (data.adminUsername && !silent) {
          setAdminUsername(data.adminUsername);
          setNextAdminName(data.adminUsername);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to load admin data.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    void loadOverview(false);
    const intervalId = window.setInterval(() => {
      void loadOverview(true);
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, [loadOverview]);

  // Generate QR preview whenever Ola QR value changes
  useEffect(() => {
    let cancelled = false;
    async function buildPreview() {
      const value = olaQrValue.trim();
      if (!value || olaCustomImage) {
        setGeneratedQrUrl('');
        return;
      }
      try {
        const url = await QRCode.toDataURL(value, {
          width: 360,
          margin: 2,
          color: { dark: '#0A0D12', light: '#FFFFFF' },
        });
        if (!cancelled) {
          setGeneratedQrUrl(url);
        }
      } catch {
        if (!cancelled) {
          setGeneratedQrUrl('');
        }
      }
    }
    void buildPreview();
    return () => {
      cancelled = true;
    };
  }, [olaQrValue, olaCustomImage]);

  async function handleCreateDriver(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsCreatingDriver(true);
    try {
      const res = await createDriverAccount(token, {
        driverId: newDriverId.trim().toUpperCase(),
        name: newDriverName.trim(),
        phone: newDriverPhone.trim(),
        password: newDriverPassword,
      });
      setDrivers((prev) =>
        [...prev, res.driver].sort((a, b) =>
          a.driverId.localeCompare(b.driverId)
        )
      );
      setNewDriverId('');
      setNewDriverName('');
      setNewDriverPhone('');
      setNewDriverPassword('');
      showToast(`Driver ${res.driver.driverId} created`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not create driver.'
      );
    } finally {
      setIsCreatingDriver(false);
    }
  }

  async function handleResetDriverPassword(driverId: string) {
    setErrorMsg(null);
    try {
      await resetDriverPassword(token, driverId, resetPasswordValue);
      setResetTargetId(null);
      setResetPasswordValue('');
      showToast(`Password updated for ${driverId}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to reset password.'
      );
    }
  }

  async function handleDeleteDriver(driverId: string) {
    setErrorMsg(null);
    setDeletingDriverId(driverId);
    try {
      await deleteDriverAccount(token, driverId);
      setDrivers((prev) => prev.filter((d) => d.driverId !== driverId));
      setPrizeClaims((prev) => prev.filter((c) => c.driverId !== driverId));
      if (resetTargetId === driverId) {
        setResetTargetId(null);
        setResetPasswordValue('');
      }
      showToast(`Driver ${driverId} deleted`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to delete driver.'
      );
    } finally {
      setDeletingDriverId(null);
    }
  }

  function handleOlaQrImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      file.type !== 'image/png' &&
      file.type !== 'image/jpeg' &&
      file.type !== 'image/webp'
    ) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP Ola QR image.');
      e.target.value = '';
      return;
    }
    if (file.size > 500 * 1024) {
      setErrorMsg('Ola QR image must be smaller than 500 KB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOlaCustomImage(reader.result);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSaveOlaQr(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSavingOlaQr(true);
    try {
      const res = await updateOlaQrConfig(token, {
        title: olaTitle.trim(),
        subtitle: olaSubtitle.trim(),
        qrValue: olaQrValue.trim(),
        customImageDataUrl: olaCustomImage,
      });
      setOlaQr(res.olaQr);
      setOlaTitle(res.olaQr.title);
      setOlaSubtitle(res.olaQr.subtitle);
      setOlaQrValue(res.olaQr.qrValue);
      setOlaCustomImage(res.olaQr.customImageDataUrl);
      showToast('Ola QR Code updated for drivers & customers');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save Ola QR Code.'
      );
    } finally {
      setIsSavingOlaQr(false);
    }
  }

  function handleDownloadOlaQr() {
    const src = olaCustomImage || generatedQrUrl;
    if (!src) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = 'ola-qr-code.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function handleChangeAdminPassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await changeAdminPassword(
        token,
        curAdminPass,
        nextAdminPass,
        nextAdminName.trim() || undefined
      );
      if (res.adminUsername) {
        setAdminUsername(res.adminUsername);
        setNextAdminName(res.adminUsername);
      }
      setCurAdminPass('');
      setNextAdminPass('');
      showToast('Admin credentials updated');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update credentials.'
      );
    }
  }

  async function handleMarkClaimDelivered(claimId: string) {
    setErrorMsg(null);
    setDeliveringClaimId(claimId);
    try {
      const res = await markPrizeClaimDelivered(token, claimId);
      setPrizeClaims((prev) =>
        prev.map((c) => (c.id === claimId ? res.claim : c))
      );
      showToast(
        `Marked ${res.claim.prizeName} for ${res.claim.driverId} as delivered`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to mark prize as delivered.'
      );
    } finally {
      setDeliveringClaimId(null);
    }
  }

  const totalRewardsIssued = drivers.reduce(
    (sum, d) => sum + d.totalRewardsEarned,
    0
  );
  const totalFleetStamps = drivers.reduce((sum, d) => sum + d.totalStamps, 0);
  const pendingPrizeDeliveries = prizeClaims.filter(
    (c) => c.isWin && !c.delivered
  ).length;
  const activeOlaQrSrc = olaCustomImage || generatedQrUrl;

  return (
    <div className="min-h-screen bg-[#0A0D12] text-[#F1F5F9] flex flex-col">
      {/* Top Bar (3-Zone Contract) */}
      <header className="sticky top-0 z-30 h-14 bg-[#0A0D12]/90 backdrop-blur-md border-b border-white/10 no-print">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold text-amber-400 whitespace-nowrap shrink-0">
            CabLoop Admin
          </span>

          <nav
            aria-label="Admin sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <button
              type="button"
              onClick={() => setTab('drivers')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'drivers'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              Drivers &amp; Overview
            </button>
            <button
              type="button"
              onClick={() => setTab('ola-qr')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'ola-qr'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              Ola QR Code
            </button>
            <button
              type="button"
              onClick={() => setTab('claims')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-2 ${
                tab === 'claims'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              <span>Prize Alerts / Claims</span>
              {pendingPrizeDeliveries > 0 && (
                <span className="font-mono-tabular px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[11px] font-bold leading-none">
                  {pendingPrizeDeliveries}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('security')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'security'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              Password
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-5 no-print">
        {toastMsg && (
          <div
            role="status"
            className="px-4 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-sm font-medium text-emerald-300 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-sm text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        {pendingPrizeDeliveries > 0 && tab !== 'claims' && (
          <div
            role="status"
            className="px-4 py-3.5 rounded-2xl bg-amber-400/15 border border-amber-400/40 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-sm font-medium text-amber-200">
              <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {pendingPrizeDeliveries === 1
                  ? '1 driver prize claim is waiting to be delivered.'
                  : `${pendingPrizeDeliveries} driver prize claims are waiting to be delivered.`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab('claims')}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs whitespace-nowrap"
            >
              View Prize Alerts
            </button>
          </div>
        )}

        {/* Fleet Overview Stats Strip */}
        <section
          aria-label="Fleet overview totals"
          className="grid grid-cols-3 gap-3 sm:gap-4"
        >
          <div className="bg-[#121720] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-slate-400">Drivers</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white mt-1">
              {drivers.length}
            </div>
          </div>
          <div className="bg-[#121720] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-slate-400">Total Stamps</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-amber-400 mt-1">
              {totalFleetStamps}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('claims')}
            className="bg-[#121720] hover:bg-[#171E2A] border border-white/10 rounded-2xl p-4 text-left transition-colors"
          >
            <div className="text-xs text-slate-400 flex items-center justify-between gap-2">
              <span>Prize Claims</span>
              {pendingPrizeDeliveries > 0 && (
                <span className="font-mono-tabular text-amber-400 font-bold">
                  {pendingPrizeDeliveries} pending
                </span>
              )}
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-emerald-400 mt-1">
              {totalRewardsIssued}
            </div>
          </button>
        </section>

        {isLoading ? (
          <div className="bg-[#121720] border border-white/10 rounded-3xl p-8 text-center text-sm text-slate-400">
            Loading fleet records...
          </div>
        ) : (
          <>
            {tab === 'drivers' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Create New Driver Form */}
                <section className="lg:col-span-5 bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <UserPlus className="w-5 h-5 text-amber-400 shrink-0" />
                    <h2 className="font-display text-xl font-bold text-white">
                      Create Driver Account
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400">
                    Issue unique login credentials. Drivers cannot self-register.
                  </p>

                  <form onSubmit={handleCreateDriver} className="space-y-3.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="new-driver-id"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Driver ID
                      </label>
                      <input
                        id="new-driver-id"
                        type="text"
                        required
                        value={newDriverId}
                        onChange={(e) =>
                          setNewDriverId(e.target.value.toUpperCase())
                        }
                        placeholder="e.g. DRV-101"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white font-mono-tabular text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="new-driver-name"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Driver Name
                      </label>
                      <input
                        id="new-driver-name"
                        type="text"
                        required
                        value={newDriverName}
                        onChange={(e) => setNewDriverName(e.target.value)}
                        placeholder="Full name"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="new-driver-phone"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Phone Number
                      </label>
                      <input
                        id="new-driver-phone"
                        type="tel"
                        required
                        value={newDriverPhone}
                        onChange={(e) => setNewDriverPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="new-driver-pass"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Initial Password
                      </label>
                      <input
                        id="new-driver-pass"
                        type="password"
                        required
                        minLength={4}
                        value={newDriverPassword}
                        onChange={(e) => setNewDriverPassword(e.target.value)}
                        placeholder="Minimum 4 characters"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingDriver}
                      className="w-full min-h-[50px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm active:scale-[0.98] transition-all"
                    >
                      {isCreatingDriver
                        ? 'Creating Driver...'
                        : 'Create Driver'}
                    </button>
                  </form>
                </section>

                {/* Registered Drivers Overview List */}
                <section className="lg:col-span-7 bg-[#121720] border border-white/10 rounded-3xl overflow-hidden">
                  <div className="p-5 sm:p-6 border-b border-white/10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Users className="w-5 h-5 text-amber-400 shrink-0" />
                      <h2 className="font-display text-xl font-bold text-white">
                        Registered Drivers
                      </h2>
                    </div>
                    <span className="font-mono-tabular text-xs text-slate-400">
                      {drivers.length} active
                    </span>
                  </div>

                  {drivers.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-400">
                      No drivers created yet. Use the form to issue your first
                      Driver ID and Password.
                    </div>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {drivers.map((d) => (
                        <li key={d.driverId} className="p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-tabular text-sm font-bold text-amber-400">
                                  {d.driverId}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="text-slate-600"
                                >
                                  ·
                                </span>
                                <span className="font-semibold text-white">
                                  {d.name}
                                </span>
                              </div>
                              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                                <span>{d.phone}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-slate-300">
                                  {d.currentStamps}/10 stamps (Cycle #
                                  {d.cycleNumber})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-emerald-400">
                                  {d.totalRewardsEarned} rewards
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTargetId(
                                    resetTargetId === d.driverId
                                      ? null
                                      : d.driverId
                                  );
                                  setResetPasswordValue('');
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap"
                              >
                                Reset Password
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteDriver(d.driverId)}
                                disabled={deletingDriverId === d.driverId}
                                aria-label={`Delete driver ${d.driverId}`}
                                className="min-h-[40px] px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-300 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {deletingDriverId === d.driverId
                                    ? 'Deleting...'
                                    : 'Delete'}
                                </span>
                              </button>
                            </div>
                          </div>

                          {resetTargetId === d.driverId && (
                            <div className="bg-[#0A0D12] border border-white/10 rounded-2xl p-3 flex flex-col sm:flex-row gap-2">
                              <input
                                type="password"
                                minLength={4}
                                value={resetPasswordValue}
                                onChange={(e) =>
                                  setResetPasswordValue(e.target.value)
                                }
                                placeholder="Enter new password (min 4 chars)"
                                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#121720] border border-white/15 text-white text-sm"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleResetDriverPassword(d.driverId)
                                }
                                className="min-h-[44px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap"
                              >
                                Save Password
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {tab === 'ola-qr' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Configure Ola QR Form */}
                <section className="lg:col-span-6 bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <QrCode className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <h2 className="font-display text-xl font-bold text-white">
                        Ola QR Code Settings
                      </h2>
                      <p className="text-xs text-slate-400">
                        Displayed directly so customers can scan the Ola QR code
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveOlaQr} className="space-y-4">
                    <div className="space-y-1">
                      <label
                        htmlFor="ola-qr-title"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Display Title
                      </label>
                      <input
                        id="ola-qr-title"
                        type="text"
                        required
                        maxLength={120}
                        value={olaTitle}
                        onChange={(e) => setOlaTitle(e.target.value)}
                        placeholder="e.g. GURMEET ROYAL STAY & RASOI — Ola QR"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="ola-qr-subtitle"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Customer Scan Instruction
                      </label>
                      <input
                        id="ola-qr-subtitle"
                        type="text"
                        maxLength={200}
                        value={olaSubtitle}
                        onChange={(e) => setOlaSubtitle(e.target.value)}
                        placeholder="Customers can scan this Ola QR code directly"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="ola-qr-value"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Ola QR Code Link or Text
                      </label>
                      <input
                        id="ola-qr-value"
                        type="text"
                        maxLength={500}
                        value={olaQrValue}
                        onChange={(e) => setOlaQrValue(e.target.value)}
                        placeholder="https://book.olacabs.com/ or UPI / Ola QR string"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white font-mono-tabular text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-2 pt-1 border-t border-white/10">
                      <div className="text-xs font-medium text-slate-300">
                        Optional: Upload Your Own Ola QR Image
                      </div>
                      <input
                        ref={olaFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleOlaQrImageUpload}
                        className="hidden"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => olaFileInputRef.current?.click()}
                          className="min-h-[44px] px-4 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2"
                        >
                          <ImageUp className="w-4 h-4 text-amber-400" />
                          <span>
                            {olaCustomImage
                              ? 'Replace Uploaded Ola QR'
                              : 'Upload Ola QR Image'}
                          </span>
                        </button>
                        {olaCustomImage && (
                          <button
                            type="button"
                            onClick={() => setOlaCustomImage(null)}
                            className="min-h-[44px] px-3.5 rounded-xl bg-[#0A0D12] hover:bg-white/5 border border-white/10 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Use Generated QR</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingOlaQr}
                      className="w-full min-h-[50px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm active:scale-[0.98] transition-all"
                    >
                      {isSavingOlaQr ? 'Saving Ola QR...' : 'Save Ola QR Code'}
                    </button>
                  </form>
                </section>

                {/* Live Ola QR Preview Card */}
                <section className="lg:col-span-6 bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5 text-center">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                      Live Customer Preview
                    </div>
                    <h3 className="font-display text-xl font-bold text-white">
                      {olaTitle || olaQr?.title || 'Ola QR Code'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {olaSubtitle || olaQr?.subtitle}
                    </p>
                  </div>

                  <div className="mx-auto w-60 h-60 rounded-2xl bg-white p-3 flex items-center justify-center shadow-xl">
                    {activeOlaQrSrc ? (
                      <img
                        src={activeOlaQrSrc}
                        alt="Active Ola QR Code"
                        className="w-full h-full object-contain rounded-lg"
                      />
                    ) : (
                      <div className="text-xs text-slate-500">
                        Enter an Ola link or upload an image
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={handleDownloadOlaQr}
                      disabled={!activeOlaQrSrc}
                      className="min-h-[48px] px-4 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-amber-300 font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPrintOpen(true)}
                      disabled={!activeOlaQrSrc}
                      className="min-h-[48px] px-4 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      <Printer className="w-4 h-4 shrink-0" />
                      <span>Print Card</span>
                    </button>
                  </div>
                </section>
              </div>
            )}

            {tab === 'claims' && (
              <section className="bg-[#121720] border border-white/10 rounded-3xl overflow-hidden">
                <div className="p-5 sm:p-6 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Gift className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <h2 className="font-display text-xl font-bold text-white">
                        Prize Alerts / Claims
                      </h2>
                      <p className="text-xs text-slate-400">
                        Instant spin outcomes when drivers complete 10/10 stamps
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono-tabular">
                    <span className="text-amber-400">
                      {pendingPrizeDeliveries} pending delivery
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">
                      {prizeClaims.length} total spins
                    </span>
                  </div>
                </div>

                {prizeClaims.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Award className="w-8 h-8 text-amber-400 mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      No Spin Claims Yet
                    </p>
                    <p className="text-xs text-slate-400">
                      Driver spin outcomes appear here automatically as soon as
                      they spin at 10/10 stamps.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {prizeClaims.map((claim) => (
                      <li
                        key={claim.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-white text-base">
                              {claim.driverName}
                            </span>
                            <span className="font-mono-tabular text-xs font-bold text-amber-400">
                              ({claim.driverId})
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span
                              className={`font-semibold text-sm ${
                                claim.isWin
                                  ? 'text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {claim.prizeName}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                            <span>{formatClaimDateTime(claim.createdAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>Cycle #{claim.cycleNumber}</span>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {claim.delivered ? (
                            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-300">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Delivered</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleMarkClaimDelivered(claim.id)}
                              disabled={deliveringClaimId === claim.id}
                              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
                                claim.isWin
                                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                  : 'bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-slate-200'
                              }`}
                            >
                              <Check className="w-4 h-4 shrink-0" />
                              <span>
                                {deliveringClaimId === claim.id
                                  ? 'Updating...'
                                  : 'Mark as Delivered'}
                              </span>
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {tab === 'security' && (
              <section className="max-w-lg mx-auto bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />
                    <h2 className="font-display text-xl font-bold text-white">
                      Admin Credentials
                    </h2>
                  </div>
                  {adminUsername && (
                    <span className="font-mono-tabular text-xs text-slate-400">
                      Signed in: {adminUsername}
                    </span>
                  )}
                </div>

                {envPasscodeConfigured ? (
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Admin credentials are managed via the server{' '}
                    <code className="font-mono-tabular text-amber-300">
                      CABLOOP_ADMIN_USERNAME
                    </code>{' '}
                    and{' '}
                    <code className="font-mono-tabular text-amber-300">
                      CABLOOP_ADMIN_PASSCODE
                    </code>{' '}
                    secrets. Update them in your Secrets panel to change them.
                  </p>
                ) : (
                  <form
                    onSubmit={handleChangeAdminPassword}
                    className="space-y-4"
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor="next-admin-name"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Admin Name
                      </label>
                      <input
                        id="next-admin-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={64}
                        value={nextAdminName}
                        onChange={(e) => setNextAdminName(e.target.value)}
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="cur-admin-pass"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Current Master Password
                      </label>
                      <input
                        id="cur-admin-pass"
                        type="password"
                        required
                        value={curAdminPass}
                        onChange={(e) => setCurAdminPass(e.target.value)}
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="next-admin-pass"
                        className="block text-xs font-medium text-slate-300"
                      >
                        New Master Password (min 6 chars)
                      </label>
                      <input
                        id="next-admin-pass"
                        type="password"
                        required
                        minLength={6}
                        value={nextAdminPass}
                        onChange={(e) => setNextAdminPass(e.target.value)}
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[50px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
                    >
                      Update Admin Credentials
                    </button>
                  </form>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Admin mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0D12]/95 backdrop-blur-md border-t border-white/10 pb-safe no-print"
      >
        <div className="grid grid-cols-4 h-[60px]">
          <button
            type="button"
            onClick={() => setTab('drivers')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'drivers' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[11px] font-medium">Drivers</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('ola-qr')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'ola-qr' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <QrCode className="w-5 h-5" />
            <span className="text-[11px] font-medium">Ola QR</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('claims')}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'claims' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <BellRing className="w-5 h-5" />
            <span className="text-[11px] font-medium">
              Alerts{pendingPrizeDeliveries > 0 ? ` (${pendingPrizeDeliveries})` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('security')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'security' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            <span className="text-[11px] font-medium">Password</span>
          </button>
        </div>
      </nav>

      {/* Printable Ola QR Card Modal */}
      {isPrintOpen && activeOlaQrSrc && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-3xl p-6 text-center space-y-4 printable-qr-sheet">
            <div className="flex items-center justify-between no-print">
              <span className="text-xs font-semibold text-slate-500">
                Printable Ola QR Card
              </span>
              <button
                type="button"
                onClick={() => setIsPrintOpen(false)}
                aria-label="Close print preview"
                className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold tracking-wider uppercase text-amber-600">
                Scan Ola QR Directly
              </div>
              <h3 className="font-display text-2xl font-bold text-slate-900">
                {olaTitle || olaQr?.title}
              </h3>
              <p className="text-xs text-slate-600">
                {olaSubtitle || olaQr?.subtitle}
              </p>
            </div>

            <img
              src={activeOlaQrSrc}
              alt="Printable Ola QR code"
              className="w-56 h-56 mx-auto object-contain border border-slate-200 rounded-2xl p-2"
            />

            <div className="grid grid-cols-2 gap-2.5 pt-2 no-print">
              <button
                type="button"
                onClick={handleDownloadOlaQr}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
