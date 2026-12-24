import { WEEKDAYS_SHORT } from '../lib/format';

interface AdherenceDatum {
  date: string;
  weekday: number;
  completed: number;
  expected: number;
  rate: number;
}

export function AdherenceBars({ data }: { data: AdherenceDatum[] }) {
  const max = Math.max(100, ...data.map((entry) => entry.rate));
  return (
    <div className="flex h-[190px] items-end gap-2.5 sm:gap-4">
      {data.map((entry, index) => {
        const height = Math.max(6, (entry.rate / max) * 100);
        const isToday = index === data.length - 1;
        const tone =
          entry.rate >= 85
            ? 'from-brand-500 to-brand-400'
            : entry.rate >= 65
              ? 'from-accent-500 to-accent-300'
              : 'from-rose-400 to-rose-300';
        return (
          <div key={entry.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <span className={`text-[11px] font-bold tabular-nums ${isToday ? 'text-brand-800' : 'text-muted'}`}>
              {entry.rate}%
            </span>
            <div
              className="relative flex w-full max-w-[44px] flex-1 items-end overflow-hidden rounded-xl bg-black/[0.035]"
              title={`${WEEKDAYS_SHORT[entry.weekday]}: ${entry.completed} de ${entry.expected} refeições concluídas`}
            >
              <div
                className={`w-full rounded-xl bg-gradient-to-t ${tone} transition-all duration-700 ease-out group-hover:brightness-105`}
                style={{ height: `${height}%` }}
              />
            </div>
            <span
              className={`text-[11px] font-semibold ${isToday ? 'rounded-full bg-brand-700 px-2 py-0.5 text-white' : 'text-muted'}`}
            >
              {isToday ? 'Hoje' : WEEKDAYS_SHORT[entry.weekday]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({
  segments,
  size = 168,
  thickness = 22,
  centerLabel,
  centerValue,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label="Distribuição">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef1ec" strokeWidth={thickness} />
        {total > 0 &&
          segments.map((segment) => {
            const fraction = segment.value / total;
            const dash = Math.max(0, fraction * circumference - 3);
            const offset = -accumulated * circumference;
            accumulated += fraction;
            return (
              <circle
                key={segment.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={thickness}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={offset}
                strokeLinecap="round"
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
        <span className="font-display text-[30px] font-semibold tracking-tight text-ink">{centerValue}</span>
        <span className="mt-0.5 text-[11px] font-semibold text-muted">{centerLabel}</span>
      </div>
    </div>
  );
}

export function MiniBar({ value, className = 'bg-brand-500' }: { value: number; className?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06]">
      <div
        className={`h-full rounded-full transition-all duration-700 ${className}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}
