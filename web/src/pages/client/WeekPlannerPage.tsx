import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronRight,
  Flame,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { useToast } from '../../context/ToastContext';
import {
  addDaysISO,
  formatDateMedium,
  formatDateShort,
  num,
  SLOT_META,
  startOfWeekISO,
  todayISO,
  WEEKDAYS_FULL,
  weekdayFromISO,
} from '../../lib/format';
import type { Plan, SlotKey } from '../../types';
import { MealBubble } from '../../components/MealIcon';
import { WeekToggle } from '../../components/WeekToggle';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../../components/ui';

/**
 * Tela semanal do paciente: escolhe, em um único lugar, a opção de cada
 * refeição para os 7 dias da semana (Semana A ou B). Cada alteração é salva
 * automaticamente na API, exatamente como na escolha dia a dia.
 */
export function WeekPlannerPage() {
  const { toast } = useToast();
  const [week, setWeek] = useState<0 | 1 | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);

  const { data, loading, error, reload, setData } = useLoader(
    (signal) => api<{ plan: Plan | null }>(`/api/me/plan${week != null ? `?week=${week}` : ''}`, { signal }),
    [week],
  );

  if (loading && !data) return <PageLoader label="Carregando opções do cardápio…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const plan = data?.plan ?? null;

  if (!plan) {
    return (
      <div className="page-enter space-y-5">
        <div>
          <p className="section-label">Cardápio</p>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">
            Monte sua semana
          </h1>
        </div>
        <EmptyState
          icon={CalendarDays}
          tone="amber"
          title="Seu cardápio ainda não foi publicado"
          description="Quando sua nutricionista ativar o plano alimentar, as opções de cada refeição aparecem aqui para você montar os 7 dias."
          action={
            <Link to="/app/cardapio" className="btn btn-primary">
              Voltar para o cardápio
            </Link>
          }
        />
      </div>
    );
  }

  const optionSlots = plan.slots.filter((slot) => (plan.optionsBySlot?.[slot]?.length ?? 0) > 0);

  if (!plan.hasOptions || optionSlots.length === 0) {
    return (
      <div className="page-enter space-y-5">
        <Link to="/app/cardapio" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Voltar para a semana
        </Link>
        <EmptyState
          icon={CalendarDays}
          tone="amber"
          title="Nenhuma opção para escolher neste cardápio"
          description="Sua nutricionista ainda não definiu opções por refeição. Enquanto isso, consulte o cardápio da semana normalmente."
          action={
            <Link to="/app/cardapio" className="btn btn-primary">
              Ver cardápio da semana
            </Link>
          }
        />
      </div>
    );
  }

  const today = todayISO();
  const todayWeekday = weekdayFromISO(today);
  const weekStart = startOfWeekISO(today);
  const currentWeek = plan.currentWeek ?? plan.weekIndex;
  const busy = savingKey !== null || swapping || (loading && Boolean(data));

  const choiceFor = (weekday: number, slot: SlotKey) =>
    plan.choices.find(
      (choice) => choice.weekday === weekday && choice.slot === slot && choice.week === plan.weekIndex,
    )?.optionId;

  let totalChoiceCells = 0;
  let customizedCells = 0;
  for (const day of plan.week) {
    for (const slot of optionSlots) {
      if (!day.meals.some((meal) => meal.slot === slot && meal.hasOptions)) continue;
      totalChoiceCells += 1;
      if (choiceFor(day.weekday, slot) != null) customizedCells += 1;
    }
  }

  const chooseOption = async (weekday: number, slot: SlotKey, optionId: number) => {
    if (busy) return;
    const key = `${weekday}:${slot}`;
    setSavingKey(key);
    try {
      const result = await api<{ plan: Plan }>('/api/me/choices', {
        method: 'POST',
        body: { weekday, slot, week: plan.weekIndex, optionId, viewWeek: plan.weekIndex },
      });
      setData((current) => (current ? { ...current, plan: result.plan } : current));
      toast(`Escolha de ${SLOT_META[slot].label.toLowerCase()} salva para ${WEEKDAYS_FULL[weekday].toLowerCase()}.`);
    } catch (err) {
      toast((err as Error).message || 'Não foi possível salvar a escolha.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const swapWeeks = async () => {
    if (busy) return;
    setSwapping(true);
    try {
      const result = await api<{ plan: Plan }>('/api/me/choices/swap', {
        method: 'POST',
        body: { viewWeek: plan.weekIndex },
      });
      setData((current) => (current ? { ...current, plan: result.plan } : current));
      toast('Escolhas invertidas entre a Semana A e a Semana B.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível inverter as semanas.', 'error');
    } finally {
      setSwapping(false);
    }
  };

  return (
    <div className="page-enter space-y-5">
      <Link to="/app/cardapio" className="btn btn-ghost btn-sm -ml-2">
        <ArrowLeft className="h-4 w-4" /> Voltar para a semana
      </Link>

      {/* Cabeçalho */}
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 px-5 pb-6 pt-6 text-white shadow-soft sm:px-8 sm:pb-7 sm:pt-7">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-60 w-60 rounded-full bg-accent-500/25 blur-[80px]" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/80">
              <CalendarRange className="h-3 w-3 text-accent-300" /> Planejador da semana
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-500/90 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white">
              Semana {plan.weekIndex === 1 ? 'B' : 'A'}
              {plan.weekIndex === currentWeek ? ' · atual' : ''}
            </span>
          </div>
          <h1 className="mt-3 font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[38px]">
            Monte sua semana
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/70">
            {plan.name} · Escolha entre as opções definidas pela sua nutricionista para cada refeição e cada dia da
            semana. Tudo é salvo automaticamente e vale para a Semana {plan.weekIndex === 1 ? 'B' : 'A'}.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11.5px] font-semibold text-white/85">
              <Check className="h-3.5 w-3.5 text-accent-300" />
              {customizedCells === totalChoiceCells
                ? 'Todas as refeições com escolha personalizada'
                : `${customizedCells} de ${totalChoiceCells} refeições com escolha personalizada`}
            </span>
            <Link
              to={`/app/cardapio/${todayWeekday}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent-500 px-3.5 py-2 text-xs font-bold text-white shadow-[0_10px_24px_-12px_rgba(242,140,75,0.9)] transition hover:bg-accent-600"
            >
              <Flame className="h-3.5 w-3.5" /> Abrir o dia de hoje
            </Link>
          </div>
        </div>
      </section>

      {/* Semana A / B */}
      <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <ArrowLeftRight className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Semana A e Semana B</h2>
            <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted">
              As escolhas desta tela valem para a Semana {plan.weekIndex === 1 ? 'B' : 'A'}. Troque para a outra semana
              para montar uma grade diferente, ou inverta as escolhas entre elas.
            </p>
          </div>
        </div>
        <WeekToggle
          weekIndex={plan.weekIndex}
          currentWeek={currentWeek}
          onChangeWeek={(next) => {
            if (!busy) setWeek(next);
          }}
          onSwap={() => void swapWeeks()}
          swapping={swapping}
        />
      </section>

      {/* Dias da semana */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-ink">Os 7 dias da semana</h2>
            <p className="mt-0.5 text-xs text-muted">
              Escolha uma opção por refeição em cada dia — ou mantenha a sugestão inicial da nutricionista.
            </p>
          </div>
          <span className="text-[11.5px] font-semibold text-muted">
            Semana de {formatDateShort(weekStart)} a {formatDateShort(addDaysISO(weekStart, 6))}
          </span>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plan.week.map((day) => {
            const isToday = day.weekday === todayWeekday;
            const dateISO = addDaysISO(weekStart, day.weekday);
            const dayMealsBySlot = new Map(day.meals.map((meal) => [meal.slot, meal]));
            const daySlots = optionSlots.filter((slot) => {
              const meal = dayMealsBySlot.get(slot);
              return Boolean(meal?.hasOptions && (plan.optionsBySlot?.[slot]?.length ?? 0) > 0);
            });

            return (
              <article
                key={day.weekday}
                className={`flex flex-col rounded-3xl border bg-white p-4 shadow-card sm:p-5 ${
                  isToday ? 'border-brand-500 ring-4 ring-brand-500/10' : 'border-black/[0.05]'
                }`}
              >
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-bold tracking-[-0.02em] text-ink">
                        {WEEKDAYS_FULL[day.weekday]}
                      </h3>
                      {isToday && (
                        <span className="rounded-full bg-accent-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Hoje
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{formatDateMedium(dateISO)}</p>
                  </div>
                  <Link
                    to={`/app/cardapio/${day.weekday}`}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[11px] font-bold text-brand-800 transition hover:bg-brand-50"
                  >
                    Ver dia <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </header>

                {day.meals.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-line px-4 py-5">
                    <p className="text-[12.5px] font-semibold text-muted">Sem refeições neste dia</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted/80">
                      Sua nutricionista não definiu refeições para este dia da semana.
                    </p>
                  </div>
                ) : daySlots.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-line px-4 py-5">
                    <p className="text-[12.5px] font-semibold text-muted">Refeições fixas neste dia</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted/80">
                      Este dia não tem opções para escolher — siga as refeições montadas pela nutricionista.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {daySlots.map((slot) => {
                      const meal = dayMealsBySlot.get(slot);
                      const options = plan.optionsBySlot?.[slot] ?? [];
                      const explicit = choiceFor(day.weekday, slot);
                      const selectedId = explicit ?? meal?.optionId ?? options[0]?.id;
                      const selectedOption = options.find((option) => option.id === selectedId) ?? options[0];
                      const key = `${day.weekday}:${slot}`;
                      const savingThis = savingKey === key;
                      const inputId = `weekly-choice-${day.weekday}-${slot}`;

                      return (
                        <div key={slot}>
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={inputId}
                              className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted"
                            >
                              <MealBubble slot={slot} size="sm" />
                              <span className="truncate">{SLOT_META[slot].label}</span>
                            </label>
                            {explicit != null ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-800">
                                <Check className="h-3 w-3" /> Sua escolha
                              </span>
                            ) : (
                              <span className="shrink-0 text-[10px] font-semibold text-muted">Sugestão inicial</span>
                            )}
                          </div>

                          <div className="relative mt-1.5">
                            <select
                              id={inputId}
                              className="select py-2.5 pl-3.5 pr-9 text-[13px] font-semibold"
                              value={selectedId}
                              disabled={busy || !meal}
                              onChange={(event) => {
                                const optionId = Number(event.target.value);
                                if (optionId && optionId !== selectedId) {
                                  void chooseOption(day.weekday, slot, optionId);
                                }
                              }}
                            >
                              {options.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.title} · {num(option.totals.kcal, 0)} kcal
                                </option>
                              ))}
                            </select>
                            {savingThis && (
                              <span className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-brand-700">
                                <Spinner className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>

                          {selectedOption && (
                            <>
                              <p className="mt-1.5 text-[11px] font-semibold text-muted">
                                {selectedOption.time ? `${selectedOption.time} · ` : ''}
                                {num(selectedOption.totals.kcal, 0)} kcal · P {num(selectedOption.totals.protein, 1)} g
                                · C {num(selectedOption.totals.carbs, 1)} g · G {num(selectedOption.totals.fat, 1)} g
                              </p>
                              {selectedOption.items.length > 0 && (
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted/85">
                                  {selectedOption.items.map((item) => item.food.name).join(' · ')}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
