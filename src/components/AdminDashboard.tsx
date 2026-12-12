import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  Gift,
  KeyRound,
  LocateFixed,
  LogOut,
  MapPin,
  Printer,
  QrCode,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  changeAdminPassword,
  createDriverAccount,
  deleteCustomerLocation,
  getAdminOverview,
  markPrizeClaimDelivered,
  registerCustomerLocation,
  resetDriverPassword,
  updateCustomerCoordinates,
} from '../api/client';
import type {
  AdminCustomerLocation,
  AdminDriverSummary,
  PrizeClaimAlert,
} from '../types/driver';
import { formatCoord } from '../utils/geo';

interface AdminDashboardProps {
  token: string;
  onSignOut: () => void;
}

type AdminTab = 'drivers' | 'locations' | 'claims' | 'security';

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
  const [customers, setCustomers] = useState<AdminCustomerLocation[]>([]);
  const [prizeClaims, setPrizeClaims] = useState<PrizeClaimAlert[]>([]);
  const [deliveringClaimId, setDeliveringClaimId] = useState<string | null>(
    null
  );
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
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

  // Reset Driver Password Inline
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Register Customer Location Form
  const [custName, setCustName] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custLat, setCustLat] = useState('30.9461');
  const [custLng, setCustLng] = useState('76.5168');
  const [isLocating, setIsLocating] = useState(false);
  const [snappingId, setSnappingId] = useState<string | null>(null);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);

  // Printable QR Modal
  const [printCustomer, setPrintCustomer] =
    useState<AdminCustomerLocation | null>(null);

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
        setCustomers(data.customers);
        setPrizeClaims(data.prizeClaims || []);
        setEnvPasscodeConfigured(data.envPasscodeConfigured);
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

  // Generate QR PNG data URLs whenever customer list updates
  useEffect(() => {
    let cancelled = false;
    async function buildQrs() {
      const map: Record<string, string> = {};
      for (const c of customers) {
        try {
          map[c.id] = await QRCode.toDataURL(c.qrToken, {
            width: 320,
            margin: 2,
            color: { dark: '#0A0D12', light: '#FFFFFF' },
          });
        } catch {
          // Skip failed QR
        }
      }
      if (!cancelled) {
        setQrDataUrls(map);
      }
    }
    void buildQrs();
    return () => {
      cancelled = true;
    };
  }, [customers]);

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

  function handleUseCurrentLocation() {
    if (!('geolocation' in navigator)) {
      setErrorMsg('Browser geolocation is unavailable.');
      return;
    }
    setIsLocating(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustLat(pos.coords.latitude.toFixed(6));
        setCustLng(pos.coords.longitude.toFixed(6));
        setIsLocating(false);
        showToast('Current GPS coordinates filled');
      },
      () => {
        setIsLocating(false);
        setErrorMsg(
          'Unable to fetch current GPS location. Please allow location access or enter coordinates manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleRegisterCustomer(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const lat = Number(custLat);
    const lng = Number(custLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setErrorMsg('Please enter valid numeric Latitude and Longitude.');
      return;
    }

    setIsCreatingCustomer(true);
    try {
      const res = await registerCustomerLocation(token, {
        customerName: custName.trim(),
        address: custAddress.trim(),
        lat,
        lng,
      });
      setCustomers((prev) => [res.customer, ...prev]);
      setCustName('');
      setCustAddress('');
      showToast(`Registered ${res.customer.customerName} with unique QR code`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not register location.'
      );
    } finally {
      setIsCreatingCustomer(false);
    }
  }

  function handleSnapCustomerToCurrentGps(customer: AdminCustomerLocation) {
    if (!('geolocation' in navigator)) {
      setErrorMsg('Browser geolocation is unavailable.');
      return;
    }
    setSnappingId(customer.id);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await updateCustomerCoordinates(
            token,
            customer.id,
            pos.coords.latitude,
            pos.coords.longitude
          );
          setCustomers((prev) =>
            prev.map((item) =>
              item.id === customer.id ? res.customer : item
            )
          );
          showToast(`Updated GPS coordinates for ${customer.customerName}`);
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Failed to update GPS coordinates.'
          );
        } finally {
          setSnappingId(null);
        }
      },
      () => {
        setSnappingId(null);
        setErrorMsg(
          'Unable to fetch current GPS location. Please allow location access.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleDeleteCustomer(customerId: string) {
    setErrorMsg(null);
    try {
      await deleteCustomerLocation(token, customerId);
      setCustomers((prev) => prev.filter((c) => c.id !== customerId));
      showToast('Customer location removed');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not delete location.'
      );
    }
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

  function handleDownloadQr(customer: AdminCustomerLocation) {
    const dataUrl = qrDataUrls[customer.id];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${customer.customerName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
  const pendingPrizeDeliveries = prizeClaims.filter(
    (c) => c.isWin && !c.delivered
  ).length;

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
              onClick={() => setTab('locations')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'locations'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              Locations &amp; QR ({customers.length})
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
            <div className="text-xs text-slate-400">QR Locations</div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-amber-400 mt-1">
              {customers.length}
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
                        placeholder="+1 555-0142"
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
                      No drivers created yet. Use the form to issue your first Driver ID and Password.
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
                                <span aria-hidden="true" className="text-slate-600">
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
                                  {d.currentStamps}/10 stamps (Cycle #{d.cycleNumber})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular text-emerald-400">
                                  {d.totalRewardsEarned} rewards
                                </span>
                              </div>
                            </div>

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

            {tab === 'locations' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Register Customer Location Form */}
                <section className="lg:col-span-5 bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <MapPin className="w-5 h-5 text-amber-400 shrink-0" />
                      <h2 className="font-display text-xl font-bold text-white">
                        Register Location
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      disabled={isLocating}
                      className="min-h-[40px] px-3 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-amber-300 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isLocating ? 'Locating...' : 'Use Current Location'}
                      </span>
                    </button>
                  </div>

                  <form
                    onSubmit={handleRegisterCustomer}
                    className="space-y-3.5"
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor="cust-name"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Customer / Location Name
                      </label>
                      <input
                        id="cust-name"
                        type="text"
                        required
                        maxLength={100}
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                        placeholder="e.g. Grand Horizon Hotel"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="cust-address"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Street Address / Bay
                      </label>
                      <input
                        id="cust-address"
                        type="text"
                        required
                        maxLength={160}
                        value={custAddress}
                        onChange={(e) => setCustAddress(e.target.value)}
                        placeholder="e.g. 420 Main St, Lobby Curb"
                        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="cust-lat"
                          className="block text-xs font-medium text-slate-300"
                        >
                          Latitude
                        </label>
                        <input
                          id="cust-lat"
                          type="number"
                          step="0.000001"
                          required
                          value={custLat}
                          onChange={(e) => setCustLat(e.target.value)}
                          className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white font-mono-tabular text-sm focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="cust-lng"
                          className="block text-xs font-medium text-slate-300"
                        >
                          Longitude
                        </label>
                        <input
                          id="cust-lng"
                          type="number"
                          step="0.000001"
                          required
                          value={custLng}
                          onChange={(e) => setCustLng(e.target.value)}
                          className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0A0D12] border border-white/15 text-white font-mono-tabular text-sm focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingCustomer}
                      className="w-full min-h-[50px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm active:scale-[0.98] transition-all"
                    >
                      {isCreatingCustomer
                        ? 'Generating QR Code...'
                        : 'Register & Generate QR Code'}
                    </button>
                  </form>
                </section>

                {/* Registered Customer QR Directory */}
                <section className="lg:col-span-7 bg-[#121720] border border-white/10 rounded-3xl overflow-hidden">
                  <div className="p-5 sm:p-6 border-b border-white/10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <QrCode className="w-5 h-5 text-amber-400 shrink-0" />
                      <h2 className="font-display text-xl font-bold text-white">
                        Customer QR Codes
                      </h2>
                    </div>
                    <span className="font-mono-tabular text-xs text-slate-400">
                      {customers.length} locations
                    </span>
                  </div>

                  {customers.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-400">
                      No customer locations registered yet.
                    </div>
                  ) : (
                    <ul className="divide-y divide-white/10">
                      {customers.map((c) => (
                        <li
                          key={c.id}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            {qrDataUrls[c.id] ? (
                              <img
                                src={qrDataUrls[c.id]}
                                alt={`QR code for ${c.customerName}`}
                                className="w-20 h-20 rounded-xl bg-white p-1 shrink-0"
                              />
                            ) : (
                              <div className="w-20 h-20 rounded-xl bg-[#0A0D12] border border-white/10 shrink-0" />
                            )}

                            <div className="min-w-0 space-y-1">
                              <h3 className="font-semibold text-white text-base truncate">
                                {c.customerName}
                              </h3>
                              <p className="text-xs text-slate-400 truncate">
                                {c.address}
                              </p>
                              <p className="font-mono-tabular text-xs text-slate-500">
                                {formatCoord(c.lat)}, {formatCoord(c.lng)}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSnapCustomerToCurrentGps(c)}
                              disabled={snappingId === c.id}
                              className="min-h-[44px] px-3 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <LocateFixed className="w-4 h-4 shrink-0" />
                              <span>
                                {snappingId === c.id
                                  ? 'Snapping...'
                                  : 'Snap GPS'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDownloadQr(c)}
                              disabled={!qrDataUrls[c.id]}
                              className="min-h-[44px] px-3 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-amber-300 flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span>Download</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setPrintCustomer(c)}
                              disabled={!qrDataUrls[c.id]}
                              className="min-h-[44px] px-3 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Printer className="w-4 h-4 shrink-0" />
                              <span>Print</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(c.id)}
                              aria-label={`Delete ${c.customerName}`}
                              className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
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
                      Driver spin outcomes appear here automatically as soon as they spin at 10/10 stamps.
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
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              10th stop: {claim.customerName}
                            </span>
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

      {/* Mobile Bottom Tab Bar (<= 8% height) */}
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
            onClick={() => setTab('locations')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'locations' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <QrCode className="w-5 h-5" />
            <span className="text-[11px] font-medium">Locations</span>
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

      {/* Printable QR Card Modal */}
      {printCustomer && qrDataUrls[printCustomer.id] && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-3xl p-6 text-center space-y-4 printable-qr-sheet">
            <div className="flex items-center justify-between no-print">
              <span className="text-xs font-semibold text-slate-500">
                Printable QR Stamp Card
              </span>
              <button
                type="button"
                onClick={() => setPrintCustomer(null)}
                aria-label="Close print preview"
                className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold tracking-wider uppercase text-amber-600">
                CabLoop Verified Pickup Stop
              </div>
              <h3 className="font-display text-2xl font-bold text-slate-900">
                {printCustomer.customerName}
              </h3>
              <p className="text-xs text-slate-600">{printCustomer.address}</p>
            </div>

            <img
              src={qrDataUrls[printCustomer.id]}
              alt={`Printable QR code for ${printCustomer.customerName}`}
              className="w-56 h-56 mx-auto border border-slate-200 rounded-2xl p-2"
            />

            <p className="font-mono-tabular text-xs text-slate-500">
              GPS: {formatCoord(printCustomer.lat)},{' '}
              {formatCoord(printCustomer.lng)}
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-2 no-print">
              <button
                type="button"
                onClick={() => handleDownloadQr(printCustomer)}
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
