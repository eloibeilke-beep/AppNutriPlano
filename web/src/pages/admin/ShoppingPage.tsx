import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  CalendarDays,
  NotebookText,
  ShoppingBasket,
  Sparkles,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { formatDateShort, formatRelative, num } from '../../lib/format';
import type { PlanSummary } from '../../types';
import { Avatar } from '../../components/Avatar';
import { ShoppingPanel } from '../../components/ShoppingPanel';
import { EmptyState, ErrorState, PageHeader, PageLoader, PlanStatusPill } from '../../components/ui';

export function ShoppingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, loading, error, reload } = useLoader(
    async (signal) => {
      const [plansRes, clientsRes] = await Promise.all([
        api<{ plans: PlanSummary[] }>('/api/plans', { signal }),
        api<{ clients: Array<{ id: number; avatarColor: string }> }>('/api/clients', { signal }),
      ]);
      const colors = new Map(clientsRes.clients.map((client) => [client.id, client.avatarColor]));
      return { plans: plansRes.plans, colors };
    },
    [],
  );

  const plans = data?.plans ?? [];
  const paramId = Number(searchParams.get('planId'));
  const selected =
    plans.find((plan) => plan.id === paramId) ||
    plans.find((plan) => plan.status === 'active') ||
    plans[0] ||
    null;

  const selectPlan = (planId: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('planId', String(planId));
    setSearchParams(next, { replace: true });
  };

  if (loading && !data) return <PageLoader label="Carregando planos…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="page-enter space-y-5">
      <div className="no-print">
        <PageHeader
          eyebrow="Compras"
          title="Lista de compras por cardápio"
          subtitle="Escolha um cardápio e gere a lista semanal, quinzenal ou mensal com as quantidades de compra já corrigidas por fator de cocção e fator de correção."
        />
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={ShoppingBasket}
          tone="amber"
          title="Nenhum cardápio para calcular compras"
          description="Crie um cardápio com refeições e alimentos para que o sistema calcule automaticamente o que comprar em cada período."
          action={
            <Link to="/admin/cardapios?new=1" className="btn btn-primary">
              <NotebookText className="h-4 w-4" /> Criar cardápio
            </Link>
          }
        />
      ) : (
        <>
          {/* Seletor de cardápio */}
          <section className="no-print card p-4 sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div className="w-full xl:max-w-md">
                <label htmlFor="shopping-plan" className="label">
                  Cardápio
                </label>
                <select
                  id="shopping-plan"
                  className="select"
                  value={selected?.id ?? ''}
                  onChange={(event) => selectPlan(Number(event.target.value))}
                >
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.clientName} · {plan.name}
                    </option>
                  ))}
                </select>
              </div>

              {selected && (
                <div className="flex flex-1 flex-wrap items-center gap-x-5 gap-y-2.5 text-[12.5px] text-muted xl:justify-end">
                  <span className="inline-flex items-center gap-2">
                    <Avatar
                      name={selected.clientName}
                      color={data?.colors.get(selected.clientId) || 'emerald'}
                      size="xs"
                    />
                    <span className="font-semibold text-ink">{selected.clientName}</span>
                  </span>
                  <PlanStatusPill status={selected.status} />
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5" /> Início em {formatDateShort(selected.startDate)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <UtensilsCrossed className="h-3.5 w-3.5" /> {selected.mealsPerDay} refeições/dia
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" /> {num(selected.avgTotals.kcal, 0)} kcal/dia
                  </span>
                </div>
              )}
            </div>

            {/* Atalho para editar o cardápio selecionado */}
            {selected && (
              <div className="mt-4 flex flex-col gap-2 border-t border-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
                  <Calculator className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <span>
                    {selected.activeDays} de 7 dias configurados · {selected.totalConfiguredMeals} refeições no total ·
                    atualizado {formatRelative(selected.updatedAt)}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/admin/cardapios/${selected.id}`} className="btn btn-secondary btn-sm">
                    <NotebookText className="h-3.5 w-3.5" /> Editar cardápio
                  </Link>
                  <Link
                    to={`/admin/clientes/${selected.clientId}?tab=compras`}
                    className="btn btn-soft btn-sm"
                  >
                    <UserRound className="h-3.5 w-3.5" /> Ver paciente <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}

            {/* Lista rápida de planos */}
            {plans.length > 1 && (
              <div className="no-scrollbar -mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
                {plans.map((plan) => {
                  const active = plan.id === selected?.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => selectPlan(plan.id)}
                      className={`shrink-0 rounded-2xl border px-3.5 py-2 text-left transition ${
                        active
                          ? 'border-brand-600 bg-brand-700 text-white shadow-sm'
                          : 'border-line bg-white text-ink hover:border-brand-200 hover:bg-brand-50/50'
                      }`}
                    >
                      <span className="block max-w-[190px] truncate text-[12.5px] font-bold">{plan.name}</span>
                      <span className={`mt-0.5 block text-[11px] ${active ? 'text-white/70' : 'text-muted'}`}>
                        {plan.clientName}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {selected && (
            <ShoppingPanel key={selected.id} mode="plan" planId={selected.id} />
          )}
        </>
      )}
    </div>
  );
}
