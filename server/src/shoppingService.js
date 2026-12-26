import { planMealsForShopping } from './repo.js';
import { calcShopping, formatISODate } from './calc.js';
import { isValidISODate } from './validate.js';

export const PERIOD_DAYS = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
};

export function resolvePeriodDays({ period, days }) {
  if (period && PERIOD_DAYS[period]) return PERIOD_DAYS[period];
  if (days != null) {
    const parsed = Number(days);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 366) return parsed;
  }
  return null;
}

export function parseShoppingQuery(query) {
  const startDate = query.start ? String(query.start) : formatISODate(new Date());
  if (!isValidISODate(startDate)) {
    return { error: 'Data de início inválida. Use o formato AAAA-MM-DD.' };
  }
  const days = resolvePeriodDays({ period: query.period, days: query.days });
  if (!days) {
    return {
      error: 'Período inválido. Use weekly (7), biweekly (14), monthly (30) ou days entre 1 e 366.',
    };
  }
  return { startDate, days };
}

export async function buildPlanShopping(planId, { startDate, days }) {
  const { plan, meals } = await planMealsForShopping(planId);
  if (!plan) return null;
  // A alternância Semana A/B acompanha a data de início do plano.
  const shopping = calcShopping(meals, { startDate, days, anchorDate: plan.startDate });
  return {
    plan: {
      id: plan.id,
      name: plan.name,
      status: plan.status,
      clientId: plan.clientId,
      clientName: plan.clientName,
    },
    ...shopping,
  };
}
