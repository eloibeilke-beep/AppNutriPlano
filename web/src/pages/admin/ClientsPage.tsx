import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  MessageSquareText,
  Search,
  SearchX,
  Target,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  CLIENT_STATUS_META,
  formatDateShort,
  formatSigned,
  formatWeight,
  num,
} from '../../lib/format';
import type { ClientStatus, ClientSummary } from '../../types';
import { Avatar } from '../../components/Avatar';
import { ClientFormModal } from '../../components/ClientFormModal';
import {
  ClientStatusPill,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  ProgressBar,
} from '../../components/ui';

type StatusFilter = 'all' | ClientStatus;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function ClientCard({ client }: { client: ClientSummary }) {
  const adherence = client.adherence7d;
  return (
    <article className="card group flex flex-col p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-start gap-3.5">
        <Avatar name={client.name} color={client.avatarColor} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">{client.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted">{client.email}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <ClientStatusPill status={client.status} className="shrink-0" />
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[12.5px] leading-snug text-ink/75">
          <Target className="h-3.5 w-3.5 shrink-0 text-brand-600" />
          <span className="truncate">{client.goal || 'Objetivo não informado'}</span>
        </p>
      </div>

      {/* Plano ativo */}
      <div className="mt-4 rounded-2xl border border-black/[0.035] bg-[#f8f9f5] px-4 py-3">
        {client.activePlan ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-brand-700">Plano ativo</p>
              <p className="mt-1 truncate text-[13px] font-semibold text-ink">{client.activePlan.name}</p>
              <p className="mt-0.5 text-[11.5px] text-muted">
                {client.mealsPerDay} refeições/dia
                {client.activePlan.avgKcal ? ` · ${num(client.activePlan.avgKcal, 0)} kcal` : ''}
                {client.activePlan.startDate ? ` · desde ${formatDateShort(client.activePlan.startDate)}` : ''}
              </p>
            </div>
          </div>
        ) : client.latestPlan ? (
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-amber-700">Cardápio em rascunho</p>
            <p className="mt-1 truncate text-[13px] font-semibold text-ink">{client.latestPlan.name}</p>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {client.latestPlan.activeDays != null ? `${client.latestPlan.activeDays} de 7 dias configurados` : 'Aguardando ativação'}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Sem cardápio</p>
            <p className="mt-1 text-[12.5px] leading-snug text-muted">Aguardando a montagem do primeiro cardápio.</p>
          </div>
        )}
      </div>

      {/* Métricas */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Peso atual</p>
          <p className="mt-1 text-[15px] font-bold leading-none text-ink">{formatWeight(client.currentWeightKg)}</p>
          <p className="mt-1 text-[11px] text-muted">
            {client.weightChangeKg != null && client.weightChangeKg !== 0 ? formatSigned(client.weightChangeKg, 1) : 'sem variação'}
          </p>
        </div>
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Adesão 7d</p>
          <p className="mt-1 text-[15px] font-bold leading-none text-ink">
            {adherence == null ? '—' : `${adherence}%`}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {adherence == null ? 'sem plano ativo' : `${client.completed7d} de ${client.expected7d} refeições`}
          </p>
        </div>
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Altura</p>
          <p className="mt-1 text-[15px] font-bold leading-none text-ink">
            {client.heightCm ? `${num(client.heightCm, 0)} cm` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-muted">{client.age != null ? `${client.age} anos` : 'idade não informada'}</p>
        </div>
      </div>

      {adherence != null && (
        <ProgressBar
          value={adherence}
          className="mt-3 h-1.5"
          barClassName={adherence >= 85 ? 'bg-brand-500' : adherence >= 65 ? 'bg-accent-400' : 'bg-rose-400'}
        />
      )}

      {client.restrictions && client.restrictions !== 'Nenhuma' && (
        <p className="mt-3.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          {client.restrictions}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2 border-t border-line/70 pt-4">
        <Link to={`/admin/clientes/${client.id}`} className="btn btn-primary btn-sm flex-1">
          Abrir prontuário <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          to={`/admin/clientes/${client.id}?tab=conversa`}
          className="btn btn-secondary btn-sm relative"
          aria-label={`Conversar com ${client.name}`}
        >
          <MessageSquareText className="h-4 w-4" />
          <span className="hidden sm:inline">Conversa</span>
          {client.unreadMessages > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-500 px-1.5 text-[10px] font-bold text-white shadow-sm">
              {client.unreadMessages}
            </span>
          )}
        </Link>
      </div>
    </article>
  );
}

export function ClientsPage() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useLoader(
    (signal) => api<{ clients: ClientSummary[] }>('/api/clients', { signal }),
    [],
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const clients = data?.clients ?? [];

  const counts = useMemo(
    () => ({
      all: clients.length,
      active: clients.filter((client) => client.status === 'active').length,
      onboarding: clients.filter((client) => client.status === 'onboarding').length,
      inactive: clients.filter((client) => client.status === 'inactive').length,
    }),
    [clients],
  );

  const filtered = useMemo(() => {
    const query = normalize(search.trim());
    return clients.filter((client) => {
      if (statusFilter !== 'all' && client.status !== statusFilter) return false;
      if (!query) return true;
      return (
        normalize(client.name).includes(query) ||
        normalize(client.email).includes(query) ||
        normalize(client.goal || '').includes(query) ||
        normalize(client.restrictions || '').includes(query)
      );
    });
  }, [clients, search, statusFilter]);

  const filters: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'all', label: 'Todos', count: counts.all },
    { key: 'active', label: CLIENT_STATUS_META.active.label, count: counts.active },
    { key: 'onboarding', label: CLIENT_STATUS_META.onboarding.label, count: counts.onboarding },
    { key: 'inactive', label: CLIENT_STATUS_META.inactive.label, count: counts.inactive },
  ];

  if (loading && !data) return <PageLoader label="Carregando pacientes…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="Pacientes"
        title="Seus pacientes"
        subtitle="Acompanhe o plano alimentar, a evolução de peso e as conversas de cada pessoa atendida."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" /> Novo paciente
          </button>
        }
      />

      <div className="card flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome, e-mail, objetivo…"
            className="input pl-11"
            aria-label="Buscar pacientes"
          />
        </div>
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {filters.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => setStatusFilter(filter.key)}
              className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                statusFilter === filter.key
                  ? 'bg-brand-700 text-white shadow-sm'
                  : 'border border-line bg-white text-muted hover:border-brand-200 hover:text-brand-800'
              }`}
            >
              {filter.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  statusFilter === filter.key ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-muted'
                }`}
              >
                {filter.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        clients.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="Nenhum paciente por aqui ainda"
            description="Cadastre o primeiro paciente para montar o cardápio, gerar a lista de compras e iniciar o acompanhamento."
            action={
              <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-4 w-4" /> Cadastrar paciente
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={SearchX}
            tone="sky"
            title="Nenhum paciente encontrado"
            description="Tente ajustar a busca ou selecionar outro filtro de situação."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                Limpar filtros
              </button>
            }
          />
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((client) => (
            <ClientCard key={client.id} client={client} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-black/[0.04] bg-white/60 px-4 py-3 text-[11.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" /> A adesão considera as refeições concluídas nos últimos 7 dias de cada
          plano ativo.
        </span>
      </div>

      <ClientFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(client) => {
          reload();
          navigate(`/admin/clientes/${client.id}`);
        }}
      />
    </div>
  );
}
