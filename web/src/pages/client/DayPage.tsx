import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Flame,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { useToast } from '../../context/ToastContext';
import {
  addDaysISO,
  formatDateMedium,
  formatGrams,
  formatQuantity,
  num,
  PERIOD_DESCRIPTIONS,
  PERIOD_ORDER,
  SLOT_META,
  startOfWeekISO,
  todayISO,
  WEEKDAYS_FULL,
  weekdayFromISO,
  type PeriodName,
} from '../../lib/format';
import type { Plan, PlanMeal, PlanOption, SlotKey } from '../../types';
import { MealBubble, PERIOD_STYLES } from '../../components/MealIcon';
import { MealOptionPicker } from '../../components/MealOptionPicker';
import { WeekToggle } from '../../components/WeekToggle';
import { EmptyState, ErrorState, PageLoader } from '../../components/ui';

function MealDetailCard({
  meal,
  options,
  weekIndex,
  choosing,
  onChooseOption,
}: {
  meal: PlanMeal;
  options: PlanOption[];
  weekIndex: 0 | 1;
  choosing: boolean;
  onChooseOption: (optionId: number) => void;
}) {
  return (
    <article className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line/70 px-4 py-4 sm:px-5">
        <MealBubble slot={meal.slot} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[17px] font-bold tracking-[-0.02em] text-ink">{meal.title}</h3>
            <span className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-muted">
              {meal.time}
            </span>
            {meal.hasOptions && (
              <span className="chip bg-brand-50 px-2 py-0.5 text-[10px] text-brand-800">
                Opção escolhida
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            {meal.items.length} {meal.items.length === 1 ? 'alimento' : 'alimentos'} · {num(meal.totals.kcal, 0)} kcal ·
            P {num(meal.totals.protein, 1)} g · C {num(meal.totals.carbs, 1)} g · G {num(meal.totals.fat, 1)} g
          </p>
        </div>
      </div>

      {meal.hasOptions && options.length > 0 && (
        <div className="border-b border-line/70 px-4 py-3.5 sm:px-5">
          <MealOptionPicker
            options={options}
            selectedId={meal.optionId}
            onSelect={onChooseOption}
            pending={choosing}
            disabled={choosing}
            weekIndex={weekIndex}
          />
        </div>
      )}

      <div className="px-4 py-4 sm:px-5">
        {meal.items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-[#fafaf7] px-4 py-5 text-center text-[13px] text-muted">
            Os alimentos desta refeição ainda não foram detalhados.
          </p>
        ) : (
          <ul className="divide-y divide-line/60">
            {meal.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f6f2] text-[10.5px] font-bold uppercase text-muted">
                  {item.food.category.slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold leading-snug text-ink">{item.food.name}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {num((item.amountG * item.food.kcal) / 100, 0)} kcal · P{' '}
                    {num((item.amountG * item.food.protein) / 100, 1)} g · C{' '}
                    {num((item.amountG * item.food.carbs) / 100, 1)} g · G{' '}
                    {num((item.amountG * item.food.fat) / 100, 1)} g
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-brand-50 px-3 py-1 text-[12.5px] font-bold tabular-nums text-brand-800">
                  {item.food.unit === 'ml'
                    ? formatQuantity(item.amountG, 'ml')
                    : formatGrams(item.amountG, item.amountG % 1 === 0 ? 0 : 1)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {meal.guidance && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-accent-200/70 bg-accent-50/70 px-3.5 py-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
            <p className="text-[12.5px] leading-relaxed text-ink/85">
              <span className="font-bold text-ink">Orientação: </span>
              {meal.guidance}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line/70 bg-[#fbfbf8] px-4 py-3 text-[11.5px] text-muted sm:px-5">
        <span>
          Fibras: <strong className="font-semibold text-ink">{num(meal.totals.fiber, 1)} g</strong>
        </span>
        <span>
          Total da refeição: <strong className="font-semibold text-ink">{num(meal.totals.kcal, 0)} kcal</strong>
        </span>
      </div>
    </article>
  );
}

export function DayPage() {
  const { toast } = useToast();
  const { weekday: weekdayParam } = useParams<{ weekday: string }>();
  const weekday = Number(weekdayParam);
  const valid = Number.isInteger(weekday) && weekday >= 0 && weekday <= 6;
  const [viewWeek, setViewWeek] = useState<0 | 1 | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);

  const { data, loading, error, reload, setData } = useLoader(
    (signal) =>
      api<{ plan: Plan | null }>(`/api/me/plan${viewWeek != null ? `?week=${viewWeek}` : ''}`, { signal }),
    [viewWeek],
  );

  if (loading && !data) return <PageLoader label="Carregando refeições…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  if (!valid) {
    return (
      <div className="page-enter space-y-4">
        <Link to="/app/cardapio" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Voltar para a semana
        </Link>
        <ErrorState message="Dia da semana inválido. Escolha um dia entre segunda e domingo." />
      </div>
    );
  }

  const plan = data?.plan ?? null;
  if (!plan) {
    return (
      <div className="page-enter space-y-4">
        <Link to="/app/cardapio" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Link>
        <EmptyState
          icon={CalendarDays}
          tone="amber"
          title="Seu cardápio ainda não foi publicado"
          description="Assim que sua nutricionista ativar o plano, as refeições de cada dia aparecem aqui."
        />
      </div>
    );
  }

  const chooseOption = async (slot: SlotKey, optionId: number) => {
    if (choosing) return;
    setChoosing(`${weekday}:${slot}`);
    try {
      const result = await api<{ plan: Plan }>('/api/me/choices', {
        method: 'POST',
        body: { weekday, slot, week: plan.weekIndex, optionId, viewWeek: plan.weekIndex },
      });
      setData((current) => (current ? { ...current, plan: result.plan } : current));
      toast('Opção salva para este dia.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível salvar a opção.', 'error');
    } finally {
      setChoosing(null);
    }
  };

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

  const today = todayISO();
  const todayWeekday = weekdayFromISO(today);
  const weekStart = startOfWeekISO(today);
  const dateISO = addDaysISO(weekStart, weekday);
  const isToday = weekday === todayWeekday;
  const day = plan.week[weekday];
  const prevWeekday = (weekday + 6) % 7;
  const nextWeekday = (weekday + 1) % 7;
  const currentWeek = plan.currentWeek ?? plan.weekIndex;

  const grouped = PERIOD_ORDER.map((period) => ({
    period,
    meals: day.meals
      .filter((meal) => SLOT_META[meal.slot]?.period === period)
      .sort((a, b) => (SLOT_META[a.slot]?.sort ?? 0) - (SLOT_META[b.slot]?.sort ?? 0)),
  })).filter((group) => group.meals.length > 0);

  return (
    <div className="page-enter space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link to="/app/cardapio" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Semana
        </Link>
        <span className="pr-1 text-[11.5px] font-semibold text-muted">{plan.name}</span>
      </div>

      {/* Cabeçalho do dia */}
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 px-5 pb-6 pt-6 text-white shadow-soft sm:px-8 sm:pb-7 sm:pt-7">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-16 -top-24 h-60 w-60 rounded-full bg-accent-500/25 blur-[80px]" />

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/80">
                <CalendarDays className="h-3 w-3 text-accent-300" /> Dia da semana
              </span>
              {isToday && (
                <span className="rounded-full bg-accent-500 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white">
                  Hoje
                </span>
              )}
              {plan.hasOptions && (
                <span className="rounded-full bg-white/10 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/85">
                  Semana {plan.weekIndex === 1 ? 'B' : 'A'}
                  {plan.weekIndex === currentWeek ? ' · atual' : ''}
                </span>
              )}
            </div>
            <h1 className="mt-3 font-display text-[32px] font-semibold leading-[1.02] tracking-[-0.03em] sm:text-[40px]">
              {WEEKDAYS_FULL[weekday]}
            </h1>
            <p className="mt-1.5 text-[13px] text-white/65">
              {formatDateMedium(dateISO)} · {day.meals.length} de {plan.mealsPerDay} refeições planejadas
            </p>
          </div>

          <div className="flex shrink-0 gap-1.5">
            <Link
              to={`/app/cardapio/${prevWeekday}`}
              aria-label={`Ver ${WEEKDAYS_FULL[prevWeekday]}`}
              title={WEEKDAYS_FULL[prevWeekday]}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>
            <Link
              to={`/app/cardapio/${nextWeekday}`}
              aria-label={`Ver ${WEEKDAYS_FULL[nextWeekday]}`}
              title={WEEKDAYS_FULL[nextWeekday]}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
            >
              <ChevronRight className="h-5 w-5" />
            </Link>
          </div>
        </div>

        {day.meals.length > 0 && (
          <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: 'Calorias', value: num(day.totals.kcal, 0), unit: 'kcal', accent: true },
              { label: 'Proteínas', value: num(day.totals.protein, 1), unit: 'g' },
              { label: 'Carboidratos', value: num(day.totals.carbs, 1), unit: 'g' },
              { label: 'Gorduras', value: num(day.totals.fat, 1), unit: 'g' },
              { label: 'Fibras', value: num(day.totals.fiber, 1), unit: 'g' },
            ].map((item) => (
              <div
                key={item.label}
                className={`rounded-2xl px-3.5 py-3 backdrop-blur ${
                  item.accent ? 'border border-accent-400/40 bg-accent-500/20' : 'border border-white/10 bg-white/[0.08]'
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">{item.label}</p>
                <p className="mt-1 text-[20px] font-bold leading-none tracking-tight tabular-nums text-white">
                  {item.value}
                  <span className="ml-1 text-[10.5px] font-semibold text-white/60">{item.unit}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {plan.hasOptions && (
        <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <ArrowLeftRight className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-ink">Opções e semanas</h2>
              <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted">
                Escolha a opção de cada refeição para {WEEKDAYS_FULL[weekday].toLowerCase()} nesta semana. O cardápio
                alterna automaticamente entre Semana A e B a cada 7 dias, e você pode inverter as escolhas quando quiser.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <WeekToggle
              weekIndex={plan.weekIndex}
              currentWeek={currentWeek}
              onChangeWeek={(next) => setViewWeek(next)}
              onSwap={() => void swapWeeks()}
              swapping={swapping}
            />
            <Link to="/app/cardapio/semanal" className="btn btn-soft btn-sm">
              <CalendarRange className="h-3.5 w-3.5" /> Planejar semana
            </Link>
          </div>
        </section>
      )}

      {/* Refeições por período */}
      {day.meals.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          tone="amber"
          title="Sem refeições neste dia"
          description="Sua nutricionista não definiu um cardápio específico para este dia da semana. Escolha outro dia ou fale com ela pela conversa."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to={`/app/cardapio/${todayWeekday}`} className="btn btn-primary btn-sm">
                <Flame className="h-3.5 w-3.5" /> Ir para hoje
              </Link>
              <Link to="/app/cardapio" className="btn btn-secondary btn-sm">
                <CalendarDays className="h-3.5 w-3.5" /> Ver a semana
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-6">
          {grouped.map((group, groupIndex) => {
            const style = PERIOD_STYLES[group.period as PeriodName];
            const Icon = style.icon;
            return (
              <section key={group.period} className={`rise-in delay-${Math.min(groupIndex + 1, 5)}`}>
                <div className="flex items-center gap-3 px-1">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${style.bubble}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h2 className={`text-[17px] font-extrabold tracking-[-0.02em] ${style.labelClass}`}>
                        {group.period}
                      </h2>
                      <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[10.5px] font-bold text-muted">
                        {group.meals.length} {group.meals.length === 1 ? 'refeição' : 'refeições'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{PERIOD_DESCRIPTIONS[group.period as PeriodName]}</p>
                  </div>
                  <span className={`hidden h-px flex-1 bg-gradient-to-r to-transparent sm:block ${style.line}`} />
                </div>

                <div className="mt-3 space-y-3">
                  {group.meals.map((meal) => {
                    const slotOptions = plan.optionsBySlot?.[meal.slot] ?? [];
                    const key = `${weekday}:${meal.slot}`;
                    return (
                      <MealDetailCard
                        key={meal.id}
                        meal={meal}
                        options={slotOptions}
                        weekIndex={plan.weekIndex}
                        choosing={choosing === key}
                        onChooseOption={(optionId) => void chooseOption(meal.slot, optionId)}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Navegação entre dias */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <Link
          to={`/app/cardapio/${prevWeekday}`}
          className="card group flex items-center gap-3 p-3.5 transition hover:border-brand-300 hover:shadow-lift"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f4f6f1] text-muted transition group-hover:bg-brand-700 group-hover:text-white">
            <ChevronLeft className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Dia anterior</span>
            <span className="mt-0.5 block truncate text-[13.5px] font-bold text-ink">{WEEKDAYS_FULL[prevWeekday]}</span>
          </span>
        </Link>
        <Link
          to={`/app/cardapio/${nextWeekday}`}
          className="card group flex items-center justify-end gap-3 p-3.5 text-right transition hover:border-brand-300 hover:shadow-lift"
        >
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Próximo dia</span>
            <span className="mt-0.5 block truncate text-[13.5px] font-bold text-ink">{WEEKDAYS_FULL[nextWeekday]}</span>
          </span>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f4f6f1] text-muted transition group-hover:bg-brand-700 group-hover:text-white">
            <ChevronRight className="h-4 w-4" />
          </span>
        </Link>
      </div>
    </div>
  );
}
