import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Apple, ArrowRight, Info, Save } from 'lucide-react';
import { api } from '../lib/api';
import { FOOD_CATEGORIES, formatGrams, formatQuantity, previewPurchase } from '../lib/format';
import type { Food, Unit } from '../types';
import { useToast } from '../context/ToastContext';
import { Modal, Spinner } from './ui';

interface FoodFormModalProps {
  open: boolean;
  onClose: () => void;
  food: Food | null;
  onSaved: (food: Food) => void;
}

interface FormState {
  name: string;
  category: string;
  unit: Unit;
  unitWeightG: string;
  cookingFactor: string;
  correctionFactor: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  pricePerKg: string;
  pricePerUnit: string;
  notes: string;
}

function emptyForm(): FormState {
  return {
    name: '',
    category: FOOD_CATEGORIES[0],
    unit: 'g',
    unitWeightG: '',
    cookingFactor: '1',
    correctionFactor: '1',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    pricePerKg: '',
    pricePerUnit: '',
    notes: '',
  };
}

function formFromFood(food: Food): FormState {
  return {
    name: food.name,
    category: food.category || 'Outros',
    unit: food.unit,
    unitWeightG: food.unitWeightG != null ? String(food.unitWeightG) : '',
    cookingFactor: String(food.cookingFactor),
    correctionFactor: String(food.correctionFactor),
    kcal: String(food.kcal ?? ''),
    protein: String(food.protein ?? ''),
    carbs: String(food.carbs ?? ''),
    fat: String(food.fat ?? ''),
    fiber: String(food.fiber ?? ''),
    pricePerKg: food.pricePerKg ? String(food.pricePerKg) : '',
    pricePerUnit: food.pricePerUnit ? String(food.pricePerUnit) : '',
    notes: food.notes || '',
  };
}

function parseNumber(value: string, fallback = 0): number {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return fallback;
  return Number(normalized);
}

export function FoodFormModal({ open, onClose, food, onSaved }: FoodFormModalProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(food ? formFromFood(food) : emptyForm());
    setError(null);
  }, [open, food]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const isUnit = form.unit === 'un';
  const categories = useMemo(
    () => (FOOD_CATEGORIES.includes(form.category) || !form.category ? FOOD_CATEGORIES : [form.category, ...FOOD_CATEGORIES]),
    [form.category],
  );

  const previewFood = useMemo<Food | null>(() => {
    const cookingFactor = parseNumber(form.cookingFactor, 1);
    const correctionFactor = parseNumber(form.correctionFactor, 1);
    if (!(cookingFactor >= 0.1) || cookingFactor > 20 || !(correctionFactor >= 1) || correctionFactor > 20) return null;
    const unitWeightG = isUnit ? (form.unitWeightG.trim() ? parseNumber(form.unitWeightG, NaN) : null) : null;
    if (unitWeightG != null && !(unitWeightG > 0)) return null;
    return {
      id: 0,
      name: form.name || 'Prévia',
      category: form.category || 'Outros',
      unit: form.unit,
      unitWeightG,
      cookingFactor,
      correctionFactor,
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      pricePerKg: 0,
      pricePerUnit: 0,
    };
  }, [form.unit, form.cookingFactor, form.correctionFactor, form.unitWeightG, form.name, form.category, isUnit]);

  const preview = previewFood ? previewPurchase(previewFood, 100) : null;
  const previewUnit = form.unit === 'ml' ? 'ml' : 'g';

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setError(null);

    if (form.name.trim().length < 2) {
      setError('Informe o nome do alimento.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      unit: form.unit,
      unitWeightG: isUnit && form.unitWeightG.trim() ? parseNumber(form.unitWeightG, NaN) : null,
      cookingFactor: parseNumber(form.cookingFactor, NaN),
      correctionFactor: parseNumber(form.correctionFactor, NaN),
      kcal: parseNumber(form.kcal, 0),
      protein: parseNumber(form.protein, 0),
      carbs: parseNumber(form.carbs, 0),
      fat: parseNumber(form.fat, 0),
      fiber: parseNumber(form.fiber, 0),
      pricePerKg: isUnit ? 0 : parseNumber(form.pricePerKg, 0),
      pricePerUnit: isUnit ? parseNumber(form.pricePerUnit, 0) : 0,
      notes: form.notes.trim(),
    };

    const numericValues = Object.values(payload).filter((value): value is number => typeof value === 'number');
    if (numericValues.some((value) => !Number.isFinite(value))) {
      setError('Verifique os valores numéricos informados.');
      return;
    }

    setSaving(true);
    try {
      const result = food
        ? await api<{ food: Food }>(`/api/foods/${food.id}`, { method: 'PUT', body: payload })
        : await api<{ food: Food }>('/api/foods', { method: 'POST', body: payload });
      toast(food ? 'Alimento atualizado.' : 'Alimento cadastrado.');
      onSaved(result.food);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar o alimento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="lg"
      title={food ? 'Editar alimento' : 'Novo alimento'}
      subtitle="Valores nutricionais por 100 g/ml do alimento pronto. Os fatores de cocção e correção alimentam o cálculo de compras."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Apple className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="food-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {food ? 'Salvar alterações' : 'Cadastrar alimento'}
          </button>
        </>
      }
    >
      <form id="food-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <label className="label" htmlFor="food-name">
              Nome do alimento
            </label>
            <input
              id="food-name"
              className="input"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              placeholder="Ex.: Peito de frango grelhado"
              autoFocus
            />
          </div>
          <div>
            <label className="label" htmlFor="food-category">
              Categoria
            </label>
            <select
              id="food-category"
              className="select"
              value={form.category}
              onChange={(event) => set('category', event.target.value)}
            >
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="surface-soft p-4">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-brand-600" />
            <h3 className="text-[13px] font-bold text-ink">Unidade e fatores de compra</h3>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="food-unit">
                Unidade de medida
              </label>
              <select
                id="food-unit"
                className="select"
                value={form.unit}
                onChange={(event) => set('unit', event.target.value as Unit)}
              >
                <option value="g">Gramas (g) — vendido por kg</option>
                <option value="ml">Mililitros (ml) — vendido por litro</option>
                <option value="un">Unidade (un) — vendido por unidade</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="food-fc">
                Fator de cocção (FC)
              </label>
              <input
                id="food-fc"
                type="number"
                inputMode="decimal"
                min="0.1"
                max="20"
                step="0.01"
                className="input"
                value={form.cookingFactor}
                onChange={(event) => set('cookingFactor', event.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="food-fcor">
                Fator de correção (FCor)
              </label>
              <input
                id="food-fcor"
                type="number"
                inputMode="decimal"
                min="1"
                max="20"
                step="0.01"
                className="input"
                value={form.correctionFactor}
                onChange={(event) => set('correctionFactor', event.target.value)}
              />
            </div>
          </div>

          {isUnit && (
            <div className="mt-3 max-w-[260px]">
              <label className="label" htmlFor="food-unit-weight">
                Peso bruto por unidade (g)
              </label>
              <input
                id="food-unit-weight"
                type="number"
                inputMode="decimal"
                min="1"
                step="1"
                className="input"
                value={form.unitWeightG}
                onChange={(event) => set('unitWeightG', event.target.value)}
                placeholder="Ex.: 55 (ovo) ou 135 (banana)"
              />
              <p className="field-hint">Usado para arredondar a compra em unidades inteiras.</p>
            </div>
          )}

          <p className="mt-3 text-xs leading-relaxed text-muted">
            <strong className="font-semibold text-ink">FC</strong> é o rendimento após o preparo (ex.: 100 g de arroz cru
            viram 250 g cozidos → FC 2,5). <strong className="font-semibold text-ink">FCor</strong> corrige as perdas de
            limpeza (ex.: 1,30 para banana com casca, 1,10 para ovo com casca).
          </p>

          {preview && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-[11.5px]">
              <span className="font-semibold text-muted">Exemplo com 100 {previewUnit} prontos:</span>
              <span className="rounded-lg bg-[#f7f8f4] px-2 py-1 font-semibold text-ink">
                ÷ {form.cookingFactor || '1'} = {formatGrams(preview.rawCleanG, 1)}
              </span>
              <ArrowRight className="h-3 w-3 text-muted/60" />
              <span className="rounded-lg bg-[#f7f8f4] px-2 py-1 font-semibold text-ink">
                × {form.correctionFactor || '1'} = {formatGrams(preview.grossG, 1)} brutos
              </span>
              <ArrowRight className="h-3 w-3 text-muted/60" />
              <span className="rounded-lg bg-brand-700 px-2 py-1 font-bold text-white">
                compra:{' '}
                {preview.purchaseUnit === 'un'
                  ? `${preview.purchaseQty} un`
                  : formatQuantity(preview.purchaseQty, preview.purchaseUnit)}
              </span>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-[13px] font-bold text-ink">Informação nutricional por 100 g/ml prontos</h3>
          <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { key: 'kcal' as const, label: 'Calorias (kcal)', placeholder: '0' },
              { key: 'protein' as const, label: 'Proteínas (g)', placeholder: '0' },
              { key: 'carbs' as const, label: 'Carboidratos (g)', placeholder: '0' },
              { key: 'fat' as const, label: 'Gorduras (g)', placeholder: '0' },
              { key: 'fiber' as const, label: 'Fibras (g)', placeholder: '0' },
            ].map((field) => (
              <div key={field.key} className={field.key === 'kcal' ? 'col-span-2 sm:col-span-1' : ''}>
                <label className="label" htmlFor={`food-${field.key}`}>
                  {field.label}
                </label>
                <input
                  id={`food-${field.key}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  className="input"
                  value={form[field.key]}
                  onChange={(event) => set(field.key, event.target.value)}
                  placeholder={field.placeholder}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <div>
            <label className="label" htmlFor="food-price">
              {isUnit ? 'Preço por unidade (R$)' : 'Preço por kg/L (R$)'}
            </label>
            {isUnit ? (
              <input
                id="food-price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className="input"
                value={form.pricePerUnit}
                onChange={(event) => set('pricePerUnit', event.target.value)}
                placeholder="Ex.: 0,90"
              />
            ) : (
              <input
                id="food-price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className="input"
                value={form.pricePerKg}
                onChange={(event) => set('pricePerKg', event.target.value)}
                placeholder="Ex.: 22,90"
              />
            )}
          </div>
          <div>
            <label className="label" htmlFor="food-notes">
              Observações <span className="font-normal text-muted">· opcional</span>
            </label>
            <input
              id="food-notes"
              className="input"
              value={form.notes}
              onChange={(event) => set('notes', event.target.value)}
              placeholder="Ex.: 100 g crus rendem cerca de 250 g cozidos"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
