'use client';

import { useEffect, useState } from 'react';
import { riskStyle } from '@/lib/format';

// Risk ramp only — never the brand pink, so the bar can't read as decoration.
const BAR: Record<string, string> = {
  low: 'bg-safe-500',
  moderate: 'bg-caution-500',
  high: 'bg-alert-500',
  critical: 'bg-critical-500',
  insufficient_evidence: 'bg-slate-700',
  unknown: 'bg-slate-700',
};

/** A single number + a bar. No dials, no glow — the verdict text does the work. */
export default function RiskGauge({
  score,
  level,
  levelVi,
  sufficiency,
  statement,
}: {
  score: number;
  level: string;
  levelVi?: string;
  sufficiency?: string;
  statement?: string;
}) {
  const target = Math.max(0, Math.min(100, score ?? 0));
  const [shown, setShown] = useState(0);
  const s = riskStyle(level);

  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      setShown(target * (p === 1 ? 1 : 1 - Math.pow(2, -10 * p)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <div className="panel-pad">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div className="flex items-baseline gap-3">
          <span className="display text-5xl tabular-nums sm:text-6xl">{Math.round(shown)}</span>
          <span className="text-sm text-slate-500">/ 100</span>
        </div>
        <div className="text-right">
          <div className={`text-base font-medium ${s.text}`}>{levelVi || s.label}</div>
          {sufficiency && <div className="mt-0.5 text-2xs text-slate-500">{sufficiency}</div>}
        </div>
      </div>

      <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-[rgb(var(--line)/0.08)]">
        <div
          className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR[level] || BAR.unknown}`}
          style={{ width: `${shown}%` }}
        />
      </div>

      {statement && (
        <p className="mt-5 text-[15px] leading-relaxed text-slate-300">{statement}</p>
      )}

      <p className="mt-4 text-2xs leading-relaxed text-slate-500">
        Điểm rủi ro là chỉ số xếp hạng nội bộ, không phải xác suất lừa đảo.
      </p>
    </div>
  );
}
