import type { ClientStatus, Food, PeriodKey, PlanStatus, SlotKey, Totals, Unit } from '../types';

export const WEEKDAYS_FULL = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
];

export const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const WEEKDAYS_LETTER = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
export const WEEKDAYS_PLURAL = [
  'Segundas',
  'Terças',
  'Quartas',
  'Quintas',
  'Sextas',
  'Sábados',
  'Domingos',
];

export const MONTHS_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export type PeriodName = 'Matutino' | 'Meio-dia' | 'Vespertino' | 'Noturno';

export const PERIOD_ORDER: PeriodName[] = ['Matutino', 'Meio-dia', 'Vespertino', 'Noturno'];

export const PERIOD_DESCRIPTIONS: Record<PeriodName, string> = {
  Matutino: 'Para começar o dia com energia',
  'Meio-dia': 'A refeição principal do dia',
  Vespertino: 'Um intervalo para recarregar',
  Noturno: 'Para fechar o dia com leveza',
};

export interface SlotInfo {
  key: SlotKey;
  label: string;
  period: PeriodName;
  defaultTime: string;
  sort: number;
  hint: string;
}

export const SLOT_META: Record<SlotKey, SlotInfo> = {
  breakfast: {
    key: 'breakfast',
    label: 'Café da manhã',
    period: 'Matutino',
    defaultTime: '07:30',
    sort: 0,
    hint: 'A primeira refeição do dia',
  },
  morning_snack: {
    key: 'morning_snack',
    label: 'Lanche da manhã',
    period: 'Matutino',
    defaultTime: '10:00',
    sort: 1,
    hint: 'Lanche leve entre o café e o almoço',
  },
  lunch: {
    key: 'lunch',
    label: 'Almoço',
    period: 'Meio-dia',
    defaultTime: '12:30',
    sort: 2,
    hint: 'A refeição principal',
  },
  afternoon_snack: {
    key: 'afternoon_snack',
    label: 'Lanche da tarde',
    period: 'Vespertino',
    defaultTime: '16:00',
    sort: 3,
    hint: 'Lanche da tarde',
  },
  dinner: {
    key: 'dinner',
    label: 'Jantar',
    period: 'Noturno',
    defaultTime: '19:30',
    sort: 4,
    hint: 'Refeição da noite',
  },
  supper: {
    key: 'supper',
    label: 'Ceia',
    period: 'Noturno',
    defaultTime: '22:00',
    sort: 5,
    hint: 'Última refeição antes de dormir',
  },
};

export const SLOT_PRESETS: Record<number, SlotKey[]> = {
  4: ['breakfast', 'lunch', 'afternoon_snack', 'dinner'],
  5: ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner'],
  6: ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner', 'supper'],
};

export const MEALS_PER_DAY_INFO: Record<number, { title: string; description: string; slots: string }> = {
  4: {
    title: '4 refeições',
    description: 'Rotina mais enxuta, sem lanches intermediários.',
    slots: 'Café da manhã, almoço, lanche da tarde e jantar.',
  },
  5: {
    title: '5 refeições',
    description: 'Equilíbrio entre regularidade e praticidade.',
    slots: 'Café da manhã, lanche da manhã, almoço, lanche da tarde e jantar.',
  },
  6: {
    title: '6 refeições',
    description: 'Para quem precisa de mais fracionamento.',
    slots: 'Café da manhã, lanche da manhã, almoço, lanche da tarde, jantar e ceia.',
  },
};

export const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string; days: number; hint: string }> = [
  { key: 'weekly', label: 'Semanal', days: 7, hint: '7 dias' },
  { key: 'biweekly', label: 'Quinzenal', days: 14, hint: '14 dias' },
  { key: 'monthly', label: 'Mensal', days: 30, hint: '30 dias' },
];

export const FOOD_CATEGORIES = [
  'Grãos e cereais',
  'Leguminosas',
  'Proteínas',
  'Hortaliças',
  'Frutas',
  'Laticínios',
  'Padaria',
  'Gorduras e oleaginosas',
  'Bebidas',
  'Outros',
];

export const AVATAR_CLASSES: Record<string, string> = {
  emerald: 'bg-emerald-100 text-emerald-800',
  orange: 'bg-orange-100 text-orange-800',
  sky: 'bg-sky-100 text-sky-800',
  violet: 'bg-violet-100 text-violet-800',
  rose: 'bg-rose-100 text-rose-800',
  amber: 'bg-amber-100 text-amber-800',
  teal: 'bg-teal-100 text-teal-800',
  lime: 'bg-lime-100 text-lime-800',
};

export const AVATAR_SOLID_CLASSES: Record<string, string> = {
  emerald: 'bg-emerald-700',
  orange: 'bg-orange-500',
  sky: 'bg-sky-600',
  violet: 'bg-violet-600',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  teal: 'bg-teal-600',
  lime: 'bg-lime-600',
};

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlFormatterCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

export function brl(value: number | null | undefined, compact = false): string {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return compact ? brlFormatterCompact.format(value) : brlFormatter.format(value);
}

export function num(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatGrams(value: number, digits = 0): string {
  if (value >= 1000) return `${num(value / 1000, value % 1000 === 0 ? 1 : 2)} kg`;
  return `${num(value, digits)} g`;
}

export function formatMl(value: number, digits = 0): string {
  if (value >= 1000) return `${num(value / 1000, value % 1000 === 0 ? 1 : 2)} L`;
  return `${num(value, digits)} ml`;
}

export function formatQuantity(qty: number, unit: Unit, digits = 0): string {
  if (unit === 'un') return `${num(qty, 0)} ${qty === 1 ? 'un' : 'un'}`;
  if (unit === 'ml') return formatMl(qty, digits);
  return formatGrams(qty, digits);
}

export function formatFoodAmount(amountG: number): string {
  return `${num(amountG, amountG % 1 === 0 ? 0 : 1)} g`;
}

export function formatWeight(kg: number | null | undefined): string {
  if (kg == null) return '—';
  return `${num(kg, 1)} kg`;
}

export function formatDecimal(value: number, digits = 2): string {
  return num(value, digits);
}

export function formatSigned(value: number | null | undefined, digits = 1, unit = 'kg'): string {
  if (value == null) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${num(Math.abs(value), digits)} ${unit}`;
}

// ---------------------------------------------------------------------------
// Datas (sempre no fuso local, formato AAAA-MM-DD)
// ---------------------------------------------------------------------------

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** 0 = segunda ... 6 = domingo */
export function weekdayFromISO(iso: string): number {
  return (parseISODate(iso).getDay() + 6) % 7;
}

export function startOfWeekISO(iso = todayISO()): string {
  return addDaysISO(iso, -weekdayFromISO(iso));
}

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const date = parseISODate(iso);
  return `${String(date.getDate()).padStart(2, '0')} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function formatDateMedium(iso: string): string {
  if (!iso) return '—';
  const date = parseISODate(iso);
  return `${date.getDate()} de ${MONTHS_SHORT[date.getMonth()]}. de ${date.getFullYear()}`;
}

export function formatDateNumeric(iso: string): string {
  if (!iso) return '—';
  const date = parseISODate(iso);
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

export function formatDateLong(iso: string): string {
  if (!iso) return '';
  const date = parseISODate(iso);
  const weekday = WEEKDAYS_FULL[weekdayFromISO(iso)].toLowerCase();
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(date);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${date.getDate()} de ${month}`;
}

export function formatPeriodRange(startISO: string, days: number): string {
  const end = addDaysISO(startISO, days - 1);
  const start = parseISODate(startISO);
  const endDate = parseISODate(end);
  const startLabel = `${String(start.getDate()).padStart(2, '0')} ${MONTHS_SHORT[start.getMonth()]}`;
  const endLabel = `${String(endDate.getDate()).padStart(2, '0')} ${MONTHS_SHORT[endDate.getMonth()]}`;
  const sameYear = start.getFullYear() === endDate.getFullYear();
  return sameYear
    ? `${startLabel} – ${endLabel} de ${endDate.getFullYear()}`
    : `${startLabel} ${start.getFullYear()} – ${endLabel} ${endDate.getFullYear()}`;
}

export function formatTime(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function formatRelative(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  return formatDateShort(isoDateTime.slice(0, 10));
}

export function greetingFor(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return 'Boa noite';
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

// ---------------------------------------------------------------------------
// Pessoas
// ---------------------------------------------------------------------------

export function greetingName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (/^(dra?\.?|doutora|doutor)$/i.test(parts[0] || '')) {
    return parts.slice(0, 2).join(' ');
  }
  return parts[0] || '';
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || '';
}

export function initials(name: string): string {
  const skip = new Set(['dra', 'dr', 'doutora', 'doutor', 'de', 'da', 'do', 'dos', 'das', 'e']);
  const parts = name
    .replace(/[.]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((part) => !skip.has(part.toLowerCase()));
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm) return null;
  const h = heightCm / 100;
  return Math.round((weightKg / (h * h)) * 10) / 10;
}

export function bmiLabel(value: number | null): string {
  if (value == null) return '';
  if (value < 18.5) return 'Abaixo do peso';
  if (value < 25) return 'Eutrofia';
  if (value < 30) return 'Sobrepeso';
  if (value < 35) return 'Obesidade grau I';
  if (value < 40) return 'Obesidade grau II';
  return 'Obesidade grau III';
}

export const CLIENT_STATUS_META: Record<ClientStatus, { label: string; className: string; dot: string }> = {
  active: { label: 'Em acompanhamento', className: 'bg-brand-50 text-brand-800 border-brand-200', dot: 'bg-brand-500' },
  onboarding: { label: 'Em preparação', className: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  inactive: { label: 'Inativo', className: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
};

export const PLAN_STATUS_META: Record<PlanStatus, { label: string; className: string; dot: string }> = {
  active: { label: 'Ativo', className: 'bg-brand-50 text-brand-800 border-brand-200', dot: 'bg-brand-500' },
  draft: { label: 'Rascunho', className: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  archived: { label: 'Arquivado', className: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
};

export const PLANS_STATUS_ORDER: PlanStatus[] = ['active', 'draft', 'archived'];

// ---------------------------------------------------------------------------
// Cálculo de compras (mesma regra do servidor) — usado em previews
// ---------------------------------------------------------------------------

export interface PurchasePreviewResult {
  rawCleanG: number;
  grossG: number;
  purchaseQty: number;
  purchaseUnit: Unit;
  purchaseWeightG: number;
  cost: number;
}

export function previewPurchase(food: Food, amountG: number): PurchasePreviewResult {
  const cooked = Number(amountG) || 0;
  const cookingFactor = food.cookingFactor > 0 ? food.cookingFactor : 1;
  const correctionFactor = food.correctionFactor > 0 ? food.correctionFactor : 1;
  const rawCleanG = cooked / cookingFactor;
  const grossG = rawCleanG * correctionFactor;

  if (food.unit === 'un') {
    const unitWeight = food.unitWeightG && food.unitWeightG > 0 ? food.unitWeightG : 100;
    const purchaseQty = cooked > 0 ? Math.max(1, Math.ceil(grossG / unitWeight - 1e-9)) : 0;
    return {
      rawCleanG,
      grossG,
      purchaseQty,
      purchaseUnit: 'un',
      purchaseWeightG: purchaseQty * unitWeight,
      cost: purchaseQty * (food.pricePerUnit || 0),
    };
  }
  const purchaseQty = cooked > 0 ? Math.max(1, Math.ceil(grossG - 1e-9)) : 0;
  return {
    rawCleanG,
    grossG,
    purchaseQty,
    purchaseUnit: food.unit,
    purchaseWeightG: purchaseQty,
    cost: (purchaseQty / 1000) * (food.pricePerKg || 0),
  };
}

export function addTotals(a: Totals, b: Totals): Totals {
  return {
    kcal: a.kcal + b.kcal,
    protein: Math.round((a.protein + b.protein) * 10) / 10,
    carbs: Math.round((a.carbs + b.carbs) * 10) / 10,
    fat: Math.round((a.fat + b.fat) * 10) / 10,
    fiber: Math.round((a.fiber + b.fiber) * 10) / 10,
  };
}

export function zeroTotals(): Totals {
  return { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
}

export function clampPercent(value: number, max = 100): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, value));
}

export function pct(value: number, total: number): number {
  if (!total) return 0;
  return clampPercent(Math.round((value / total) * 100));
}
