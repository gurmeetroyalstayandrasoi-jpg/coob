import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Crosshair,
  History,
  Lock,
  LogOut,
  MapPin,
  QrCode,
  RotateCw,
  Trophy,
} from 'lucide-react';
import {
  getDriverDashboard,
  spinRewardWheel,
  submitQrStampScan,
} from '../api/client';
import type {
  Coordinates,
  CustomerLocation,
  DriverPublicProfile,
  GpsMode,
  GpsStatus,
} from '../types/driver';
import {
  formatDistance,
  GEOFENCE_RADIUS_METERS,
  haversineDistanceMeters,
  offsetCoordinates,
} from '../utils/geo';
import { GeofenceRadar } from './GeofenceRadar';
import { QrScannerModal } from './QrScannerModal';
import { SpinWheelModal, type SpinWheelOutcome } from './SpinWheelModal';
import { StampCard } from './StampCard';

interface DriverDashboardProps {
  token: string;
  onSignOut: () => void;
}

type DriverTab = 'scan' | 'history';

function formatDateTime(iso: string): string {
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

export function DriverDashboard({ token, onSignOut }: DriverDashboardProps) {
  const [tab, setTab] = useState<DriverTab>('scan');
  const [driver, setDriver] = useState<DriverPublicProfile | null>(null);
  const [customers, setCustomers] = useState<CustomerLocation[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // GPS state
  const [gpsMode, setGpsMode] = useState<GpsMode>('live');
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('initializing');
  const [liveCoords, setLiveCoords] = useState<Coordinates | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [simulatedDistanceMeters, setSimulatedDistanceMeters] =
    useState<number>(140);

  // QR Scanner & 10-stamp Spin Wheel state
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isSpinOpen, setIsSpinOpen] = useState(false);
  const pendingDriverResetRef = useRef<DriverPublicProfile | null>(null);

  const loadDashboard = useCallback(async () => {
    setErrorMsg(null);
    try {
      const data = await getDriverDashboard(token);
      setDriver(data.driver);
      if (data.driver.pendingSpin) {
        setIsSpinOpen(true);
      }
      setCustomers(data.customers);
      if (data.customers.length > 0) {
        setSelectedCustomerId((prev) =>
          data.customers.some((c) => c.id === prev) ? prev : data.customers[0].id
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load driver dashboard.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (gpsMode === 'simulated') {
      setGpsStatus('simulated');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsStatus('unavailable');
      return;
    }

    setGpsStatus('initializing');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setLiveCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setAccuracyMeters(pos.coords.accuracy);
        setGpsStatus('active');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
        } else {
          setGpsStatus('error');
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsMode]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const simulatedCoords = useMemo(() => {
    if (!selectedCustomer) return null;
    return offsetCoordinates(
      { lat: selectedCustomer.lat, lng: selectedCustomer.lng },
      simulatedDistanceMeters,
      225
    );
  }, [selectedCustomer, simulatedDistanceMeters]);

  const activeDriverCoords =
    gpsMode === 'simulated' ? simulatedCoords : liveCoords;

  const distanceMeters = useMemo(() => {
    if (!activeDriverCoords || !selectedCustomer) return null;
    return haversineDistanceMeters(activeDriverCoords, {
      lat: selectedCustomer.lat,
      lng: selectedCustomer.lng,
    });
  }, [activeDriverCoords, selectedCustomer]);

  const isWithinGeofence =
    distanceMeters !== null && distanceMeters <= GEOFENCE_RADIUS_METERS;
  const isSameAsLastCustomer =
    Boolean(driver?.lastScannedCustomerId) &&
    driver?.lastScannedCustomerId === selectedCustomer?.id;
  const isPendingSpin = Boolean(driver?.pendingSpin);
  const canOpenScanner =
    isWithinGeofence && !isSameAsLastCustomer && !isPendingSpin;

  async function handleQrDecoded(qrCode: string) {
    if (!selectedCustomer || !activeDriverCoords) {
      throw new Error('Customer location and GPS fix are required.');
    }

    const res = await submitQrStampScan(token, {
      customerId: selectedCustomer.id,
      qrCode,
      driverLat: activeDriverCoords.lat,
      driverLng: activeDriverCoords.lng,
    });

    setDriver(res.driver);
    setIsScannerOpen(false);

    if (res.spinReady) {
      setIsSpinOpen(true);
    } else {
      const msg = `QR verified (${res.verifiedDistanceMeters}m) — Stamp ${res.driver.currentStamps}/10 collected`;
      setToastMsg(msg);
      window.setTimeout(() => {
        setToastMsg((prev) => (prev === msg ? null : prev));
      }, 3000);
    }
  }

  async function handleSpinRequest(): Promise<SpinWheelOutcome> {
    const res = await spinRewardWheel(token);
    pendingDriverResetRef.current = res.driver;
    return {
      segmentIndex: res.segmentIndex,
      prizeName: res.prizeName,
      isWin: res.isWin,
    };
  }

  function handleSpinResultRevealed() {
    if (pendingDriverResetRef.current) {
      setDriver(pendingDriverResetRef.current);
      pendingDriverResetRef.current = null;
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0D12] text-[#F1F5F9] flex flex-col">
      {/* Top Bar (3-Zone Contract) */}
      <header className="sticky top-0 z-30 h-14 bg-[#0A0D12]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold text-amber-400 whitespace-nowrap shrink-0">
            CabLoop
          </span>

          <nav
            aria-label="Driver sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'scan'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              Trip &amp; Stamp Card
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                tab === 'history'
                  ? 'text-white border-amber-400'
                  : 'border-transparent hover:text-white'
              }`}
            >
              My Rewards ({driver?.rewardHistory.length ?? 0})
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate max-w-[140px]">
              {driver ? `${driver.driverId} · Sign Out` : 'Sign Out'}
            </span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-5">
        {toastMsg && (
          <div
            role="status"
            className="px-4 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-sm font-medium text-emerald-300 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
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

        {isLoading || !driver ? (
          <div className="bg-[#121720] border border-white/10 rounded-3xl p-8 text-center text-sm text-slate-400">
            Loading your driver profile...
          </div>
        ) : tab === 'scan' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
            {/* Primary Trip & GPS + QR Verification Column */}
            <div className="lg:col-span-7 space-y-5">
              {/* Driver Identity Banner + Customer Selector */}
              <section className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-400">
                      Signed in Driver · Private Account
                    </div>
                    <h1 className="font-display text-xl font-bold text-white">
                      {driver.name}{' '}
                      <span className="font-mono-tabular text-amber-400 text-base">
                        ({driver.driverId})
                      </span>
                    </h1>
                  </div>
                  <div className="text-xs text-slate-400 font-mono-tabular">
                    {driver.phone}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <label
                    htmlFor="customer-trip-select"
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
                  >
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                    <span>Select Customer Location to Start Trip</span>
                  </label>
                  {customers.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No customer locations registered yet. Ask your Admin to register pickup locations.
                    </p>
                  ) : (
                    <select
                      id="customer-trip-select"
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className="w-full min-h-[50px] px-4 rounded-xl bg-[#0A0D12] border border-white/15 text-white text-sm font-medium focus:outline-none focus:border-amber-400"
                    >
                      {customers.map((c) => {
                        const isLast = driver.lastScannedCustomerId === c.id;
                        return (
                          <option key={c.id} value={c.id}>
                            {c.customerName} — {c.address}
                            {isLast ? ' (Last Scanned)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              </section>

              {/* Step 1: GPS Geofencing Lock */}
              {selectedCustomer && (
                <GeofenceRadar
                  driverCoords={activeDriverCoords}
                  customer={selectedCustomer}
                  distanceMeters={distanceMeters}
                  accuracyMeters={accuracyMeters}
                  gpsMode={gpsMode}
                  gpsStatus={gpsStatus}
                  onQuickSimulateSwitch={() => {
                    setGpsMode('simulated');
                    setSimulatedDistanceMeters(140);
                  }}
                />
              )}

              {/* Step 2: QR Code Stamp Verification or 10/10 Spin Button */}
              {selectedCustomer && (
                <section className="space-y-2.5">
                  {isPendingSpin ? (
                    <button
                      type="button"
                      onClick={() => setIsSpinOpen(true)}
                      className="w-full min-h-[68px] px-6 py-4 rounded-2xl font-display text-base sm:text-lg font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-lg shadow-amber-400/20 flex items-center justify-center gap-3 active:scale-[0.98] transition-all"
                    >
                      <RotateCw className="w-6 h-6 shrink-0" />
                      <span>10/10 Stamps Ready — Spin the Wheel!</span>
                    </button>
                  ) : (
                    <>
                      {isSameAsLastCustomer && (
                        <div className="px-4 py-2.5 rounded-xl bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200">
                          You already scanned {selectedCustomer.customerName} on your previous stamp. Select another customer location next.
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!canOpenScanner}
                        onClick={() => setIsScannerOpen(true)}
                        className={`w-full min-h-[68px] px-6 py-4 rounded-2xl font-display text-base sm:text-lg font-bold flex items-center justify-center gap-3 transition-all ${
                          canOpenScanner
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-[0.98] cursor-pointer'
                            : 'bg-[#1A212E] text-slate-500 border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        {canOpenScanner ? (
                          <>
                            <QrCode className="w-6 h-6 shrink-0" />
                            <span>Scan QR for Stamp</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-5 h-5 shrink-0" />
                            <span className="truncate">
                              {isSameAsLastCustomer
                                ? 'Scan QR Locked — Visit Different Location'
                                : distanceMeters === null
                                  ? 'Scan QR Locked — Waiting for GPS'
                                  : `Scan QR Locked (${formatDistance(distanceMeters)} away · Need ≤ 50m)`}
                            </span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </section>
              )}

              {/* Optional GPS Simulator Controls for Testing */}
              <section className="bg-[#121720] border border-white/10 rounded-3xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-medium text-slate-300">
                    GPS Source:{' '}
                    <span className="text-amber-400 font-semibold">
                      {gpsMode === 'live' ? 'Live Device GPS' : 'Test Simulator'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGpsMode('live')}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                        gpsMode === 'live'
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-[#0A0D12] text-slate-300 border-white/10'
                      }`}
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Live GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGpsMode('simulated')}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                        gpsMode === 'simulated'
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-[#0A0D12] text-slate-300 border-white/10'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Simulate</span>
                    </button>
                  </div>
                </div>

                {gpsMode === 'simulated' && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSimulatedDistanceMeters(15)}
                        className="min-h-[44px] px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold"
                      >
                        Arrive Inside 50m (15m)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimulatedDistanceMeters(140)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#1A212E] border border-white/10 text-slate-200 text-xs font-semibold"
                      >
                        Move Away (140m)
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={300}
                      value={simulatedDistanceMeters}
                      onChange={(e) =>
                        setSimulatedDistanceMeters(Number(e.target.value))
                      }
                      aria-label="Simulated distance in meters"
                      className="w-full h-3 accent-amber-400 cursor-pointer"
                    />
                  </div>
                )}
              </section>
            </div>

            {/* Secondary Column: 10-Slot Digital Stamp Card + Recent Rewards */}
            <div className="lg:col-span-5 space-y-5">
              <StampCard
                currentStamps={driver.currentStamps}
                cycleNumber={driver.cycleNumber}
                totalStamps={driver.totalStamps}
                totalRewardsEarned={driver.totalRewardsEarned}
                isFlashingTen={isPendingSpin}
              />

              <section className="hidden lg:block bg-[#121720] border border-white/10 rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-white">
                    My Rewards
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                  >
                    View all ({driver.rewardHistory.length})
                  </button>
                </div>

                {driver.rewardHistory.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    Collect 10 verified QR stamps to spin the wheel for your first reward.
                  </p>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {driver.rewardHistory.slice(0, 3).map((item) => (
                      <li
                        key={item.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {item.rewardTitle}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            Cycle #{item.cycleNumber} · {formatDateTime(item.unlockedAt)}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            !item.isWin
                              ? 'text-slate-400'
                              : item.delivered
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {!item.isWin
                            ? 'No Prize'
                            : item.delivered
                              ? 'Delivered'
                              : 'Pending'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        ) : (
          /* My Rewards View */
          <div className="max-w-3xl mx-auto space-y-5">
            <section className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold text-white">
                  My Rewards
                </h2>
                <p className="text-sm text-slate-400">
                  Private spin &amp; reward history for {driver.name} ({driver.driverId})
                </p>
              </div>
              <div className="flex items-center gap-6">
                <div>
                  <div className="text-xs text-slate-400">Prizes Won</div>
                  <div className="font-mono-tabular text-2xl font-bold text-amber-400">
                    {driver.totalRewardsEarned}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Total Stamps</div>
                  <div className="font-mono-tabular text-2xl font-bold text-white">
                    {driver.totalStamps}
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-[#121720] border border-white/10 rounded-3xl overflow-hidden">
              {driver.rewardHistory.length === 0 ? (
                <div className="p-10 text-center space-y-4">
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-[#1A212E] border border-white/10 flex items-center justify-center text-amber-400">
                    <Trophy className="w-7 h-7" />
                  </div>
                  <div className="space-y-1 max-w-sm mx-auto">
                    <h3 className="font-display text-lg font-bold text-white">
                      No Spin Results Yet
                    </h3>
                    <p className="text-sm text-slate-400">
                      Reach 10/10 verified QR stamps to unlock Spin the Wheel and log your rewards here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('scan')}
                    className="min-h-[48px] px-6 rounded-2xl bg-amber-400 text-slate-950 font-semibold text-sm"
                  >
                    Back to Stamp Card
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-white/10">
                  {driver.rewardHistory.map((item) => (
                    <li
                      key={item.id}
                      className="p-4 sm:p-5 flex items-start justify-between gap-3.5"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                            item.isWin
                              ? 'bg-amber-400/15 border-amber-400/30 text-amber-400'
                              : 'bg-white/5 border-white/10 text-slate-400'
                          }`}
                        >
                          <Award className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="font-semibold text-white text-base">
                            {item.rewardTitle}
                          </h3>
                          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                            <span className="font-mono-tabular text-slate-300">
                              Cycle #{item.cycleNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.stampsCompleted}/10 verified</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTime(item.unlockedAt)}</span>
                          </div>
                          <div className="text-xs text-slate-500">
                            10th stamp stop: {item.customerName}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-xs font-semibold shrink-0 pt-1 ${
                          !item.isWin
                            ? 'text-slate-400'
                            : item.delivered
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {!item.isWin
                          ? 'No Prize'
                          : item.delivered
                            ? 'Delivered'
                            : 'Pending Delivery'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Driver mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0D12]/95 backdrop-blur-md border-t border-white/10 pb-safe"
      >
        <div className="grid grid-cols-2 h-[60px]">
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'scan' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <QrCode className="w-5 h-5" />
            <span className="text-[11px] font-medium">Stamp &amp; Scan</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] ${
              tab === 'history' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <History className="w-5 h-5" />
            <span className="text-[11px] font-medium">
              My Rewards ({driver?.rewardHistory.length ?? 0})
            </span>
          </button>
        </div>
      </nav>

      {/* Live Camera QR Scanner Modal */}
      {selectedCustomer && (
        <QrScannerModal
          isOpen={isScannerOpen}
          customerName={selectedCustomer.customerName}
          onClose={() => setIsScannerOpen(false)}
          onQrDecoded={handleQrDecoded}
        />
      )}

      {/* 10/10 Spin the Wheel Reward Modal */}
      <SpinWheelModal
        isOpen={isSpinOpen}
        onSpinRequest={handleSpinRequest}
        onResultRevealed={handleSpinResultRevealed}
        onClose={() => setIsSpinOpen(false)}
        onViewRewards={() => {
          setIsSpinOpen(false);
          setTab('history');
        }}
      />
    </div>
  );
}
