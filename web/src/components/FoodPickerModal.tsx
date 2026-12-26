import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  Search,
  ShoppingBasket,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../lib/api';
import { useLoader } from '../lib/hooks';
import {
  brl,
  formatGrams,
  formatQuantity,
  num,
  previewPurchase,
} from '../lib/format';
import type { Food } from '../types';
import { useToast } from '../context/ToastContext';
import { ErrorState, InlineLoader, Modal, Spinner } from './ui';

interface FoodPickerModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (foodId: number, amountG: number) => Promise<void>;
  mealLabel?: string;
  successTarget?: string;
}

const QUICK_AMOUNTS = [50, 100, 150, 200];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function FoodPickerBody({
  onClose,
  onAdd,
  successTarget = 'à refeição',
}: {
  onClose: () => void;
  onAdd: (foodId: number, amountG: number) => Promise<void>;
  successTarget?: string;
}) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useLoader(
    (signal) => api<{ foods: Food[] }>('/api/foods', { signal }),
    [],
  );
  const foods = data?.foods ?? [];
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [amount, setAmount] = useState('100');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const categories = useMemo(() => ['Todos', ...Array.from(new Set(foods.map((food) => food.category)))], [foods]);

  const filtered = useMemo(() => {
    const query = normalize(search.trim());
    return foods.filter((food) => {
      if (category !== 'Todos' && food.category !== category) return false;
      if (!query) return true;
      return normalize(food.name).includes(query) || normalize(food.category).includes(query);
    });
  }, [foods, search, category]);

  const selected = foods.find((food) => food.id === selectedId) || null;
  const amountNumber = Number(amount.replace(',', '.'));
  const validAmount = Number.isFinite(amountNumber) && amountNumber >= 1 && amountNumber <= 5000;
  const preview = selected && validAmount ? previewPurchase(selected, amountNumber) : null;

  const selectFood = (food: Food) => {
    setSelectedId(food.id);
    setFormError(null);
    setAmount('100');
  };

  const adjustAmount = (delta: number) => {
    const current = Number.isFinite(amountNumber) ? amountNumber : 100;
    const next = Math.max(1, Math.min(5000, Math.round(current + delta)));
    setAmount(String(next));
  };

  const submit = async () => {
    if (!selected) return;
    if (!validAmount) {
      setFormError('Informe uma quantidade entre 1 e 5.000 g/ml.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onAdd(selected.id, Math.round(amountNumber * 10) / 10);
      toast(`"${selected.name}" adicionado ${successTarget}.`);
      onClose();
    } catch (err) {
      setFormError((err as Error).message || 'Não foi possível adicionar o alimento.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <InlineLoader label="Carregando alimentos…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} className="border-0 shadow-none" />;

  const unitLabel = selected?.unit === 'ml' ? 'ml' : 'g';

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_330px]">
      {/* Lista de alimentos */}
      <div className={selected ? 'hidden md:block' : ''}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome ou categoria…"
            className="input pl-11"
            aria-label="Buscar alimentos"
          />
        </div>

        <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === item
                  ? 'bg-brand-700 text-white shadow-sm'
                  : 'border border-line bg-white text-muted hover:border-brand-200 hover:text-brand-800'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mt-2 max-h-[52vh] space-y-1 overflow-y-auto pr-1 md:max-h-[54vh]">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-5 py-10 text-center">
              <p className="text-sm font-semibold text-ink">Nenhum alimento encontrado</p>
              <p className="mt-1 text-xs text-muted">Tente outro termo ou cadastre o alimento na aba Alimentos.</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-4"
                onClick={() => {
                  setSearch('');
                  setCategory('Todos');
                }}
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            filtered.map((food) => {
              const active = food.id === selectedId;
              return (
                <button
                  key={food.id}
                  type="button"
                  onClick={() => selectFood(food)}
                  className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                    active
                      ? 'border-brand-300 bg-brand-50/70'
                      : 'border-transparent hover:border-line hover:bg-[#fafaf7]'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-[11px] font-bold uppercase ${
                      active ? 'border-brand-200 bg-white text-brand-700' : 'border-line bg-white text-muted'
                    }`}
                  >
                    {food.category.slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{food.name}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-muted">
                      {food.category} · {num(food.kcal, 0)} kcal · P {num(food.protein, 1)} g · C {num(food.carbs, 1)} g ·
                      G {num(food.fat, 1)} g
                    </span>
                  </span>
                  {food.unit === 'un' && (
                    <span className="chip hidden shrink-0 bg-accent-50 text-[10.5px] text-accent-700 sm:inline-flex">
                      por unidade
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Detalhe / porção */}
      <div className={selected ? '' : 'hidden md:flex md:flex-col'}>
        {!selected ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-[#fafaf7] px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-ink">Escolha um alimento</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Selecione ao lado para definir a porção e ver o que será comprado.
            </p>
          </div>
        ) : (
          <div className="rounded-3xl border border-brand-100 bg-gradient-to-b from-brand-50/80 to-white p-4 sm:p-5">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800 md:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Trocar alimento
            </button>

            <div>
              <span className="chip bg-white text-[10.5px] text-muted shadow-sm">{selected.category}</span>
              <h3 className="mt-2 text-base font-bold leading-snug text-ink">{selected.name}</h3>
            </div>

            <div className="mt-3.5 grid grid-cols-4 gap-1.5">
              {[
                { label: 'kcal', value: num(selected.kcal, 0) },
                { label: 'Prot.', value: num(selected.protein, 1) },
                { label: 'Carb.', value: num(selected.carbs, 1) },
                { label: 'Gord.', value: num(selected.fat, 1) },
              ].map((macro) => (
                <div key={macro.label} className="rounded-xl border border-black/[0.04] bg-white px-1 py-2 text-center">
                  <p className="text-[13px] font-bold leading-none text-ink">{macro.value}</p>
                  <p className="mt-1 text-[10px] font-semibold text-muted">{macro.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-center text-[10.5px] text-muted">Valores por 100 g/ml prontos</p>

            <div className="mt-4">
              <label htmlFor="food-amount" className="label">
                Porção pronta (no prato)
              </label>
              <div className="flex items-stretch gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustAmount(-10)}
                  className="flex w-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-white text-muted transition hover:border-brand-200 hover:text-ink"
                  aria-label="Diminuir 10"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="relative min-w-0 flex-1">
                  <input
                    id="food-amount"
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
                        void submit();
                      }
                    }}
                    className="input h-full pr-10 text-center font-bold tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">
                    {unitLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => adjustAmount(10)}
                  className="flex w-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-white text-muted transition hover:border-brand-200 hover:text-ink"
                  aria-label="Aumentar 10"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_AMOUNTS.map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => setAmount(String(quick))}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      amountNumber === quick
                        ? 'bg-brand-700 text-white'
                        : 'bg-white text-muted ring-1 ring-line hover:text-brand-800'
                    }`}
                  >
                    {quick} {unitLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-brand-200/70 bg-white p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-brand-700">
                <ShoppingBasket className="h-3.5 w-3.5" /> Você vai comprar
              </div>
              {preview ? (
                <>
                  <p className="mt-1.5 font-display text-[26px] font-semibold leading-none text-ink">
                    {preview.purchaseUnit === 'un'
                      ? `${preview.purchaseQty} ${preview.purchaseQty === 1 ? 'unidade' : 'unidades'}`
                      : formatQuantity(preview.purchaseQty, preview.purchaseUnit)}
                  </p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                    {formatGrams(amountNumber)} prontos ÷ FC {num(selected.cookingFactor, 2)} × FCor{' '}
                    {num(selected.correctionFactor, 2)} = {formatGrams(preview.grossG, 1)} brutos
                    {preview.purchaseUnit === 'un' && selected.unitWeightG
                      ? ` ≈ ${num(selected.unitWeightG, 0)} g por unidade`
                      : ''}
                  </p>
                  {preview.cost > 0 && (
                    <p className="mt-1 text-[11.5px] font-semibold text-brand-800">Custo estimado: {brl(preview.cost)}</p>
                  )}
                </>
              ) : (
                <p className="mt-1.5 text-xs text-muted">Informe uma quantidade válida para ver o preview.</p>
              )}
            </div>

            {formError && (
              <p className="mt-3 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                {formError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void submit()}
              disabled={!validAmount || saving}
              className="btn btn-primary btn-lg mt-4 w-full"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              Adicionar {successTarget}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function FoodPickerModal({ open, onClose, onAdd, mealLabel, successTarget }: FoodPickerModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={mealLabel ? `Adicionar alimento · ${mealLabel}` : 'Adicionar alimento'}
      subtitle="Escolha o alimento e informe a porção pronta (a que vai para o prato). O cálculo de compras usa os fatores de cocção e correção automaticamente."
    >
      <FoodPickerBody onClose={onClose} onAdd={onAdd} successTarget={successTarget} />
    </Modal>
  );
}
