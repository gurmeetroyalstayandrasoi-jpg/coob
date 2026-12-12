import { LocateFixed, Lock, Navigation, Unlock } from 'lucide-react';
import type {
  Coordinates,
  CustomerLocation,
  GpsMode,
  GpsStatus,
} from '../types/driver';
import {
  bearingDegrees,
  compassDirection,
  formatCoord,
  formatDistance,
  GEOFENCE_RADIUS_METERS,
} from '../utils/geo';

interface GeofenceRadarProps {
  driverCoords: Coordinates | null;
  customer: CustomerLocation;
  distanceMeters: number | null;
  accuracyMeters: number | null;
  gpsMode: GpsMode;
  gpsStatus: GpsStatus;
  onQuickSimulateSwitch?: () => void;
}

export function GeofenceRadar({
  driverCoords,
  customer,
  distanceMeters,
  accuracyMeters,
  gpsMode,
  gpsStatus,
  onQuickSimulateSwitch,
}: GeofenceRadarProps) {
  const isUnlocked =
    distanceMeters !== null && distanceMeters <= GEOFENCE_RADIUS_METERS;
  const isApproaching =
    distanceMeters !== null &&
    distanceMeters > GEOFENCE_RADIUS_METERS &&
    distanceMeters <= 200;

  const bearing =
    driverCoords !== null
      ? bearingDegrees(driverCoords, { lat: customer.lat, lng: customer.lng })
      : null;

  const maxVisualDistance = 300;
  const center = 105;
  const lockRingRadius = 36;
  const outerRingRadius = 90;

  let driverPoint = { x: center, y: center };
  if (distanceMeters !== null && bearing !== null) {
    let pixelDist = 0;
    if (distanceMeters <= GEOFENCE_RADIUS_METERS) {
      pixelDist = (distanceMeters / GEOFENCE_RADIUS_METERS) * lockRingRadius;
    } else {
      const clamped = Math.min(distanceMeters, maxVisualDistance);
      const extraRatio =
        (clamped - GEOFENCE_RADIUS_METERS) /
        (maxVisualDistance - GEOFENCE_RADIUS_METERS);
      pixelDist =
        lockRingRadius + extraRatio * (outerRingRadius - lockRingRadius);
    }
    const fromTargetDeg = (bearing + 180) % 360;
    const rad = ((fromTargetDeg - 90) * Math.PI) / 180;
    driverPoint = {
      x: center + Math.cos(rad) * pixelDist,
      y: center + Math.sin(rad) * pixelDist,
    };
  }

  const ringStroke = isUnlocked
    ? '#10B981'
    : isApproaching
      ? '#F59E0B'
      : '#475569';

  const statusHeadline =
    distanceMeters === null
      ? 'Waiting for GPS signal'
      : isUnlocked
        ? `${formatDistance(distanceMeters)} away — Inside 50m zone, QR unlocked`
        : `${formatDistance(distanceMeters)} away — Reach location to unlock QR scanner`;

  return (
    <section
      aria-label="Live GPS geofence monitor"
      className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Step 1 · GPS Geofencing Lock</span>
            <span aria-hidden="true">·</span>
            <span>50m Radius</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
            {customer.customerName}
          </h2>
          <p className="text-xs text-slate-400 truncate">{customer.address}</p>
          <p className="font-mono-tabular text-xs text-slate-500">
            {formatCoord(customer.lat)}, {formatCoord(customer.lng)}
            {bearing !== null && distanceMeters !== null && (
              <>
                {' · '}
                {Math.round(bearing)}° {compassDirection(bearing)}
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
          {isUnlocked ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <Unlock className="w-4 h-4" />
              <span>QR Unlocked</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <Lock className="w-4 h-4" />
              <span>QR Locked</span>
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[210px_1fr] items-center gap-5">
        <div className="mx-auto sm:mx-0 w-[210px] h-[210px] relative shrink-0">
          <svg
            viewBox="0 0 210 210"
            className="w-full h-full"
            role="img"
            aria-label={`Radar showing driver ${formatDistance(distanceMeters)} from ${customer.customerName}`}
          >
            <circle
              cx={center}
              cy={center}
              r={outerRingRadius}
              fill="#0A0D12"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1"
            />
            <circle
              cx={center}
              cy={center}
              r={63}
              fill="none"
              stroke="rgba(255,255,255,0.05)"
              strokeDasharray="3 4"
              strokeWidth="1"
            />
            <line
              x1={center}
              y1={center - outerRingRadius}
              x2={center}
              y2={center + outerRingRadius}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
            <line
              x1={center - outerRingRadius}
              y1={center}
              x2={center + outerRingRadius}
              y2={center}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />

            <circle
              cx={center}
              cy={center}
              r={lockRingRadius}
              fill={
                isUnlocked
                  ? 'rgba(16, 185, 129, 0.14)'
                  : isApproaching
                    ? 'rgba(245, 158, 11, 0.08)'
                    : 'rgba(148, 163, 184, 0.05)'
              }
              stroke={ringStroke}
              strokeWidth="2"
            />

            <text
              x={center}
              y={center - lockRingRadius - 5}
              textAnchor="middle"
              fill={ringStroke}
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
            >
              50m
            </text>

            {driverCoords !== null && distanceMeters !== null && (
              <line
                x1={driverPoint.x}
                y1={driverPoint.y}
                x2={center}
                y2={center}
                stroke={isUnlocked ? '#10B981' : '#F59E0B'}
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            )}

            <circle cx={center} cy={center} r="7" fill="#FBBF24" />
            <circle cx={center} cy={center} r="2.5" fill="#0A0D12" />

            {driverCoords !== null && distanceMeters !== null && (
              <g>
                <circle
                  cx={driverPoint.x}
                  cy={driverPoint.y}
                  r="9"
                  fill={
                    isUnlocked
                      ? 'rgba(16, 185, 129, 0.28)'
                      : 'rgba(245, 158, 11, 0.25)'
                  }
                />
                <circle
                  cx={driverPoint.x}
                  cy={driverPoint.y}
                  r="5"
                  fill={isUnlocked ? '#10B981' : '#F8FAFC'}
                  stroke="#0A0D12"
                  strokeWidth="1.5"
                />
              </g>
            )}
          </svg>
        </div>

        <div className="space-y-4">
          <div>
            <div className="text-xs text-slate-400 mb-1">
              Distance to Customer
            </div>
            <div
              className={`font-mono-tabular text-4xl sm:text-5xl font-bold tracking-tight ${
                isUnlocked
                  ? 'text-emerald-400'
                  : isApproaching
                    ? 'text-amber-400'
                    : 'text-white'
              }`}
            >
              {distanceMeters !== null ? formatDistance(distanceMeters) : '—'}
            </div>
            <p
              className={`mt-2 text-sm font-medium ${
                isUnlocked
                  ? 'text-emerald-300'
                  : isApproaching
                    ? 'text-amber-300'
                    : 'text-slate-300'
              }`}
            >
              {statusHeadline}
            </p>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-1.5 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <LocateFixed className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {gpsMode === 'simulated'
                  ? 'GPS Test Simulator Active'
                  : gpsStatus === 'active'
                    ? 'Live Device GPS'
                    : gpsStatus === 'initializing'
                      ? 'Acquiring GPS signal...'
                      : 'GPS permission unavailable'}
              </span>
              {accuracyMeters !== null && gpsMode === 'live' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    ±{Math.round(accuracyMeters)}m accuracy
                  </span>
                </>
              )}
            </div>
            {driverCoords && (
              <div className="font-mono-tabular text-slate-500">
                Your GPS: {formatCoord(driverCoords.lat)},{' '}
                {formatCoord(driverCoords.lng)}
              </div>
            )}
          </div>

          {gpsMode === 'live' &&
            (gpsStatus === 'denied' ||
              gpsStatus === 'unavailable' ||
              gpsStatus === 'error') &&
            onQuickSimulateSwitch && (
              <button
                type="button"
                onClick={onQuickSimulateSwitch}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-amber-300 text-sm font-medium transition-colors"
              >
                Use GPS Simulator for Testing
              </button>
            )}
        </div>
      </div>
    </section>
  );
}
