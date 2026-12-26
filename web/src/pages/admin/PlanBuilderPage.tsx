import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  Clock3,
  Info,
  ListChecks,
  NotebookText,
  Pencil,
  Plus,
  Save,
  Settings2,
  ShoppingBasket,
  Sparkles,
  Trash2,
  UserRound,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import {
  addDaysISO,
  formatDateMedium,
  formatQuantity,
  formatRelative,
  MEALS_PER_DAY_INFO,
  num,
  SLOT_META,
  SLOT_PRESETS,
  startOfWeekISO,
  todayISO,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  weekdayFromISO,
} from '../../lib/format';
import type { Plan, PlanItem, PlanMeal, PlanOption, SlotKey } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../../components/Avatar';
import { FoodPickerModal } from '../../components/FoodPickerModal';
import { MealBubble } from '../../components/MealIcon';
import { PlanOptionsPanel } from '../../components/PlanOptionsPanel';
import { ShoppingPanel } from '../../components/ShoppingPanel';
import {
  ConfirmDialog,
  ErrorState,
  Modal,
  PageLoader,
  PlanStatusPill,
  Spinner,
} from '../../components/ui';

type BuilderTab = 'cardapio' | 'opcoes' | 'compras';

// ---------------------------------------------------------------------------
// Linha de item editável
// ---------------------------------------------------------------------------

function ItemRow({
  item,
  onSave,
  onRemove,
  readOnly = false,
}: {
  item: PlanItem;
  onSave: (itemId: number, amountG: number, note: string) => Promise<void>;
  onRemove: (item: PlanItem) => Promise<void>;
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
            aria-label={`Remover ${item.food.name} da refeição`}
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
// Card de refeição
// ---------------------------------------------------------------------------

function MealCard({
  meal,
  onEdit,
  onDelete,
  onAddFood,
  onSaveItem,
  onRemoveItem,
  readOnly = false,
}: {
  meal: PlanMeal;
  onEdit: () => void;
  onDelete: () => void;
  onAddFood: () => void;
  onSaveItem: (itemId: number, amountG: number, note: string) => Promise<void>;
  onRemoveItem: (item: PlanItem) => Promise<void>;
  readOnly?: boolean;
}) {
  const period = SLOT_META[meal.slot]?.period || 'Matutino';
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line/70 px-4 py-4 sm:px-5">
        <MealBubble slot={meal.slot} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{meal.title}</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-2 py-0.5 text-[11px] font-semibold text-muted">
              <Clock3 className="h-3 w-3" /> {meal.time}
            </span>
            <span className="chip bg-brand-50 px-2.5 py-0.5 text-[10.5px] text-brand-800">{period}</span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {meal.items.length} {meal.items.length === 1 ? 'alimento' : 'alimentos'} · {num(meal.totals.kcal, 0)} kcal · P{' '}
            {num(meal.totals.protein, 1)} g · C {num(meal.totals.carbs, 1)} g · G {num(meal.totals.fat, 1)} g
          </p>
        </div>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onEdit}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-brand-50 hover:text-brand-800"
              aria-label={`Editar refeição ${meal.title}`}
              title="Editar nome, horário e orientação"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-600"
              aria-label={`Remover refeição ${meal.title}`}
              title="Remover refeição"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <div className="px-4 sm:px-5">
        {meal.items.length === 0 ? (
          <p className="py-5 text-center text-[13px] text-muted">
            Nenhum alimento nesta refeição ainda. Use “Adicionar alimento” para começar.
          </p>
        ) : (
          <ul className="divide-y divide-line/60">
            {meal.items.map((item) => (
              <ItemRow key={item.id} item={item} onSave={onSaveItem} onRemove={onRemoveItem} readOnly={readOnly} />
            ))}
          </ul>
        )}
      </div>

      {meal.guidance && (
        <div className="mx-4 mb-3 rounded-2xl border border-black/[0.035] bg-[#f7f8f5] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink/75 sm:mx-5">
          <span className="font-bold text-ink">Orientação ao paciente: </span>
          {meal.guidance}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-line/70 bg-[#fbfbf8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        {!readOnly ? (
          <button type="button" className="btn btn-soft btn-sm w-fit" onClick={onAddFood}>
            <Plus className="h-3.5 w-3.5" /> Adicionar alimento
          </button>
        ) : (
          <span className="text-[11.5px] font-semibold text-muted">Somente leitura</span>
        )}
        <p className="text-[11.5px] text-muted">
          <span className="font-bold text-ink">{num(meal.totals.kcal, 0)} kcal</span> · P {num(meal.totals.protein, 1)} g ·
          C {num(meal.totals.carbs, 1)} g · G {num(meal.totals.fat, 1)} g · Fibras {num(meal.totals.fiber, 1)} g
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cartão de refeição com opções definidas pela nutricionista
// ---------------------------------------------------------------------------

function SlotOptionsSummary({
  slot,
  options,
  onManage,
  readOnly = false,
}: {
  slot: SlotKey;
  options: PlanOption[];
  onManage: () => void;
  readOnly?: boolean;
}) {
  const meta = SLOT_META[slot];
  return (
    <article className="card overflow-hidden border-brand-200/80 bg-gradient-to-br from-brand-50/70 via-white to-white">
      <div className="flex items-start gap-3 border-b border-line/70 px-4 py-4 sm:px-5">
        <MealBubble slot={slot} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{meta.label}</h3>
            <span className="chip bg-brand-100 px-2.5 py-0.5 text-[10.5px] text-brand-800">
              {options.length} {options.length === 1 ? 'opção' : 'opções'} para o paciente
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            O paciente escolhe uma destas opções em cada dia da semana.
          </p>
        </div>
      </div>

      <ul className="divide-y divide-line/60 px-4 sm:px-5">
        {options.map((option, index) => (
          <li key={option.id} className="flex items-center gap-3 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-[11.5px] font-bold text-brand-800">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold text-ink">{option.title}</p>
              <p className="mt-0.5 text-[11px] text-muted">
                {option.time} · {option.items.length} {option.items.length === 1 ? 'alimento' : 'alimentos'} ·{' '}
                {num(option.totals.kcal, 0)} kcal
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 bg-[#fbfbf8] px-4 py-3 sm:px-5">
        <p className="text-[11.5px] text-muted">Refeição com opções definidas pela nutricionista</p>
        {!readOnly && (
          <button type="button" className="btn btn-soft btn-sm" onClick={onManage}>
            <ListChecks className="h-3.5 w-3.5" /> Gerenciar opções
          </button>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Modal: editar refeição
// ---------------------------------------------------------------------------

function EditMealModal({
  meal,
  onClose,
  onSave,
}: {
  meal: PlanMeal | null;
  onClose: () => void;
  onSave: (mealId: number, data: { title: string; time: string; guidance: string }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [guidance, setGuidance] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!meal) return;
    setTitle(meal.title);
    setTime(meal.time);
    setGuidance(meal.guidance || '');
    setError(null);
  }, [meal]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!meal || saving) return;
    if (title.trim().length < 1) {
      setError('Informe um nome para a refeição.');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Informe um horário válido (HH:MM).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(meal.id, { title: title.trim(), time, guidance: guidance.trim() });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar a refeição.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={meal !== null}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title={meal ? `Editar refeição · ${SLOT_META[meal.slot]?.label || meal.title}` : 'Editar refeição'}
      subtitle="Personalize o nome, o horário e a orientação que o paciente verá no aplicativo."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <ChefHat className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="edit-meal-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            Salvar refeição
          </button>
        </>
      }
    >
      <form id="edit-meal-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div>
            <label className="label" htmlFor="meal-title">
              Nome da refeição
            </label>
            <input
              id="meal-title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ex.: Café da manhã"
              maxLength={80}
              autoFocus
            />
          </div>
          <div>
            <label className="label" htmlFor="meal-time">
              Horário
            </label>
            <input
              id="meal-time"
              type="time"
              className="input"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="meal-guidance">
            Orientação para o paciente <span className="font-normal text-muted">· opcional</span>
          </label>
          <textarea
            id="meal-guidance"
            className="textarea"
            value={guidance}
            onChange={(event) => setGuidance(event.target.value)}
            placeholder="Ex.: Monte o prato com metade de vegetais e capriche na mastigação."
            maxLength={500}
            rows={4}
          />
          <p className="field-hint">Aparece destacada no cardápio do paciente, junto a esta refeição.</p>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modal: configurações do plano
// ---------------------------------------------------------------------------

function PlanSettingsModal({
  open,
  plan,
  onClose,
  onSave,
}: {
  open: boolean;
  plan: Plan;
  onClose: () => void;
  onSave: (data: { name: string; startDate: string; notes: string }) => Promise<void>;
}) {
  const [name, setName] = useState(plan.name);
  const [startDate, setStartDate] = useState(plan.startDate);
  const [notes, setNotes] = useState(plan.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(plan.name);
    setStartDate(plan.startDate);
    setNotes(plan.notes || '');
    setError(null);
  }, [open, plan]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    if (name.trim().length < 2) {
      setError('Informe um nome para o cardápio.');
      return;
    }
    if (!startDate) {
      setError('Informe a data de início.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), startDate, notes: notes.trim() });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar as configurações.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title="Configurações do cardápio"
      subtitle="Dados gerais do plano. A quantidade de refeições por dia é ajustada na tela de montagem."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Settings2 className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="plan-settings-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            Salvar configurações
          </button>
        </>
      }
    >
      <form id="plan-settings-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
          <div>
            <label className="label" htmlFor="settings-name">
              Nome do cardápio
            </label>
            <input
              id="settings-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="settings-start">
              Data de início
            </label>
            <input
              id="settings-start"
              type="date"
              className="input"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="settings-notes">
            Orientações gerais do plano <span className="font-normal text-muted">· opcional</span>
          </label>
          <textarea
            id="settings-notes"
            className="textarea"
            rows={4}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            placeholder="Ex.: Plano focado em emagrecimento sustentável, com refeições simples e horários regulares."
          />
          <p className="field-hint">Visível para a nutricionista no prontuário do paciente.</p>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export function PlanBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const planId = Number(id);
  const validId = Number.isInteger(planId) && planId > 0;
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data, loading, error, reload } = useLoader(async (signal) => {
    if (!validId) throw new Error('Cardápio inválido.');
    return api<{ plan: Plan }>(`/api/plans/${planId}`, { signal });
  }, [planId]);

  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    if (data?.plan) setPlan(data.plan);
  }, [data]);

  const [pickerMealId, setPickerMealId] = useState<number | null>(null);
  const [editMeal, setEditMeal] = useState<PlanMeal | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [presetConfirm, setPresetConfirm] = useState<number | null>(null);
  const [activateConfirm, setActivateConfirm] = useState(false);
  const [deleteMealTarget, setDeleteMealTarget] = useState<PlanMeal | null>(null);
  const [busyAction, setBusyAction] = useState<'preset' | 'activate' | 'deleteMeal' | null>(null);

  const today = todayISO();
  const todayWeekday = weekdayFromISO(today);
  const tabParam = searchParams.get('tab');
  const tab: BuilderTab = tabParam === 'compras' ? 'compras' : tabParam === 'opcoes' ? 'opcoes' : 'cardapio';
  const dayParam = Number(searchParams.get('day'));
  const weekday = Number.isInteger(dayParam) && dayParam >= 0 && dayParam <= 6 ? dayParam : todayWeekday;

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const setTab = (next: BuilderTab) => setParam('tab', next === 'cardapio' ? null : next);
  const setWeekday = (next: number) => setParam('day', String(next));

  const pickerMeal = useMemo(
    () => (plan && pickerMealId != null ? plan.week.flatMap((day) => day.meals).find((meal) => meal.id === pickerMealId) || null : null),
    [plan, pickerMealId],
  );

  const applyPlan = (next: Plan | undefined | null) => {
    if (next) setPlan(next);
  };

  // ----------------------------- Ações -----------------------------

  const changeMealsPerDay = async (count: number) => {
    if (!plan || busyAction) return;
    setBusyAction('preset');
    try {
      const result = await api<{ plan: Plan; removedMeals: number }>(`/api/plans/${plan.id}`, {
        method: 'PUT',
        body: { mealsPerDay: count },
      });
      applyPlan(result.plan);
      setPickerMealId(null);
      setEditMeal(null);
      setPresetConfirm(null);
      toast(
        result.removedMeals > 0
          ? `Agora são ${count} refeições por dia. ${result.removedMeals} refeição(ões) fora do novo padrão foram removidas.`
          : `Agora são ${count} refeições por dia.`,
      );
    } catch (err) {
      toast((err as Error).message || 'Não foi possível alterar as refeições por dia.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const addMeal = async (slot: SlotKey) => {
    if (!plan) return;
    try {
      const result = await api<{ plan: Plan; mealId: number }>(`/api/plans/${plan.id}/meals`, {
        method: 'POST',
        body: { weekday, slot },
      });
      applyPlan(result.plan);
      setPickerMealId(result.mealId);
      toast(`${SLOT_META[slot].label} adicionada. Escolha o primeiro alimento.`, 'info');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível adicionar a refeição.', 'error');
    }
  };

  const saveMeal = async (mealId: number, payload: { title: string; time: string; guidance: string }) => {
    const result = await api<{ plan: Plan }>(`/api/plans/meals/${mealId}`, { method: 'PUT', body: payload });
    applyPlan(result.plan);
    toast('Refeição atualizada.');
  };

  const confirmDeleteMeal = async () => {
    if (!deleteMealTarget || busyAction) return;
    setBusyAction('deleteMeal');
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/meals/${deleteMealTarget.id}`, { method: 'DELETE' });
      applyPlan(result.plan);
      setDeleteMealTarget(null);
      toast('Refeição removida do cardápio.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível remover a refeição.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const addFood = async (foodId: number, amountG: number) => {
    if (!pickerMeal) return;
    const result = await api<{ plan: Plan }>(`/api/plans/meals/${pickerMeal.id}/items`, {
      method: 'POST',
      body: { foodId, amountG },
    });
    applyPlan(result.plan);
  };

  const saveItem = async (itemId: number, amountG: number, note: string) => {
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/items/${itemId}`, {
        method: 'PUT',
        body: { amountG, note },
      });
      applyPlan(result.plan);
      toast('Quantidade atualizada.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível atualizar a quantidade.', 'error');
    }
  };

  const removeItem = async (item: PlanItem) => {
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/items/${item.id}`, { method: 'DELETE' });
      applyPlan(result.plan);
      toast(`"${item.food.name}" removido da refeição.`);
    } catch (err) {
      toast((err as Error).message || 'Não foi possível remover o alimento.', 'error');
    }
  };

  const saveSettings = async (payload: { name: string; startDate: string; notes: string }) => {
    if (!plan) return;
    const result = await api<{ plan: Plan }>(`/api/plans/${plan.id}`, { method: 'PUT', body: payload });
    applyPlan(result.plan);
    toast('Configurações do cardápio atualizadas.');
  };

  const confirmActivate = async () => {
    if (!plan || busyAction) return;
    setBusyAction('activate');
    try {
      const result = await api<{ plan: Plan }>(`/api/plans/${plan.id}`, { method: 'PUT', body: { status: 'active' } });
      applyPlan(result.plan);
      setActivateConfirm(false);
      toast('Cardápio ativado e publicado para o paciente.');
    } catch (err) {
      toast((err as Error).message || 'Não foi possível ativar o cardápio.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  // ----------------------------- Render -----------------------------

  if (loading && !plan) return <PageLoader label="Carregando cardápio…" />;
  if (error && !plan) {
    return (
      <div className="space-y-4">
        <Link to="/admin/cardapios" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Voltar para cardápios
        </Link>
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }
  if (!plan) return null;

  // Cardápios históricos (de pacientes que já foram transferidos para outra
  // nutricionista) ficam disponíveis apenas para consulta.
  const readOnly =
    user?.role !== 'admin' &&
    !(
      user?.role === 'nutritionist' &&
      plan.nutritionistId === user.id &&
      plan.clientNutritionistId === user.id
    );

  const day = plan.week[weekday];
  const currentSlots = plan.slots;
  const weekStart = startOfWeekISO(today);
  const dayDateISO = addDaysISO(weekStart, weekday);
  const isToday = weekday === todayWeekday;

  const presets = [4, 5, 6] as const;
  const pendingPreset = presetConfirm;
  const pendingInfo = pendingPreset != null ? MEALS_PER_DAY_INFO[pendingPreset] : null;
  const pendingCurrentSlots: SlotKey[] = SLOT_PRESETS[plan.mealsPerDay] || [];
  const pendingNextSlots: SlotKey[] = pendingPreset != null ? SLOT_PRESETS[pendingPreset] || [] : [];
  const pendingRemoved = pendingCurrentSlots.filter((slot) => !pendingNextSlots.includes(slot));
  const pendingAdded = pendingNextSlots.filter((slot) => !pendingCurrentSlots.includes(slot));

  return (
    <div className="page-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/admin/cardapios" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft className="h-4 w-4" /> Cardápios
        </Link>
        <span className="pr-1 text-[11.5px] text-muted">Atualizado {formatRelative(plan.updatedAt)}</span>
      </div>

      {/* Cabeçalho do cardápio */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-accent-100/50 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="section-label">Editor de cardápio</span>
              <PlanStatusPill status={plan.status} />
            </div>
            <h1 className="mt-2 font-display text-[28px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[34px]">
              {plan.name}
            </h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted">
              <Link
                to={`/admin/clientes/${plan.clientId}`}
                className="inline-flex items-center gap-2 font-semibold text-ink transition hover:text-brand-700"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                  <UserRound className="h-3.5 w-3.5" />
                </span>
                {plan.clientName}
              </Link>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" /> Início em {formatDateMedium(plan.startDate)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UtensilsCrossed className="h-3.5 w-3.5" /> {plan.mealsPerDay} refeições por dia
              </span>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {readOnly ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-4 py-2.5 text-[13px] font-bold text-amber-800">
                <Info className="h-4 w-4" /> Somente leitura no histórico
              </span>
            ) : (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => setSettingsOpen(true)}>
                  <Settings2 className="h-4 w-4" /> Configurações
                </button>
                {plan.status === 'active' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-4 py-2.5 text-[13px] font-bold text-brand-800">
                    <CheckCircle2 className="h-4 w-4" /> Publicado no app do paciente
                  </span>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={() => setActivateConfirm(true)}>
                    <Sparkles className="h-4 w-4" /> Ativar cardápio
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-2 gap-2.5 border-t border-line/70 pt-5 sm:grid-cols-5">
          {[
            { label: 'Média de calorias', value: num(plan.avgTotals.kcal, 0), unit: 'kcal/dia', highlight: true },
            { label: 'Proteínas', value: num(plan.avgTotals.protein, 1), unit: 'g' },
            { label: 'Carboidratos', value: num(plan.avgTotals.carbs, 1), unit: 'g' },
            { label: 'Gorduras', value: num(plan.avgTotals.fat, 1), unit: 'g' },
            { label: 'Dias configurados', value: `${plan.activeDays}/7`, unit: 'dias' },
          ].map((metric) => (
            <div
              key={metric.label}
              className={`rounded-2xl px-3.5 py-3 ${metric.highlight ? 'bg-brand-800 text-white' : 'surface-soft'}`}
            >
              <p className={`text-[10.5px] font-bold uppercase tracking-[0.1em] ${metric.highlight ? 'text-white/60' : 'text-muted'}`}>
                {metric.label}
              </p>
              <p className={`mt-1 text-[20px] font-bold leading-none tracking-tight ${metric.highlight ? 'text-white' : 'text-ink'}`}>
                {metric.value}
                <span className={`ml-1 text-[10.5px] font-semibold ${metric.highlight ? 'text-white/60' : 'text-muted'}`}>
                  {metric.unit}
                </span>
              </p>
            </div>
          ))}
        </div>
      </section>

      {readOnly && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-[12.5px] leading-relaxed text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Este cardápio foi arquivado após a transferência do paciente para outra nutricionista. Ele permanece no seu
            histórico apenas para consulta — não é possível editá-lo nem ativá-lo novamente.
          </p>
        </div>
      )}

      {/* Abas */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="card inline-flex w-fit gap-1 p-1.5" role="tablist" aria-label="Seções do cardápio">
          {(
            [
              { key: 'cardapio' as const, label: 'Montar cardápio', icon: UtensilsCrossed },
              { key: 'opcoes' as const, label: 'Opções do paciente', icon: ListChecks },
              { key: 'compras' as const, label: 'Lista de compras', icon: ShoppingBasket },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            const optionCount = item.key === 'opcoes' ? (plan.options?.length ?? 0) : 0;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[13px] font-semibold transition ${
                  active
                    ? 'bg-brand-700 text-white shadow-[0_10px_22px_-12px_rgba(15,100,76,0.8)]'
                    : 'text-muted hover:bg-brand-50/70 hover:text-brand-900'
                }`}
              >
                <Icon className="h-4 w-4" /> {item.label}
                {optionCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-800'
                    }`}
                  >
                    {optionCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {tab !== 'compras' && (
          <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
            <Info className="h-3.5 w-3.5" />{' '}
            {readOnly
              ? 'Cardápio arquivado — somente leitura.'
              : tab === 'cardapio'
                ? 'As alterações são salvas automaticamente.'
                : 'As opções valem para todos os dias da semana e são salvas automaticamente.'}
          </p>
        )}
      </div>

      {tab === 'compras' ? (
        <ShoppingPanel mode="plan" planId={plan.id} key={plan.id} />
      ) : tab === 'opcoes' ? (
        <PlanOptionsPanel plan={plan} onPlanChange={applyPlan} readOnly={readOnly} />
      ) : (
        <div className="space-y-5">
          {/* Refeições por dia */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="max-w-md">
                <h2 className="flex items-center gap-2 text-base font-bold tracking-[-0.01em] text-ink">
                  <NotebookText className="h-4 w-4 text-brand-700" /> Refeições por dia
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Escolha entre 4, 5 ou 6 refeições diárias. O cardápio se adapta aos períodos: matutino, meio-dia,
                  vespertino e noturno.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {presets.map((count) => {
                  const info = MEALS_PER_DAY_INFO[count];
                  const active = plan.mealsPerDay === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        if (!active && !readOnly) setPresetConfirm(count);
                      }}
                      aria-pressed={active}
                      className={`relative rounded-2xl border px-3.5 py-3 text-left transition ${
                        active
                          ? 'border-brand-600 bg-brand-700 text-white shadow-[0_12px_26px_-14px_rgba(15,100,76,0.9)]'
                          : 'border-line bg-white hover:border-brand-300 hover:bg-brand-50/40'
                      }`}
                    >
                      {active && (
                        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-white">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                      <span className={`block font-display text-[19px] font-semibold ${active ? 'text-white' : 'text-ink'}`}>
                        {info.title}
                      </span>
                      <span className={`mt-0.5 block text-[11px] leading-snug ${active ? 'text-white/70' : 'text-muted'}`}>
                        {info.description}
                      </span>
                      <span className={`mt-1.5 block text-[10.5px] leading-snug ${active ? 'text-white/55' : 'text-muted/85'}`}>
                        {info.slots}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Seletor de dia */}
          <section className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h2 className="text-sm font-bold text-ink">Dia da semana</h2>
                <p className="mt-0.5 text-xs text-muted">Cada dia tem seu próprio conjunto de refeições</p>
              </div>
              {weekday !== todayWeekday && (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setWeekday(todayWeekday)}>
                  Ir para hoje
                </button>
              )}
            </div>
            <div className="mt-3.5 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {plan.week.map((weekDay) => {
                const active = weekDay.weekday === weekday;
                const configured = weekDay.meals.length > 0;
                const isDayToday = weekDay.weekday === todayWeekday;
                return (
                  <button
                    key={weekDay.weekday}
                    type="button"
                    onClick={() => setWeekday(weekDay.weekday)}
                    aria-pressed={active}
                    className={`relative rounded-2xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-brand-700 bg-brand-700 text-white shadow-[0_12px_24px_-14px_rgba(15,100,76,0.9)]'
                        : configured
                          ? 'border-line bg-white text-ink hover:border-brand-300 hover:bg-brand-50/40'
                          : 'border-dashed border-line bg-[#fafaf7] text-muted hover:border-brand-300'
                    }`}
                  >
                    {isDayToday && (
                      <span
                        className={`mx-auto mb-1 block h-1.5 w-1.5 rounded-full ${active ? 'bg-accent-300' : 'bg-accent-500'}`}
                      />
                    )}
                    <span className="block text-[13px] font-bold">{WEEKDAYS_SHORT[weekDay.weekday]}</span>
                    <span className={`mt-0.5 block text-[10.5px] font-semibold ${active ? 'text-white/70' : 'text-muted'}`}>
                      {configured ? `${weekDay.meals.length} ref.` : 'vazio'}
                    </span>
                    <span className={`mt-0.5 block text-[10px] tabular-nums ${active ? 'text-white/55' : 'text-muted/80'}`}>
                      {configured ? `${num(weekDay.totals.kcal, 0)} kcal` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Painel do dia */}
          <section>
            <div className="flex flex-col gap-3 rounded-3xl bg-gradient-to-r from-brand-900 via-brand-800 to-brand-700 px-5 py-4 text-white shadow-soft sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-[24px] font-semibold leading-none tracking-[-0.02em]">
                    {WEEKDAYS_FULL[weekday]}
                  </h2>
                  {isToday && (
                    <span className="rounded-full bg-accent-500 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white">
                      Hoje
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-white/60">
                  {formatDateMedium(dayDateISO)} · {day.meals.length} de {plan.mealsPerDay} refeições configuradas
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'kcal', value: num(day.totals.kcal, 0) },
                  { label: 'P', value: `${num(day.totals.protein, 0)} g` },
                  { label: 'C', value: `${num(day.totals.carbs, 0)} g` },
                  { label: 'G', value: `${num(day.totals.fat, 0)} g` },
                  { label: 'Fibras', value: `${num(day.totals.fiber, 0)} g` },
                ].map((item) => (
                  <div key={item.label} className="rounded-2xl border border-white/10 bg-white/10 px-3 py-2 text-center backdrop-blur">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/55">{item.label}</p>
                    <p className="mt-0.5 text-[15px] font-bold leading-none tabular-nums text-white">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-4 xl:grid-cols-2">
              {currentSlots.map((slot) => {
                const meta = SLOT_META[slot];
                const slotOptions = plan.optionsBySlot?.[slot] ?? [];
                if (slotOptions.length > 0) {
                  return (
                    <SlotOptionsSummary
                      key={slot}
                      slot={slot}
                      options={slotOptions}
                      onManage={() => setTab('opcoes')}
                      readOnly={readOnly}
                    />
                  );
                }
                const meal = day.meals.find((entry) => entry.slot === slot);
                if (!meal) {
                  return (
                    <div
                      key={slot}
                      className="flex min-h-[168px] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-line bg-white/60 px-5 py-7 text-center"
                    >
                      <MealBubble slot={slot} size="md" />
                      <p className="mt-3 text-[14px] font-bold text-ink">{meta.label}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {meta.period} · sugestão de horário {meta.defaultTime}
                      </p>
                      <p className="mt-1 max-w-[240px] text-[11.5px] leading-relaxed text-muted/85">{meta.hint}</p>
                      {!readOnly && (
                        <button type="button" className="btn btn-primary btn-sm mt-3.5" onClick={() => void addMeal(slot)}>
                          <Plus className="h-3.5 w-3.5" /> Adicionar {meta.label.toLowerCase()}
                        </button>
                      )}
                    </div>
                  );
                }
                return (
                  <MealCard
                    key={meal.id}
                    meal={meal}
                    onEdit={() => setEditMeal(meal)}
                    onDelete={() => setDeleteMealTarget(meal)}
                    onAddFood={() => setPickerMealId(meal.id)}
                    onSaveItem={saveItem}
                    onRemoveItem={removeItem}
                    readOnly={readOnly}
                  />
                );
              })}
            </div>

            {/* Navegação entre dias */}
            <div className="no-print mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setWeekday((weekday + 6) % 7)}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> {WEEKDAYS_SHORT[(weekday + 6) % 7]}
              </button>
              <span className="text-[11.5px] font-semibold text-muted">
                {weekday + 1} de 7 dias
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setWeekday((weekday + 1) % 7)}
              >
                {WEEKDAYS_SHORT[(weekday + 1) % 7]} <ArrowLeft className="h-3.5 w-3.5 rotate-180" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Modais */}
      <FoodPickerModal
        open={pickerMeal !== null}
        onClose={() => setPickerMealId(null)}
        onAdd={addFood}
        mealLabel={pickerMeal ? `${WEEKDAYS_SHORT[weekday]} · ${pickerMeal.title}` : undefined}
      />

      <EditMealModal meal={editMeal} onClose={() => setEditMeal(null)} onSave={saveMeal} />

      <PlanSettingsModal
        open={settingsOpen}
        plan={plan}
        onClose={() => setSettingsOpen(false)}
        onSave={saveSettings}
      />

      <ConfirmDialog
        open={presetConfirm !== null}
        onClose={() => (busyAction ? undefined : setPresetConfirm(null))}
        onConfirm={() => {
          if (presetConfirm != null) void changeMealsPerDay(presetConfirm);
        }}
        loading={busyAction === 'preset'}
        title={pendingInfo ? `Mudar para ${pendingInfo.title} por dia?` : 'Alterar refeições por dia'}
        confirmLabel={pendingPreset != null ? `Usar ${pendingPreset} refeições` : 'Confirmar'}
        description={
          pendingPreset == null ? null : pendingRemoved.length > 0 ? (
            <>
              Ao passar para <strong className="font-semibold text-ink">{pendingPreset} refeições por dia</strong>, as
              refeições de{' '}
              <strong className="font-semibold text-ink">
                {pendingRemoved.map((slot) => SLOT_META[slot].label.toLowerCase()).join(' e ')}
              </strong>{' '}
              serão removidas de todos os dias do cardápio, junto com seus alimentos e orientações.
              {pendingAdded.length > 0 && (
                <>
                  {' '}
                  Os novos horários ({pendingAdded.map((slot) => SLOT_META[slot].label.toLowerCase()).join(' e ')}) serão
                  adicionados vazios.
                </>
              )}
            </>
          ) : (
            <>
              Novos horários serão adicionados vazios em todos os dias:{' '}
              <strong className="font-semibold text-ink">
                {pendingAdded.map((slot) => SLOT_META[slot].label.toLowerCase()).join(' e ') || 'nenhum'}
              </strong>
              . Nada do que já está montado será perdido.
            </>
          )
        }
      />

      <ConfirmDialog
        open={deleteMealTarget !== null}
        onClose={() => (busyAction ? undefined : setDeleteMealTarget(null))}
        onConfirm={() => void confirmDeleteMeal()}
        loading={busyAction === 'deleteMeal'}
        tone="danger"
        title="Remover refeição"
        confirmLabel="Remover refeição"
        description={
          deleteMealTarget ? (
            <>
              A refeição <strong className="font-semibold text-ink">{deleteMealTarget.title}</strong> de{' '}
              <strong className="font-semibold text-ink">{WEEKDAYS_FULL[weekday]}</strong> e todos os seus alimentos e
              orientações serão removidos do cardápio. Você poderá adicioná-la novamente depois.
            </>
          ) : null
        }
      />

      <ConfirmDialog
        open={activateConfirm}
        onClose={() => (busyAction ? undefined : setActivateConfirm(false))}
        onConfirm={() => void confirmActivate()}
        loading={busyAction === 'activate'}
        title="Ativar e publicar cardápio"
        confirmLabel="Ativar e publicar"
        description={
          <>
            O cardápio <strong className="font-semibold text-ink">{plan.name}</strong> passa a ser o plano atual de{' '}
            <strong className="font-semibold text-ink">{plan.clientName}</strong> no aplicativo. Se já existir um plano
            ativo, ele será arquivado.
            {plan.activeDays < 7 && (
              <span className="mt-2 block rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-800">
                Atenção: apenas {plan.activeDays} de 7 dias têm refeições. Os dias sem refeições aparecerão como
                “sem cardápio” para o paciente.
              </span>
            )}
          </>
        }
      />
    </div>
  );
}
