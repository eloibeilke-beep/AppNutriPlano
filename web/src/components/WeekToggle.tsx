import { ArrowLeftRight } from 'lucide-react';
import { Spinner } from './ui';

export function WeekToggle({
  weekIndex,
  currentWeek,
  onChangeWeek,
  onSwap,
  swapping = false,
  className = '',
}: {
  weekIndex: 0 | 1;
  currentWeek?: 0 | 1;
  onChangeWeek: (week: 0 | 1) => void;
  onSwap?: () => void;
  swapping?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div
        className="inline-flex rounded-full border border-line bg-[#f4f6f1] p-1"
        role="tablist"
        aria-label="Semana do cardápio"
      >
        {([0, 1] as const).map((week) => {
          const active = weekIndex === week;
          const isCurrent = currentWeek === week;
          return (
            <button
              key={week}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeWeek(week)}
              disabled={swapping}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${
                active ? 'bg-brand-700 text-white shadow-sm' : 'text-muted hover:text-brand-900'
              }`}
            >
              Semana {week === 0 ? 'A' : 'B'}
              {isCurrent && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] uppercase tracking-wide ${
                    active ? 'bg-white/20 text-white' : 'bg-brand-100 text-brand-800'
                  }`}
                >
                  atual
                </span>
              )}
            </button>
          );
        })}
      </div>

      {onSwap && (
        <button
          type="button"
          onClick={onSwap}
          disabled={swapping}
          className="btn btn-secondary btn-sm"
          title="Trocar as escolhas de cada dia entre a Semana A e a Semana B"
        >
          {swapping ? <Spinner className="h-3.5 w-3.5" /> : <ArrowLeftRight className="h-3.5 w-3.5" />}
          Inverter A ↔ B
        </button>
      )}
    </div>
  );
}
