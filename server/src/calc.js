import { isoWeekday } from './mealSlots.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EPSILON = 1e-9;

export const CATEGORY_ORDER = [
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

export function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

export function parseISODate(iso) {
  if (typeof iso !== 'string' || !DATE_RE.test(iso)) {
    throw new Error('Data inválida. Use o formato AAAA-MM-DD.');
  }
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new Error('Data inválida.');
  }
  return date;
}

export function formatISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso, amount) {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + amount);
  return formatISODate(date);
}

/** Índice absoluto do dia (em dias desde 1970-01-01), imune a fuso/horário de verão. */
function dayIndexFromISO(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

/**
 * Alternância semanal do plano: 0 = Semana A, 1 = Semana B.
 * A semana que contém a data de início do plano é a Semana A; a cada 7 dias
 * a semana seguinte alterna automaticamente (A, B, A, B...).
 */
export function weekParityForDate(anchorDate, dateISO) {
  const anchorIdx = dayIndexFromISO(anchorDate);
  const dateIdx = dayIndexFromISO(dateISO);
  const weekIndex = Math.max(0, Math.floor((dateIdx - anchorIdx) / 7));
  return weekIndex % 2;
}

/**
 * Conta quantas vezes cada dia da semana (0=segunda ... 6=domingo) aparece
 * no período [startDate, startDate + days - 1].
 */
export function countWeekdays(startDate, days) {
  const start = parseISODate(startDate);
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  for (let i = 0; i < days; i += 1) {
    counts[isoWeekday(cursor.getDay())] += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return {
    counts,
    endDate: addDaysISO(startDate, days - 1),
  };
}

/**
 * Calcula a quantidade de compra de um alimento para um total pronto/consumido.
 *
 * Peso pronto (no prato) = soma das porções dos cardápios no período
 * Peso cru limpo         = peso pronto ÷ fator de cocção (rendimento)
 * Peso bruto             = peso cru limpo × fator de correção (perdas de pré-preparo)
 *
 * Alimentos vendidos por unidade são arredondados para cima em unidades inteiras.
 */
export function calcPurchaseForFood(food, cookedG) {
  const cookingFactor = Number(food.cookingFactor) > 0 ? Number(food.cookingFactor) : 1;
  const correctionFactor = Number(food.correctionFactor) > 0 ? Number(food.correctionFactor) : 1;
  const rawCleanG = cookedG / cookingFactor;
  const grossG = rawCleanG * correctionFactor;

  let purchaseQty;
  let purchaseUnit = food.unit;
  let purchaseWeightG;
  let cost;

  if (food.unit === 'un') {
    const unitWeightG = Number(food.unitWeightG) > 0 ? Number(food.unitWeightG) : 0;
    if (unitWeightG > 0) {
      purchaseQty = Math.max(1, Math.ceil(grossG / unitWeightG - EPSILON));
      purchaseWeightG = purchaseQty * unitWeightG;
    } else {
      // Sem peso por unidade cadastrado: trata como 100 g por unidade.
      purchaseQty = Math.max(1, Math.ceil(grossG / 100 - EPSILON));
      purchaseWeightG = purchaseQty * 100;
    }
    purchaseUnit = 'un';
    cost = purchaseQty * (Number(food.pricePerUnit) || 0);
  } else {
    const qty = Math.max(1, Math.ceil(grossG - EPSILON));
    purchaseQty = qty;
    purchaseUnit = food.unit;
    purchaseWeightG = qty;
    cost = (qty / 1000) * (Number(food.pricePerKg) || 0);
  }

  return {
    rawCleanG,
    grossG,
    purchaseQty,
    purchaseUnit,
    purchaseWeightG,
    cost,
  };
}

/**
 * @param {Array<{weekday:number, week?:number, items:Array<{amountG:number, food:object}>}>} planMeals
 *   `week` (0 = Semana A, 1 = Semana B) é opcional. Quando presente, a refeição
 *   só é contada nas ocorrências daquela semana (alternância a partir de anchorDate).
 * @param {{startDate:string, days:number, anchorDate?:string}} options
 */
export function calcShopping(planMeals, { startDate, days, anchorDate = startDate }) {
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    throw new Error('Período inválido. Informe entre 1 e 366 dias.');
  }
  const { counts, endDate } = countWeekdays(startDate, days);
  // Valida a data âncora (usada para alternar Semana A / Semana B).
  parseISODate(anchorDate);
  const startIdx = dayIndexFromISO(startDate);
  const anchorIdx = dayIndexFromISO(anchorDate);
  const weekCounts = Array.from({ length: 7 }, () => [0, 0]);
  const cursor = parseISODate(startDate);
  for (let i = 0; i < days; i += 1) {
    const weekday = isoWeekday(cursor.getDay());
    const weekIndex = Math.max(0, Math.floor((startIdx + i - anchorIdx) / 7));
    weekCounts[weekday][weekIndex % 2] += 1;
    cursor.setDate(cursor.getDate() + 1);
  }

  const byFood = new Map();
  const nutrition = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  let totalMeals = 0;

  for (const meal of planMeals) {
    const occurrences =
      meal.week === 0 || meal.week === 1
        ? (weekCounts[meal.weekday]?.[meal.week] ?? 0)
        : (counts[meal.weekday] ?? 0);
    if (!occurrences) continue;
    totalMeals += occurrences;
    for (const item of meal.items) {
      const food = item.food;
      if (!food) continue;
      const cooked = Number(item.amountG) * occurrences;
      if (!Number.isFinite(cooked) || cooked <= 0) continue;

      let entry = byFood.get(food.id);
      if (!entry) {
        entry = { food, cookedG: 0 };
        byFood.set(food.id, entry);
      }
      entry.cookedG += cooked;

      nutrition.kcal += (cooked * (Number(food.kcal) || 0)) / 100;
      nutrition.protein += (cooked * (Number(food.protein) || 0)) / 100;
      nutrition.carbs += (cooked * (Number(food.carbs) || 0)) / 100;
      nutrition.fat += (cooked * (Number(food.fat) || 0)) / 100;
      nutrition.fiber += (cooked * (Number(food.fiber) || 0)) / 100;
    }
  }

  const items = [];
  for (const { food, cookedG } of byFood.values()) {
    const result = calcPurchaseForFood(food, cookedG);
    items.push({
      foodId: food.id,
      name: food.name,
      category: food.category || 'Outros',
      unit: food.unit,
      cookedG: round(cookedG, 2),
      rawCleanG: round(result.rawCleanG, 2),
      grossG: round(result.grossG, 2),
      cookingFactor: Number(food.cookingFactor) || 1,
      correctionFactor: Number(food.correctionFactor) || 1,
      unitWeightG: food.unitWeightG ?? null,
      purchaseQty: result.purchaseQty,
      purchaseUnit: result.purchaseUnit,
      purchaseWeightG: round(result.purchaseWeightG, 2),
      pricePerKg: food.pricePerKg ?? null,
      pricePerUnit: food.pricePerUnit ?? null,
      cost: round(result.cost, 2),
    });
  }

  const categoryRank = (category) => {
    const index = CATEGORY_ORDER.indexOf(category);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };
  items.sort((a, b) => {
    const diff = categoryRank(a.category) - categoryRank(b.category);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  const totalCost = items.reduce((sum, item) => sum + item.cost, 0);
  const totalPurchaseWeightG = items.reduce((sum, item) => sum + item.purchaseWeightG, 0);
  const totalCookedG = items.reduce((sum, item) => sum + item.cookedG, 0);
  const totalRawCleanG = items.reduce((sum, item) => sum + item.rawCleanG, 0);
  const totalUnits = items
    .filter((item) => item.purchaseUnit === 'un')
    .reduce((sum, item) => sum + item.purchaseQty, 0);

  return {
    startDate,
    endDate,
    days,
    weekdayCounts: counts,
    items,
    summary: {
      totalItems: items.length,
      totalMeals,
      totalCost: round(totalCost, 2),
      costPerDay: round(totalCost / days, 2),
      totalPurchaseWeightG: round(totalPurchaseWeightG, 2),
      totalCookedG: round(totalCookedG, 2),
      totalRawCleanG: round(totalRawCleanG, 2),
      totalUnits,
      avgKcalPerDay: round(nutrition.kcal / days, 0),
      avgProteinPerDay: round(nutrition.protein / days, 1),
      avgCarbsPerDay: round(nutrition.carbs / days, 1),
      avgFatPerDay: round(nutrition.fat / days, 1),
      avgFiberPerDay: round(nutrition.fiber / days, 1),
    },
  };
}
