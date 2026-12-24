import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDownRight, ArrowUpRight, CalendarPlus, LineChart, Minus, Plus } from 'lucide-react';
import { Modal, Spinner, ErrorState, InlineLoader } from './ui';
import { api } from '../lib/api';
import { useLoader } from '../lib/hooks';
import { formatDateMedium, formatDateShort, formatSigned, formatWeight, num, todayISO } from '../lib/format';
import { useToast } from '../context/ToastContext';
import type { WeightLog } from '../types';

interface WeightTrackerProps {
  clientId: number;
  className?: string;
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return path;
}

function WeightChart({ weights }: { weights: WeightLog[] }) {
  const W = 620;
  const H = 230;
  const pad = { top: 24, right: 24, bottom: 38, left: 46 };
  const chart = useMemo(() => {
    const values = weights.map((w) => w.weightKg);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const spread = Math.max(maxValue - minValue, 1);
    const yMin = Math.floor((minValue - spread * 0.25) * 2) / 2;
    const yMax = Math.ceil((maxValue + spread * 0.25) * 2) / 2;
    const innerW = W - pad.left - pad.right;
    const innerH = H - pad.top - pad.bottom;
    const points = weights.map((entry, index) => ({
      x: weights.length === 1 ? pad.left + innerW / 2 : pad.left + (index / (weights.length - 1)) * innerW,
      y: pad.top + innerH - ((entry.weightKg - yMin) / (yMax - yMin || 1)) * innerH,
      entry,
    }));
    const ticks = Array.from({ length: 4 }, (_, i) => yMin + ((yMax - yMin) * i) / 3);
    const line = smoothPath(points);
    const area = points.length > 1 ? `${line} L ${points[points.length - 1].x} ${pad.top + innerH} L ${points[0].x} ${pad.top + innerH} Z` : '';
    const labelIndexes = Array.from(
      new Set(weights.length <= 4 ? weights.map((_, i) => i) : [0, Math.floor((weights.length - 1) / 2), weights.length - 1]),
    );
    return { points, ticks, line, area, innerH, labelIndexes, yMin, yMax };
  }, [weights]);

  if (weights.length === 0) return null;

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Gráfico de evolução do peso">
        <defs>
          <linearGradient id="weight-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#45b88b" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#45b88b" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {chart.ticks.map((tick) => {
          const y = pad.top + chart.innerH - ((tick - chart.yMin) / (chart.yMax - chart.yMin || 1)) * chart.innerH;
          return (
            <g key={tick}>
              <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="#e8ece6" strokeWidth="1" strokeDasharray="4 5" />
              <text x={pad.left - 10} y={y + 4} textAnchor="end" fontSize="10.5" fill="#82908a" fontWeight="600">
                {num(tick, 1)}
              </text>
            </g>
          );
        })}
        {chart.area && <path d={chart.area} fill="url(#weight-area)" />}
        {weights.length > 1 && (
          <path d={chart.line} fill="none" stroke="#147d5d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {chart.points.map((point, index) => {
          const isLast = index === chart.points.length - 1;
          return (
            <g key={point.entry.id}>
              <circle
                cx={point.x}
                cy={point.y}
                r={isLast ? 6 : 4}
                fill={isLast ? '#f28c4b' : '#ffffff'}
                stroke={isLast ? '#ffffff' : '#147d5d'}
                strokeWidth={isLast ? 2.5 : 2.5}
              >
                <title>{`${formatDateShort(point.entry.date)}: ${formatWeight(point.entry.weightKg)}`}</title>
              </circle>
              {chart.labelIndexes.includes(index) && (
                <text x={point.x} y={H - 12} textAnchor="middle" fontSize="10.5" fill="#82908a" fontWeight="600">
                  {formatDateShort(point.entry.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function WeightTracker({ clientId, className = '' }: WeightTrackerProps) {
  const { toast } = useToast();
  const { data, loading, error, reload, setData } = useLoader(
    (signal) => api<{ weights: WeightLog[] }>(`/api/clients/${clientId}/weights`, { signal }),
    [clientId],
  );
  const weights = data?.weights ?? [];
  const [modalOpen, setModalOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({ date: todayISO(), weightKg: '', waistCm: '', notes: '' });

  const first = weights[0];
  const last = weights[weights.length - 1];
  const change = first && last ? Math.round((last.weightKg - first.weightKg) * 10) / 10 : null;

  const openModal = () => {
    setForm({ date: todayISO(), weightKg: last ? String(last.weightKg) : '', waistCm: last?.waistCm ? String(last.waistCm) : '', notes: '' });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.date || !form.weightKg) {
      setFormError('Informe a data e o peso.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const result = await api<{ weights: WeightLog[] }>(`/api/clients/${clientId}/weights`, {
        method: 'POST',
        body: {
          date: form.date,
          weightKg: Number(form.weightKg.replace(',', '.')),
          waistCm: form.waistCm ? Number(form.waistCm.replace(',', '.')) : null,
          notes: form.notes,
        },
      });
      setData(result);
      setModalOpen(false);
      toast('Medida registrada com sucesso.');
    } catch (err) {
      setFormError((err as Error).message || 'Não foi possível salvar a medida.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`card p-5 sm:p-6 ${className}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <LineChart className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold tracking-[-0.01em] text-ink">Evolução de peso</h3>
            <p className="mt-0.5 text-xs text-muted">Acompanhe suas medidas ao longo do tempo</p>
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openModal}>
          <Plus className="h-4 w-4" /> Registrar medida
        </button>
      </div>

      {loading && weights.length === 0 ? (
        <InlineLoader label="Carregando medidas…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} className="mt-5 border-0 shadow-none" />
      ) : weights.length === 0 ? (
        <div className="mt-5 flex flex-col items-center rounded-2xl border border-dashed border-line bg-[#fafaf7] px-5 py-8 text-center">
          <CalendarPlus className="h-6 w-6 text-brand-500" />
          <p className="mt-2 text-sm font-semibold text-ink">Nenhuma medida registrada ainda</p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">
            Registre o peso e, se quiser, a circunferência da cintura para acompanhar sua evolução.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="surface-soft px-3.5 py-3">
              <p className="text-[11px] font-semibold text-muted">Peso atual</p>
              <p className="mt-1 text-lg font-bold tracking-tight text-ink">{formatWeight(last?.weightKg)}</p>
            </div>
            <div className="surface-soft px-3.5 py-3">
              <p className="text-[11px] font-semibold text-muted">Variação no período</p>
              <p
                className={`mt-1 flex items-center gap-1 text-lg font-bold tracking-tight ${
                  change == null ? 'text-ink' : change < 0 ? 'text-brand-700' : change > 0 ? 'text-accent-600' : 'text-ink'
                }`}
              >
                {change != null && change < 0 && <ArrowDownRight className="h-4 w-4" />}
                {change != null && change > 0 && <ArrowUpRight className="h-4 w-4" />}
                {change === 0 && <Minus className="h-4 w-4" />}
                {change == null ? '—' : formatSigned(change, 1)}
              </p>
            </div>
            <div className="surface-soft px-3.5 py-3">
              <p className="text-[11px] font-semibold text-muted">Última medição</p>
              <p className="mt-1 text-lg font-bold tracking-tight text-ink">{last ? formatDateShort(last.date) : '—'}</p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-black/[0.035] bg-[#fbfcfa] px-2 pb-1 pt-3 sm:px-4">
            <WeightChart weights={weights} />
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-muted">
              {weights.length} {weights.length === 1 ? 'medição registrada' : 'medições registradas'}
              {last ? ` · última em ${formatDateMedium(last.date)}` : ''}
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowHistory((value) => !value)}>
              {showHistory ? 'Ocultar histórico' : 'Ver histórico'}
            </button>
          </div>

          {showHistory && (
            <div className="mt-2 max-h-64 overflow-y-auto rounded-2xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-[#f7f8f4] text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Data</th>
                    <th className="px-4 py-2.5 font-bold">Peso</th>
                    <th className="px-4 py-2.5 font-bold">Cintura</th>
                    <th className="hidden px-4 py-2.5 font-bold sm:table-cell">Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {[...weights].reverse().map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-2.5 text-muted">{formatDateShort(entry.date)}</td>
                      <td className="px-4 py-2.5 font-semibold text-ink">{formatWeight(entry.weightKg)}</td>
                      <td className="px-4 py-2.5 text-muted">{entry.waistCm ? `${num(entry.waistCm, 1)} cm` : '—'}</td>
                      <td className="hidden px-4 py-2.5 text-muted sm:table-cell">{entry.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => (saving ? undefined : setModalOpen(false))}
        title="Registrar medida"
        subtitle="Anote seu peso atual. Se possível, meça na mesma balança e no mesmo horário."
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" form="weight-form" className="btn btn-primary" disabled={saving}>
              {saving && <Spinner className="h-4 w-4" />}
              Salvar medida
            </button>
          </>
        }
      >
        <form id="weight-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && (
            <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="weight-date">
                Data
              </label>
              <input
                id="weight-date"
                type="date"
                className="input"
                value={form.date}
                max={todayISO()}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="weight-kg">
                Peso (kg)
              </label>
              <input
                id="weight-kg"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="20"
                max="400"
                className="input"
                placeholder="Ex.: 68,4"
                value={form.weightKg}
                onChange={(event) => setForm({ ...form, weightKg: event.target.value })}
                required
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="weight-waist">
              Circunferência da cintura (cm) <span className="font-normal text-muted">· opcional</span>
            </label>
            <input
              id="weight-waist"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="30"
              max="250"
              className="input"
              placeholder="Ex.: 78"
              value={form.waistCm}
              onChange={(event) => setForm({ ...form, waistCm: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="weight-notes">
              Observação <span className="font-normal text-muted">· opcional</span>
            </label>
            <input
              id="weight-notes"
              type="text"
              className="input"
              placeholder="Ex.: medição em jejum"
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
