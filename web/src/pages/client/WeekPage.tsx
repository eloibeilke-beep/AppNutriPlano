import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Flame,
  MessageCircle,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { useToast } from '../../context/ToastContext';
import {
  addDaysISO,
  formatDateMedium,
  formatDateShort,
  num,
  startOfWeekISO,
  todayISO,
  WEEKDAYS_FULL,
  weekdayFromISO,
} from '../../lib/format';
import type { Plan } from '../../types';
import { MealBubble } from '../../components/MealIcon';
import { WeekToggle } from '../../components/WeekToggle';
import { EmptyState, ErrorState, PageLoader } from '../../components/ui';

export function WeekPage() {
  const { toast } = useToast();
  const [week, setWeek] = useState<0 | 1 | null>(null);
  const [swapping, setSwapping] = useState(false);

  const { data, loading, error, reload, setData } = useLoader(
    (signal) => api<{ plan: Plan | null }>(`/api/me/plan${week != null ? `?week=${week}` : ''}`, { signal }),
    [week],
  );

  if (loading && !data) return <PageLoader label="Carregando seu cardápio…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const plan = data?.plan ?? null;

  if (!plan) {
    return (
      <div className="page-enter space-y-5">
        <div>
          <p className="section-label">Cardápio</p>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">
            Seu cardápio da semana
          </h1>
        </div>
        <EmptyState
          icon={CalendarDays}
          tone="amber"
          title="Seu cardápio ainda não foi publicado"
          description="Quando sua nutricionista ativar o plano alimentar, ele aparece aqui com todos os dias da semana e as refeições organizadas por período. Fale com ela pela conversa para saber mais."
          action={
            <Link to="/app/conversa" className="btn btn-primary">
              <MessageCircle className="h-4 w-4" /> Conversar com a nutricionista
            </Link>
          }
        />
      </div>
    );
  }

  const today = todayISO();
  const todayWeekday = weekdayFromISO(today);
  const weekStart = startOfWeekISO(today);
  const configuredDays = plan.week.filter((day) => day.meals.length > 0).length;
  const currentWeek = plan.currentWeek ?? plan.weekIndex;

  const swapWeeks = async () => {
    if (swapping) return;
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
      {/* Cabeçalho do plano */}
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 px-5 pb-6 pt-6 text-white shadow-soft sm:px-8 sm:pb-7 sm:pt-7">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-60 w-60 rounded-full bg-accent-500/25 blur-[80px]" />

        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/80">
              <UtensilsCrossed className="h-3 w-3 text-accent-300" /> Seu cardápio da semana
            </span>
            {plan.hasOptions && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-500/90 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white">
                Semana {plan.weekIndex === 1 ? 'B' : 'A'}
                {plan.weekIndex === currentWeek ? ' · atual' : ''}
              </span>
            )}
          </div>
          <h1 className="mt-3 font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[38px]">
            {plan.name}
          </h1>
          <p className="mt-2 text-[13px] text-white/65">
            {plan.mealsPerDay} refeições por dia · {configuredDays} de 7 dias com refeições
            {plan.startDate ? ` · início em ${formatDateShort(plan.startDate)}` : ''}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'kcal / dia', value: num(plan.avgTotals.kcal, 0) },
              { label: 'Proteínas', value: `${num(plan.avgTotals.protein, 0)} g` },
              { label: 'Carboidratos', value: `${num(plan.avgTotals.carbs, 0)} g` },
              { label: 'Gorduras', value: `${num(plan.avgTotals.fat, 0)} g` },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.08] px-3.5 py-3 backdrop-blur">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">{item.label}</p>
                <p className="mt-1 text-[19px] font-bold leading-none tracking-tight tabular-nums text-white">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              to={`/app/cardapio/${todayWeekday}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent-500 px-4 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_-12px_rgba(242,140,75,0.9)] transition hover:bg-accent-600"
            >
              <Flame className="h-3.5 w-3.5" /> Abrir o dia de hoje
            </Link>
            <Link
              to="/app/compras"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/15"
            >
              <ShoppingBasket className="h-3.5 w-3.5" /> Lista de compras
            </Link>
          </div>
        </div>
      </section>

      {plan.hasOptions && (
        <section className="card p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <ArrowLeftRight className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink">Semana A e Semana B</h2>
                <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted">
                  O cardápio alterna automaticamente entre A e B a cada 7 dias. Escolha as opções em uma tela só para os
                  7 dias da semana ou toque em um dia para ver as refeições por período. Use o botão para inverter as
                  escolhas entre as semanas.
                </p>
              </div>
            </div>
            <WeekToggle
              weekIndex={plan.weekIndex}
              currentWeek={currentWeek}
              onChangeWeek={(next) => setWeek(next)}
              onSwap={() => void swapWeeks()}
              swapping={swapping}
            />
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[13px] font-bold text-ink">Planeje os 7 dias de uma vez</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Veja todas as opções da nutricionista e escolha o que combina com cada dia da semana.
              </p>
            </div>
            <Link to="/app/cardapio/semanal" className="btn btn-primary btn-sm shrink-0">
              <CalendarRange className="h-3.5 w-3.5" /> Planejar a semana
            </Link>
          </div>
        </section>
      )}

      {plan.notes && (
        <section className="card flex items-start gap-3 border-accent-200/70 bg-accent-50/60 p-4 sm:p-5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-accent-700">Orientações gerais</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink/80">{plan.notes}</p>
          </div>
        </section>
      )}

      {/* Dias da semana */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-ink">Dias da semana</h2>
            <p className="mt-0.5 text-xs text-muted">Toque em um dia para ver as refeições organizadas por período</p>
          </div>
          <span className="text-[11.5px] font-semibold text-muted">
            Semana de {formatDateShort(weekStart)} a {formatDateShort(addDaysISO(weekStart, 6))}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {plan.week.map((day) => {
            const isToday = day.weekday === todayWeekday;
            const hasMeals = day.meals.length > 0;
            const dateISO = addDaysISO(weekStart, day.weekday);
            return (
              <Link
                key={day.weekday}
                to={`/app/cardapio/${day.weekday}`}
                className={`group relative flex flex-col overflow-hidden rounded-3xl border p-4 transition-all duration-200 sm:p-5 ${
                  isToday
                    ? 'border-brand-600 bg-white shadow-soft ring-4 ring-brand-500/10'
                    : hasMeals
                      ? 'border-black/[0.05] bg-white shadow-card hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lift'
                      : 'border-dashed border-line bg-white/55 hover:border-brand-300 hover:bg-white/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{WEEKDAYS_FULL[day.weekday]}</h3>
                      {isToday && (
                        <span className="rounded-full bg-accent-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          Hoje
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{formatDateMedium(dateISO)}</p>
                  </div>
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                      isToday
                        ? 'bg-brand-700 text-white'
                        : 'bg-[#f4f6f1] text-muted group-hover:bg-brand-700 group-hover:text-white'
                    }`}
                  >
                    <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                  </span>
                </div>

                {hasMeals ? (
                  <>
                    <div className="mt-4 flex items-end justify-between gap-2 rounded-2xl bg-[#f8f9f5] px-3.5 py-3">
                      <div>
                        <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Total do dia</p>
                        <p className="mt-1 font-display text-[24px] font-semibold leading-none tracking-[-0.02em] text-ink">
                          {num(day.totals.kcal, 0)}
                          <span className="ml-1 font-sans text-[11px] font-semibold text-muted">kcal</span>
                        </p>
                      </div>
                      <div className="text-right text-[11px] leading-relaxed text-muted">
                        <p>
                          <strong className="font-bold text-ink">{day.meals.length}</strong>{' '}
                          {day.meals.length === 1 ? 'refeição' : 'refeições'}
                        </p>
                        <p>
                          P {num(day.totals.protein, 0)} g · C {num(day.totals.carbs, 0)} g
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {day.meals.map((meal) => (
                        <span
                          key={meal.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f6f2] py-1 pl-1 pr-2.5 text-[11px] font-semibold text-ink/80"
                        >
                          <MealBubble slot={meal.slot} size="sm" />
                          {meal.title}
                        </span>
                      ))}
                    </div>

                    <p className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-brand-800 group-hover:text-brand-950">
                      Ver refeições por período <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                    </p>
                  </>
                ) : (
                  <div className="mt-4 flex flex-1 flex-col items-start justify-center rounded-2xl border border-dashed border-line px-4 py-5">
                    <p className="text-[13px] font-semibold text-muted">Sem refeições neste dia</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted/80">
                      Sua nutricionista não definiu um cardápio específico para este dia.
                    </p>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
