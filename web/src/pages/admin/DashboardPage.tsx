import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarPlus,
  ChevronRight,
  Flame,
  MessageSquareText,
  Plus,
  ShoppingBasket,
  TrendingUp,
  UserPlus,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  brl,
  formatDateLong,
  formatSigned,
  formatWeight,
  greetingFor,
  greetingName,
  MEALS_PER_DAY_INFO,
  PLAN_STATUS_META,
  num,
  pct,
} from '../../lib/format';
import type { DashboardData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { AdherenceBars, Donut, MiniBar } from '../../components/Charts';
import { Avatar } from '../../components/Avatar';
import { ErrorState, PageLoader, ProgressRing } from '../../components/ui';

const MEAL_COLORS: Record<number, string> = {
  4: '#147d5d',
  5: '#f28c4b',
  6: '#0ea5e9',
};

export function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoader(
    (signal) => api<DashboardData>('/api/dashboard', { signal }),
    [],
  );

  if (loading && !data) return <PageLoader label="Carregando painel…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const { stats, adherenceByDay, mealsDistribution, clients } = data;
  const onboarding = clients.filter((client) => client.status === 'onboarding').length;
  const totalClientsForDonut = clients.length;

  const statCards = [
    {
      label: 'Pacientes ativos',
      value: `${stats.activeClients}`,
      hint:
        stats.totalClients > stats.activeClients
          ? `de ${stats.totalClients} cadastrados · ${onboarding} em preparação`
          : 'todos em acompanhamento',
      icon: UsersRound,
      tone: 'bg-brand-50 text-brand-700',
      to: '/admin/clientes',
    },
    {
      label: 'Cardápios ativos',
      value: `${stats.activePlans}`,
      hint:
        stats.activePlansKcalAvg > 0
          ? `média de ${num(stats.activePlansKcalAvg, 0)} kcal por dia`
          : 'nenhum plano ativo no momento',
      icon: CalendarPlus,
      tone: 'bg-orange-50 text-orange-600',
      to: '/admin/cardapios',
    },
    {
      label: 'Compras estimadas',
      value: brl(stats.monthlyShoppingCost, true),
      hint: 'por mês, somando os planos ativos',
      icon: Wallet,
      tone: 'bg-sky-50 text-sky-600',
      to: '/admin/compras',
    },
    {
      label: 'Mensagens não lidas',
      value: `${stats.unreadMessages}`,
      hint: stats.unreadMessages > 0 ? 'pacientes aguardando sua resposta' : 'tudo em dia por aqui',
      icon: MessageSquareText,
      tone: 'bg-violet-50 text-violet-600',
      to: '/admin/mensagens',
    },
  ];

  return (
    <div className="page-enter space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 px-6 py-7 text-white shadow-soft sm:px-8 sm:py-8 lg:px-10">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent-500/25 blur-[80px]" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-brand-400/25 blur-[80px]" />

        <div className="relative flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
              <TrendingUp className="h-3.5 w-3.5 text-accent-300" />
              Painel da nutricionista
            </span>
            <h1 className="mt-4 font-display text-[32px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-[40px]">
              {greetingFor()}, {greetingName(user?.name || 'nutricionista')}
            </h1>
            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-white/65">
              {`Um panorama do acompanhamento nesta ${formatDateLong(data.today).toLowerCase()}.`} Veja quem está
              evoluindo, quem precisa de atenção e o que já está pronto para os próximos dias.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link to="/admin/cardapios?new=1" className="btn btn-accent">
                <Plus className="h-4 w-4" /> Novo cardápio
              </Link>
              <Link to="/admin/clientes" className="btn border border-white/15 bg-white/10 text-white hover:bg-white/15">
                <UserPlus className="h-4 w-4" /> Ver pacientes
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-5 self-start rounded-3xl border border-white/10 bg-white/[0.07] p-4 pr-6 backdrop-blur lg:self-center">
            <ProgressRing value={stats.avgAdherence} size={106} stroke={9} trackColor="rgba(255,255,255,0.14)" color="#F28C4B">
              <span className="font-display text-[26px] font-semibold leading-none text-white">{stats.avgAdherence}%</span>
              <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">adesão</span>
            </ProgressRing>
            <div className="max-w-[170px]">
              <p className="text-sm font-semibold text-white">Adesão dos últimos 7 dias</p>
              <p className="mt-1 text-xs leading-relaxed text-white/55">
                {stats.avgAdherence >= 80
                  ? 'Os pacientes estão seguindo bem o plano alimentar.'
                  : 'Boa parte das refeições ainda não foi registrada como concluída.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Indicadores */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className={`card group rise-in delay-${index + 1} p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift sm:p-5`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-2xl ${card.tone}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <ChevronRight className="h-4 w-4 text-muted/40 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
              </div>
              <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{card.label}</p>
              <p className="mt-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink sm:text-[32px]">
                {card.value}
              </p>
              <p className="mt-2 text-[11.5px] leading-snug text-muted">{card.hint}</p>
            </Link>
          );
        })}
      </section>

      {/* Gráficos */}
      <section className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="card rise-in p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-bold tracking-[-0.01em] text-ink">Adesão ao cardápio</h2>
              <p className="mt-0.5 text-xs text-muted">Percentual de refeições concluídas por dia, nos últimos 7 dias</p>
            </div>
            <span className="chip w-fit bg-brand-50 text-[11px] text-brand-800">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Média {stats.avgAdherence}%
            </span>
          </div>
          <div className="mt-5">
            <AdherenceBars data={adherenceByDay} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line/70 pt-3.5 text-[11px] font-medium text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-brand-500" /> 85% ou mais
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent-400" /> entre 65% e 84%
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-400" /> abaixo de 65%
            </span>
          </div>
        </div>

        <div className="card rise-in delay-1 p-5 sm:p-6">
          <h2 className="text-base font-bold tracking-[-0.01em] text-ink">Refeições por dia</h2>
          <p className="mt-0.5 text-xs text-muted">Distribuição dos pacientes e dos planos ativos</p>

          <div className="mt-5 flex items-center gap-5">
            <Donut
              segments={mealsDistribution.map((item) => ({
                label: `${item.mealsPerDay} refeições`,
                value: item.clients,
                color: MEAL_COLORS[item.mealsPerDay] || '#147d5d',
              }))}
              size={148}
              thickness={20}
              centerValue={`${totalClientsForDonut}`}
              centerLabel={totalClientsForDonut === 1 ? 'paciente' : 'pacientes'}
            />
            <div className="min-w-0 flex-1 space-y-3">
              {mealsDistribution.map((item) => (
                <div key={item.mealsPerDay}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: MEAL_COLORS[item.mealsPerDay] || '#147d5d' }}
                      />
                      {item.mealsPerDay} refeições
                    </span>
                    <span className="font-bold tabular-nums text-ink">{item.clients}</span>
                  </div>
                  <p className="mt-1 ml-[18px] text-[11px] text-muted">
                    {item.activePlans} {item.activePlans === 1 ? 'plano ativo' : 'planos ativos'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-2.5 rounded-2xl bg-[#f7f8f4] p-3.5">
            {[4, 5, 6].map((meals) => {
              const count = clients.filter((client) => client.mealsPerDay === meals).length;
              return (
                <div key={meals} className="flex items-center gap-3 text-[11.5px]">
                  <span className="w-[92px] shrink-0 font-semibold text-ink">{MEALS_PER_DAY_INFO[meals].title}</span>
                  <MiniBar value={pct(count, totalClientsForDonut)} className="bg-brand-500/80" />
                  <span className="w-6 shrink-0 text-right font-bold tabular-nums text-muted">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pacientes */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-line/80 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-base font-bold tracking-[-0.01em] text-ink">Acompanhamento dos pacientes</h2>
            <p className="mt-0.5 text-xs text-muted">Adesão dos últimos 7 dias, peso atual e plano ativo</p>
          </div>
          <Link to="/admin/clientes" className="btn btn-secondary btn-sm w-fit">
            Ver todos <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {clients.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum paciente cadastrado ainda.</p>
            <Link to="/admin/clientes" className="btn btn-primary btn-sm mt-4">
              <UserPlus className="h-4 w-4" /> Cadastrar primeiro paciente
            </Link>
          </div>
        ) : (
          <>
            {/* Tabela (desktop) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left">
                <thead>
                  <tr className="bg-[#fbfbf8] text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
                    <th className="px-6 py-3">Paciente</th>
                    <th className="px-4 py-3">Plano ativo</th>
                    <th className="px-4 py-3">Adesão (7 dias)</th>
                    <th className="px-4 py-3">Peso</th>
                    <th className="px-4 py-3">Mensagens</th>
                    <th className="px-6 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {clients.map((client) => {
                    const adherence = client.adherence7d;
                    return (
                      <tr key={client.id} className="relative transition hover:bg-brand-50/30">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <Avatar name={client.name} color={client.avatarColor} size="md" />
                            <div className="min-w-0">
                              <Link
                                to={`/admin/clientes/${client.id}`}
                                className="block max-w-[240px] truncate text-sm font-bold text-ink after:absolute after:inset-0 hover:text-brand-800"
                              >
                                {client.name}
                              </Link>
                              <p className="mt-0.5 max-w-[240px] truncate text-xs text-muted">
                                {client.goal || client.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {client.activePlan ? (
                            <div>
                              <p className="max-w-[200px] truncate text-[13px] font-semibold text-ink">
                                {client.activePlan.name}
                              </p>
                              <p className="mt-0.5 text-[11.5px] text-muted">
                                {client.mealsPerDay} refeições/dia
                                {client.activePlan.avgKcal ? ` · ${num(client.activePlan.avgKcal, 0)} kcal` : ''}
                              </p>
                            </div>
                          ) : client.latestPlan ? (
                            <div>
                              <p className="max-w-[200px] truncate text-[13px] font-semibold text-ink">
                                {client.latestPlan.name}
                              </p>
                              <span className={`chip mt-1 border text-[10px] ${PLAN_STATUS_META[client.latestPlan.status].className}`}>
                                {PLAN_STATUS_META[client.latestPlan.status].label}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">Sem cardápio</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {adherence == null ? (
                            <span className="text-xs text-muted">—</span>
                          ) : (
                            <div className="w-[120px]">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold tabular-nums text-ink">{adherence}%</span>
                                <span className="text-[11px] text-muted">
                                  {client.completed7d}/{client.expected7d}
                                </span>
                              </div>
                              <MiniBar
                                value={adherence}
                                className={
                                  adherence >= 85 ? 'bg-brand-500' : adherence >= 65 ? 'bg-accent-400' : 'bg-rose-400'
                                }
                              />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-[13px] font-semibold text-ink">{formatWeight(client.currentWeightKg)}</p>
                          {client.weightChangeKg != null && client.weightChangeKg !== 0 && (
                            <p className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium text-muted">
                              {client.weightChangeKg < 0 ? (
                                <ArrowDownRight className="h-3.5 w-3.5 text-brand-600" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5 text-accent-600" />
                              )}
                              {formatSigned(client.weightChangeKg, 1)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {client.unreadMessages > 0 ? (
                            <span className="chip bg-accent-500 text-[11px] text-white shadow-sm">
                              <MessageSquareText className="h-3.5 w-3.5" />
                              {client.unreadMessages} nova{client.unreadMessages > 1 ? 's' : ''}
                            </span>
                          ) : (
                            <span className="text-[11.5px] text-muted">Em dia</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <ChevronRight className="ml-auto h-4 w-4 text-muted/50" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards (mobile) */}
            <div className="divide-y divide-line/70 md:hidden">
              {clients.map((client) => (
                <Link key={client.id} to={`/admin/clientes/${client.id}`} className="block px-4 py-4 active:bg-brand-50/40">
                  <div className="flex items-start gap-3">
                    <Avatar name={client.name} color={client.avatarColor} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-bold text-ink">{client.name}</p>
                        {client.unreadMessages > 0 && (
                          <span className="chip shrink-0 bg-accent-500 px-2 py-0.5 text-[10px] text-white">
                            {client.unreadMessages} nova{client.unreadMessages > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">{client.goal || client.email}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-[#f7f8f4] px-3 py-2.5 text-center">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Adesão</p>
                      <p className="mt-0.5 text-sm font-bold text-ink">
                        {client.adherence7d == null ? '—' : `${client.adherence7d}%`}
                      </p>
                    </div>
                    <div className="border-x border-line">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Peso</p>
                      <p className="mt-0.5 text-sm font-bold text-ink">{formatWeight(client.currentWeightKg)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Refeições</p>
                      <p className="mt-0.5 text-sm font-bold text-ink">{client.mealsPerDay}/dia</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      <p className="flex items-center justify-center gap-1.5 pb-2 text-[11px] text-muted/70">
        <Flame className="h-3.5 w-3.5 text-accent-500" /> Os dados de adesão consideram as refeições marcadas como
        concluídas pelos pacientes no aplicativo.
      </p>
    </div>
  );
}
