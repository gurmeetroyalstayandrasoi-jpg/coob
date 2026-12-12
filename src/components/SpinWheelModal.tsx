import { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, RotateCw, Sparkles, X } from 'lucide-react';

export interface SpinWheelOutcome {
  segmentIndex: number;
  prizeName: string;
  isWin: boolean;
}

interface SpinWheelModalProps {
  isOpen: boolean;
  onSpinRequest: () => Promise<SpinWheelOutcome>;
  onResultRevealed: () => void;
  onClose: () => void;
  onViewRewards: () => void;
}

interface WheelSegmentStyle {
  label: string;
  lines: string[];
  fill: string;
  textColor: string;
}

const WHEEL_SEGMENTS: WheelSegmentStyle[] = [
  {
    label: 'Cup Set',
    lines: ['Cup Set'],
    fill: '#F59E0B',
    textColor: '#0A0D12',
  },
  {
    label: 'Tiffin Box',
    lines: ['Tiffin Box'],
    fill: '#10B981',
    textColor: '#052E16',
  },
  {
    label: 'Wall Clock',
    lines: ['Wall Clock'],
    fill: '#38BDF8',
    textColor: '#082F49',
  },
  {
    label: 'Hand Watch',
    lines: ['Hand Watch'],
    fill: '#A855F7',
    textColor: '#FFFFFF',
  },
  {
    label: 'Lemon Set',
    lines: ['Lemon Set'],
    fill: '#FACC15',
    textColor: '#1E1B06',
  },
  {
    label: 'Cash Reward ₹200',
    lines: ['Cash Reward', '₹200'],
    fill: '#EC4899',
    textColor: '#FFFFFF',
  },
  {
    label: 'Better Luck Next Time',
    lines: ['Better Luck', 'Next Time'],
    fill: '#334155',
    textColor: '#F8FAFC',
  },
];

const SEGMENT_COUNT = WHEEL_SEGMENTS.length;
const SEGMENT_ANGLE = 360 / SEGMENT_COUNT;
const SPIN_DURATION_MS = 4200;

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function createWedgePath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, radius, startDeg);
  const end = polarToCartesian(cx, cy, radius, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

export function SpinWheelModal({
  isOpen,
  onSpinRequest,
  onResultRevealed,
  onClose,
  onViewRewards,
}: SpinWheelModalProps) {
  const [rotationDeg, setRotationDeg] = useState(0);
  const [phase, setPhase] = useState<'ready' | 'spinning' | 'result'>('ready');
  const [outcome, setOutcome] = useState<SpinWheelOutcome | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPhase('ready');
      setOutcome(null);
      setErrorMsg(null);
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSpinNow() {
    if (phase !== 'ready') return;
    setErrorMsg(null);
    setPhase('spinning');

    try {
      const serverResult = await onSpinRequest();
      const idx = Math.max(
        0,
        Math.min(SEGMENT_COUNT - 1, serverResult.segmentIndex)
      );

      // Add a small safe offset within ±9° so arrow always points squarely inside the segment
      const jitter = (Math.random() - 0.5) * 18;
      const centerClockwise = (idx + 0.5) * SEGMENT_ANGLE + jitter;
      const targetMod = ((360 - centerClockwise) % 360 + 360) % 360;
      const currentMod = ((rotationDeg % 360) + 360) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      const nextRotation = rotationDeg + 6 * 360 + delta;

      setRotationDeg(nextRotation);

      timerRef.current = window.setTimeout(() => {
        setOutcome(serverResult);
        setPhase('result');
        onResultRevealed();
        timerRef.current = null;
      }, SPIN_DURATION_MS + 80);
    } catch (err) {
      setPhase('ready');
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to spin right now.'
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spin-wheel-title"
    >
      <div className="w-full max-w-md bg-[#121720] border border-amber-400/35 rounded-3xl p-5 sm:p-6 text-center space-y-5 shadow-2xl my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="text-left">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              10/10 Stamps Completed
            </div>
            <h2
              id="spin-wheel-title"
              className="font-display text-2xl font-bold text-white"
            >
              Spin the Wheel
            </h2>
          </div>

          {phase !== 'spinning' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close spin wheel"
              className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-white hover:bg-white/5 flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Fixed Top Pointer + 7-Segment Wheel */}
        <div className="relative mx-auto w-[288px] h-[288px] sm:w-[312px] sm:h-[312px] flex items-center justify-center">
          {/* Top Pointer Arrow */}
          <div
            aria-hidden="true"
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]"
          >
            <svg width="34" height="32" viewBox="0 0 34 32">
              <polygon
                points="17,30 3,4 31,4"
                fill="#FBBF24"
                stroke="#0A0D12"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* Outer Bezel */}
          <div className="w-full h-full rounded-full p-2 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 shadow-[0_0_40px_rgba(251,191,36,0.25)]">
            <div
              className="w-full h-full rounded-full overflow-hidden bg-[#0A0D12]"
              style={{
                transform: `rotate(${rotationDeg}deg)`,
                transition:
                  phase === 'spinning'
                    ? `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.12, 0.85, 0.16, 1)`
                    : 'none',
              }}
            >
              <svg
                viewBox="0 0 320 320"
                className="w-full h-full"
                aria-label="7-segment reward spin wheel"
              >
                {WHEEL_SEGMENTS.map((seg, idx) => {
                  const startDeg = idx * SEGMENT_ANGLE - 90;
                  const endDeg = (idx + 1) * SEGMENT_ANGLE - 90;
                  const midDeg = (idx + 0.5) * SEGMENT_ANGLE - 90;
                  const pathD = createWedgePath(160, 160, 158, startDeg, endDeg);
                  const isLeftHalf = midDeg > 90 && midDeg < 270;
                  const textAngle = isLeftHalf ? midDeg + 180 : midDeg;
                  const textX = isLeftHalf ? -98 : 98;

                  return (
                    <g key={seg.label}>
                      <path
                        d={pathD}
                        fill={seg.fill}
                        stroke="#0A0D12"
                        strokeWidth="2.5"
                      />
                      <g
                        transform={`translate(160, 160) rotate(${textAngle})`}
                      >
                        {seg.lines.length === 1 ? (
                          <text
                            x={textX}
                            y="0"
                            fill={seg.textColor}
                            fontSize="12.5"
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="middle"
                          >
                            {seg.lines[0]}
                          </text>
                        ) : (
                          <text
                            x={textX}
                            y="0"
                            fill={seg.textColor}
                            fontSize="11.5"
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="middle"
                          >
                            <tspan x={textX} dy="-6">
                              {seg.lines[0]}
                            </tspan>
                            <tspan x={textX} dy="14">
                              {seg.lines[1]}
                            </tspan>
                          </text>
                        )}
                      </g>
                    </g>
                  );
                })}

                {/* Center Hub */}
                <circle
                  cx="160"
                  cy="160"
                  r="26"
                  fill="#0A0D12"
                  stroke="#FBBF24"
                  strokeWidth="4"
                />
                <circle cx="160" cy="160" r="8" fill="#FBBF24" />
              </svg>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        {/* Action / Result Area */}
        {phase === 'result' && outcome ? (
          <div className="space-y-4">
            <div
              className={`rounded-2xl p-4 border space-y-1.5 ${
                outcome.isWin
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-[#0A0D12] border-white/15 text-slate-200'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-display text-lg font-bold">
                {outcome.isWin ? (
                  <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                ) : (
                  <Award className="w-5 h-5 text-slate-400 shrink-0" />
                )}
                <span className={outcome.isWin ? 'text-white' : 'text-slate-100'}>
                  {outcome.prizeName}
                </span>
              </div>
              <p className="text-sm leading-relaxed">
                {outcome.isWin
                  ? `Congratulations! You won ${outcome.prizeName}! Admin has been notified.`
                  : 'Better Luck Next Time! No prize this time—start your next 10 stamps!'}
              </p>
              <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 pt-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Stamp card reset to 0/10 for your next cycle</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onViewRewards}
                className="min-h-[50px] px-4 rounded-2xl bg-[#1A212E] hover:bg-[#232C3D] border border-white/10 text-white font-semibold text-sm"
              >
                My Rewards
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[50px] px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
              >
                Start Next 0/10
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleSpinNow}
              disabled={phase === 'spinning'}
              className={`w-full min-h-[56px] px-6 rounded-2xl font-display text-lg font-bold flex items-center justify-center gap-2.5 transition-all ${
                phase === 'spinning'
                  ? 'bg-amber-400/70 text-slate-950 cursor-wait'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-lg shadow-amber-400/20 active:scale-[0.98]'
              }`}
            >
              <RotateCw
                className={`w-5 h-5 ${phase === 'spinning' ? 'animate-spin' : ''}`}
              />
              <span>{phase === 'spinning' ? 'SPINNING...' : 'SPIN NOW'}</span>
            </button>
            <p className="text-xs text-slate-400">
              {phase === 'spinning'
                ? 'Good luck! Locking in your milestone reward...'
                : 'Tap SPIN NOW to reveal your 10-stamp prize and reset to 0/10.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
