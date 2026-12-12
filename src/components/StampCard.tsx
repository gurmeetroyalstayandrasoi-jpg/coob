import { Award, Check } from 'lucide-react';
import { STAMPS_PER_CYCLE } from '../utils/geo';

interface StampCardProps {
  currentStamps: number;
  cycleNumber: number;
  totalStamps: number;
  totalRewardsEarned: number;
  isFlashingTen: boolean;
}

export function StampCard({
  currentStamps,
  cycleNumber,
  totalStamps,
  totalRewardsEarned,
  isFlashingTen,
}: StampCardProps) {
  const isTenComplete = isFlashingTen || currentStamps >= STAMPS_PER_CYCLE;
  const displayedStamps = isTenComplete ? STAMPS_PER_CYCLE : currentStamps;
  const remaining = Math.max(0, STAMPS_PER_CYCLE - displayedStamps);

  return (
    <section
      aria-label="10-stamp digital loyalty card"
      className="bg-[#121720] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Loyalty Stamp Card</span>
            <span aria-hidden="true">·</span>
            <span>Cycle #{cycleNumber}</span>
          </div>
          <h2 className="font-display text-xl font-bold text-white">
            10-Stamp Reward Loop
          </h2>
        </div>

        <div className="text-right shrink-0">
          <div
            className={`font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight ${
              isTenComplete ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {displayedStamps}/{STAMPS_PER_CYCLE}
          </div>
        </div>
      </div>

      {/* 10-Slot Digital Stamp Grid */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={STAMPS_PER_CYCLE}
        aria-valuenow={displayedStamps}
        aria-label={`${displayedStamps} of ${STAMPS_PER_CYCLE} stamps collected`}
        className="grid grid-cols-5 gap-2.5 sm:gap-3"
      >
        {Array.from({ length: STAMPS_PER_CYCLE }, (_, idx) => {
          const slotNumber = idx + 1;
          const isStamped = slotNumber <= displayedStamps;
          const isNextSlot = slotNumber === displayedStamps + 1;

          return (
            <div
              key={slotNumber}
              className={`aspect-square rounded-2xl flex flex-col items-center justify-center gap-1 border transition-colors ${
                isStamped
                  ? isTenComplete
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-amber-400/15 border-amber-400 text-amber-300'
                  : isNextSlot
                    ? 'bg-[#1A212E] border-amber-400/45 text-slate-200'
                    : 'bg-[#0A0D12] border-white/10 text-slate-500'
              }`}
            >
              {isStamped ? (
                <div
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center ${
                    isTenComplete
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-amber-400 text-slate-950'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                </div>
              ) : (
                <span className="font-mono-tabular text-base sm:text-lg font-bold">
                  {slotNumber}
                </span>
              )}
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider opacity-80">
                {isStamped ? 'Stamped' : `Slot ${slotNumber}`}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs text-slate-400">
        <span>
          {isTenComplete
            ? '10/10 complete — Spin the Wheel to claim!'
            : remaining === 1
              ? '1 more verified QR scan to unlock Spin the Wheel'
              : `${remaining} verified QR scans remaining for Spin the Wheel`}
        </span>
        <span className="font-mono-tabular text-slate-300">
          {totalStamps} lifetime stamps · {totalRewardsEarned} rewards
        </span>
      </div>
    </section>
  );
}
