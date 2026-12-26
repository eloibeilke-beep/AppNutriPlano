import { Router } from 'express';
import { z } from 'zod';
import { db, nowISO } from '../db.js';
import { requireAuth, requireStaff } from '../auth.js';
import {
  getClientRow,
  getFoodRow,
  getPlanRow,
  hydratePlan,
  listPlanRows,
  slotTitle,
  touchPlan,
} from '../helpers.js';
import { SLOT_META, isValidMealsPerDay, slotsFor } from '../mealSlots.js';
import {
  ISODate,
  optionalText,
  parseBody,
  parseId,
  requiredDate,
} from '../validate.js';
import { buildPlanShopping, parseShoppingQuery } from '../shoppingService.js';

const router = Router();
router.use(requireAuth);

const SLOT_KEYS = Object.keys(SLOT_META);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const mealsPerDaySchema = z.coerce
  .number()
  .int('Refeições por dia deve ser um número inteiro.')
  .min(4, 'O plano deve ter entre 4 e 6 refeições por dia.')
  .max(6, 'O plano deve ter entre 4 e 6 refeições por dia.');

function canReadPlan(user, planRow) {
  if (!user || !planRow) return false;
  if (user.role === 'admin') return true;
  // A nutricionista mantém acesso de leitura ao histórico dos cardápios que criou,
  // mesmo depois de o paciente ser transferido; a nova responsável não os enxerga.
  if (user.role === 'nutritionist') return planRow.nutritionistId === user.id;
  // O paciente só pode acessar o cardápio que está ativo no momento.
  if (user.role === 'client') return planRow.clientUserId === user.id && planRow.status === 'active';
  return false;
}

function canEditPlan(user, planRow) {
  if (!user || !planRow) return false;
  if (user.role === 'admin') return true;
  // Só edita quem criou o cardápio e continua sendo a nutricionista atual do paciente.
  return (
    user.role === 'nutritionist' &&
    planRow.nutritionistId === user.id &&
    planRow.clientNutritionistId === user.id
  );
}

function planSummary(plan, user) {
  const canEdit =
    user?.role === 'admin' ||
    (user?.role === 'nutritionist' &&
      plan.nutritionistId === user.id &&
      plan.clientNutritionistId === user.id);
  return {
    id: plan.id,
    clientId: plan.clientId,
    clientName: plan.clientName,
    clientEmail: plan.clientEmail,
    name: plan.name,
    startDate: plan.startDate,
    status: plan.status,
    mealsPerDay: plan.mealsPerDay,
    notes: plan.notes,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    avgTotals: plan.avgTotals,
    activeDays: plan.activeDays,
    totalConfiguredMeals: plan.totalConfiguredMeals,
    canEdit,
    dayOverview: plan.week.map((day) => ({
      weekday: day.weekday,
      mealsCount: day.meals.length,
      totals: day.totals,
    })),
  };
}

/** Middleware que carrega o plano e valida permissão de edição. */
function loadEditablePlan(req, res, next) {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canEditPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  req.planRow = row;
  req.planId = planId;
  return next();
}

function loadMeal(req, res, next) {
  const mealId = parseId(req.params.mealId);
  if (!mealId) return res.status(400).json({ error: 'Refeição inválida.' });
  const meal = db.prepare('SELECT * FROM plan_meals WHERE id = ?').get(mealId);
  if (!meal) return res.status(404).json({ error: 'Refeição não encontrada.' });
  const planRow = getPlanRow(meal.plan_id);
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.meal = meal;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

function loadItem(req, res, next) {
  const itemId = parseId(req.params.itemId);
  if (!itemId) return res.status(400).json({ error: 'Item inválido.' });
  const item = db.prepare('SELECT * FROM plan_meal_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  const meal = db.prepare('SELECT * FROM plan_meals WHERE id = ?').get(item.meal_id);
  const planRow = meal ? getPlanRow(meal.plan_id) : null;
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.item = item;
  req.meal = meal;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

function loadOption(req, res, next) {
  const optionId = parseId(req.params.optionId);
  if (!optionId) return res.status(400).json({ error: 'Opção inválida.' });
  const option = db.prepare('SELECT * FROM plan_meal_options WHERE id = ?').get(optionId);
  if (!option) return res.status(404).json({ error: 'Opção não encontrada.' });
  const planRow = getPlanRow(option.plan_id);
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.option = option;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

function loadOptionItem(req, res, next) {
  const itemId = parseId(req.params.itemId);
  if (!itemId) return res.status(400).json({ error: 'Item inválido.' });
  const item = db.prepare('SELECT * FROM plan_meal_option_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  const option = db.prepare('SELECT * FROM plan_meal_options WHERE id = ?').get(item.option_id);
  const planRow = option ? getPlanRow(option.plan_id) : null;
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.optionItem = item;
  req.option = option;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

/**
 * Garante uma refeição "container" (plan_meals) para cada dia da semana no
 * horário informado. O id dessa refeição é usado para registrar conclusões do
 * paciente mesmo quando o conteúdo vem de uma opção escolhida por ele.
 */
function ensureSlotContainers(planId, slot) {
  const meta = SLOT_META[slot];
  const existing = new Set(
    db
      .prepare('SELECT weekday FROM plan_meals WHERE plan_id = ? AND slot = ?')
      .all(planId, slot)
      .map((row) => row.weekday),
  );
  const insert = db.prepare(
    `INSERT INTO plan_meals (plan_id, weekday, slot, title, time, guidance, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (let weekday = 0; weekday < 7; weekday += 1) {
    if (existing.has(weekday)) continue;
    insert.run(planId, weekday, slot, meta.label, meta.defaultTime, '', meta.sort);
  }
}

/** Remove containers vazios criados automaticamente quando o slot deixa de ter opções. */
function removeOrphanOptionContainers(planId, slot) {
  const remaining = db
    .prepare('SELECT COUNT(*) AS total FROM plan_meal_options WHERE plan_id = ? AND slot = ?')
    .get(planId, slot).total;
  if (remaining > 0) return;
  const meta = SLOT_META[slot];
  db.prepare(
    `DELETE FROM plan_meals
     WHERE plan_id = ? AND slot = ? AND title = ? AND time = ?
       AND (guidance IS NULL OR guidance = '')
       AND NOT EXISTS (SELECT 1 FROM plan_meal_items pmi WHERE pmi.meal_id = plan_meals.id)`,
  ).run(planId, slot, meta.label, meta.defaultTime);
}

function slotHasOptions(planId, slot) {
  return Boolean(
    db
      .prepare('SELECT 1 FROM plan_meal_options WHERE plan_id = ? AND slot = ? LIMIT 1')
      .get(planId, slot),
  );
}

const OPTIONS_LOCK_MESSAGE =
  'Esta refeição tem opções definidas. Edite ou remova as opções para alterar os alimentos dela.';

// ---------- Planos ----------

router.get('/', requireStaff, (req, res) => {
  let clientId = null;
  if (req.query.clientId != null) {
    clientId = parseId(req.query.clientId);
    if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  }
  const rows = listPlanRows(clientId, req.user.id, req.user.role === 'admin');
  const plans = rows
    .map((row) => {
      const plan = hydratePlan(row.id);
      return plan ? planSummary(plan, req.user) : null;
    })
    .filter(Boolean);
  res.json({ plans });
});

router.post('/', requireStaff, (req, res) => {
  const schema = z.object({
    clientId: z.coerce.number().int('Paciente inválido.').positive('Selecione um paciente.'),
    name: z.string().trim().min(2, 'Informe um nome para o cardápio.').max(120),
    startDate: requiredDate,
    mealsPerDay: mealsPerDaySchema,
    status: z.enum(['draft', 'active']).optional().default('draft'),
    notes: optionalText(2000),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const clientRow = getClientRow(data.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (req.user.role !== 'admin' && clientRow.nutritionistId !== req.user.id) {
    return res.status(403).json({ error: 'Acesso negado.' });
  }

  const planId = db.transaction(() => {
    const now = nowISO();
    if (data.status === 'active') {
      db.prepare(
        `UPDATE plans SET status = 'archived', updated_at = ? WHERE client_id = ? AND status = 'active'`,
      ).run(now, clientRow.id);
      db.prepare(`UPDATE clients SET status = 'active' WHERE id = ?`).run(clientRow.id);
    }
    db.prepare('UPDATE clients SET meals_per_day = ? WHERE id = ?').run(data.mealsPerDay, clientRow.id);
    const result = db
      .prepare(
        `INSERT INTO plans (client_id, nutritionist_id, name, start_date, status, meals_per_day, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        clientRow.id,
        clientRow.nutritionistId,
        data.name,
        data.startDate,
        data.status,
        data.mealsPerDay,
        data.notes,
        now,
        now,
      );
    return Number(result.lastInsertRowid);
  })();

  res.status(201).json({ plan: hydratePlan(planId) });
});

router.get('/:id', (req, res) => {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canReadPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  res.json({ plan: hydratePlan(planId) });
});

router.put('/:id', loadEditablePlan, (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2, 'Informe um nome para o cardápio.').max(120).optional(),
    startDate: ISODate.optional(),
    mealsPerDay: mealsPerDaySchema.optional(),
    notes: optionalText(2000).optional(),
    status: z.enum(['active', 'draft', 'archived']).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const current = req.planRow;
  const newMealsPerDay = data.mealsPerDay ?? current.mealsPerDay;
  const newStatus = data.status ?? current.status;
  let removedMeals = 0;

  db.transaction(() => {
    const now = nowISO();

    if (!isValidMealsPerDay(newMealsPerDay)) throw new Error('Configuração de refeições inválida.');
    if (newMealsPerDay !== current.mealsPerDay) {
      const allowed = slotsFor(newMealsPerDay);
      const placeholders = allowed.map(() => '?').join(', ');
      // Slots removidos perdem também as opções e as escolhas dos pacientes.
      db.prepare(`DELETE FROM plan_meal_options WHERE plan_id = ? AND slot NOT IN (${placeholders})`).run(
        current.id,
        ...allowed,
      );
      const info = db
        .prepare(`DELETE FROM plan_meals WHERE plan_id = ? AND slot NOT IN (${placeholders})`)
        .run(current.id, ...allowed);
      removedMeals = info.changes;
      db.prepare('UPDATE clients SET meals_per_day = ? WHERE id = ?').run(newMealsPerDay, current.clientId);
    }

    if (newStatus === 'active' && current.status !== 'active') {
      db.prepare(
        `UPDATE plans SET status = 'archived', updated_at = ? WHERE client_id = ? AND status = 'active' AND id != ?`,
      ).run(now, current.clientId, current.id);
      db.prepare(`UPDATE clients SET status = 'active' WHERE id = ?`).run(current.clientId);
    }

    db.prepare(
      `UPDATE plans SET name = ?, start_date = ?, meals_per_day = ?, notes = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      data.name ?? current.name,
      data.startDate ?? current.startDate,
      newMealsPerDay,
      data.notes ?? current.notes,
      newStatus,
      now,
      current.id,
    );
  })();

  res.json({ plan: hydratePlan(current.id), removedMeals });
});

router.delete('/:id', loadEditablePlan, (req, res) => {
  if (req.planRow.status === 'active') {
    return res.status(409).json({
      error: 'Não é possível excluir um cardápio ativo. Arquive-o ou ative outro cardápio antes.',
    });
  }
  db.prepare('DELETE FROM plans WHERE id = ?').run(req.planId);
  res.json({ ok: true });
});

// ---------- Refeições ----------

router.post('/:id/meals', loadEditablePlan, (req, res) => {
  const schema = z.object({
    weekday: z.coerce.number().int('Dia da semana inválido.').min(0).max(6),
    slot: z.enum(SLOT_KEYS, { message: 'Horário de refeição inválido.' }),
    title: z.string().trim().min(1).max(80).optional(),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const allowed = slotsFor(req.planRow.mealsPerDay);
  if (!allowed.includes(data.slot)) {
    return res.status(400).json({
      error: `O horário "${slotTitle(data.slot)}" não faz parte da configuração de ${req.planRow.mealsPerDay} refeições por dia.`,
    });
  }
  if (slotHasOptions(req.planId, data.slot)) {
    return res.status(409).json({
      error: 'Esta refeição já tem opções definidas. Edite as opções em "Opções do paciente".',
    });
  }
  const existing = db
    .prepare('SELECT id FROM plan_meals WHERE plan_id = ? AND weekday = ? AND slot = ?')
    .get(req.planId, data.weekday, data.slot);
  if (existing) {
    return res.status(409).json({ error: 'Já existe uma refeição neste horário para este dia.' });
  }

  const meta = SLOT_META[data.slot];
  const result = db
    .prepare(
      `INSERT INTO plan_meals (plan_id, weekday, slot, title, time, guidance, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      req.planId,
      data.weekday,
      data.slot,
      data.title || meta.label,
      data.time || meta.defaultTime,
      data.guidance || '',
      meta.sort,
    );
  const plan = touchPlan(req.planId);
  res.status(201).json({ plan, mealId: Number(result.lastInsertRowid) });
});

router.put('/meals/:mealId', loadMeal, (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(1, 'Informe um título para a refeição.').max(80).optional(),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  if (slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  db.prepare('UPDATE plan_meals SET title = ?, time = ?, guidance = ? WHERE id = ?').run(
    data.title ?? req.meal.title,
    data.time ?? req.meal.time,
    data.guidance ?? req.meal.guidance ?? '',
    req.meal.id,
  );
  res.json({ plan: touchPlan(req.planId) });
});

router.delete('/meals/:mealId', loadMeal, (req, res) => {
  if (slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  db.prepare('DELETE FROM plan_meals WHERE id = ?').run(req.meal.id);
  res.json({ plan: touchPlan(req.planId) });
});

// ---------- Itens da refeição ----------

router.post('/meals/:mealId/items', loadMeal, (req, res) => {
  const schema = z.object({
    foodId: z.coerce.number().int('Alimento inválido.').positive('Selecione um alimento.'),
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  if (slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  const food = getFoodRow(data.foodId);
  if (!food) return res.status(404).json({ error: 'Alimento não encontrado.' });

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM plan_meal_items WHERE meal_id = ?')
    .get(req.meal.id).maxOrder;
  db.prepare(
    `INSERT INTO plan_meal_items (meal_id, food_id, amount_g, note, sort_order) VALUES (?, ?, ?, ?, ?)`,
  ).run(req.meal.id, data.foodId, data.amountG, data.note, maxOrder + 1);
  res.status(201).json({ plan: touchPlan(req.planId), mealId: req.meal.id });
});

router.put('/items/:itemId', loadItem, (req, res) => {
  const schema = z.object({
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  if (slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  db.prepare('UPDATE plan_meal_items SET amount_g = ?, note = ? WHERE id = ?').run(
    data.amountG,
    data.note ?? req.item.note ?? '',
    req.item.id,
  );
  res.json({ plan: touchPlan(req.planId) });
});

router.delete('/items/:itemId', loadItem, (req, res) => {
  if (slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  db.prepare('DELETE FROM plan_meal_items WHERE id = ?').run(req.item.id);
  res.json({ plan: touchPlan(req.planId) });
});

// ---------- Opções de refeição (a nutricionista define; o paciente escolhe) ----------

const MAX_OPTIONS_PER_SLOT = 12;

function optionDuplicate(planId, slot, title, ignoreId = null) {
  const row = db
    .prepare(
      `SELECT id FROM plan_meal_options
       WHERE plan_id = ? AND slot = ? AND lower(title) = lower(?) AND id != ?`,
    )
    .get(planId, slot, title, ignoreId ?? -1);
  return Boolean(row);
}

router.post('/:id/options', loadEditablePlan, (req, res) => {
  const schema = z.object({
    slot: z.enum(SLOT_KEYS, { message: 'Horário de refeição inválido.' }),
    title: z.string().trim().min(1, 'Informe um nome para a opção.').max(80),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const allowed = slotsFor(req.planRow.mealsPerDay);
  if (!allowed.includes(data.slot)) {
    return res.status(400).json({
      error: `O horário "${slotTitle(data.slot)}" não faz parte da configuração de ${req.planRow.mealsPerDay} refeições por dia.`,
    });
  }
  const count = db
    .prepare('SELECT COUNT(*) AS total FROM plan_meal_options WHERE plan_id = ? AND slot = ?')
    .get(req.planId, data.slot).total;
  if (count >= MAX_OPTIONS_PER_SLOT) {
    return res.status(409).json({ error: `Cada refeição pode ter até ${MAX_OPTIONS_PER_SLOT} opções.` });
  }
  if (optionDuplicate(req.planId, data.slot, data.title)) {
    return res.status(409).json({ error: 'Já existe uma opção com este nome nesta refeição.' });
  }

  const meta = SLOT_META[data.slot];
  const optionId = db.transaction(() => {
    ensureSlotContainers(req.planId, data.slot);
    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM plan_meal_options WHERE plan_id = ? AND slot = ?')
      .get(req.planId, data.slot).maxOrder;
    const result = db
      .prepare(
        `INSERT INTO plan_meal_options (plan_id, slot, title, time, guidance, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        req.planId,
        data.slot,
        data.title,
        data.time || meta.defaultTime,
        data.guidance || '',
        maxOrder + 1,
      );
    return Number(result.lastInsertRowid);
  })();

  res.status(201).json({ plan: touchPlan(req.planId), optionId });
});

router.put('/options/:optionId', loadOption, (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(1, 'Informe um nome para a opção.').max(80).optional(),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const title = data.title ?? req.option.title;
  if (data.title && optionDuplicate(req.planId, req.option.slot, title, req.option.id)) {
    return res.status(409).json({ error: 'Já existe uma opção com este nome nesta refeição.' });
  }
  const meta = SLOT_META[req.option.slot];
  db.prepare('UPDATE plan_meal_options SET title = ?, time = ?, guidance = ? WHERE id = ?').run(
    title,
    data.time ?? req.option.time ?? meta?.defaultTime ?? '12:00',
    data.guidance ?? req.option.guidance ?? '',
    req.option.id,
  );
  res.json({ plan: touchPlan(req.planId) });
});

router.delete('/options/:optionId', loadOption, (req, res) => {
  const { planId } = req;
  const slot = req.option.slot;
  db.transaction(() => {
    db.prepare('DELETE FROM plan_meal_options WHERE id = ?').run(req.option.id);
    removeOrphanOptionContainers(planId, slot);
  })();
  res.json({ plan: touchPlan(planId) });
});

// ---------- Itens de uma opção ----------

router.post('/options/:optionId/items', loadOption, (req, res) => {
  const schema = z.object({
    foodId: z.coerce.number().int('Alimento inválido.').positive('Selecione um alimento.'),
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  const food = getFoodRow(data.foodId);
  if (!food) return res.status(404).json({ error: 'Alimento não encontrado.' });

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM plan_meal_option_items WHERE option_id = ?')
    .get(req.option.id).maxOrder;
  db.prepare(
    `INSERT INTO plan_meal_option_items (option_id, food_id, amount_g, note, sort_order)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(req.option.id, data.foodId, data.amountG, data.note, maxOrder + 1);
  res.status(201).json({ plan: touchPlan(req.planId), optionId: req.option.id });
});

router.put('/option-items/:itemId', loadOptionItem, (req, res) => {
  const schema = z.object({
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  db.prepare('UPDATE plan_meal_option_items SET amount_g = ?, note = ? WHERE id = ?').run(
    data.amountG,
    data.note ?? req.optionItem.note ?? '',
    req.optionItem.id,
  );
  res.json({ plan: touchPlan(req.planId) });
});

router.delete('/option-items/:itemId', loadOptionItem, (req, res) => {
  db.prepare('DELETE FROM plan_meal_option_items WHERE id = ?').run(req.optionItem.id);
  res.json({ plan: touchPlan(req.planId) });
});

// ---------- Compras do plano ----------

router.get('/:id/shopping', (req, res) => {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canReadPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  if (req.user.role === 'client' && row.status !== 'active') {
    return res.status(403).json({ error: 'Acesso negado.' });
  }

  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });
  res.json(buildPlanShopping(planId, { startDate: query.startDate, days: query.days }));
});

export default router;
