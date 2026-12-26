import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireStaff } from '../auth.js';
import { slotTitle } from '../helpers.js';
import {
  createMealItemRecord,
  createMealOptionRecord,
  createMealRecord,
  createOptionItemRecord,
  createPlanForClient,
  deleteMealCascade,
  deleteMealItemRecord,
  deleteMealOptionCascade,
  deleteOptionItemRecord,
  deletePlanCascade,
  getClientRow,
  getFoodRow,
  getItemRow,
  getMealRow,
  getOptionItemRow,
  getOptionRow,
  getPlanRow,
  hydratePlan,
  listPlanItemsRaw,
  listPlanMealsRaw,
  listPlanOptionsRaw,
  listPlanRows,
  slotHasOptions,
  touchPlan,
  updateMealItemRecord,
  updateMealOptionRecord,
  updateMealRecord,
  updateOptionItemRecord,
  updatePlanRecord,
} from '../repo.js';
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
async function loadEditablePlan(req, res, next) {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = await getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canEditPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  req.planRow = row;
  req.planId = planId;
  return next();
}

async function loadMeal(req, res, next) {
  const mealId = parseId(req.params.mealId);
  if (!mealId) return res.status(400).json({ error: 'Refeição inválida.' });
  const meal = await getMealRow(mealId);
  if (!meal) return res.status(404).json({ error: 'Refeição não encontrada.' });
  const planRow = await getPlanRow(meal.planId);
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.meal = meal;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

async function loadItem(req, res, next) {
  const itemId = parseId(req.params.itemId);
  if (!itemId) return res.status(400).json({ error: 'Item inválido.' });
  const item = await getItemRow(itemId);
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  const meal = await getMealRow(item.mealId);
  const planRow = meal ? await getPlanRow(meal.planId) : null;
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.item = item;
  req.meal = meal;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

async function loadOption(req, res, next) {
  const optionId = parseId(req.params.optionId);
  if (!optionId) return res.status(400).json({ error: 'Opção inválida.' });
  const option = await getOptionRow(optionId);
  if (!option) return res.status(404).json({ error: 'Opção não encontrada.' });
  const planRow = await getPlanRow(option.planId);
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.option = option;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

async function loadOptionItem(req, res, next) {
  const itemId = parseId(req.params.itemId);
  if (!itemId) return res.status(400).json({ error: 'Item inválido.' });
  const item = await getOptionItemRow(itemId);
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  const option = await getOptionRow(item.optionId);
  const planRow = option ? await getPlanRow(option.planId) : null;
  if (!planRow || !canEditPlan(req.user, planRow)) return res.status(403).json({ error: 'Acesso negado.' });
  req.optionItem = item;
  req.option = option;
  req.planRow = planRow;
  req.planId = planRow.id;
  return next();
}

const OPTIONS_LOCK_MESSAGE =
  'Esta refeição tem opções definidas. Edite ou remova as opções para alterar os alimentos dela.';

// ---------- Planos ----------

router.get('/', requireStaff, async (req, res) => {
  let clientId = null;
  if (req.query.clientId != null) {
    clientId = parseId(req.query.clientId);
    if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  }
  const rows = await listPlanRows(clientId, req.user.id, req.user.role === 'admin');
  const plans = (
    await Promise.all(
      rows.map(async (row) => {
        const plan = await hydratePlan(row.id);
        return plan ? planSummary(plan, req.user) : null;
      }),
    )
  ).filter(Boolean);
  res.json({ plans });
});

router.post('/', requireStaff, async (req, res) => {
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

  const clientRow = await getClientRow(data.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (req.user.role !== 'admin' && clientRow.nutritionistId !== req.user.id) {
    return res.status(403).json({ error: 'Acesso negado.' });
  }

  const planId = await createPlanForClient(clientRow, data);
  res.status(201).json({ plan: await hydratePlan(planId) });
});

router.get('/:id', async (req, res) => {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = await getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canReadPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  res.json({ plan: await hydratePlan(planId) });
});

router.put('/:id', loadEditablePlan, async (req, res) => {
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
  if (!isValidMealsPerDay(newMealsPerDay)) {
    return res.status(400).json({ error: 'Configuração de refeições inválida.' });
  }

  const { removedMeals } = await updatePlanRecord(current, data);
  res.json({ plan: await hydratePlan(current.id), removedMeals });
});

router.delete('/:id', loadEditablePlan, async (req, res) => {
  if (req.planRow.status === 'active') {
    return res.status(409).json({
      error: 'Não é possível excluir um cardápio ativo. Arquive-o ou ative outro cardápio antes.',
    });
  }
  await deletePlanCascade(req.planId);
  res.json({ ok: true });
});

// ---------- Refeições ----------

router.post('/:id/meals', loadEditablePlan, async (req, res) => {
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
  if (await slotHasOptions(req.planId, data.slot)) {
    return res.status(409).json({
      error: 'Esta refeição já tem opções definidas. Edite as opções em "Opções do paciente".',
    });
  }
  const meals = await listPlanMealsRaw(req.planId);
  const existing = meals.find(
    (meal) => meal.weekday === data.weekday && meal.slot === data.slot,
  );
  if (existing) {
    return res.status(409).json({ error: 'Já existe uma refeição neste horário para este dia.' });
  }

  const meta = SLOT_META[data.slot];
  const mealId = await createMealRecord(req.planId, data, meta);
  const plan = await touchPlan(req.planId);
  res.status(201).json({ plan, mealId });
});

router.put('/meals/:mealId', loadMeal, async (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(1, 'Informe um título para a refeição.').max(80).optional(),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  if (await slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  await updateMealRecord(req.meal, data);
  res.json({ plan: await touchPlan(req.planId) });
});

router.delete('/meals/:mealId', loadMeal, async (req, res) => {
  if (await slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  await deleteMealCascade(req.meal);
  res.json({ plan: await touchPlan(req.planId) });
});

// ---------- Itens da refeição ----------

router.post('/meals/:mealId/items', loadMeal, async (req, res) => {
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
  if (await slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  const food = await getFoodRow(data.foodId);
  if (!food) return res.status(404).json({ error: 'Alimento não encontrado.' });

  await createMealItemRecord(req.meal, data);
  res.status(201).json({ plan: await touchPlan(req.planId), mealId: req.meal.id });
});

router.put('/items/:itemId', loadItem, async (req, res) => {
  const schema = z.object({
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  if (await slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  await updateMealItemRecord(req.item, data);
  res.json({ plan: await touchPlan(req.planId) });
});

router.delete('/items/:itemId', loadItem, async (req, res) => {
  if (await slotHasOptions(req.planId, req.meal.slot)) {
    return res.status(409).json({ error: OPTIONS_LOCK_MESSAGE });
  }
  await deleteMealItemRecord(req.item);
  res.json({ plan: await touchPlan(req.planId) });
});

// ---------- Opções de refeição (a nutricionista define; o paciente escolhe) ----------

const MAX_OPTIONS_PER_SLOT = 12;

async function optionDuplicate(planId, slot, title, ignoreId = null) {
  const options = await listPlanOptionsRaw(planId);
  const target = String(title || '').trim().toLowerCase();
  return options.some(
    (option) =>
      option.slot === slot &&
      option.id !== Number(ignoreId ?? -1) &&
      String(option.title || '').trim().toLowerCase() === target,
  );
}

router.post('/:id/options', loadEditablePlan, async (req, res) => {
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
  const options = await listPlanOptionsRaw(req.planId);
  const slotOptions = options.filter((option) => option.slot === data.slot);
  if (slotOptions.length >= MAX_OPTIONS_PER_SLOT) {
    return res.status(409).json({ error: `Cada refeição pode ter até ${MAX_OPTIONS_PER_SLOT} opções.` });
  }
  if (await optionDuplicate(req.planId, data.slot, data.title)) {
    return res.status(409).json({ error: 'Já existe uma opção com este nome nesta refeição.' });
  }

  const meta = SLOT_META[data.slot];
  const maxOrder = slotOptions.reduce(
    (max, option) => Math.max(max, Number(option.sortOrder) || 0),
    0,
  );
  const optionId = await createMealOptionRecord(req.planRow, data, maxOrder + 1, meta);
  res.status(201).json({ plan: await touchPlan(req.planId), optionId });
});

router.put('/options/:optionId', loadOption, async (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(1, 'Informe um nome para a opção.').max(80).optional(),
    time: z.string().regex(TIME_RE, 'Horário inválido. Use HH:MM.').optional(),
    guidance: optionalText(500).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const title = data.title ?? req.option.title;
  if (data.title && (await optionDuplicate(req.planId, req.option.slot, title, req.option.id))) {
    return res.status(409).json({ error: 'Já existe uma opção com este nome nesta refeição.' });
  }
  const meta = SLOT_META[req.option.slot];
  await updateMealOptionRecord(req.option, {
    title,
    time: data.time ?? req.option.time ?? meta?.defaultTime ?? '12:00',
    guidance: data.guidance ?? req.option.guidance ?? '',
  });
  res.json({ plan: await touchPlan(req.planId) });
});

router.delete('/options/:optionId', loadOption, async (req, res) => {
  const { planId } = req;
  await deleteMealOptionCascade(req.planRow, req.option);
  res.json({ plan: await touchPlan(planId) });
});

// ---------- Itens de uma opção ----------

router.post('/options/:optionId/items', loadOption, async (req, res) => {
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
  const food = await getFoodRow(data.foodId);
  if (!food) return res.status(404).json({ error: 'Alimento não encontrado.' });

  await createOptionItemRecord(req.option, data);
  res.status(201).json({ plan: await touchPlan(req.planId), optionId: req.option.id });
});

router.put('/option-items/:itemId', loadOptionItem, async (req, res) => {
  const schema = z.object({
    amountG: z.coerce
      .number({ message: 'Quantidade inválida.' })
      .min(1, 'A quantidade mínima é 1 g/ml.')
      .max(5000, 'A quantidade máxima é 5.000 g/ml.'),
    note: optionalText(200).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;
  await updateOptionItemRecord(req.optionItem, data);
  res.json({ plan: await touchPlan(req.planId) });
});

router.delete('/option-items/:itemId', loadOptionItem, async (req, res) => {
  await deleteOptionItemRecord(req.optionItem);
  res.json({ plan: await touchPlan(req.planId) });
});

// ---------- Compras do plano ----------

router.get('/:id/shopping', async (req, res) => {
  const planId = parseId(req.params.id);
  if (!planId) return res.status(400).json({ error: 'Cardápio inválido.' });
  const row = await getPlanRow(planId);
  if (!row) return res.status(404).json({ error: 'Cardápio não encontrado.' });
  if (!canReadPlan(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  if (req.user.role === 'client' && row.status !== 'active') {
    return res.status(403).json({ error: 'Acesso negado.' });
  }

  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });
  res.json(await buildPlanShopping(planId, { startDate: query.startDate, days: query.days }));
});

export default router;
