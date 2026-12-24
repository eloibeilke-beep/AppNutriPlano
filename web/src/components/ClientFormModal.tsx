import { useEffect, useState, type FormEvent } from 'react';
import { Save, UserPlus, UserRoundPen } from 'lucide-react';
import { api } from '../lib/api';
import type { ClientStatus, ClientSummary } from '../types';
import { useToast } from '../context/ToastContext';
import { Modal, Spinner } from './ui';

interface ClientFormModalProps {
  open: boolean;
  onClose: () => void;
  client?: ClientSummary | null;
  onSaved: (client: ClientSummary) => void;
}

interface FormState {
  name: string;
  email: string;
  password: string;
  phone: string;
  birthDate: string;
  sex: string;
  heightCm: string;
  initialWeightKg: string;
  goal: string;
  activityLevel: string;
  mealsPerDay: string;
  status: ClientStatus;
  restrictions: string;
  notes: string;
}

const ACTIVITY_LEVELS = ['Sedentário', 'Levemente ativa', 'Moderadamente ativa', 'Muito ativa', 'Atleta'];

function emptyForm(): FormState {
  return {
    name: '',
    email: '',
    password: '',
    phone: '',
    birthDate: '',
    sex: '',
    heightCm: '',
    initialWeightKg: '',
    goal: '',
    activityLevel: 'Levemente ativa',
    mealsPerDay: '5',
    status: 'onboarding',
    restrictions: '',
    notes: '',
  };
}

function formFromClient(client: ClientSummary): FormState {
  return {
    name: client.name,
    email: client.email,
    password: '',
    phone: client.phone || '',
    birthDate: client.birthDate || '',
    sex: client.sex || '',
    heightCm: client.heightCm != null ? String(client.heightCm) : '',
    initialWeightKg: '',
    goal: client.goal || '',
    activityLevel: client.activityLevel || 'Levemente ativa',
    mealsPerDay: String(client.mealsPerDay || 5),
    status: client.status,
    restrictions: client.restrictions || '',
    notes: client.notes || '',
  };
}

export function ClientFormModal({ open, onClose, client, onSaved }: ClientFormModalProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(client);

  useEffect(() => {
    if (!open) return;
    setForm(client ? formFromClient(client) : emptyForm());
    setError(null);
  }, [open, client]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setError(null);

    if (form.name.trim().length < 2) {
      setError('Informe o nome completo do paciente.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Informe um e-mail válido.');
      return;
    }
    if (!isEdit && form.password.length < 6) {
      setError('A senha de acesso precisa ter pelo menos 6 caracteres.');
      return;
    }
    const height = form.heightCm.trim() ? Number(form.heightCm.replace(',', '.')) : null;
    if (height != null && (!Number.isFinite(height) || height < 80 || height > 250)) {
      setError('Informe uma altura entre 80 e 250 cm.');
      return;
    }
    const initialWeight = form.initialWeightKg.trim() ? Number(form.initialWeightKg.replace(',', '.')) : null;
    if (!isEdit && initialWeight != null && (!Number.isFinite(initialWeight) || initialWeight < 20 || initialWeight > 400)) {
      setError('Informe um peso inicial entre 20 e 400 kg.');
      return;
    }

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      birthDate: form.birthDate,
      sex: form.sex,
      heightCm: height,
      goal: form.goal.trim(),
      activityLevel: form.activityLevel,
      mealsPerDay: Number(form.mealsPerDay),
      restrictions: form.restrictions.trim(),
      notes: form.notes.trim(),
      status: form.status,
    };
    if (!isEdit) {
      payload.password = form.password;
      payload.initialWeightKg = initialWeight;
    }

    setSaving(true);
    try {
      const result = client
        ? await api<{ client: ClientSummary }>(`/api/clients/${client.id}`, { method: 'PUT', body: payload })
        : await api<{ client: ClientSummary }>('/api/clients', { method: 'POST', body: payload });
      toast(isEdit ? 'Dados do paciente atualizados.' : 'Paciente cadastrado com acesso ao aplicativo.');
      onSaved(result.client);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar o paciente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="lg"
      title={isEdit ? 'Editar dados do paciente' : 'Novo paciente'}
      subtitle={
        isEdit
          ? 'Atualize dados cadastrais, objetivo e preferências. O e-mail é o login de acesso ao aplicativo.'
          : 'Cadastre o paciente e crie o acesso dele ao aplicativo. O cardápio é montado depois, em Cardápios.'
      }
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          {isEdit ? <UserRoundPen className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="client-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {isEdit ? 'Salvar alterações' : 'Cadastrar paciente'}
          </button>
        </>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="client-name">
              Nome completo
            </label>
            <input
              id="client-name"
              className="input"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              placeholder="Ex.: Mariana Oliveira"
              autoFocus
            />
          </div>
          <div>
            <label className="label" htmlFor="client-email">
              E-mail (login)
            </label>
            <input
              id="client-email"
              type="email"
              className="input"
              value={form.email}
              onChange={(event) => set('email', event.target.value)}
              placeholder="paciente@email.com"
            />
          </div>
          {!isEdit && (
            <div>
              <label className="label" htmlFor="client-password">
                Senha de acesso
              </label>
              <input
                id="client-password"
                type="text"
                className="input"
                value={form.password}
                onChange={(event) => set('password', event.target.value)}
                placeholder="Mínimo de 6 caracteres"
                autoComplete="new-password"
              />
              <p className="field-hint">Compartilhe essa senha inicial com o paciente.</p>
            </div>
          )}
          <div>
            <label className="label" htmlFor="client-phone">
              Telefone / WhatsApp
            </label>
            <input
              id="client-phone"
              className="input"
              value={form.phone}
              onChange={(event) => set('phone', event.target.value)}
              placeholder="(11) 99999-0000"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className="label" htmlFor="client-birth">
              Nascimento
            </label>
            <input
              id="client-birth"
              type="date"
              className="input"
              value={form.birthDate}
              onChange={(event) => set('birthDate', event.target.value)}
              max="2026-12-31"
            />
          </div>
          <div>
            <label className="label" htmlFor="client-sex">
              Sexo
            </label>
            <select id="client-sex" className="select" value={form.sex} onChange={(event) => set('sex', event.target.value)}>
              <option value="">Não informar</option>
              <option value="Feminino">Feminino</option>
              <option value="Masculino">Masculino</option>
              <option value="Outro">Outro</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="client-height">
              Altura (cm)
            </label>
            <input
              id="client-height"
              type="number"
              inputMode="numeric"
              min="80"
              max="250"
              className="input"
              value={form.heightCm}
              onChange={(event) => set('heightCm', event.target.value)}
              placeholder="165"
            />
          </div>
          {!isEdit ? (
            <div>
              <label className="label" htmlFor="client-weight">
                Peso inicial (kg)
              </label>
              <input
                id="client-weight"
                type="number"
                inputMode="decimal"
                min="20"
                max="400"
                step="0.1"
                className="input"
                value={form.initialWeightKg}
                onChange={(event) => set('initialWeightKg', event.target.value)}
                placeholder="68,5"
              />
            </div>
          ) : (
            <div>
              <label className="label" htmlFor="client-status">
                Situação
              </label>
              <select
                id="client-status"
                className="select"
                value={form.status}
                onChange={(event) => set('status', event.target.value as ClientStatus)}
              >
                <option value="onboarding">Em preparação</option>
                <option value="active">Em acompanhamento</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="client-goal">
              Objetivo
            </label>
            <input
              id="client-goal"
              className="input"
              value={form.goal}
              onChange={(event) => set('goal', event.target.value)}
              placeholder="Ex.: Emagrecimento saudável"
            />
          </div>
          <div>
            <label className="label" htmlFor="client-activity">
              Nível de atividade
            </label>
            <select
              id="client-activity"
              className="select"
              value={form.activityLevel}
              onChange={(event) => set('activityLevel', event.target.value)}
            >
              {ACTIVITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span className="label">Refeições por dia</span>
          <div className="grid grid-cols-3 gap-2">
            {[
              { value: '4', label: '4 refeições', hint: 'Café, almoço, lanche e jantar' },
              { value: '5', label: '5 refeições', hint: 'Inclui lanche da manhã' },
              { value: '6', label: '6 refeições', hint: 'Inclui lanche da manhã e ceia' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => set('mealsPerDay', option.value)}
                className={`rounded-2xl border px-3 py-2.5 text-left transition ${
                  form.mealsPerDay === option.value
                    ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-500/10'
                    : 'border-line bg-white hover:border-brand-200'
                }`}
              >
                <span className="block text-[13px] font-bold text-ink">{option.label}</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">{option.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {!isEdit && (
          <div>
            <label className="label" htmlFor="client-status-new">
              Situação inicial
            </label>
            <select
              id="client-status-new"
              className="select"
              value={form.status}
              onChange={(event) => set('status', event.target.value as ClientStatus)}
            >
              <option value="onboarding">Em preparação (ainda sem cardápio)</option>
              <option value="active">Em acompanhamento (já com cardápio)</option>
              <option value="inactive">Inativo</option>
            </select>
          </div>
        )}

        <div>
          <label className="label" htmlFor="client-restrictions">
            Restrições e alergias alimentares
          </label>
          <input
            id="client-restrictions"
            className="input"
            value={form.restrictions}
            onChange={(event) => set('restrictions', event.target.value)}
            placeholder="Ex.: Intolerância à lactose, vegetariana…"
          />
        </div>

        <div>
          <label className="label" htmlFor="client-notes">
            Anotações clínicas <span className="font-normal text-muted">· opcional</span>
          </label>
          <textarea
            id="client-notes"
            className="textarea"
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
            placeholder="Rotina, preferências, histórico…"
            rows={3}
          />
        </div>
      </form>
    </Modal>
  );
}
