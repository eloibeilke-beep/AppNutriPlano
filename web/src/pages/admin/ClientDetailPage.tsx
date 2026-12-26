import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  LineChart as LineChartIcon,
  MessageSquareText,
  NotebookText,
  Pencil,
  Plus,
  ShoppingBasket,
  Sparkles,
  Target,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  formatDateMedium,
  formatDateNumeric,
  formatSigned,
  formatWeight,
  num,
  WEEKDAYS_FULL,
} from '../../lib/format';
import type { ClientDetailResponse } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../../components/Avatar';
import { ChatPanel } from '../../components/ChatPanel';
import { ClientFormModal } from '../../components/ClientFormModal';
import { ShoppingPanel } from '../../components/ShoppingPanel';
import { TransferClientModal } from '../../components/TransferClientModal';
import { WeightTracker } from '../../components/WeightTracker';
import {
  ClientStatusPill,
  EmptyState,
  ErrorState,
  PageLoader,
  PlanStatusPill,
  ProgressBar,
} from '../../components/ui';

type TabKey = 'cardapio' | 'compras' | 'evolucao' | 'conversa';

const TABS: Array<{ key: TabKey; label: string; icon: typeof NotebookText }> = [
  { key: 'cardapio', label: 'Cardápio atual', icon: NotebookText },
  { key: 'compras', label: 'Compras', icon: ShoppingBasket },
  { key: 'evolucao', label: 'Evolução', icon: LineChartIcon },
  { key: 'conversa', label: 'Conversa', icon: MessageSquareText },
];

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const clientId = Number(id);
  const validId = Number.isInteger(clientId) && clientId > 0;
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editOpen, setEditOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const tabParam = searchParams.get('tab');
  const tab: TabKey = TABS.some((item) => item.key === tabParam) ? (tabParam as TabKey) : 'cardapio';

  const setTab = (next: TabKey) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'cardapio') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const { data, loading, error, reload } = useLoader(async (signal) => {
    if (!validId) throw new Error('Paciente inválido.');
    return api<ClientDetailResponse>(`/api/clients/${clientId}`, { signal });
  }, [clientId]);

  if (loading && !data) return <PageLoader label="Carregando prontuário…" />;
  if (error && !data) {
    return (
      <div className="space-y-4">
        <Link to="/admin/clientes" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Voltar para pacientes
        </Link>
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }
  if (!data) return null;

  const { client, activePlan, plans, nutritionist } = data;
  const otherPlans = plans.filter((plan) => plan.id !== activePlan?.id);
  const adherence = client.adherence7d;

  return (
    <div className="page-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/admin/clientes" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Pacientes
        </Link>
        <span className="pr-1 text-[11.5px] text-muted">
          Acompanhando desde {formatDateMedium(client.createdAt.slice(0, 10))}
        </span>
      </div>

      {/* Cabeçalho do paciente */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-100/60 blur-3xl" />
        <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
            <Avatar name={client.name} color={client.avatarColor} size="xl" className="ring-4 ring-white shadow-card" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">
                  {client.name}
                </h1>
                <ClientStatusPill status={client.status} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span>{client.email}</span>
                {client.phone && <span>· {client.phone}</span>}
                {client.age != null && <span>· {client.age} anos</span>}
              </p>
              {client.goal && (
                <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
                  <Target className="h-3.5 w-3.5" /> {client.goal}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Editar dados
            </button>
            {activePlan ? (
              <>
                <Link to={`/admin/cardapios/${activePlan.id}`} className="btn btn-primary">
                  <NotebookText className="h-4 w-4" /> Abrir cardápio
                </Link>
                <Link
                  to={`/admin/cardapios?new=1&clientId=${client.id}`}
                  className="btn btn-secondary btn-icon"
                  title="Novo cardápio para este paciente"
                  aria-label="Novo cardápio para este paciente"
                >
                  <Plus className="h-4 w-4" />
                </Link>
              </>
            ) : (
              <Link to={`/admin/cardapios?new=1&clientId=${client.id}`} className="btn btn-primary">
                <Plus className="h-4 w-4" /> Novo cardápio
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Métricas do paciente */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Peso atual</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
              {formatWeight(client.currentWeightKg)}
            </p>
            {client.weightChangeKg != null && client.weightChangeKg !== 0 && (
              <span
                className={`flex items-center gap-0.5 text-xs font-bold ${
                  client.weightChangeKg < 0 ? 'text-brand-700' : 'text-accent-600'
                }`}
              >
                {client.weightChangeKg < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                {formatSigned(client.weightChangeKg, 1)}
              </span>
            )}
          </div>
          <p className="mt-2 text-[11.5px] text-muted">
            {client.firstWeightKg != null ? `Inicial: ${formatWeight(client.firstWeightKg)}` : 'Sem medidas registradas'}
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Adesão (7 dias)</p>
          <p className="mt-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {adherence == null ? '—' : `${adherence}%`}
          </p>
          {adherence == null ? (
            <p className="mt-2 text-[11.5px] text-muted">Disponível com um plano ativo</p>
          ) : (
            <>
              <ProgressBar
                value={adherence}
                className="mt-2.5 h-1.5"
                barClassName={adherence >= 85 ? 'bg-brand-500' : adherence >= 65 ? 'bg-accent-400' : 'bg-rose-400'}
              />
              <p className="mt-1.5 text-[11.5px] text-muted">
                {client.completed7d} de {client.expected7d} refeições concluídas
              </p>
            </>
          )}
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Plano ativo</p>
          {activePlan ? (
            <>
              <p className="mt-1.5 truncate text-lg font-bold leading-tight tracking-[-0.01em] text-ink">
                {activePlan.name}
              </p>
              <p className="mt-1.5 text-[11.5px] text-muted">
                {activePlan.mealsPerDay} refeições/dia · {num(activePlan.avgTotals.kcal, 0)} kcal/dia
              </p>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-lg font-bold leading-tight tracking-[-0.01em] text-muted">Sem plano ativo</p>
              <p className="mt-1.5 text-[11.5px] text-muted">Monte e ative um cardápio para o paciente.</p>
            </>
          )}
        </div>

        <div className="card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Refeições por dia</p>
          <p className="mt-1.5 flex items-baseline gap-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {client.mealsPerDay}
            <span className="font-sans text-xs font-semibold text-muted">refeições</span>
          </p>
          <p className="mt-2 text-[11.5px] text-muted">Definido no cadastro do paciente</p>
        </div>
      </section>

      {/* Abas + conteúdo */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0">
          <div className="no-scrollbar card flex gap-1 overflow-x-auto p-1.5" role="tablist" aria-label="Seções do paciente">
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.key)}
                  className={`flex flex-1 shrink-0 items-center justify-center gap-2 rounded-2xl px-3.5 py-2.5 text-[13px] font-semibold transition ${
                    active ? 'bg-brand-700 text-white shadow-[0_10px_22px_-12px_rgba(15,100,76,0.8)]' : 'text-muted hover:bg-brand-50/70 hover:text-brand-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {item.key === 'conversa' && client.unreadMessages > 0 && (
                    <span
                      className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-accent-500 text-white'
                      }`}
                    >
                      {client.unreadMessages}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            {tab === 'cardapio' && (
              <div className="space-y-4">
                {activePlan ? (
                  <>
                    <div className="card overflow-hidden">
                      <div className="flex flex-col gap-3 border-b border-line/80 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:py-5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-bold tracking-[-0.02em] text-ink">{activePlan.name}</h2>
                            <PlanStatusPill status={activePlan.status} />
                          </div>
                          <p className="mt-1 text-xs text-muted">
                            Início em {formatDateMedium(activePlan.startDate)} · {activePlan.mealsPerDay} refeições por dia ·{' '}
                            {activePlan.activeDays} de 7 dias configurados
                          </p>
                        </div>
                        <div className="no-print flex gap-2">
                          <Link to={`/admin/cardapios/${activePlan.id}`} className="btn btn-primary btn-sm">
                            <Pencil className="h-3.5 w-3.5" /> Editar cardápio
                          </Link>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 px-5 py-4 sm:grid-cols-5 sm:px-6">
                        {[
                          { label: 'Calorias', value: `${num(activePlan.avgTotals.kcal, 0)}`, unit: 'kcal/dia' },
                          { label: 'Proteínas', value: num(activePlan.avgTotals.protein, 1), unit: 'g' },
                          { label: 'Carboidratos', value: num(activePlan.avgTotals.carbs, 1), unit: 'g' },
                          { label: 'Gorduras', value: num(activePlan.avgTotals.fat, 1), unit: 'g' },
                          { label: 'Fibras', value: num(activePlan.avgTotals.fiber, 1), unit: 'g' },
                        ].map((macro, index) => (
                          <div
                            key={macro.label}
                            className={`rounded-2xl px-3.5 py-3 ${
                              index === 0 ? 'bg-brand-800 text-white' : 'surface-soft'
                            }`}
                          >
                            <p
                              className={`text-[10.5px] font-bold uppercase tracking-[0.1em] ${
                                index === 0 ? 'text-white/60' : 'text-muted'
                              }`}
                            >
                              {macro.label}
                            </p>
                            <p
                              className={`mt-1 text-[19px] font-bold leading-none tracking-tight ${
                                index === 0 ? 'text-white' : 'text-ink'
                              }`}
                            >
                              {macro.value}
                              <span className={`ml-1 text-[10.5px] font-semibold ${index === 0 ? 'text-white/60' : 'text-muted'}`}>
                                {macro.unit}
                              </span>
                            </p>
                          </div>
                        ))}
                      </div>

                      {activePlan.notes && (
                        <div className="px-5 pb-4 sm:px-6">
                          <p className="rounded-2xl border border-black/[0.04] bg-[#fafaf7] px-4 py-3 text-[13px] leading-relaxed text-ink/80">
                            <span className="font-bold text-ink">Observações do plano: </span>
                            {activePlan.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="card p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-base font-bold tracking-[-0.01em] text-ink">Cardápio da semana</h3>
                          <p className="mt-0.5 text-xs text-muted">Toque em um dia para abrir e editar as refeições</p>
                        </div>
                        <Sparkles className="h-4 w-4 text-accent-500" />
                      </div>
                      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                        {activePlan.week.map((day) => {
                          const configured = day.meals.length > 0;
                          return (
                            <Link
                              key={day.weekday}
                              to={`/admin/cardapios/${activePlan.id}?day=${day.weekday}`}
                              className={`group flex flex-col rounded-2xl border px-4 py-3 transition ${
                                configured
                                  ? 'border-line bg-white hover:border-brand-300 hover:bg-brand-50/40 hover:shadow-card'
                                  : 'border-dashed border-line bg-[#fafaf7] hover:border-brand-300'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-[13px] font-bold text-ink">{WEEKDAYS_FULL[day.weekday]}</p>
                                  <p className="mt-0.5 text-[11.5px] text-muted">
                                    {configured
                                      ? `${day.meals.length} refeição${day.meals.length > 1 ? 's' : ''} · ${num(day.totals.kcal, 0)} kcal`
                                      : 'Sem refeições'}
                                  </p>
                                </div>
                                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
                              </div>
                              {configured && (
                                <>
                                  <div className="mt-3 flex flex-wrap gap-1">
                                    {day.meals.map((meal) => (
                                      <span
                                        key={meal.id}
                                        className="rounded-md bg-[#f2f4ef] px-1.5 py-0.5 text-[10px] font-semibold text-muted"
                                      >
                                        {meal.title}
                                      </span>
                                    ))}
                                  </div>
                                  <p className="mt-2.5 text-[11px] text-muted">
                                    P {num(day.totals.protein, 0)} g · C {num(day.totals.carbs, 0)} g · G {num(day.totals.fat, 0)} g
                                  </p>
                                </>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    icon={ClipboardList}
                    title="Nenhum cardápio ativo"
                    description="Monte o cardápio semanal com 4 a 6 refeições por dia e ative-o para que o paciente veja no aplicativo."
                    action={
                      <Link to={`/admin/cardapios?new=1&clientId=${client.id}`} className="btn btn-primary">
                        <Plus className="h-4 w-4" /> Montar cardápio
                      </Link>
                    }
                  />
                )}

                {otherPlans.length > 0 && (
                  <div className="card p-5 sm:p-6">
                    <h3 className="text-base font-bold tracking-[-0.01em] text-ink">
                      {activePlan ? 'Outros cardápios' : 'Cardápios em andamento'}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">Rascunhos e versões anteriores deste paciente</p>
                    <div className="mt-4 space-y-2">
                      {otherPlans.map((plan) => (
                        <Link
                          key={plan.id}
                          to={`/admin/cardapios/${plan.id}`}
                          className="group flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 transition hover:border-brand-300 hover:bg-brand-50/40"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f4f6f1] text-muted group-hover:bg-white group-hover:text-brand-700">
                            <UtensilsCrossed className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-[13px] font-bold text-ink">{plan.name}</p>
                              <PlanStatusPill status={plan.status} />
                            </div>
                            <p className="mt-0.5 text-[11.5px] text-muted">
                              {plan.activeDays} de 7 dias · {plan.mealsPerDay} refeições/dia · {num(plan.avgTotals.kcal, 0)} kcal/dia
                            </p>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'compras' &&
              (activePlan ? (
                <ShoppingPanel mode="client" clientId={client.id} planId={activePlan.id} />
              ) : (
                <EmptyState
                  icon={ShoppingBasket}
                  tone="amber"
                  title="Sem cardápio ativo para calcular compras"
                  description="A lista de compras é gerada a partir do cardápio ativo do paciente, com fator de cocção e fator de correção."
                  action={
                    <Link to={`/admin/cardapios?new=1&clientId=${client.id}`} className="btn btn-primary">
                      <Plus className="h-4 w-4" /> Montar cardápio
                    </Link>
                  }
                />
              ))}

            {tab === 'evolucao' && <WeightTracker clientId={client.id} />}

            {tab === 'conversa' && (
              <div className="card flex h-[600px] flex-col overflow-hidden">
                <ChatPanel
                  clientId={client.id}
                  otherName={client.name}
                  otherAvatarColor={client.avatarColor}
                  otherRoleLabel="Paciente"
                  onRead={() => reload()}
                  className="flex-1"
                />
              </div>
            )}
          </div>
        </div>

        {/* Coluna lateral */}
        <aside className="space-y-4">
          <div className="card p-5">
            <h3 className="text-sm font-bold text-ink">Ficha do paciente</h3>
            <dl className="mt-3.5 space-y-3 text-[13px]">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Objetivo</dt>
                <dd className="mt-0.5 font-medium text-ink">{client.goal || 'Não informado'}</dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Altura</dt>
                  <dd className="mt-0.5 font-medium text-ink">{client.heightCm ? `${num(client.heightCm, 0)} cm` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Nascimento</dt>
                  <dd className="mt-0.5 font-medium text-ink">
                    {client.birthDate ? formatDateNumeric(client.birthDate) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Sexo</dt>
                  <dd className="mt-0.5 font-medium text-ink">{client.sex || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Atividade</dt>
                  <dd className="mt-0.5 font-medium text-ink">{client.activityLevel || '—'}</dd>
                </div>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Restrições e alergias</dt>
                <dd className="mt-1">
                  {client.restrictions && client.restrictions !== 'Nenhuma' ? (
                    <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                      {client.restrictions}
                    </span>
                  ) : (
                    <span className="font-medium text-ink">Nenhuma</span>
                  )}
                </dd>
              </div>
              {client.notes && (
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Anotações clínicas</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink/80">{client.notes}</dd>
                </div>
              )}
            </dl>
            <button type="button" className="btn btn-secondary btn-sm mt-4 w-full" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" /> Editar informações
            </button>
          </div>

          {nutritionist && (
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <Avatar name={nutritionist.name} color={nutritionist.avatarColor || 'emerald'} size="sm" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                    Nutricionista responsável
                  </p>
                  <p className="mt-0.5 truncate text-[13px] font-bold text-ink">{nutritionist.name}</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-3 w-full"
                onClick={() => setTransferOpen(true)}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Transferir paciente
              </button>
              <p className="mt-2 text-[11px] leading-snug text-muted">
                Troca a nutricionista mantendo o mesmo e-mail, o histórico de peso e as mensagens. O cardápio atual é
                arquivado e fica com a nutricionista anterior.
              </p>
            </div>
          )}

          {activePlan && (
            <div className="rounded-3xl border border-black/[0.04] bg-[#f2f6f1] p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-800">
                <CalendarDays className="h-3.5 w-3.5" /> Próximos passos
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/75">
                Ajuste as porções no editor do cardápio e acompanhe o impacto no orçamento na aba Compras, com a lista
                semanal, quinzenal ou mensal já calculada.
              </p>
              <button type="button" className="btn btn-soft btn-sm mt-3 w-full" onClick={() => setTab('compras')}>
                <ShoppingBasket className="h-3.5 w-3.5" /> Abrir lista de compras
              </button>
            </div>
          )}
        </aside>
      </div>

      <ClientFormModal
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={() => reload()}
      />
      <TransferClientModal
        open={transferOpen}
        client={client}
        currentNutritionistId={nutritionist?.id ?? client.nutritionistId}
        onClose={() => setTransferOpen(false)}
        onTransferred={() => {
          setTransferOpen(false);
          if (user?.role === 'admin') reload();
          else navigate('/admin/clientes');
        }}
      />
    </div>
  );
}
