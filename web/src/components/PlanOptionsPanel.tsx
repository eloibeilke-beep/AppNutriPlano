import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Clock3,
  Info,
  ListChecks,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatQuantity, num, SLOT_META } from '../lib/format';
import type { Plan, PlanOption, PlanOptionItem, SlotKey } from '../types';
import { useToast } from '../context/ToastContext';
import { FoodPickerModal } from './FoodPickerModal';
import { MealBubble } from './MealIcon';
import { ConfirmDialog, Modal, Spinner } from './ui';

const MAX_OPTIONS_PER_SLOT = 12;

// ---------------------------------------------------------------------------
// Linha de item de uma opção (quantidade editável + remover)
// ---------------------------------------------------------------------------

function OptionItemRow({
  item,
  onSave,
  onRemove,
  readOnly = false,
}: {
  item: PlanOptionItem;
  onSave: (itemId: number, amountG: number, note: string) => Promise<void>;
  onRemove: (item: PlanOptionItem) => Promise<void>;
  readOnly?: boolean;
}) {
  const [amount, setAmount] = useState(String(item.amountG));
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    setAmount(String(item.amountG));
  }, [item.amountG]);

  const parsed = Number(amount.replace(',', '.'));
  const valid = Number.isFinite(parsed) && parsed >= 1 && parsed <= 5000;
  const changed = valid && Math.abs(parsed - item.amountG) > 0.001;
  const unit = item.food.unit === 'ml' ? 'ml' : 'g';

  const save = async () => {
    if (!changed || saving || !valid) return;
    setSaving(true);
    try {
      await onSave(item.id, Math.round(parsed * 10) / 10, item.note || '');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      await onRemove(item);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 sm:flex-nowrap">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-semibold text-ink">{item.food.name}</p>
        <p className="mt-0.5 text-[11px] text-muted">
          {num((item.amountG * item.food.kcal) / 100, 0)} kcal · P {num((item.amountG * item.food.protein) / 100, 1)} g ·
          compra: {formatQuantity(item.purchasePreview.purchaseQty, item.purchasePreview.purchaseUnit)}
        </p>
      </div>
      {readOnly ? (
        <span className="shrink-0 rounded-full bg-[#f4f6f1] px-3 py-1.5 text-[12px] font-bold tabular-nums text-ink">
          {num(item.amountG, 1)} {unit}
        </span>
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="relative">
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={5000}
              step={1}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void save();
                }
                if (event.key === 'Escape') setAmount(String(item.amountG));
              }}
              className={`input h-9 w-[96px] py-0 pl-2 pr-8 text-right text-[13px] font-bold tabular-nums ${
                changed ? 'border-brand-400 ring-4 ring-brand-500/10' : ''
              }`}
              aria-label={`Quantidade de ${item.food.name} em ${unit === 'ml' ? 'mililitros' : 'gramas'}`}
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted">
              {unit}
            </span>
          </div>
          {changed && (
            <button
              type="button"
              onClick={() => void save()}
              disabled={!valid || saving}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-50"
              aria-label={`Salvar nova quantidade de ${item.food.name}`}
              title="Salvar quantidade"
            >
              {saving ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => void remove()}
            disabled={removing}
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-600"
            aria-label={`Remover ${item.food.name} da opção`}
            title="Remover alimento"
          >
            {removing ? <Spinner className="h-3.5 w-3.5" /> : <X className="h-4 w-4" />}
          </button>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Modal: criar/editar opção
// ---------------------------------------------------------------------------

function OptionFormModal({
  open,
  slot,
  option,
  optionIndex,
  onClose,
  onSave,
}: {
  open: boolean;
  slot: SlotKey | null;
  option: PlanOption | null;
  optionIndex: number;
  onClose: () => void;
  onSave: (data: { title: string; time: string; guidance: string }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [guidance, setGuidance] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = slot ? SLOT_META[slot] : null;

  useEffect(() => {
    if (!open || !slot) return;
    // Se for nova opção, gera nome automático "Opção N"
    setTitle(option?.title ?? `Opção ${optionIndex + 1}`);
    setTime(option?.time || SLOT_META[slot].defaultTime);
    setGuidance(option?.guidance || '');
    setError(null);
  }, [open, slot, option, optionIndex]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !slot) return;
    if (title.trim().length < 1) {
      setError('Informe um nome para a opção.');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Informe um horário válido (HH:MM).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ title: title.trim(), time, guidance: guidance.trim() });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar a opção.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title={
        option && meta
          ? `Editar opção · ${meta.label}`
          : meta
            ? `Nova opção · ${meta.label}`
            : 'Opção de refeição'
      }
      subtitle="Dê um nome e horário para esta opção. Depois adicione os alimentos."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <ListChecks className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="option-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {option ? 'Salvar' : 'Criar e adicionar alimentos'}
          </button>
        </>
      }
    >
      <form id="option-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div>
            <label className="label" htmlFor="option-title">
              Nome da opção
            </label>
            <input
              id="option-title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ex.: Pão com ovo"
              maxLength={80}
              autoFocus
            />
            <p className="field-hint">Pode deixar o nome gerado ou personalizar.</p>
          </div>
          <div>
            <label className="label" htmlFor="option-time">
              Horário
            </label>
            <input
              id="option-time"
              type="time"
              className="input"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="option-guidance">
            Orientação desta opção <span className="font-normal text-muted">· opcional</span>
          </label>
          <textarea
            id="option-guidance"
            className="textarea"
            value={guidance}
            onChange={(event) => setGuidance(event.target.value)}
            placeholder="Ex.: Opção proteica para começar o dia. Troque a fruta por outra de mesma porção."
            maxLength={500}
            rows={3}
          />
          <p className="field-hint">Aparece apenas quando o paciente escolher esta opção.</p>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Painel de opções por refeição
// ---------------------------------------------------------------------------

export function PlanOptionsPanel({
  plan,
  onPlanChange,
  readOnly = false,
}: {
  plan: Plan;
  onPlanChange: (plan: Plan) => void;
  readOnly?: boolean;
}) {
  const { toast } = useToast();
  const [formTarget, setFormTarget] = useState<{ slot: SlotKey; option: PlanOption | null } | null>(null);
  const [pickerOptionId, setPickerOptionId] = useState<number | null>(null);
  const [pendingPickerOptionId, setPendingPickerOptionId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlanOption | null>(null);
  const [deleting, setDeleting] = useState(false);

  const optionsBySlot = plan.optionsBySlot ?? {};

  // Quando o plano atualizar e a opção pendente já estiver nele, abre o picker
  useEffect(() => {
    if (pendingPickerOptionId == null) return;
    const found = plan.options.find((o) => o.id === pendingPickerOptionId);
    if (found) {
      setPickerOptionId(pendingPickerOptionId);
      setPendingPickerOptionId(null);
    }
  }, [plan.options, pendingPickerOptionId]);

  const pickerOption =
    pickerOptionId != null
      ? (plan.options.find((o) => o.id === pickerOptionId) ??
         Object.values(optionsBySlot).flat().find((o) => o.id === pickerOptionId) ??
         null)
      : null;

  const saveOption = async (
    slot: SlotKey,
    data: { title: string; time: string; guidance: string },
    option: PlanOption | null,
  ) => {
    if (option) {
      const result = await api<{ plan: Plan }>(`/api/plans/options/${option.id}`, {
        method: 'PUT',
        body: data,
      });
      onPlanChange(result.plan);
      toast('Opção atualizada.');
    } else {
      const result = await api<{ plan: Plan; optionId: number }>(`/api/plans/${plan.id}/options`, {
        method: 'POST',
        body: { slot, ...data },
      });
      onPlanChange(result.plan);
      toast('Opção criada. Adicione os alimentos agora.');
      // Agenda abertura do picker para depois do plano atualizar no componente pai
      setPendingPickerOptionId(result.optionId);
    }
  };

  const addOptionItem = async (foodId: number, amountG: number) => {
    if (!pickerOption) return;
    const result = await api<{ plan: Plan }>(`/api/plans/options/${pickerOption.id}/items`, {
      method: 'POST',
      body: { foodId, amountG },
    });
    onPlanChange(result.plan);
  };

  const saveOptionItem = async (itemId: number, amountG: number, note: string) => {
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/option-items/${itemId}`, {
        method: 'PUT',
        body: { amountG, note },
      });
      onPlanChange(result.plan);
      toast('Quantidade atualizada.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível atualizar a quantidade.', 'error');
    }
  };

  const removeOptionItem = async (item: PlanOptionItem) => {
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/option-items/${item.id}`, { method: 'DELETE' });
      onPlanChange(result.plan);
      toast(`"${item.food.name}" removido da opção.`);
    } catch (err) {
      toast((err as Error).message || 'Não foi possível remover o alimento.', 'error');
    }
  };

  const confirmDeleteOption = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/options/${deleteTarget.id}`, { method: 'DELETE' });
      onPlanChange(result.plan);
      setDeleteTarget(null);
      toast('Opção removida.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível remover a opção.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="card p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Info className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-[-0.01em] text-ink">Opções por refeição</h2>
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted">
              Defina até {MAX_OPTIONS_PER_SLOT} opções para cada refeição. O paciente escolhe qual opção quer em cada dia
              da semana e pode usar escolhas diferentes na Semana A e na Semana B, invertendo-as quando quiser. Se uma
              refeição não tiver opções, o paciente segue o cardápio fixo montado na aba “Montar cardápio”.
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted/85">
              A primeira opção é a padrão até o paciente registrar uma escolha para o dia e a semana.
            </p>
            {readOnly && (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-semibold text-amber-900">
                Este cardápio está arquivado e disponível apenas para consulta no seu histórico.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-4">
        {plan.slots.map((slot) => {
          const meta = SLOT_META[slot];
          const options = optionsBySlot[slot] ?? [];
          return (
            <section key={slot} className="card p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <MealBubble slot={slot} size="md" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-bold tracking-[-0.01em] text-ink">{meta.label}</h3>
                      <span className="chip bg-brand-50 px-2.5 py-0.5 text-[10.5px] text-brand-800">
                        {options.length} {options.length === 1 ? 'opção' : 'opções'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {meta.hint} · horário sugerido {meta.defaultTime}
                    </p>
                  </div>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm w-fit"
                    disabled={options.length >= MAX_OPTIONS_PER_SLOT}
                    onClick={() => setFormTarget({ slot, option: null })}
                  >
                    <Plus className="h-3.5 w-3.5" /> Adicionar opção
                  </button>
                )}
              </div>

              {options.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-line bg-[#fafaf7] px-4 py-5 text-center">
                  <p className="text-[13px] font-semibold text-muted">Nenhuma opção definida nesta refeição</p>
                  <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-muted/85">
                    O paciente segue o cardápio fixo montado na aba “Montar cardápio”. Ao adicionar opções, ele passa a
                    escolher uma delas em cada dia da semana.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid gap-3 xl:grid-cols-2">
                  {options.map((option, index) => (
                    <article
                      key={option.id}
                      className="flex flex-col overflow-hidden rounded-3xl border border-line bg-white"
                    >
                      <div className="flex items-start gap-3 border-b border-line/70 px-4 py-3.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-[12px] font-bold text-white">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h4 className="text-[14.5px] font-bold tracking-[-0.01em] text-ink">{option.title}</h4>
                            <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-2 py-0.5 text-[10.5px] font-semibold text-muted">
                              <Clock3 className="h-3 w-3" /> {option.time}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {option.items.length} {option.items.length === 1 ? 'alimento' : 'alimentos'} ·{' '}
                            {num(option.totals.kcal, 0)} kcal · P {num(option.totals.protein, 1)} g · C{' '}
                            {num(option.totals.carbs, 1)} g · G {num(option.totals.fat, 1)} g
                          </p>
                        </div>
                        {!readOnly && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => setFormTarget({ slot, option })}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-brand-50 hover:text-brand-800"
                              aria-label={`Editar opção ${option.title}`}
                              title="Editar nome, horário e orientação"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(option)}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-600"
                              aria-label={`Remover opção ${option.title}`}
                              title="Remover opção"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 px-4">
                        {option.items.length === 0 ? (
                          <p className="py-5 text-center text-[12.5px] text-muted">
                            Nenhum alimento nesta opção ainda. Use “Adicionar alimento” para montá-la.
                          </p>
                        ) : (
                          <ul className="divide-y divide-line/60">
                            {option.items.map((item) => (
                              <OptionItemRow
                                key={item.id}
                                item={item}
                                onSave={saveOptionItem}
                                onRemove={removeOptionItem}
                                readOnly={readOnly}
                              />
                            ))}
                          </ul>
                        )}
                      </div>

                      {option.guidance && (
                        <div className="mx-4 mb-3 rounded-2xl border border-black/[0.035] bg-[#f7f8f5] px-3.5 py-2.5 text-[12px] leading-relaxed text-ink/75">
                          <span className="font-bold text-ink">Orientação: </span>
                          {option.guidance}
                        </div>
                      )}

                      <div className="flex flex-col gap-2 border-t border-line/70 bg-[#fbfbf8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        {!readOnly && (
                          <button
                            type="button"
                            className="btn btn-soft btn-sm w-fit"
                            onClick={() => setPickerOptionId(option.id)}
                          >
                            <Plus className="h-3.5 w-3.5" /> Adicionar alimento
                          </button>
                        )}
                        <p className="text-[11.5px] text-muted">
                          <span className="font-bold text-ink">{num(option.totals.kcal, 0)} kcal</span> · Fibras{' '}
                          {num(option.totals.fiber, 1)} g
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <FoodPickerModal
        open={pickerOption !== null}
        onClose={() => setPickerOptionId(null)}
        onAdd={addOptionItem}
        mealLabel={
          pickerOption
            ? `${SLOT_META[pickerOption.slot].label} · ${pickerOption.title}`
            : undefined
        }
        successTarget="à opção"
      />

      <OptionFormModal
        open={formTarget !== null}
        slot={formTarget?.slot ?? null}
        option={formTarget?.option ?? null}
        optionIndex={formTarget ? (optionsBySlot[formTarget.slot]?.length ?? 0) : 0}
        onClose={() => setFormTarget(null)}
        onSave={(data) => {
          if (!formTarget) return Promise.resolve();
          return saveOption(formTarget.slot, data, formTarget.option);
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => (deleting ? undefined : setDeleteTarget(null))}
        onConfirm={() => void confirmDeleteOption()}
        loading={deleting}
        tone="danger"
        title="Remover opção"
        confirmLabel="Remover opção"
        description={
          deleteTarget ? (
            <>
              A opção <strong className="font-semibold text-ink">{deleteTarget.title}</strong> e seus alimentos e
              orientações serão removidos. Se for a última opção desta refeição, o paciente volta a ver o cardápio fixo
              montado na aba “Montar cardápio”.
            </>
          ) : null
        }
      />
    </div>
  );
}
