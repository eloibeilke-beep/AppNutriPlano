import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  MessageCircle,
  Quote,
  ShoppingBasket,
  Sparkles,
  Target,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  formatDateLong,
  formatGrams,
  formatQuantity,
  formatRelative,
  greetingFor,
  greetingName,
  num,
  pct,
} from '../../lib/format';
import type { PlanMeal, PlanOption, SlotKey, TodayData } from '../../types';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../../components/Avatar';
import { MealBubble } from '../../components/MealIcon';
import { MealOptionPicker } from '../../components/MealOptionPicker';
import { ErrorState, PageLoader, ProgressBar, ProgressRing, Spinner } from '../../components/ui';

function MealTodayCard({
  meal,
  expanded,
  pending,
  options,
  weekIndex,
  choosing,
  onChooseOption,
  onToggleExpand,
  onToggleComplete,
}: {
  meal: PlanMeal;
  expanded: boolean;
  pending: boolean;
  options: PlanOption[];
  weekIndex: 0 | 1;
  choosing: boolean;
  onChooseOption: (optionId: number) => void;
  onToggleExpand: () => void;
  onToggleComplete: () => void;
}) {
  const done = Boolean(meal.completed);
  return (
    <article
      className={`card overflow-hidden transition-all duration-200 ${
        done ? 'border-brand-200/80 bg-brand-50/30' : ''
      }`}
    >
      <div className="flex items-center gap-2 p-3.5 sm:gap-3 sm:p-4">
        {/* Botão de concluir */}
        <button
          type="button"
          onClick={onToggleComplete}
          disabled={pending}
          aria-pressed={done}
          aria-label={done ? `Desmarcar ${meal.title} como concluída` : `Marcar ${meal.title} como concluída`}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
            done
              ? 'border-brand-600 bg-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(20,125,93,0.8)]'
              : 'border-line bg-white text-transparent hover:border-brand-400 hover:text-brand-200'
          }`}
        >
          {pending ? <Spinner className="h-4 w-4 text-brand-600" /> : <Check className="h-5 w-5" strokeWidth={3} />}
        </button>

        {/* Resumo da refeição */}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <MealBubble slot={meal.slot} size="md" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`text-[15px] font-bold tracking-[-0.01em] ${done ? 'text-ink/70' : 'text-ink'}`}>
                {meal.title}
              </span>
              <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-muted">
                {meal.time}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted">
              {meal.items.length} {meal.items.length === 1 ? 'alimento' : 'alimentos'} · {num(meal.totals.kcal, 0)} kcal
            </span>
          </span>
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition ${
              expanded ? 'bg-brand-50 text-brand-800' : ''
            }`}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>
      </div>

      {meal.hasOptions && options.length > 0 && (
        <div className="border-t border-line/70 px-3.5 py-3.5 sm:px-4">
          <MealOptionPicker
            options={options}
            selectedId={meal.optionId}
            onSelect={onChooseOption}
            pending={choosing}
            disabled={choosing}
            weekIndex={weekIndex}
            title="Escolha a opção de hoje"
          />
        </div>
      )}

      {expanded && (
        <div className="fade-enter border-t border-line/70 px-3.5 pb-4 pt-3.5 sm:px-4">
          {meal.items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-[#fafaf7] px-4 py-4 text-center text-[13px] text-muted">
              Os alimentos desta refeição ainda não foram detalhados. Fale com sua nutricionista se tiver dúvidas.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {meal.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-black/[0.035]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-ink">{item.food.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {num((item.amountG * item.food.kcal) / 100, 0)} kcal · P {num((item.amountG * item.food.protein) / 100, 1)} g
                      · C {num((item.amountG * item.food.carbs) / 100, 1)} g · G {num((item.amountG * item.food.fat) / 100, 1)} g
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-[12px] font-bold tabular-nums text-brand-800">
                    {item.food.unit === 'ml' ? formatQuantity(item.amountG, 'ml') : formatGrams(item.amountG, item.amountG % 1 === 0 ? 0 : 1)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {meal.guidance && (
            <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-accent-200/70 bg-accent-50/70 px-3.5 py-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
              <p className="text-[12.5px] leading-relaxed text-ink/85">
                <span className="font-bold text-ink">Orientação: </span>
                {meal.guidance}
              </p>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
            <p className="text-[11.5px] text-muted">
              P {num(meal.totals.protein, 1)} g · C {num(meal.totals.carbs, 1)} g · G {num(meal.totals.fat, 1)} g ·
              Fibras {num(meal.totals.fiber, 1)} g
            </p>
            <button
              type="button"
              onClick={onToggleComplete}
              disabled={pending}
              className={`btn btn-sm ${done ? 'btn-primary' : 'btn-soft'}`}
            >
              {pending ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
              {done ? 'Refeição concluída' : 'Marcar como concluída'}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export function HomePage() {
  const { toast } = useToast();
  const { data, loading, error, reload, setData } = useLoader(
    (signal) => api<TodayData>('/api/me/today', { signal }),
    [],
  );
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [pendingIds, setPendingIds] = useState<Set<number>>(() => new Set());
  const [choosingSlot, setChoosingSlot] = useState<SlotKey | null>(null);
  const [didAutoExpand, setDidAutoExpand] = useState(false);

  // Abre automaticamente a primeira refeição ainda não concluída.
  const firstOpenId = useMemo(() => {
    if (!data) return null;
    return data.meals.find((meal) => !meal.completed)?.id ?? data.meals[0]?.id ?? null;
  }, [data]);

  useEffect(() => {
    if (didAutoExpand || !data) return;
    if (firstOpenId != null) setExpanded(new Set([firstOpenId]));
    setDidAutoExpand(true);
  }, [didAutoExpand, data, firstOpenId]);

  const toggleExpand = (mealId: number) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(mealId)) next.delete(mealId);
      else next.add(mealId);
      return next;
    });
  };

  const toggleComplete = async (meal: PlanMeal) => {
    if (!data || pendingIds.has(meal.id)) return;
    const nextCompleted = !meal.completed;
    const date = data.date;

    setPendingIds((current) => new Set(current).add(meal.id));
    setData((current) => {
      if (!current) return current;
      const meals = current.meals.map((entry) =>
        entry.id === meal.id ? { ...entry, completed: nextCompleted } : entry,
      );
      return {
        ...current,
        meals,
        completedCount: meals.filter((entry) => entry.completed).length,
      };
    });

    try {
      await api('/api/me/completions', {
        method: 'POST',
        body: { mealId: meal.id, date, completed: nextCompleted },
      });
      if (nextCompleted) toast(`"${meal.title}" marcada como concluída. Bom apetite!`);
    } catch (err) {
      setData((current) => {
        if (!current) return current;
        const meals = current.meals.map((entry) =>
          entry.id === meal.id ? { ...entry, completed: meal.completed } : entry,
        );
        return {
          ...current,
          meals,
          completedCount: meals.filter((entry) => entry.completed).length,
        };
      });
      toast((err as Error).message || 'Não foi possível registrar a refeição. Tente novamente.', 'error');
    } finally {
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete(meal.id);
        return next;
      });
    }
  };

  const chooseOption = async (slot: SlotKey, optionId: number) => {
    if (!data?.plan || choosingSlot) return;
    setChoosingSlot(slot);
    try {
      const week = data.plan.currentWeek ?? data.plan.weekIndex;
      await api('/api/me/choices', {
        method: 'POST',
        body: {
          weekday: data.weekday,
          slot,
          week,
          optionId,
          viewWeek: week,
        },
      });
      const next = await api<TodayData>(`/api/me/today?date=${encodeURIComponent(data.date)}`);
      setData(next);
      toast('Opção salva para o dia de hoje.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível salvar a opção.', 'error');
    } finally {
      setChoosingSlot(null);
    }
  };

  if (loading && !data) return <PageLoader label="Carregando seu dia…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const firstName = greetingName(data.client.name);
  const { plan, meals, totals, targets, completedCount, totalMeals } = data;
  const progress = pct(completedCount, totalMeals);
  const kcalPct = pct(totals.kcal, targets.kcal);
  const macroItems = [
    { label: 'Proteínas', value: totals.protein, target: targets.protein, color: 'bg-brand-500' },
    { label: 'Carboidratos', value: totals.carbs, target: targets.carbs, color: 'bg-accent-500' },
    { label: 'Gorduras', value: totals.fat, target: targets.fat, color: 'bg-sky-500' },
    { label: 'Fibras', value: totals.fiber, target: targets.fiber, color: 'bg-violet-500' },
  ];

  return (
    <div className="page-enter space-y-5">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 px-5 pb-6 pt-6 text-white shadow-soft sm:px-8 sm:pb-8 sm:pt-8">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-accent-500/25 blur-[80px]" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 h-64 w-64 rounded-full bg-brand-400/25 blur-[80px]" />

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent-300">{greetingFor()}</p>
            <h1 className="mt-1 font-display text-[30px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-[36px]">
              {firstName}
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-[12.5px] font-medium text-white/65">
              <CalendarDays className="h-3.5 w-3.5" /> <span className="first-letter:uppercase">{formatDateLong(data.date)}</span>
            </p>
          </div>
          <Avatar
            name={data.client.name}
            color={data.client.avatarColor}
            size="lg"
            className="shrink-0 ring-4 ring-white/15 sm:h-16 sm:w-16"
          />
        </div>

        {plan ? (
          <div className="relative mt-6 flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.08] p-4 backdrop-blur sm:gap-6 sm:p-5">
            <ProgressRing value={progress} size={104} stroke={9} trackColor="rgba(255,255,255,0.16)" color="#F28C4B">
              <span className="font-display text-[26px] font-semibold leading-none text-white">{progress}%</span>
              <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">do dia</span>
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-accent-300">
                Plano de hoje
                {plan.hasOptions
                  ? ` · Semana ${(plan.currentWeek ?? plan.weekIndex) === 1 ? 'B' : 'A'}`
                  : ''}
              </p>
              <p className="mt-1 truncate font-display text-[21px] font-semibold leading-tight tracking-[-0.02em] sm:text-[24px]">
                {plan.name}
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/65">
                {totalMeals === 0
                  ? 'Nenhuma refeição cadastrada para hoje.'
                  : completedCount === totalMeals
                    ? 'Todas as refeições de hoje foram concluídas. Parabéns!'
                    : `${completedCount} de ${totalMeals} ${totalMeals === 1 ? 'refeição concluída' : 'refeições concluídas'} até agora.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  to="/app/cardapio"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-brand-900 transition hover:bg-brand-50"
                >
                  <CalendarDays className="h-3.5 w-3.5" /> Semana
                </Link>
                {plan.hasOptions && (
                  <Link
                    to="/app/cardapio/semanal"
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-accent-600"
                  >
                    <CalendarRange className="h-3.5 w-3.5" /> Planejar semana
                  </Link>
                )}
                <Link
                  to="/app/compras"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/15"
                >
                  <ShoppingBasket className="h-3.5 w-3.5" /> Compras
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative mt-6 rounded-3xl border border-white/10 bg-white/[0.08] p-4 backdrop-blur sm:p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-white">
              <Sparkles className="h-4 w-4 text-accent-300" /> Seu cardápio está sendo preparado
            </p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/65">
              Assim que sua nutricionista publicar o plano, ele aparece aqui com as refeições de cada dia e a lista de
              compras. Enquanto isso, fique à vontade para conversar.
            </p>
          </div>
        )}
      </section>

      {/* Mensagem não lida */}
      {data.unreadMessages > 0 && (
        <Link
          to="/app/conversa"
          className="card flex items-center gap-3.5 border-accent-200 bg-accent-50/70 p-4 transition hover:border-accent-300 hover:bg-accent-50"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-500 text-white shadow-sm">
            <MessageCircle className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold text-ink">
              {data.unreadMessages === 1
                ? 'Você tem 1 nova mensagem da nutricionista'
                : `Você tem ${data.unreadMessages} novas mensagens da nutricionista`}
            </p>
            <p className="mt-0.5 text-xs text-muted">Toque para abrir a conversa e responder.</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-accent-700" />
        </Link>
      )}

      {/* Sem plano */}
      {!plan ? (
        <section className="card p-6 text-center sm:p-9">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
            <UtensilsCrossed className="h-7 w-7" />
          </span>
          <h2 className="mt-4 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            Tudo pronto para começar
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            {data.lastGuidance
              ? 'Sua nutricionista já deixou uma orientação para você. Leia abaixo e responda pela conversa se tiver dúvidas.'
              : 'Seu cardápio personalizado ainda não foi publicado. Fale com sua nutricionista para combinar os próximos passos do acompanhamento.'}
          </p>

          {data.lastGuidance && (
            <div className="mx-auto mt-5 max-w-lg rounded-3xl border border-brand-100 bg-brand-50/60 px-5 py-4 text-left">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-brand-700">
                <Quote className="h-3.5 w-3.5" /> Orientação de {data.lastGuidance.senderName}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink/85">{data.lastGuidance.body}</p>
              <p className="mt-2 text-[11px] text-muted">{formatRelative(data.lastGuidance.createdAt)}</p>
            </div>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link to="/app/conversa" className="btn btn-primary">
              <MessageCircle className="h-4 w-4" /> Conversar com a nutricionista
            </Link>
            <Link to="/app/perfil" className="btn btn-secondary">
              <Target className="h-4 w-4" /> Meu perfil
            </Link>
          </div>
        </section>
      ) : totalMeals === 0 ? (
        <section className="card p-6 text-center sm:p-8">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <UtensilsCrossed className="h-6 w-6" />
          </span>
          <h2 className="mt-3 text-lg font-bold text-ink">Hoje não há refeições planejadas</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">
            O plano <strong className="font-semibold text-ink">{plan.name}</strong> não tem refeições cadastradas para{' '}
            {formatDateLong(data.date).toLowerCase()}. Veja o cardápio de outro dia da semana ou fale com sua
            nutricionista.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/app/cardapio" className="btn btn-primary">
              <CalendarDays className="h-4 w-4" /> Ver cardápio da semana
            </Link>
            <Link to="/app/conversa" className="btn btn-secondary">
              <MessageCircle className="h-4 w-4" /> Falar com a nutricionista
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Macros do dia */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold tracking-[-0.01em] text-ink">
                  <Flame className="h-4 w-4 text-accent-500" /> Resumo nutricional de hoje
                </h2>
                <p className="mt-0.5 text-xs text-muted">Somando todas as refeições planejadas para o dia</p>
              </div>
              <span className="w-fit rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-800">
                Meta do plano: {num(targets.kcal, 0)} kcal/dia
              </span>
            </div>

            <div className="mt-5 rounded-3xl bg-gradient-to-br from-brand-800 to-brand-950 px-5 py-4 text-white">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/55">Calorias do dia</p>
                  <p className="mt-1 font-display text-[30px] font-semibold leading-none tracking-[-0.02em]">
                    {num(totals.kcal, 0)}
                    <span className="ml-1.5 text-sm font-medium text-white/60">/ {num(targets.kcal, 0)} kcal</span>
                  </p>
                </div>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-accent-300">{kcalPct}%</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-accent-400 to-accent-300 transition-all duration-700"
                  style={{ width: `${kcalPct}%` }}
                />
              </div>
              <p className="mt-2 text-[11.5px] text-white/55">
                {totals.kcal >= targets.kcal
                  ? 'Você atingiu a meta calórica do plano com as refeições de hoje.'
                  : `Faltam ${num(Math.max(0, targets.kcal - totals.kcal), 0)} kcal para completar a meta do plano.`}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {macroItems.map((macro) => {
                const macroPct = pct(macro.value, macro.target);
                return (
                  <div key={macro.label} className="surface-soft px-4 py-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[11.5px] font-semibold text-muted">{macro.label}</p>
                      <p className="text-[11px] font-bold tabular-nums text-muted">{macroPct}%</p>
                    </div>
                    <p className="mt-1 text-[19px] font-bold leading-none tracking-tight text-ink">
                      {num(macro.value, 1)}
                      <span className="ml-1 text-[11px] font-semibold text-muted">/ {num(macro.target, 0)} g</span>
                    </p>
                    <ProgressBar value={macroPct} className="mt-2.5 h-1.5" barClassName={macro.color} />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Última orientação */}
          {data.lastGuidance && (
            <section className="card flex items-start gap-3.5 border-brand-100 p-4 sm:p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Quote className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand-700">
                    Última orientação de {data.lastGuidance.senderName}
                  </p>
                  <span className="text-[11px] text-muted">{formatRelative(data.lastGuidance.createdAt)}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-relaxed text-ink/80">{data.lastGuidance.body}</p>
                <Link
                  to="/app/conversa"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-800 hover:text-brand-950"
                >
                  Abrir conversa <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          )}

          {/* Refeições de hoje */}
          <section>
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <h2 className="text-lg font-bold tracking-[-0.02em] text-ink">Refeições de hoje</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Toque em uma refeição para ver os alimentos e a orientação. Marque o círculo ao lado quando concluir.
                </p>
              </div>
              <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-800 shadow-sm ring-1 ring-line">
                {completedCount}/{totalMeals} concluídas
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {meals.map((meal) => (
                <MealTodayCard
                  key={meal.id}
                  meal={meal}
                  expanded={expanded.has(meal.id)}
                  pending={pendingIds.has(meal.id)}
                  options={plan.optionsBySlot?.[meal.slot] ?? []}
                  weekIndex={plan.currentWeek ?? plan.weekIndex}
                  choosing={choosingSlot === meal.slot}
                  onChooseOption={(optionId) => void chooseOption(meal.slot, optionId)}
                  onToggleExpand={() => toggleExpand(meal.id)}
                  onToggleComplete={() => void toggleComplete(meal)}
                />
              ))}
            </div>

            {completedCount === totalMeals && (
              <div className="mt-4 flex items-center gap-3 rounded-3xl border border-brand-200 bg-brand-50/70 px-5 py-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                  <Check className="h-5 w-5" strokeWidth={3} />
                </span>
                <p className="text-[13px] leading-relaxed text-brand-900">
                  <strong className="font-bold">Dia completo!</strong> Você concluiu todas as refeições de hoje. Sua
                  nutricionista acompanha essa evolução pelo painel.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
