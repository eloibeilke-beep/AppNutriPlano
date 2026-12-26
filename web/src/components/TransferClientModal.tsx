import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Check, UsersRound } from 'lucide-react';
import { api } from '../lib/api';
import type { ClientSummary, NutritionistOption, TransferClientResponse } from '../types';
import { useToast } from '../context/ToastContext';
import { Avatar } from './Avatar';
import { Modal, Spinner } from './ui';

interface TransferClientModalProps {
  open: boolean;
  client: ClientSummary;
  currentNutritionistId: number;
  onClose: () => void;
  onTransferred: (result: TransferClientResponse) => void;
}

export function TransferClientModal({
  open,
  client,
  currentNutritionistId,
  onClose,
  onTransferred,
}: TransferClientModalProps) {
  const { toast } = useToast();
  const [nutritionists, setNutritionists] = useState<NutritionistOption[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setSaving(false);
    setError(null);
    setSelectedId(null);
    setNutritionists([]);

    api<{ nutritionists: NutritionistOption[] }>('/api/clients/nutritionists', { signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setNutritionists(data.nutritionists.filter((item) => item.id !== currentNutritionistId));
      })
      .catch((err) => {
        if (!active || (err as Error).name === 'AbortError') return;
        setError((err as Error).message || 'Não foi possível carregar as nutricionistas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [open, currentNutritionistId]);

  const selected = nutritionists.find((item) => item.id === selectedId) ?? null;

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !selected) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api<TransferClientResponse>(`/api/clients/${client.id}/transfer`, {
        method: 'POST',
        body: { nutritionistId: selected.id },
      });
      toast(`O prontuário de ${client.name} foi transferido para ${selected.name}. O paciente ficou sem cardápio ativo.`);
      onClose();
      onTransferred(result);
    } catch (err) {
      setError((err as Error).message || 'Não foi possível transferir o paciente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title="Transferir paciente"
      subtitle={`Escolha quem passará a acompanhar ${client.name}. O mesmo e-mail de acesso (${client.email}) e a mesma senha continuam valendo.`}
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <ArrowLeftRight className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button
            type="submit"
            form="transfer-client-form"
            className="btn btn-primary"
            disabled={saving || loading || !selected}
          >
            {saving ? <Spinner className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
            Transferir paciente
          </button>
        </>
      }
    >
      <form id="transfer-client-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Spinner className="h-4 w-4" /> Carregando nutricionistas…
          </div>
        ) : !error && nutritionists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-[#fbfbf8] px-4 py-6 text-center">
            <UsersRound className="mx-auto h-6 w-6 text-muted/70" />
            <p className="mt-2 text-sm font-semibold text-ink">Nenhuma outra nutricionista cadastrada</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Peça ao superadmin para criar a conta da nova nutricionista e depois faça a transferência por aqui.
            </p>
          </div>
        ) : (
          <fieldset className="space-y-2">
            <legend className="label">Nutricionista de destino</legend>
            {nutritionists.map((item) => {
              const active = selectedId === item.id;
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 transition ${
                    active
                      ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/15'
                      : 'border-line bg-white hover:border-brand-200 hover:bg-brand-50/30'
                  }`}
                >
                  <input
                    type="radio"
                    name="nutritionistId"
                    value={item.id}
                    checked={active}
                    onChange={() => setSelectedId(item.id)}
                    className="sr-only"
                    disabled={saving}
                  />
                  <Avatar name={item.name} color={item.avatarColor} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{item.name}</span>
                    <span className="block truncate text-xs text-muted">{item.email}</span>
                    {item.clientsCount != null && (
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {item.clientsCount} {item.clientsCount === 1 ? 'paciente' : 'pacientes'} hoje
                      </span>
                    )}
                  </span>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      active ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}

        {selected && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-relaxed text-amber-900">
            O prontuário de <strong className="font-semibold">{client.name}</strong> passa para{' '}
            <strong className="font-semibold">{selected.name}</strong>. O cardápio atual é arquivado e permanece no
            histórico da nutricionista anterior — a nova responsável não vê nem edita esse cardápio. O paciente fica sem
            plano ativo até você publicar um novo. O histórico de peso, as mensagens e o e-mail de acesso continuam
            valendo.
          </div>
        )}
      </form>
    </Modal>
  );
}
