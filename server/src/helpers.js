import { db, nowISO } from './db.js';
import { SLOT_META, SLOT_PRESETS } from './mealSlots.js';
import {
  addDaysISO,
  calcPurchaseForFood,
  formatISODate,
  parseISODate,
  round,
} from './calc.js';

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
    avatarColor: row.avatar_color ?? row.avatarColor ?? 'emerald',
    createdAt: row.created_at ?? row.createdAt,
  };
}

export function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null;
}

const CLIENT_SELECT = `
  SELECT c.id, c.user_id AS userId, u.name, u.email, u.avatar_color AS avatarColor,
         c.nutritionist_id AS nutritionistId, c.phone, c.birth_date AS birthDate, c.sex,
         c.height_cm AS heightCm, c.goal, c.activity_level AS activityLevel,
         c.meals_per_day AS mealsPerDay, c.restrictions, c.notes, c.status,
         c.created_at AS createdAt
  FROM clients c
  JOIN users u ON u.id = c.user_id
`;

export function getClientRow(clientId) {
  return db.prepare(`${CLIENT_SELECT} WHERE c.id = ?`).get(clientId) ?? null;
}

export function listClientRows(nutritionistId, includeAll = false) {
  if (includeAll) {
    return db.prepare(`${CLIENT_SELECT} ORDER BY c.created_at DESC, c.id DESC`).all();
  }
  return db
    .prepare(`${CLIENT_SELECT} WHERE c.nutritionist_id = ? ORDER BY c.created_at DESC, c.id DESC`)
    .all(nutritionistId);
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

const FOOD_SELECT = `
  SELECT id, name, category, unit, unit_weight_g AS unitWeightG,
         cooking_factor AS cookingFactor, correction_factor AS correctionFactor,
         kcal, protein, carbs, fat, fiber, price_per_kg AS pricePerKg,
         price_per_unit AS pricePerUnit, notes
  FROM foods
`;

export function getFoodRow(foodId) {
  return db.prepare(`${FOOD_SELECT} WHERE id = ?`).get(foodId) ?? null;
}

export function listFoodRows() {
  return db.prepare(`${FOOD_SELECT} ORDER BY category COLLATE NOCASE, name COLLATE NOCASE`).all();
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

const PLAN_SELECT = `
  SELECT p.id, p.client_id AS clientId, p.nutritionist_id AS nutritionistId, p.name,
         p.start_date AS startDate, p.status, p.meals_per_day AS mealsPerDay, p.notes,
         p.created_at AS createdAt, p.updated_at AS updatedAt,
         c.user_id AS clientUserId, c.nutritionist_id AS clientNutritionistId,
         c.meals_per_day AS clientDefaultMealsPerDay,
         u.name AS clientName, u.email AS clientEmail
  FROM plans p
  JOIN clients c ON c.id = p.client_id
  JOIN users u ON u.id = c.user_id
`;

export function getPlanRow(planId) {
  return db.prepare(`${PLAN_SELECT} WHERE p.id = ?`).get(planId) ?? null;
}

export function listPlanRows(clientId = null, nutritionistId = null, includeAll = false) {
  const where = [];
  const params = [];
  if (clientId != null) {
    where.push('p.client_id = ?');
    params.push(clientId);
  }
  if (!includeAll && nutritionistId != null) {
    // A nutricionista mantém no histórico os cardápios que são dela, mesmo
    // depois que o paciente é transferido para outra responsável.
    where.push('p.nutritionist_id = ?');
    params.push(nutritionistId);
  }
  const sql = `${PLAN_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE p.status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, p.updated_at DESC, p.id DESC`;
  return db.prepare(sql).all(...params);
}

export function getActivePlanRow(clientId, nutritionistId = null) {
  if (nutritionistId != null) {
    return (
      db
        .prepare(
          `${PLAN_SELECT} WHERE p.client_id = ? AND p.status = 'active' AND p.nutritionist_id = ?
           ORDER BY p.updated_at DESC, p.id DESC LIMIT 1`,
        )
        .get(clientId, nutritionistId) ?? null
    );
  }
  return (
    db
      .prepare(`${PLAN_SELECT} WHERE p.client_id = ? AND p.status = 'active' ORDER BY p.updated_at DESC, p.id DESC LIMIT 1`)
      .get(clientId) ?? null
  );
}

/**
 * Troca a nutricionista responsável pelo paciente sem migrar o cardápio.
 * O plano ativo é arquivado e permanece com a nutricionista anterior; o
 * paciente fica sem plano ativo até a nova responsável publicar um novo.
 */
export function transferClientNutritionist(clientId, nutritionistId) {
  const now = nowISO();
  db.transaction(() => {
    db.prepare('UPDATE clients SET nutritionist_id = ? WHERE id = ?').run(nutritionistId, clientId);
    db.prepare(
      `UPDATE plans SET status = 'archived', updated_at = ?
       WHERE client_id = ? AND status = 'active'`,
    ).run(now, clientId);
  })();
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

export function listPlanChoices(planId) {
  return db
    .prepare(
      `SELECT weekday, slot, week, option_id AS optionId
       FROM plan_meal_choices WHERE plan_id = ?
       ORDER BY weekday, slot, week`,
    )
    .all(planId);
}

function loadPlanOptions(planId) {
  const optionRows = db
    .prepare(
      `SELECT id, plan_id AS planId, slot, title, time, guidance, sort_order AS sortOrder
       FROM plan_meal_options WHERE plan_id = ?
       ORDER BY slot, sort_order, id`,
    )
    .all(planId);
  const bySlot = {};
  if (optionRows.length === 0) return { options: [], bySlot };

  const itemRows = db
    .prepare(
      `SELECT pmoi.id, pmoi.option_id AS optionId, pmoi.food_id AS foodId, pmoi.amount_g AS amountG,
              pmoi.note, pmoi.sort_order AS sortOrder,
              f.name, f.category, f.unit, f.unit_weight_g AS unitWeightG,
              f.cooking_factor AS cookingFactor, f.correction_factor AS correctionFactor,
              f.kcal, f.protein, f.carbs, f.fat, f.fiber,
              f.price_per_kg AS pricePerKg, f.price_per_unit AS pricePerUnit, f.notes AS foodNotes
       FROM plan_meal_option_items pmoi
       JOIN plan_meal_options pmo ON pmo.id = pmoi.option_id
       JOIN foods f ON f.id = pmoi.food_id
       WHERE pmo.plan_id = ?
       ORDER BY pmoi.sort_order, pmoi.id`,
    )
    .all(planId);

  const itemsByOption = new Map();
  for (const itemRow of itemRows) {
    const food = {
      id: itemRow.foodId,
      name: itemRow.name,
      category: itemRow.category,
      unit: itemRow.unit,
      unitWeightG: itemRow.unitWeightG,
      cookingFactor: itemRow.cookingFactor,
      correctionFactor: itemRow.correctionFactor,
      kcal: itemRow.kcal,
      protein: itemRow.protein,
      carbs: itemRow.carbs,
      fat: itemRow.fat,
      fiber: itemRow.fiber,
      pricePerKg: itemRow.pricePerKg,
      pricePerUnit: itemRow.pricePerUnit,
      notes: itemRow.foodNotes,
    };
    const item = {
      id: itemRow.id,
      optionId: itemRow.optionId,
      foodId: itemRow.foodId,
      amountG: itemRow.amountG,
      note: itemRow.note || '',
      food,
      purchasePreview: previewPurchase(food, itemRow.amountG),
    };
    const list = itemsByOption.get(itemRow.optionId) ?? [];
    list.push(item);
    itemsByOption.set(itemRow.optionId, list);
  }

  const options = optionRows.map((optionRow) => {
    const items = itemsByOption.get(optionRow.id) ?? [];
    return {
      id: optionRow.id,
      planId: optionRow.planId,
      slot: optionRow.slot,
      title: optionRow.title,
      time: optionRow.time || '',
      guidance: optionRow.guidance || '',
      sortOrder: optionRow.sortOrder,
      items,
      totals: calcTotals(items),
    };
  });
  for (const option of options) {
    const list = bySlot[option.slot] ?? [];
    list.push(option);
    bySlot[option.slot] = list;
  }
  return { options, bySlot };
}

/**
 * Retorna o cardápio completo (7 dias) com refeições, itens, alimentos e totais.
 *
 * Slots que possuem opções definidas pela nutricionista são resolvidos com a
 * escolha do paciente para a semana solicitada (`week`: 0 = Semana A, 1 = Semana B).
 * Sem escolha registrada para a semana, vale a primeira opção cadastrada.
 */
export function hydratePlan(planId, { week: requestedWeek = 0 } = {}) {
  const row = getPlanRow(planId);
  if (!row) return null;
  const selectedWeek = requestedWeek === 1 ? 1 : 0;

  const mealRows = db
    .prepare(
      `SELECT id, weekday, slot, title, time, guidance, sort_order AS sortOrder
       FROM plan_meals WHERE plan_id = ? ORDER BY weekday, sort_order, id`,
    )
    .all(planId);

  const itemRows = db
    .prepare(
      `SELECT pmi.id, pmi.meal_id AS mealId, pmi.food_id AS foodId, pmi.amount_g AS amountG,
              pmi.note, pmi.sort_order AS sortOrder,
              f.name, f.category, f.unit, f.unit_weight_g AS unitWeightG,
              f.cooking_factor AS cookingFactor, f.correction_factor AS correctionFactor,
              f.kcal, f.protein, f.carbs, f.fat, f.fiber,
              f.price_per_kg AS pricePerKg, f.price_per_unit AS pricePerUnit, f.notes AS foodNotes
       FROM plan_meal_items pmi
       JOIN plan_meals pm ON pm.id = pmi.meal_id
       JOIN foods f ON f.id = pmi.food_id
       WHERE pm.plan_id = ?
       ORDER BY pmi.sort_order, pmi.id`,
    )
    .all(planId);

  const itemsByMeal = new Map();
  for (const itemRow of itemRows) {
    const food = {
      id: itemRow.foodId,
      name: itemRow.name,
      category: itemRow.category,
      unit: itemRow.unit,
      unitWeightG: itemRow.unitWeightG,
      cookingFactor: itemRow.cookingFactor,
      correctionFactor: itemRow.correctionFactor,
      kcal: itemRow.kcal,
      protein: itemRow.protein,
      carbs: itemRow.carbs,
      fat: itemRow.fat,
      fiber: itemRow.fiber,
      pricePerKg: itemRow.pricePerKg,
      pricePerUnit: itemRow.pricePerUnit,
      notes: itemRow.foodNotes,
    };
    const item = {
      id: itemRow.id,
      mealId: itemRow.mealId,
      foodId: itemRow.foodId,
      amountG: itemRow.amountG,
      note: itemRow.note || '',
      food,
      purchasePreview: previewPurchase(food, itemRow.amountG),
    };
    const list = itemsByMeal.get(itemRow.mealId) ?? [];
    list.push(item);
    itemsByMeal.set(itemRow.mealId, list);
  }

  const { options, bySlot: rawOptionsBySlot } = loadPlanOptions(planId);
  const allowedSlots = SLOT_PRESETS[row.mealsPerDay] ?? SLOT_PRESETS[5];
  const optionsBySlot = {};
  for (const slot of allowedSlots) optionsBySlot[slot] = rawOptionsBySlot[slot] ?? [];
  const choices = listPlanChoices(planId);
  const choiceMap = new Map();
  for (const choice of choices) {
    choiceMap.set(`${choice.weekday}:${choice.slot}:${choice.week}`, choice.optionId);
  }

  const week = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    meals: [],
    totals: emptyTotals(),
  }));

  for (const mealRow of mealRows) {
    const slotOptions = optionsBySlot[mealRow.slot] ?? [];
    let meal;
    if (slotOptions.length > 0) {
      const explicitChoice = choiceMap.get(`${mealRow.weekday}:${mealRow.slot}:${selectedWeek}`);
      const chosenId = explicitChoice ?? slotOptions[0].id;
      const matchedIndex = slotOptions.findIndex((option) => option.id === chosenId);
      const optionIndex = matchedIndex >= 0 ? matchedIndex : 0;
      const option = slotOptions[optionIndex];
      const meta = SLOT_META[mealRow.slot];
      meal = {
        id: mealRow.id,
        planId,
        weekday: mealRow.weekday,
        slot: mealRow.slot,
        title: option.title,
        time: option.time || mealRow.time || meta?.defaultTime || '12:00',
        guidance: option.guidance || mealRow.guidance || '',
        sortOrder: mealRow.sortOrder,
        items: option.items,
        totals: option.totals,
        hasOptions: true,
        optionId: option.id,
        optionTitle: option.title,
        optionIndex,
      };
    } else {
      const items = itemsByMeal.get(mealRow.id) ?? [];
      meal = {
        id: mealRow.id,
        planId,
        weekday: mealRow.weekday,
        slot: mealRow.slot,
        title: mealRow.title,
        time: mealRow.time,
        guidance: mealRow.guidance || '',
        sortOrder: mealRow.sortOrder,
        items,
        totals: calcTotals(items),
      };
    }
    week[mealRow.weekday]?.meals.push(meal);
  }

  for (const day of week) {
    day.totals = calcTotals(day.meals.flatMap((meal) => meal.items));
  }

  const dayTotals = week.map((day) => day.totals);
  const activeDays = week.filter((day) => day.meals.length > 0).length;
  const avgTotals = emptyTotals();
  if (activeDays > 0) {
    for (const day of week) {
      if (day.meals.length === 0) continue;
      avgTotals.kcal += day.totals.kcal;
      avgTotals.protein += day.totals.protein;
      avgTotals.carbs += day.totals.carbs;
      avgTotals.fat += day.totals.fat;
      avgTotals.fiber += day.totals.fiber;
    }
    avgTotals.kcal = Math.round(avgTotals.kcal / activeDays);
    avgTotals.protein = round(avgTotals.protein / activeDays, 1);
    avgTotals.carbs = round(avgTotals.carbs / activeDays, 1);
    avgTotals.fat = round(avgTotals.fat / activeDays, 1);
    avgTotals.fiber = round(avgTotals.fiber / activeDays, 1);
  }

  const totalConfiguredMeals = week.reduce((sum, day) => sum + day.meals.length, 0);

  return {
    id: row.id,
    clientId: row.clientId,
    clientName: row.clientName,
    clientEmail: row.clientEmail,
    nutritionistId: row.nutritionistId,
    clientNutritionistId: row.clientNutritionistId,
    name: row.name,
    startDate: row.startDate,
    status: row.status,
    mealsPerDay: row.mealsPerDay,
    notes: row.notes || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    week,
    dayTotals,
    avgTotals,
    activeDays,
    totalConfiguredMeals,
    slots: SLOT_PRESETS[row.mealsPerDay] ?? SLOT_PRESETS[5],
    options,
    optionsBySlot,
    choices,
    hasOptions: options.length > 0,
    weekIndex: selectedWeek,
  };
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

/**
 * Retorna as refeições (com itens/alimentos) de um plano no formato aceito por calcShopping.
 * Slots com opções são emitidos para a Semana A (`week: 0`) e a Semana B (`week: 1`),
 * para que a lista de compras acompanhe a alternância semanal.
 */
export function planMealsForShopping(planId) {
  const plan = hydratePlan(planId, { week: 0 });
  if (!plan) return { plan: null, meals: [] };
  const planB = plan.hasOptions ? hydratePlan(planId, { week: 1 }) : plan;
  const meals = [];
  for (const day of plan.week) {
    const dayB = planB.week[day.weekday];
    for (const meal of day.meals) {
      const items = meal.items.map((item) => ({ amountG: item.amountG, food: item.food }));
      if (meal.hasOptions) {
        meals.push({ weekday: day.weekday, week: 0, items });
        const mealB = dayB?.meals.find((entry) => entry.slot === meal.slot);
        if (mealB) {
          meals.push({
            weekday: day.weekday,
            week: 1,
            items: mealB.items.map((item) => ({ amountG: item.amountG, food: item.food })),
          });
        }
      } else {
        meals.push({ weekday: day.weekday, items });
      }
    }
  }
  return { plan, meals };
}

export function getLatestPlansForClient(clientId) {
  return listPlanRows(clientId, null, true).map((row) => {
    const plan = hydratePlan(row.id);
    return {
      id: plan.id,
      name: plan.name,
      status: plan.status,
      startDate: plan.startDate,
      mealsPerDay: plan.mealsPerDay,
      avgTotals: plan.avgTotals,
      activeDays: plan.activeDays,
      totalConfiguredMeals: plan.totalConfiguredMeals,
      updatedAt: plan.updatedAt,
    };
  });
}

export function getWeightRows(clientId) {
  return db
    .prepare(
      `SELECT id, date, weight_kg AS weightKg, waist_cm AS waistCm, notes
       FROM weight_logs WHERE client_id = ? ORDER BY date ASC, id ASC`,
    )
    .all(clientId);
}

export function countUnreadMessages(clientId, viewerUserId) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total FROM messages
       WHERE client_id = ? AND sender_id != ? AND read_at IS NULL`,
    )
    .get(clientId, viewerUserId);
  return row?.total ?? 0;
}

/**
 * Resumo de um cliente para listas, dashboard e conversas.
 *
 * `viewer` pode ser o usuário autenticado (para filtrar os cardápios pela
 * responsável atual) ou apenas um id (compatibilidade).
 */
export function summarizeClient(row, viewer = null) {
  const client = mapClient(row);
  const today = todayISO();
  const viewerUser = viewer && typeof viewer === 'object' ? viewer : null;
  const viewerUserId = viewerUser ? viewerUser.id : viewer;

  // A nutricionista só enxerga os cardápios criados por ela; a nova
  // responsável não vê o histórico que ficou com a nutricionista anterior.
  let planVisibilitySql = '';
  const planVisibilityParams = [];
  if (viewerUser?.role === 'nutritionist') {
    planVisibilitySql = ' AND nutritionist_id = ?';
    planVisibilityParams.push(viewerUser.id);
  } else if (viewerUser?.role === 'client') {
    planVisibilitySql = " AND status = 'active'";
  }

  const activePlanRow = db
    .prepare(
      `SELECT * FROM plans WHERE client_id = ? AND status = 'active'${planVisibilitySql}
       ORDER BY updated_at DESC, id DESC LIMIT 1`,
    )
    .get(row.id, ...planVisibilityParams);
  const latestPlanRow = db
    .prepare(
      `SELECT * FROM plans WHERE client_id = ?${planVisibilitySql}
       ORDER BY updated_at DESC, id DESC LIMIT 1`,
    )
    .get(row.id, ...planVisibilityParams);

  let adherence7d = null;
  let completed7d = 0;
  let expected7d = 0;
  if (activePlanRow) {
    const rangeStart = addDaysISO(today, -6);
    const planStart = activePlanRow.start_date > rangeStart ? activePlanRow.start_date : rangeStart;
    if (planStart <= today) {
      const first = parseISODate(planStart);
      const last = parseISODate(today);
      const daysCounted = Math.min(7, Math.floor((last - first) / 86400000) + 1);
      expected7d = daysCounted * activePlanRow.meals_per_day;
      const completedRow = db
        .prepare(
          `SELECT COUNT(*) AS total FROM meal_completions mc
           JOIN plan_meals pm ON pm.id = mc.meal_id
           WHERE mc.client_id = ? AND pm.plan_id = ? AND mc.date >= ? AND mc.date <= ?`,
        )
        .get(row.id, activePlanRow.id, planStart, today);
      completed7d = completedRow?.total ?? 0;
      adherence7d = expected7d > 0 ? Math.min(100, Math.round((completed7d / expected7d) * 100)) : 0;
    }
  }

  const logs = db
    .prepare(
      `SELECT date, weight_kg AS weightKg FROM weight_logs
       WHERE client_id = ? ORDER BY date ASC, id ASC`,
    )
    .all(row.id);
  const firstWeight = logs[0] ?? null;
  const currentWeight = logs[logs.length - 1] ?? null;

  const lastMessage = db
    .prepare(
      `SELECT m.body, m.created_at AS createdAt, m.sender_id AS senderId, u.name AS senderName, m.read_at AS readAt
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.client_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT 1`,
    )
    .get(row.id);

  const unreadMessages = viewerUserId != null ? countUnreadMessages(row.id, viewerUserId) : 0;

  return {
    ...client,
    activePlan: activePlanRow
      ? {
          id: activePlanRow.id,
          name: activePlanRow.name,
          status: activePlanRow.status,
          startDate: activePlanRow.start_date,
          mealsPerDay: activePlanRow.meals_per_day,
          avgKcal: null,
        }
      : null,
    latestPlan: latestPlanRow
      ? {
          id: latestPlanRow.id,
          name: latestPlanRow.name,
          status: latestPlanRow.status,
          startDate: latestPlanRow.start_date,
          mealsPerDay: latestPlanRow.meals_per_day,
        }
      : null,
    currentWeightKg: currentWeight ? round(currentWeight.weightKg, 1) : null,
    firstWeightKg: firstWeight ? round(firstWeight.weightKg, 1) : null,
    weightChangeKg:
      currentWeight && firstWeight ? round(currentWeight.weightKg - firstWeight.weightKg, 1) : null,
    lastWeightDate: currentWeight?.date ?? null,
    adherence7d,
    completed7d,
    expected7d,
    unreadMessages,
    lastMessage: lastMessage
      ? {
          body: lastMessage.body,
          createdAt: lastMessage.createdAt,
          senderId: lastMessage.senderId,
          senderName: lastMessage.senderName,
        }
      : null,
  };
}

export function daysBetween(startISO, endISO) {
  const start = parseISODate(startISO);
  const end = parseISODate(endISO);
  return Math.round((end - start) / 86400000);
}

/**
 * Recalcula data de atualização do plano e retorna o plano hidratado.
 */
export function touchPlan(planId) {
  db.prepare('UPDATE plans SET updated_at = ? WHERE id = ?').run(nowISO(), planId);
  return hydratePlan(planId);
}

export function slotTitle(slot) {
  return SLOT_META[slot]?.label ?? 'Refeição';
}
