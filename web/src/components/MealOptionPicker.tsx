import { Check } from 'lucide-react';
import { num } from '../lib/format';
import type { PlanOption } from '../types';
import { Spinner } from './ui';

export function MealOptionPicker({
  options,
  selectedId,
  onSelect,
  pending = false,
  disabled = false,
  weekIndex,
  title = 'Escolha sua opção',
  className = '',
}: {
  options: PlanOption[];
  selectedId?: number | null;
  onSelect: (optionId: number) => void;
  pending?: boolean;
  disabled?: boolean;
  weekIndex?: 0 | 1;
  title?: string;
  className?: string;
}) {
  if (options.length === 0) return null;
  const weekLabel = weekIndex == null ? '' : ` · Semana ${weekIndex === 1 ? 'B' : 'A'}`;

  return (
    <div className={`rounded-2xl border border-brand-200/70 bg-brand-50/40 p-3.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-brand-700">
          {title}
          {weekLabel}
        </p>
        <span className="text-[10.5px] font-semibold text-muted">
          {options.length === 1 ? 'Opção definida pela nutricionista' : 'Toque para escolher'}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={title}
        className={`mt-2.5 grid gap-2 ${options.length > 1 ? 'sm:grid-cols-2' : ''}`}
      >
        {options.map((option) => {
          const active = option.id === selectedId;
          const itemNames = option.items.map((item) => item.food.name).join(' · ');
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${option.title} · ${num(option.totals.kcal, 0)} kcal${active ? ' (selecionada)' : ''}`}
              disabled={disabled}
              onClick={() => {
                if (!active && !disabled) onSelect(option.id);
              }}
              className={`group flex h-full w-full items-start gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-brand-600 bg-white shadow-[0_8px_20px_-14px_rgba(15,100,76,0.8)] ring-2 ring-brand-500/15'
                  : 'border-line bg-white/70 hover:border-brand-300 hover:bg-white'
              } ${disabled ? 'opacity-70' : ''}`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                  active
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-line bg-white text-transparent group-hover:border-brand-300'
                }`}
              >
                {active && pending ? (
                  <Spinner className="h-3 w-3 text-white" />
                ) : (
                  <Check className="h-3 w-3" strokeWidth={3} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-[13.5px] font-bold leading-snug text-ink">{option.title}</span>
                  <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[10px] font-bold tabular-nums text-muted">
                    {option.time}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] font-semibold text-muted">
                  {num(option.totals.kcal, 0)} kcal · P {num(option.totals.protein, 1)} g · C{' '}
                  {num(option.totals.carbs, 1)} g · G {num(option.totals.fat, 1)} g
                </span>
                {itemNames && (
                  <span className="mt-1 line-clamp-2 block text-[11px] leading-relaxed text-muted/85">
                    {itemNames}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
