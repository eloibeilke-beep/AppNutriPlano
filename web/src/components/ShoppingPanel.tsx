import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Printer,
  RotateCcw,
  ShoppingBasket,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api, buildQuery } from '../lib/api';
import { useLoader } from '../lib/hooks';
import {
  brl,
  formatDateShort,
  formatDecimal,
  formatGrams,
  formatPeriodRange,
  formatQuantity,
  num,
  PERIOD_OPTIONS,
  todayISO,
} from '../lib/format';
import type { PeriodKey, ShoppingItem, ShoppingResult } from '../types';
import { ErrorState, InlineLoader, ProgressBar } from './ui';

interface ShoppingPanelProps {
  mode: 'plan' | 'me' | 'client';
  planId?: number;
  clientId?: number;
  defaultPeriod?: PeriodKey;
  className?: string;
}

function formatPurchase(item: ShoppingItem): string {
  if (item.purchaseUnit === 'un') {
    return `${item.purchaseQty} ${item.purchaseQty === 1 ? 'unidade' : 'unidades'}`;
  }
  return formatQuantity(item.purchaseQty, item.purchaseUnit);
}

function formatCookedAmount(value: number, unit: ShoppingItem['unit']): string {
  if (unit === 'ml') return formatQuantity(value, 'ml', value >= 1000 ? 2 : 0);
  return formatGrams(value, value >= 1000 || value % 1 === 0 ? 0 : 1);
}

function ItemRow({
  item,
  checked,
  expanded,
  onToggle,
  onExpand,
}: {
  item: ShoppingItem;
  checked: boolean;
  expanded: boolean;
  onToggle: () => void;
  onExpand: () => void;
}) {
  const isUnit = item.purchaseUnit === 'un';
  return (
    <div className={`transition-colors ${checked ? 'bg-[#fafbf9]' : ''}`}>
      <div className="flex items-center gap-2 px-3 py-3 sm:gap-3 sm:px-5">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={`Marcar ${item.name} como comprado`}
          onClick={onToggle}
          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-lg border-2 transition-all ${
            checked
              ? 'border-brand-600 bg-brand-600 text-white shadow-[0_4px_10px_-4px_rgba(20,125,93,0.7)]'
              : 'border-slate-300 bg-white hover:border-brand-400'
          }`}
        >
          {checked && <Check className="h-3.5 w-3.5" strokeWidth={3.2} />}
        </button>

        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <p
            className={`truncate text-sm font-semibold transition ${
              checked ? 'text-muted line-through decoration-muted/40' : 'text-ink'
            }`}
          >
            {item.name}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {isUnit ? (
              <>
                ≈ {formatGrams(item.purchaseWeightG)} de peso bruto
                {item.unitWeightG ? ` · ${num(item.unitWeightG, 0)} g/un` : ''}
              </>
            ) : (
              <>Peso bruto: {formatGrams(item.grossG)}</>
            )}
          </p>
        </button>

        <div className="shrink-0 text-right">
          <p className={`text-sm font-bold tabular-nums ${checked ? 'text-muted' : 'text-brand-800'}`}>
            {formatPurchase(item)}
          </p>
          <p className="mt-0.5 text-[11px] font-medium tabular-nums text-muted">{brl(item.cost)}</p>
        </div>

        <button
          type="button"
          onClick={onExpand}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-black/[0.04] hover:text-ink"
          aria-label={expanded ? `Ocultar cálculo de ${item.name}` : `Ver cálculo de ${item.name}`}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="fade-enter border-t border-black/[0.035] bg-[#fbfcfa] px-4 py-4 sm:pl-12 sm:pr-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Como chegamos nessa quantidade</p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="rounded-lg border border-line bg-white px-2.5 py-1 font-semibold text-ink">
              Pronto: {formatCookedAmount(item.cookedG, item.unit)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted/60" />
            <span className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 font-semibold text-brand-800">
              ÷ FC {formatDecimal(item.cookingFactor, 2)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted/60" />
            <span className="rounded-lg border border-line bg-white px-2.5 py-1 font-semibold text-ink">
              Cru limpo: {formatGrams(item.rawCleanG, 1)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted/60" />
            <span className="rounded-lg border border-accent-200 bg-accent-50 px-2.5 py-1 font-semibold text-accent-700">
              × FCor {formatDecimal(item.correctionFactor, 2)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted/60" />
            <span className="rounded-lg border border-line bg-white px-2.5 py-1 font-semibold text-ink">
              Bruto: {formatGrams(item.grossG, 1)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted/60" />
            <span className="rounded-lg bg-brand-700 px-2.5 py-1 font-bold text-white">
              {isUnit
                ? `÷ ${num(item.unitWeightG || 100, 0)} g/un → ${item.purchaseQty} un`
                : `Arredondado para cima → ${formatPurchase(item)}`}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
            <span>
              <strong className="font-semibold text-ink">Fator de cocção:</strong> rendimento do alimento após o preparo.
            </span>
            <span>
              <strong className="font-semibold text-ink">Fator de correção:</strong> perdas de limpeza e pré-preparo.
            </span>
          </div>
          <p className="mt-2 text-[12px] text-muted">
            <strong className="font-semibold text-ink">Custo:</strong>{' '}
            {isUnit
              ? `${item.purchaseQty} un × ${brl(item.pricePerUnit ?? 0)}/un = ${brl(item.cost)}`
              : `${formatGrams(item.purchaseWeightG)} × ${brl(item.pricePerKg ?? 0)}/kg = ${brl(item.cost)}`}
          </p>
        </div>
      )}
    </div>
  );
}

export function ShoppingPanel({ mode, planId, clientId, defaultPeriod = 'weekly', className = '' }: ShoppingPanelProps) {
  const [period, setPeriod] = useState<PeriodKey>(defaultPeriod);
  const [start, setStart] = useState<string>(todayISO());
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    setStart(todayISO());
  }, [planId, clientId, mode]);

  const query = buildQuery({
    period,
    start,
    ...(mode === 'client' && planId ? { planId } : {}),
  });
  const endpoint =
    mode === 'me'
      ? `/api/me/shopping${query}`
      : mode === 'plan'
        ? `/api/plans/${planId}/shopping${query}`
        : `/api/clients/${clientId}/shopping${query}`;

  const { data, loading, error, reload } = useLoader(
    (signal) => api<ShoppingResult>(endpoint, { signal }),
    [endpoint],
  );

  const storageKey = data ? `nutriplano:compras:${data.plan.id}:${period}:${start}` : null;

  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      setChecked(raw ? (JSON.parse(raw) as Record<number, boolean>) : {});
    } catch {
      setChecked({});
    }
  }, [storageKey]);

  const toggleChecked = (foodId: number) => {
    setChecked((current) => {
      const next = { ...current, [foodId]: !current[foodId] };
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* armazenamento indisponível */
        }
      }
      return next;
    });
  };

  const clearChecked = () => {
    setChecked({});
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* armazenamento indisponível */
      }
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of data?.items ?? []) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [data]);

  if (!data) {
    if (loading) return <InlineLoader label="Calculando lista de compras…" />;
    return <ErrorState message={error || 'Não foi possível carregar a lista de compras.'} onRetry={reload} className={className} />;
  }

  const { items, summary } = data;
  const checkedCount = items.filter((item) => checked[item.foodId]).length;
  const checkedCost = items.reduce((sum, item) => sum + (checked[item.foodId] ? item.cost : 0), 0);
  const checkedPercent = items.length > 0 ? Math.round((checkedCount / items.length) * 100) : 0;
  const totalPurchaseWeight = summary.totalPurchaseWeightG;

  const summaryCards = [
    {
      icon: Wallet,
      label: 'Custo estimado',
      value: brl(summary.totalCost),
      hint: `≈ ${brl(summary.costPerDay)} por dia`,
      tone: 'bg-brand-700 text-white',
      accent: true,
    },
    {
      icon: ShoppingBasket,
      label: 'Itens na lista',
      value: String(summary.totalItems),
      hint: `${summary.totalUnits} unidades compradas por un`,
      tone: 'bg-orange-50 text-orange-600',
    },
    {
      icon: ListChecks,
      label: 'Peso de compra',
      value: formatGrams(totalPurchaseWeight),
      hint: `${summary.totalMeals} refeições no período`,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      icon: Sparkles,
      label: 'Média por dia',
      value: `${num(summary.avgKcalPerDay, 0)} kcal`,
      hint: `${num(summary.avgProteinPerDay, 1)} g de proteína`,
      tone: 'bg-violet-50 text-violet-600',
    },
  ];

  return (
    <div className={className}>
      {/* Cabeçalho de impressão */}
      <div className="mb-5 hidden print:block">
        <h1 className="font-display text-2xl font-semibold text-ink">Lista de compras — {data.plan.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {data.plan.clientName} · {formatPeriodRange(data.startDate, data.days)} · {items.length} itens ·{' '}
          {brl(summary.totalCost)}
        </p>
      </div>

      {/* Controles */}
      <div className="no-print card flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <span className="label">Período de compras</span>
          <div className="inline-flex w-full rounded-2xl border border-line bg-[#f7f8f4] p-1 sm:w-auto">
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setPeriod(option.key)}
                className={`flex flex-1 flex-col items-center rounded-xl px-4 py-2 text-center transition sm:min-w-[108px] ${
                  period === option.key
                    ? 'bg-brand-700 text-white shadow-[0_8px_18px_-10px_rgba(15,100,76,0.8)]'
                    : 'text-muted hover:bg-white hover:text-ink'
                }`}
              >
                <span className="text-[13px] font-bold leading-tight">{option.label}</span>
                <span className={`mt-0.5 text-[10.5px] font-medium ${period === option.key ? 'text-white/70' : 'text-muted/80'}`}>
                  {option.hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:gap-3">
          <div>
            <label htmlFor="shopping-start" className="label flex items-center gap-1.5">
              <CalendarRange className="h-3.5 w-3.5 text-muted" /> Início do período
            </label>
            <input
              id="shopping-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value || todayISO())}
              className="input h-[46px] w-full sm:w-[176px]"
            />
          </div>
          {start !== todayISO() && (
            <button type="button" className="btn btn-secondary h-[46px]" onClick={() => setStart(todayISO())}>
              Hoje
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Resumo */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative overflow-hidden rounded-3xl p-4 sm:p-5 ${
                card.accent
                  ? 'bg-gradient-to-br from-brand-800 to-brand-950 text-white shadow-soft'
                  : 'card'
              }`}
            >
              {card.accent && <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />}
              <div className="relative flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={`text-[11px] font-bold uppercase tracking-[0.12em] ${card.accent ? 'text-white/60' : 'text-muted'}`}>
                    {card.label}
                  </p>
                  <p
                    className={`mt-2 font-display text-[26px] font-semibold leading-none tracking-[-0.02em] sm:text-[30px] ${
                      card.accent ? 'text-white' : 'text-ink'
                    }`}
                  >
                    {card.value}
                  </p>
                  <p className={`mt-2 text-[11.5px] leading-snug ${card.accent ? 'text-white/65' : 'text-muted'}`}>
                    {card.hint}
                  </p>
                </div>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
                    card.accent ? 'bg-white/10 text-accent-300' : card.tone
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lista */}
      <div className="mt-5 card overflow-hidden">
        <div className="border-b border-line/80 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-bold tracking-[-0.01em] text-ink sm:text-lg">
                Lista de compras · {data.plan.name}
              </h2>
              <p className="mt-1 text-xs text-muted sm:text-[13px]">
                {formatPeriodRange(data.startDate, data.days)} · {data.days} dias · {summary.totalMeals} refeições
                {mode !== 'me' && <> · {data.plan.clientName}</>}
              </p>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={clearChecked}
                disabled={checkedCount === 0}
                className="btn btn-secondary btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Limpar marcações
              </button>
              <button type="button" onClick={() => window.print()} className="btn btn-primary btn-sm">
                <Printer className="h-3.5 w-3.5" /> Imprimir lista
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-black/[0.04] bg-[#f7f8f4] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
              <span className="font-semibold text-ink">
                {checkedCount} de {items.length} {items.length === 1 ? 'item conferido' : 'itens conferidos'}
                <span className="ml-2 font-normal text-muted">· {brl(checkedCost)} já no carrinho</span>
              </span>
              <span className="font-bold tabular-nums text-brand-800">{checkedPercent}%</span>
            </div>
            <ProgressBar
              value={checkedPercent}
              className="mt-2 h-1.5 bg-black/[0.06]"
              barClassName="bg-gradient-to-r from-brand-600 to-brand-400"
            />
          </div>
        </div>

        {items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum alimento no cardápio para este período.</p>
            <p className="mt-1 text-sm text-muted">Adicione refeições e alimentos ao cardápio para gerar a lista.</p>
          </div>
        ) : (
          <div className={loading ? 'opacity-60 transition' : 'transition'}>
            {grouped.map(([category, categoryItems]) => {
              const subtotal = categoryItems.reduce((sum, item) => sum + item.cost, 0);
              return (
                <div key={category} className="border-b border-line/70 last:border-b-0">
                  <div className="flex items-center justify-between gap-3 bg-[#fbfbf8] px-4 py-2.5 sm:px-6">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-accent-500" />
                      <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/75">{category}</h3>
                      <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-bold text-muted">
                        {categoryItems.length}
                      </span>
                    </div>
                    <span className="text-[11.5px] font-semibold tabular-nums text-muted">{brl(subtotal)}</span>
                  </div>
                  <div className="divide-y divide-line/60">
                    {categoryItems.map((item) => (
                      <ItemRow
                        key={item.foodId}
                        item={item}
                        checked={Boolean(checked[item.foodId])}
                        expanded={expandedId === item.foodId}
                        onToggle={() => toggleChecked(item.foodId)}
                        onExpand={() => setExpandedId(expandedId === item.foodId ? null : item.foodId)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicação do cálculo */}
      <div className="mt-5 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <div className="card p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <Calculator className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">Como a lista é calculada</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Cada quantidade é calculada a partir do peso pronto (no prato), considerando o rendimento e as perdas de
                cada alimento.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="rounded-xl border border-line bg-[#fafaf7] px-2.5 py-1.5 font-semibold text-ink">
              Peso pronto
            </span>
            <span className="text-muted">÷</span>
            <span className="rounded-xl border border-brand-200 bg-brand-50 px-2.5 py-1.5 font-semibold text-brand-800">
              Fator de cocção
            </span>
            <span className="text-muted">×</span>
            <span className="rounded-xl border border-accent-200 bg-accent-50 px-2.5 py-1.5 font-semibold text-accent-700">
              Fator de correção
            </span>
            <span className="text-muted">=</span>
            <span className="rounded-xl bg-brand-700 px-2.5 py-1.5 font-bold text-white">Peso bruto de compra</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Alimentos vendidos por unidade são arredondados para cima em unidades inteiras; os demais, para cima em
            unidade inteira de grama ou mililitro. O custo usa o preço por kg (ou por unidade) cadastrado em Alimentos.
          </p>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-ink">Dias da semana no período</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            O cardápio é semanal, então cada dia é multiplicado por quantas vezes aparece no intervalo escolhido.
          </p>
          <div className="mt-3.5 grid grid-cols-7 gap-1.5">
            {data.weekdayCounts.map((count, index) => (
              <div
                key={index}
                className={`rounded-xl px-1 py-2 text-center ${
                  count > 0 ? 'bg-brand-50 text-brand-900' : 'bg-[#f6f7f4] text-muted/60'
                }`}
              >
                <p className="text-[10.5px] font-bold uppercase tracking-wide">{['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][index]}</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">×{count}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            De {formatDateShort(data.startDate)} a {formatDateShort(data.endDate)} · média de{' '}
            {num(summary.avgKcalPerDay, 0)} kcal e {num(summary.avgProteinPerDay, 1)} g de proteína por dia.
          </p>
        </div>
      </div>
    </div>
  );
}
