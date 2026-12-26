import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  LogOut,
  Mail,
  NotebookText,
  Phone,
  Ruler,
  ShieldCheck,
  Target,
  UserRound,
  UtensilsCrossed,
  Weight,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  bmi,
  bmiLabel,
  formatDateNumeric,
  formatSigned,
  formatWeight,
  num,
} from '../../lib/format';
import type { ClientDetailResponse } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../../components/Avatar';
import { ChangeNutritionistModal } from '../../components/ChangeNutritionistModal';
import { WeightTracker } from '../../components/WeightTracker';
import { ClientStatusPill, ErrorState, PageLoader } from '../../components/ui';

const BMI_SCALE = [
  { label: 'Abaixo do peso', range: '< 18,5', color: 'bg-sky-400' },
  { label: 'Eutrofia', range: '18,5 – 24,9', color: 'bg-brand-500' },
  { label: 'Sobrepeso', range: '25 – 29,9', color: 'bg-amber-400' },
  { label: 'Obesidade', range: '≥ 30', color: 'bg-rose-400' },
];

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f4f6f1] text-muted">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
        <p className="mt-0.5 break-words text-[13.5px] font-semibold text-ink">{value}</p>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { clientId, user, logout } = useAuth();
  const navigate = useNavigate();
  const [changeNutritionistOpen, setChangeNutritionistOpen] = useState(false);
  const { data, loading, error, reload } = useLoader(async (signal) => {
    if (!clientId) throw new Error('Seu perfil de paciente não foi encontrado.');
    return api<ClientDetailResponse>(`/api/clients/${clientId}`, { signal });
  }, [clientId]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  if (loading && !data) return <PageLoader label="Carregando seu perfil…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !clientId) return null;

  const { client, activePlan, nutritionist, weights } = data;
  const currentWeight = client.currentWeightKg ?? weights[weights.length - 1]?.weightKg ?? null;
  const imc = bmi(currentWeight, client.heightCm);
  const imcLabel = bmiLabel(imc);

  return (
    <div className="page-enter space-y-5">
      {/* Cartão do perfil */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-100/70 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-accent-100/60 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar
              name={client.name}
              color={client.avatarColor}
              size="xl"
              className="ring-4 ring-white shadow-card"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">
                  {client.name}
                </h1>
                <ClientStatusPill status={client.status} />
              </div>
              <p className="mt-1 truncate text-[13px] text-muted">{client.email}</p>
              {client.goal && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
                  <Target className="h-3.5 w-3.5" /> {client.goal}
                </p>
              )}
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={handleLogout}>
            <LogOut className="h-3.5 w-3.5" /> Sair da conta
          </button>
        </div>
      </section>

      {/* Métricas rápidas */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            <Weight className="h-3.5 w-3.5" /> Peso atual
          </p>
          <p className="mt-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {formatWeight(currentWeight)}
          </p>
          <p className="mt-2 text-[11.5px] text-muted">
            {client.weightChangeKg != null && client.weightChangeKg !== 0
              ? `${formatSigned(client.weightChangeKg, 1)} desde a primeira medição`
              : client.firstWeightKg != null
                ? `Inicial: ${formatWeight(client.firstWeightKg)}`
                : 'Sem histórico de peso'}
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            <Ruler className="h-3.5 w-3.5" /> IMC
          </p>
          <p className="mt-1.5 flex items-baseline gap-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {imc != null ? num(imc, 1) : '—'}
            {imc != null && <span className="font-sans text-[11px] font-semibold text-muted">kg/m²</span>}
          </p>
          <p className="mt-2 text-[11.5px] text-muted">
            {imc != null ? imcLabel : 'Informe peso e altura para calcular'}
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            <UtensilsCrossed className="h-3.5 w-3.5" /> Refeições por dia
          </p>
          <p className="mt-1.5 flex items-baseline gap-1.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {client.mealsPerDay}
            <span className="font-sans text-[11px] font-semibold text-muted">refeições</span>
          </p>
          <p className="mt-2 text-[11.5px] text-muted">
            {activePlan ? `Plano atual: ${activePlan.name}` : 'Sem plano ativo no momento'}
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            <Activity className="h-3.5 w-3.5" /> Nível de atividade
          </p>
          <p className="mt-1.5 text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
            {client.activityLevel || 'Não informado'}
          </p>
          <p className="mt-2 text-[11.5px] text-muted">
            {client.age != null ? `${client.age} anos` : 'Idade não informada'}
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <WeightTracker clientId={clientId} />

          {/* Plano atual */}
          {activePlan ? (
            <section className="card overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-line/80 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:py-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                    <NotebookText className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-brand-700">Seu plano atual</p>
                    <h2 className="mt-0.5 text-lg font-bold tracking-[-0.02em] text-ink">{activePlan.name}</h2>
                    <p className="mt-0.5 text-xs text-muted">
                      {activePlan.mealsPerDay} refeições por dia · {num(activePlan.avgTotals.kcal, 0)} kcal/dia em média
                    </p>
                  </div>
                </div>
                <Link to="/app/cardapio" className="btn btn-primary btn-sm w-fit">
                  Ver cardápio <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2.5 px-5 py-4 sm:grid-cols-4 sm:px-6">
                {[
                  { label: 'Proteínas', value: `${num(activePlan.avgTotals.protein, 1)} g` },
                  { label: 'Carboidratos', value: `${num(activePlan.avgTotals.carbs, 1)} g` },
                  { label: 'Gorduras', value: `${num(activePlan.avgTotals.fat, 1)} g` },
                  { label: 'Fibras', value: `${num(activePlan.avgTotals.fiber, 1)} g` },
                ].map((item) => (
                  <div key={item.label} className="surface-soft px-3.5 py-3">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">{item.label}</p>
                    <p className="mt-1 text-[17px] font-bold leading-none tracking-tight text-ink">{item.value}</p>
                  </div>
                ))}
              </div>
              {activePlan.notes && (
                <div className="px-5 pb-5 sm:px-6">
                  <p className="rounded-2xl border border-black/[0.035] bg-[#fafaf7] px-4 py-3 text-[13px] leading-relaxed text-ink/80">
                    <span className="font-bold text-ink">Orientações gerais: </span>
                    {activePlan.notes}
                  </p>
                </div>
              )}
            </section>
          ) : (
            <section className="card flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                  <NotebookText className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-ink">Nenhum plano ativo no momento</h2>
                  <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted">
                    Sua nutricionista está preparando seu próximo cardápio. Você recebe uma mensagem assim que ele for
                    publicado.
                  </p>
                </div>
              </div>
              <Link to="/app/conversa" className="btn btn-secondary btn-sm shrink-0">
                Abrir conversa
              </Link>
            </section>
          )}
        </div>

        {/* Coluna lateral */}
        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <UserRound className="h-4 w-4 text-brand-700" /> Meus dados
            </h2>
            <div className="mt-4 space-y-4">
              <InfoRow icon={Mail} label="E-mail" value={client.email} />
              <InfoRow icon={Phone} label="Telefone / WhatsApp" value={client.phone || 'Não informado'} />
              <InfoRow
                icon={CalendarDays}
                label="Nascimento"
                value={
                  client.birthDate
                    ? `${formatDateNumeric(client.birthDate)}${client.age != null ? ` · ${client.age} anos` : ''}`
                    : 'Não informado'
                }
              />
              <InfoRow icon={Ruler} label="Altura" value={client.heightCm ? `${num(client.heightCm, 0)} cm` : 'Não informada'} />
              <InfoRow icon={Activity} label="Nível de atividade" value={client.activityLevel || 'Não informado'} />
            </div>

            <div className="mt-4 border-t border-line/70 pt-4">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Restrições e alergias</p>
              {client.restrictions && client.restrictions !== 'Nenhuma' ? (
                <p className="mt-1.5 inline-flex rounded-2xl bg-rose-50 px-3 py-1.5 text-[12.5px] font-semibold text-rose-700">
                  {client.restrictions}
                </p>
              ) : (
                <p className="mt-1 text-[13px] font-medium text-ink">Nenhuma restrição informada</p>
              )}
            </div>

            {client.notes && (
              <div className="mt-4 border-t border-line/70 pt-4">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Anotações do acompanhamento</p>
                <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink/80">{client.notes}</p>
              </div>
            )}

            <p className="mt-4 rounded-2xl bg-[#f7f8f4] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
              Precisa atualizar algum dado? Fale com sua nutricionista pela conversa — ela mantém seu cadastro em dia.
            </p>
          </section>

          {/* Faixa de IMC */}
          {imc != null && (
            <section className="card p-5">
              <h2 className="text-sm font-bold text-ink">Classificação do IMC</h2>
              <p className="mt-0.5 text-xs text-muted">Referência da OMS para adultos</p>
              <div className="mt-3.5 space-y-2">
                {BMI_SCALE.map((item) => {
                  const active = item.label === imcLabel || (item.label === 'Obesidade' && imcLabel.startsWith('Obesidade'));
                  return (
                    <div
                      key={item.label}
                      className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-[12px] ${
                        active ? 'bg-brand-50 font-bold text-brand-900 ring-1 ring-brand-200' : 'text-muted'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${item.color}`} />
                        {item.label}
                      </span>
                      <span className="tabular-nums">{item.range}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                O IMC é uma referência geral e não substitui a avaliação individual da sua nutricionista.
              </p>
            </section>
          )}

          {nutritionist && (
            <section className="card p-4">
              <div className="flex items-center gap-3">
                <Avatar name={nutritionist.name} color={nutritionist.avatarColor || 'emerald'} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">Sua nutricionista</p>
                  <p className="mt-0.5 truncate text-[13.5px] font-bold text-ink">{nutritionist.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                    <ShieldCheck className="h-3 w-3 text-brand-600" /> Acompanhamento exclusivo pelo app
                  </p>
                </div>
                <Link
                  to="/app/conversa"
                  className="btn btn-soft btn-icon h-9 w-9 shrink-0"
                  aria-label="Conversar com a nutricionista"
                  title="Conversar"
                >
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-3 w-full"
                onClick={() => setChangeNutritionistOpen(true)}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Trocar de nutricionista
              </button>
            </section>
          )}

          <button type="button" className="btn btn-secondary w-full" onClick={handleLogout}>
            <LogOut className="h-4 w-4" /> Sair da conta{user ? ` de ${user.email}` : ''}
          </button>
        </aside>
      </div>

      <ChangeNutritionistModal
        open={changeNutritionistOpen}
        currentNutritionistId={nutritionist?.id ?? null}
        currentNutritionistName={nutritionist?.name}
        onClose={() => setChangeNutritionistOpen(false)}
        onChanged={() => reload()}
      />
    </div>
  );
}
