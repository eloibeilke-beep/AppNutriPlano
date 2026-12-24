import { useMemo, useState } from 'react';
import {
  Apple,
  ChefHat,
  Info,
  Pencil,
  Plus,
  Search,
  SearchX,
  Scale,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { brl, FOOD_CATEGORIES, num } from '../../lib/format';
import type { Food } from '../../types';
import { useToast } from '../../context/ToastContext';
import { FoodFormModal } from '../../components/FoodFormModal';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
} from '../../components/ui';

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function priceLabel(food: Food): string {
  if (food.unit === 'un') {
    return food.pricePerUnit > 0 ? `${brl(food.pricePerUnit)} / un` : '—';
  }
  if (food.pricePerKg > 0) return `${brl(food.pricePerKg)} / ${food.unit === 'ml' ? 'L' : 'kg'}`;
  return '—';
}

function UnitBadge({ food }: { food: Food }) {
  const label =
    food.unit === 'un'
      ? `un${food.unitWeightG ? ` · ${num(food.unitWeightG, 0)} g` : ''}`
      : food.unit.toUpperCase();
  return (
    <span
      className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ${
        food.unit === 'un' ? 'bg-accent-50 text-accent-700' : 'bg-[#f1f3ee] text-muted'
      }`}
    >
      {label}
    </span>
  );
}

function FactorChip({ label, value }: { label: string; value: number }) {
  const custom = Math.abs(value - 1) > 0.001;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold tabular-nums ${
        custom ? 'bg-brand-50 text-brand-800' : 'bg-[#f5f6f2] text-muted'
      }`}
      title={label === 'FC' ? 'Fator de cocção' : 'Fator de correção'}
    >
      <span className="text-[10px] font-bold opacity-60">{label}</span>
      {num(value, 2)}
    </span>
  );
}

export function FoodsPage() {
  const { toast } = useToast();
  const { data, loading, error, reload } = useLoader(
    (signal) => api<{ foods: Food[] }>('/api/foods', { signal }),
    [],
  );
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todas');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Food | null>(null);
  const [deleting, setDeleting] = useState<Food | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const foods = data?.foods ?? [];

  const categories = useMemo(() => {
    const present = Array.from(new Set(foods.map((food) => food.category)));
    const ordered = [
      ...FOOD_CATEGORIES.filter((item) => present.includes(item)),
      ...present.filter((item) => !FOOD_CATEGORIES.includes(item)).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    ];
    return ['Todas', ...ordered];
  }, [foods]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const food of foods) map.set(food.category, (map.get(food.category) || 0) + 1);
    return map;
  }, [foods]);

  const filtered = useMemo(() => {
    const query = normalize(search.trim());
    return foods.filter((food) => {
      if (category !== 'Todas' && food.category !== category) return false;
      if (!query) return true;
      return normalize(food.name).includes(query) || normalize(food.category).includes(query);
    });
  }, [foods, search, category]);

  const withFactors = foods.filter(
    (food) => Math.abs(food.cookingFactor - 1) > 0.001 || Math.abs(food.correctionFactor - 1) > 0.001,
  ).length;
  const unitFoods = foods.filter((food) => food.unit === 'un').length;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (food: Food) => {
    setEditing(food);
    setFormOpen(true);
  };

  const handleDelete = async () => {
    if (!deleting || busyDelete) return;
    setBusyDelete(true);
    try {
      await api(`/api/foods/${deleting.id}`, { method: 'DELETE' });
      toast(`"${deleting.name}" foi excluído do banco de alimentos.`);
      setDeleting(null);
      reload();
    } catch (err) {
      toast((err as Error).message || 'Não foi possível excluir o alimento.', 'error');
      setDeleting(null);
    } finally {
      setBusyDelete(false);
    }
  };

  if (loading && !data) return <PageLoader label="Carregando alimentos…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="Banco de alimentos"
        title="Alimentos e fatores de compra"
        subtitle="Cada alimento guarda a composição por 100 g/ml prontos, a forma de compra e os fatores de cocção e correção usados no cálculo da lista de compras."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Novo alimento
          </button>
        }
      />

      {/* Explicação FC / FCor */}
      <section className="grid gap-3 lg:grid-cols-3">
        <div className="card flex items-start gap-3.5 p-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-white">
            <ChefHat className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">Fator de cocção (FC)</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Rendimento do alimento após o preparo. Ex.: 100 g de arroz cru viram 250 g cozidos →{' '}
              <strong className="font-semibold text-ink">FC 2,50</strong>. Para servir 200 g cozidos, compram-se 80 g
              crus.
            </p>
          </div>
        </div>
        <div className="card flex items-start gap-3.5 p-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-500 text-white">
            <Scale className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">Fator de correção (FCor)</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Corrige as perdas de limpeza (cascas, sementes, aparas). Ex.: banana com casca tem{' '}
              <strong className="font-semibold text-ink">FCor 1,30</strong>; ovo com casca, 1,10.
            </p>
          </div>
        </div>
        <div className="card flex items-start gap-3.5 p-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
            <Info className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">Como o sistema calcula</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              <strong className="font-semibold text-ink">Pronto ÷ FC × FCor = peso bruto</strong> de compra. Em gramas
              e mililitros arredonda para cima; em unidades, usa o peso bruto por unidade cadastrado.
            </p>
          </div>
        </div>
      </section>

      {/* Resumo */}
      <section className="grid grid-cols-3 gap-3">
        <div className="card px-3 py-3.5 sm:px-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Alimentos cadastrados</p>
          <p className="mt-1.5 font-display text-[26px] font-semibold leading-none text-ink">{foods.length}</p>
        </div>
        <div className="card px-3 py-3.5 sm:px-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Com FC ou FCor ativos</p>
          <p className="mt-1.5 font-display text-[26px] font-semibold leading-none text-ink">{withFactors}</p>
        </div>
        <div className="card px-3 py-3.5 sm:px-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Comprados por unidade</p>
          <p className="mt-1.5 font-display text-[26px] font-semibold leading-none text-ink">{unitFoods}</p>
        </div>
      </section>

      {/* Busca e filtros */}
      <div className="card flex flex-col gap-3 p-4 sm:p-5">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar alimento ou categoria…"
            className="input pl-11"
            aria-label="Buscar alimentos"
          />
        </div>
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {categories.map((item) => {
            const count = item === 'Todas' ? foods.length : categoryCounts.get(item) || 0;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  category === item
                    ? 'bg-brand-700 text-white shadow-sm'
                    : 'border border-line bg-white text-muted hover:border-brand-200 hover:text-brand-800'
                }`}
              >
                {item}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    category === item ? 'bg-white/20 text-white' : 'bg-black/[0.05] text-muted'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista */}
      {filtered.length === 0 ? (
        foods.length === 0 ? (
          <EmptyState
            icon={Apple}
            title="Nenhum alimento cadastrado"
            description="Cadastre os alimentos com a composição nutricional, a forma de compra e os fatores de cocção e correção."
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Cadastrar alimento
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={SearchX}
            tone="sky"
            title="Nenhum alimento encontrado"
            description="Tente outro termo de busca ou selecione outra categoria."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('');
                  setCategory('Todas');
                }}
              >
                Limpar filtros
              </button>
            }
          />
        )
      ) : (
        <>
          {/* Tabela desktop */}
          <div className="card hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="bg-[#fbfbf8] text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
                    <th className="px-4 py-3.5">Alimento</th>
                    <th className="px-2.5 py-3.5 text-right">kcal</th>
                    <th className="px-2.5 py-3.5 text-right">Prot.</th>
                    <th className="px-2.5 py-3.5 text-right">Carb.</th>
                    <th className="px-2.5 py-3.5 text-right">Gord.</th>
                    <th className="px-3 py-3.5">FC / FCor</th>
                    <th className="px-2.5 py-3.5">Compra</th>
                    <th className="px-2.5 py-3.5 text-right">Preço</th>
                    <th className="px-4 py-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {filtered.map((food) => (
                    <tr key={food.id} className="transition hover:bg-brand-50/25">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[11px] font-bold uppercase text-brand-700">
                            {food.category.slice(0, 2)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-bold text-ink">{food.name}</p>
                            <p className="mt-0.5 text-[11.5px] text-muted">{food.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-3.5 text-right text-[13px] font-bold tabular-nums text-ink">
                        {num(food.kcal, 0)}
                      </td>
                      <td className="px-2.5 py-3.5 text-right text-[13px] tabular-nums text-muted">{num(food.protein, 1)} g</td>
                      <td className="px-2.5 py-3.5 text-right text-[13px] tabular-nums text-muted">{num(food.carbs, 1)} g</td>
                      <td className="px-2.5 py-3.5 text-right text-[13px] tabular-nums text-muted">{num(food.fat, 1)} g</td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <FactorChip label="FC" value={food.cookingFactor} />
                          <FactorChip label="FCor" value={food.correctionFactor} />
                        </div>
                      </td>
                      <td className="px-2.5 py-3.5">
                        <UnitBadge food={food} />
                      </td>
                      <td className="px-2.5 py-3.5 text-right text-[12.5px] font-semibold tabular-nums text-ink">
                        {priceLabel(food)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEdit(food)}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-brand-50 hover:text-brand-800"
                            aria-label={`Editar ${food.name}`}
                            title="Editar alimento"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(food)}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-600"
                            aria-label={`Excluir ${food.name}`}
                            title="Excluir alimento"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-line/70 bg-[#fbfbf8] px-5 py-3 text-[11.5px] text-muted">
              <span>
                Mostrando <strong className="font-bold text-ink">{filtered.length}</strong> de {foods.length} alimentos
              </span>
              <span>Valores nutricionais por 100 g/ml do alimento pronto</span>
            </div>
          </div>

          {/* Cards mobile/tablet */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {filtered.map((food) => (
              <article key={food.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-xs font-bold uppercase text-brand-700">
                    {food.category.slice(0, 2)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-bold leading-snug text-ink">{food.name}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">{food.category}</p>
                  </div>
                  <UnitBadge food={food} />
                </div>

                <div className="mt-3.5 grid grid-cols-4 gap-1.5 rounded-2xl bg-[#f8f9f5] px-2 py-2.5 text-center">
                  {[
                    { label: 'kcal', value: num(food.kcal, 0) },
                    { label: 'Prot.', value: `${num(food.protein, 1)} g` },
                    { label: 'Carb.', value: `${num(food.carbs, 1)} g` },
                    { label: 'Gord.', value: `${num(food.fat, 1)} g` },
                  ].map((macro) => (
                    <div key={macro.label}>
                      <p className="text-[13px] font-bold leading-none text-ink">{macro.value}</p>
                      <p className="mt-1 text-[10px] font-semibold text-muted">{macro.label}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FactorChip label="FC" value={food.cookingFactor} />
                    <FactorChip label="FCor" value={food.correctionFactor} />
                  </div>
                  <span className="text-[12px] font-semibold tabular-nums text-ink">{priceLabel(food)}</span>
                </div>

                <div className="mt-3 flex items-center gap-2 border-t border-line/70 pt-3">
                  <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => openEdit(food)}>
                    <Pencil className="h-3.5 w-3.5" /> Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm flex-1"
                    onClick={() => setDeleting(food)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Excluir
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <FoodFormModal
        open={formOpen}
        food={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => reload()}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => (busyDelete ? undefined : setDeleting(null))}
        onConfirm={() => void handleDelete()}
        loading={busyDelete}
        tone="danger"
        title="Excluir alimento"
        confirmLabel="Excluir alimento"
        description={
          deleting ? (
            <>
              O alimento <strong className="font-semibold text-ink">{deleting.name}</strong> será removido do banco de
              alimentos. Alimentos usados em cardápios não podem ser excluídos — nesse caso, edite-os ou remova-os dos
              cardápios primeiro.
            </>
          ) : null
        }
      />
    </div>
  );
}
