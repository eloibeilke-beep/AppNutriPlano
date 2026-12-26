import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Eye,
  NotebookText,
  PencilLine,
  Play,
  Plus,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  formatDateShort,
  formatRelative,
  MEALS_PER_DAY_INFO,
  num,
  PLAN_STATUS_META,
  PLANS_STATUS_ORDER,
  todayISO,
  WEEKDAYS_LETTER,
  WEEKDAYS_SHORT,
} from '../../lib/format';
import type { ClientSummary, Plan, PlanStatus, PlanSummary } from '../../types';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../../components/Avatar';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  PageLoader,
  PlanStatusPill,
  Spinner,
} from '../../components/ui';

type StatusFilter = 'all' | PlanStatus;

interface NewPlanModalProps {
  open: boolean;
  onClose: () => void;
  clients: ClientSummary[];
  defaultClientId: number | null;
  onCreated: (plan: Plan) => void;
}

function NewPlanModal({ open, onClose, clients, defaultClientId, onCreated }: NewPlanModalProps) {
  const { toast } = useToast();
  const [clientId, setClientId] = useState('');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(todayISO());
  const [mealsPerDay, setMealsPerDay] = useState('5');
  const [status, setStatus] = useState<'draft' | 'active'>('draft');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setClientId(defaultClientId && clients.some((client) => client.id === defaultClientId) ? String(defaultClientId) : '');
    setName('');
    setStartDate(todayISO());
    setMealsPerDay('5');
    setStatus('draft');
    setNotes('');
    setError(null);
  }, [open, defaultClientId, clients]);

  const selectedClient = clients.find((client) => client.id === Number(clientId));

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setError(null);
    if (!clientId) {
      setError('Selecione o paciente para este cardápio.');
      return;
    }
    if (name.trim().length < 2) {
      setError('Dê um nome ao cardápio, como "Equilíbrio diário".');
      return;
    }
    setSaving(true);
    try {
      const result = await api<{ plan: Plan }>('/api/plans', {
        method: 'POST',
        body: {
          clientId: Number(clientId),
          name: name.trim(),
          startDate,
          mealsPerDay: Number(mealsPerDay),
          status,
          notes: notes.trim(),
        },
      });
      toast(status === 'active' ? 'Cardápio criado e ativado para o paciente.' : 'Cardápio criado como rascunho.');
      onCreated(result.plan);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível criar o cardápio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="lg"
      title="Novo cardápio"
      subtitle="Defina o paciente, o nome e quantas refeições por dia o plano terá. Você monta as refeições dia a dia em seguida."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <NotebookText className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="new-plan-form" className="btn btn-primary" disabled={saving || clients.length === 0}>
            {saving ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            Criar e montar cardápio
          </button>
        </>
      }
    >
      <form id="new-plan-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {clients.length === 0 ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800">
            Nenhum paciente cadastrado ainda. Feche esta janela e cadastre um paciente em{' '}
            <Link to="/admin/clientes" className="font-bold underline" onClick={onClose}>
              Pacientes
            </Link>
            .
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="plan-client">
                  Paciente
                </label>
                <select
                  id="plan-client"
                  className="select"
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                >
                  <option value="">Selecione o paciente…</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </select>
                {selectedClient && (
                  <p className="field-hint">
                    {selectedClient.goal || 'Sem objetivo informado'} · {selectedClient.mealsPerDay} refeições/dia no cadastro
                  </p>
                )}
              </div>
              <div>
                <label className="label" htmlFor="plan-name">
                  Nome do cardápio
                </label>
                <input
                  id="plan-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ex.: Equilíbrio diário"
                />
              </div>
              <div>
                <label className="label" htmlFor="plan-start">
                  Data de início
                </label>
                <input
                  id="plan-start"
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
                <p className="field-hint">Usada como sugestão de início das compras.</p>
              </div>
              <div>
                <span className="label">Situação inicial</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'draft' as const, label: 'Rascunho', hint: 'Montar com calma' },
                    { value: 'active' as const, label: 'Ativo', hint: 'Publicar no app' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setStatus(option.value)}
                      className={`rounded-2xl border px-3 py-2.5 text-left transition ${
                        status === option.value
                          ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-500/10'
                          : 'border-line bg-white hover:border-brand-200'
                      }`}
                    >
                      <span className="block text-[13px] font-bold text-ink">{option.label}</span>
                      <span className="mt-0.5 block text-[10.5px] text-muted">{option.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="label">Refeições por dia</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {[4, 5, 6].map((count) => {
                  const info = MEALS_PER_DAY_INFO[count];
                  const active = mealsPerDay === String(count);
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setMealsPerDay(String(count))}
                      className={`relative rounded-2xl border px-3.5 py-3 text-left transition ${
                        active ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-500/10' : 'border-line bg-white hover:border-brand-200'
                      }`}
                    >
                      {active && (
                        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-white">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                      <span className="block font-display text-lg font-semibold text-ink">{info.title}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted">{info.description}</span>
                      <span className="mt-2 block text-[10.5px] leading-snug text-muted/90">{info.slots}</span>
                    </button>
                  );
                })}
              </div>
              <p className="field-hint">Você pode mudar isso depois, sem perder as refeições já montadas.</p>
            </div>

            <div>
              <label className="label" htmlFor="plan-notes">
                Orientações gerais <span className="font-normal text-muted">· opcional</span>
              </label>
              <textarea
                id="plan-notes"
                className="textarea"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ex.: Plano focado em emagrecimento sustentável, com refeições simples e horários regulares."
              />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}

export function PlansPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [createOpen, setCreateOpen] = useState(searchParams.get('new') === '1');
  const [confirmation, setConfirmation] = useState<{ type: 'activate' | 'delete'; plan: PlanSummary } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const { data, loading, error, reload } = useLoader(
    async (signal) => {
      const [plansRes, clientsRes] = await Promise.all([
        api<{ plans: PlanSummary[] }>('/api/plans', { signal }),
        api<{ clients: ClientSummary[] }>('/api/clients', { signal }),
      ]);
      return { plans: plansRes.plans, clients: clientsRes.clients };
    },
    [],
  );

  const defaultClientId = searchParams.get('clientId') ? Number(searchParams.get('clientId')) : null;

  const closeCreate = () => {
    setCreateOpen(false);
    if (searchParams.has('new') || searchParams.has('clientId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('clientId');
      setSearchParams(next, { replace: true });
    }
  };

  const plans = data?.plans ?? [];
  const clients = data?.clients ?? [];
  const clientColors = useMemo(() => new Map(clients.map((client) => [client.id, client.avatarColor])), [clients]);

  const counts = useMemo(
    () => ({
      all: plans.length,
      active: plans.filter((plan) => plan.status === 'active').length,
      draft: plans.filter((plan) => plan.status === 'draft').length,
      archived: plans.filter((plan) => plan.status === 'archived').length,
    }),
    [plans],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return plans.filter((plan) => {
      if (statusFilter !== 'all' && plan.status !== statusFilter) return false;
      if (!query) return true;
      return plan.name.toLowerCase().includes(query) || plan.clientName.toLowerCase().includes(query);
    });
  }, [plans, search, statusFilter]);

  const filters: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'all', label: 'Todos', count: counts.all },
    ...PLANS_STATUS_ORDER.map((status) => ({ key: status, label: PLAN_STATUS_META[status].label, count: counts[status] })),
  ];

  const handleConfirm = async () => {
    if (!confirmation || confirming) return;
    setConfirming(true);
    try {
      if (confirmation.type === 'activate') {
        await api(`/api/plans/${confirmation.plan.id}`, { method: 'PUT', body: { status: 'active' } });
        toast('Cardápio ativado. O paciente já pode ver o plano no aplicativo.');
      } else {
        await api(`/api/plans/${confirmation.plan.id}`, { method: 'DELETE' });
        toast('Cardápio excluído.');
      }
      setConfirmation(null);
      reload();
    } catch (err) {
      toast((err as Error).message || 'Não foi possível concluir a ação.', 'error');
    } finally {
      setConfirming(false);
    }
  };

  if (loading && !data) return <PageLoader label="Carregando cardápios…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="Cardápios"
        title="Cardápios alimentares"
        subtitle="Monte planos semanais com 4 a 6 refeições por dia, organize por período e gere a lista de compras automaticamente."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Novo cardápio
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
            placeholder="Buscar por cardápio ou paciente…"
            className="input pl-11"
            aria-label="Buscar cardápios"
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
        plans.length === 0 ? (
          <EmptyState
            icon={NotebookText}
            title="Nenhum cardápio criado ainda"
            description="Crie o primeiro cardápio semanal para um paciente, escolha entre 4, 5 ou 6 refeições por dia e monte as refeições por dia da semana."
            action={
              <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Criar primeiro cardápio
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={SearchX}
            tone="sky"
            title="Nenhum cardápio encontrado"
            description="Ajuste a busca ou escolha outro filtro de status."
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
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map((plan) => {
            const configuredDays = plan.dayOverview.filter((day) => day.mealsCount > 0).length;
            return (
              <article key={plan.id} className="card flex flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={plan.clientName} color={clientColors.get(plan.clientId) || 'emerald'} size="md" />
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Paciente</p>
                      <p className="truncate text-sm font-bold text-ink">{plan.clientName}</p>
                    </div>
                  </div>
                  <PlanStatusPill status={plan.status} />
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
                    {plan.name}
                  </h3>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" /> Início em {formatDateShort(plan.startDate)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <UtensilsCrossed className="h-3.5 w-3.5" /> {plan.mealsPerDay} refeições por dia
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" /> Atualizado {formatRelative(plan.updatedAt)}
                    </span>
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2">
                  {[
                    { label: 'kcal/dia', value: num(plan.avgTotals.kcal, 0), highlight: true },
                    { label: 'Proteínas', value: `${num(plan.avgTotals.protein, 0)} g` },
                    { label: 'Carboidratos', value: `${num(plan.avgTotals.carbs, 0)} g` },
                    { label: 'Gorduras', value: `${num(plan.avgTotals.fat, 0)} g` },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`rounded-2xl px-2.5 py-2.5 text-center ${item.highlight ? 'bg-brand-800 text-white' : 'surface-soft'}`}
                    >
                      <p className={`text-[10px] font-bold uppercase tracking-wide ${item.highlight ? 'text-white/60' : 'text-muted'}`}>
                        {item.label}
                      </p>
                      <p className={`mt-1 text-[15px] font-bold leading-none tracking-tight ${item.highlight ? 'text-white' : 'text-ink'}`}>
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Dias da semana */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-[0.1em] text-muted">Dias configurados</span>
                    <span className="font-semibold text-muted">
                      {configuredDays} de 7 · {plan.totalConfiguredMeals} refeições
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-7 gap-1.5">
                    {plan.dayOverview.map((day) => {
                      const configured = day.mealsCount > 0;
                      return (
                        <Link
                          key={day.weekday}
                          to={`/admin/cardapios/${plan.id}?day=${day.weekday}`}
                          title={
                            configured
                              ? `${WEEKDAYS_SHORT[day.weekday]}: ${day.mealsCount} refeições, ${num(day.totals.kcal, 0)} kcal`
                              : `${WEEKDAYS_SHORT[day.weekday]}: sem refeições`
                          }
                          className={`rounded-xl px-1 py-2 text-center transition ${
                            configured
                              ? 'bg-brand-50 text-brand-900 hover:bg-brand-100'
                              : 'bg-[#f6f7f4] text-muted/60 hover:bg-amber-50'
                          }`}
                        >
                          <p className="text-[11px] font-bold uppercase">{WEEKDAYS_LETTER[day.weekday]}</p>
                          <p className="mt-0.5 text-[10px] font-semibold tabular-nums">
                            {configured ? `${day.mealsCount} ref.` : 'vazio'}
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/70 pt-4">
                  <Link to={`/admin/cardapios/${plan.id}`} className="btn btn-primary btn-sm flex-1">
                    {plan.canEdit ? (
                      <>
                        <PencilLine className="h-3.5 w-3.5" /> Editar cardápio
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Ver cardápio
                      </>
                    )}
                  </Link>
                  {plan.canEdit && plan.status !== 'active' && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => setConfirmation({ type: 'activate', plan })}
                    >
                      <Play className="h-3.5 w-3.5" /> Ativar
                    </button>
                  )}
                  {plan.canEdit && plan.status !== 'active' && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm h-[34px] w-[34px] px-0"
                      onClick={() => setConfirmation({ type: 'delete', plan })}
                      aria-label={`Excluir cardápio ${plan.name}`}
                      title="Excluir cardápio"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="px-1 text-[11.5px] leading-relaxed text-muted">
        Ao ativar um cardápio, ele passa a ser o plano atual do paciente no aplicativo (o anterior é arquivado). Cada
        plano tem sua própria lista de compras e custo estimado, disponíveis na aba Compras ou na seção Compras.
      </p>

      <NewPlanModal
        open={createOpen}
        onClose={closeCreate}
        clients={clients}
        defaultClientId={defaultClientId}
        onCreated={(plan) => navigate(`/admin/cardapios/${plan.id}`)}
      />

      <ConfirmDialog
        open={confirmation !== null}
        onClose={() => (confirming ? undefined : setConfirmation(null))}
        onConfirm={() => void handleConfirm()}
        loading={confirming}
        tone={confirmation?.type === 'delete' ? 'danger' : 'primary'}
        title={confirmation?.type === 'delete' ? 'Excluir cardápio' : 'Ativar cardápio'}
        confirmLabel={
          confirmation?.type === 'delete'
            ? 'Excluir cardápio'
            : 'Ativar e publicar'
        }
        description={
          confirmation?.type === 'delete' ? (
            <>
              O cardápio <strong className="font-semibold text-ink">{confirmation.plan.name}</strong> e todas as suas
              refeições serão removidos permanentemente. Essa ação não pode ser desfeita.
            </>
          ) : confirmation ? (
            <>
              O cardápio <strong className="font-semibold text-ink">{confirmation.plan.name}</strong> será publicado
              para <strong className="font-semibold text-ink">{confirmation.plan.clientName}</strong>. Se já existir um
              plano ativo, ele será arquivado.
            </>
          ) : null
        }
      />
    </div>
  );
}
