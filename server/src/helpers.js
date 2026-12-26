import { SLOT_META, SLOT_PRESETS } from './mealSlots.js';
import {
  calcPurchaseForFood,
  formatISODate,
  parseISODate,
  round,
} from './calc.js';

/**
 * Funções puras de domínio/mapeamento. Toda leitura e gravação de dados fica no
 * repositório (`repo.js`), que usa o Cloud Firestore (ou o backend em memória).
 */

export const AVATAR_COLORS = ['emerald', 'orange', 'sky', 'violet', 'rose', 'amber', 'teal', 'lime'];

export function todayISO() {
  return formatISODate(new Date());
}

export function ageFromBirthDate(birthDate) {
  if (!birthDate) return null;
  let birth;
  try {
    birth = parseISODate(birthDate);
  } catch {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    avatarColor: row.avatarColor ?? row.avatar_color ?? 'emerald',
    createdAt: row.createdAt ?? row.created_at,
  };
}

export function mapClient(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    avatarColor: row.avatarColor || 'emerald',
    nutritionistId: row.nutritionistId,
    phone: row.phone || '',
    birthDate: row.birthDate || '',
    sex: row.sex || '',
    heightCm: row.heightCm ?? null,
    goal: row.goal || '',
    activityLevel: row.activityLevel || '',
    mealsPerDay: row.mealsPerDay,
    restrictions: row.restrictions || '',
    notes: row.notes || '',
    status: row.status,
    createdAt: row.createdAt,
    age: ageFromBirthDate(row.birthDate),
  };
}

export function mapPlanRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    clientId: row.clientId,
    nutritionistId: row.nutritionistId,
    name: row.name,
    startDate: row.startDate,
    status: row.status,
    mealsPerDay: row.mealsPerDay,
    notes: row.notes || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    clientName: row.clientName,
    clientEmail: row.clientEmail,
    clientUserId: row.clientUserId,
    clientNutritionistId: row.clientNutritionistId,
    clientDefaultMealsPerDay: row.clientDefaultMealsPerDay,
  };
}

export function calcTotals(items) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const item of items) {
    const factor = Number(item.amountG) / 100;
    const food = item.food;
    totals.kcal += factor * (Number(food.kcal) || 0);
    totals.protein += factor * (Number(food.protein) || 0);
    totals.carbs += factor * (Number(food.carbs) || 0);
    totals.fat += factor * (Number(food.fat) || 0);
    totals.fiber += factor * (Number(food.fiber) || 0);
  }
  return {
    kcal: Math.round(totals.kcal),
    protein: round(totals.protein, 1),
    carbs: round(totals.carbs, 1),
    fat: round(totals.fat, 1),
    fiber: round(totals.fiber, 1),
  };
}

export function emptyTotals() {
  return { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
}

export function previewPurchase(food, amountG) {
  if (!food) return null;
  const result = calcPurchaseForFood(food, Number(amountG) || 0);
  return {
    rawCleanG: round(result.rawCleanG, 2),
    grossG: round(result.grossG, 2),
    purchaseQty: result.purchaseQty,
    purchaseUnit: result.purchaseUnit,
    purchaseWeightG: round(result.purchaseWeightG, 2),
    cost: round(result.cost, 2),
  };
}

export function daysBetween(startISO, endISO) {
  const start = parseISODate(startISO);
  const end = parseISODate(endISO);
  return Math.round((end - start) / 86400000);
}

export function slotTitle(slot) {
  return SLOT_META[slot]?.label ?? 'Refeição';
}

export { SLOT_META, SLOT_PRESETS };
