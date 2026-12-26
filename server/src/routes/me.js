import { Router } from 'express';
import { z } from 'zod';
import { clientIdForUser, requireAuth } from '../auth.js';
import { emptyTotals, todayISO } from '../helpers.js';
import {
  compareText,
  copyChoices,
  countUnreadMessages,
  getActivePlanRow,
  getClientRow,
  getMealRow,
  getOptionRow,
  getPlanRow,
  getUserById,
  hydratePlan,
  listCompletionsForClient,
  listMessagesByClient,
  listUsers,
  setCompletion,
  swapChoices,
  transferClientNutritionist,
  upsertChoice,
} from '../repo.js';
import { SLOT_META, isoWeekday, slotsFor } from '../mealSlots.js';
import { parseISODate, weekParityForDate } from '../calc.js';
import { ISODate, parseBody } from '../validate.js';
import { buildPlanShopping, parseShoppingQuery } from '../shoppingService.js';

const router = Router();
router.use(requireAuth);

const SLOT_KEYS = Object.keys(SLOT_META);

async function requireClient(req, res, next) {
  if (req.user.role !== 'client') {
    return res.status(403).json({ error: 'Área exclusiva para pacientes.' });
  }
  try {
    const clientId = await clientIdForUser(req.user);
    if (!clientId) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });
    req.clientId = clientId;
    return next();
  } catch (error) {
    return next(error);
  }
}

router.use(requireClient);

// ---------- Troca de nutricionista pelo próprio paciente ----------

router.get('/nutritionists', async (req, res) => {
  const clientRow = await getClientRow(req.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });
  const users = await listUsers();
  const nutritionists = users
    .filter((user) => user.role === 'nutritionist' && user.id !== clientRow.nutritionistId)
    .map((user) => ({ id: user.id, name: user.name, avatarColor: user.avatarColor || 'emerald' }))
    .sort((a, b) => compareText(a.name, b.name) || a.id - b.id);
  res.json({ nutritionists });
});

router.put('/nutritionist', async (req, res) => {
  const schema = z.object({
    nutritionistId: z.coerce
      .number()
      .int('Selecione uma nutricionista válida.')
      .positive('Selecione uma nutricionista válida.'),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const clientRow = await getClientRow(req.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });

  const target = await getUserById(data.nutritionistId);
  if (!target || target.role !== 'nutritionist') {
    return res.status(404).json({ error: 'Nutricionista não encontrada.' });
  }
  if (target.id === clientRow.nutritionistId) {
    return res.status(409).json({ error: 'Você já está em acompanhamento com esta nutricionista.' });
  }

  // O cardápio não acompanha a troca: o ativo é arquivado e permanece com a
  // nutricionista anterior; a nova responsável começa sem plano ativo.
  await transferClientNutritionist(clientRow.id, target.id);

  res.json({
    ok: true,
    nutritionist: {
      id: target.id,
      name: target.name,
      avatarColor: target.avatarColor || 'emerald',
    },
  });
});

async function lastGuidanceFor(clientId) {
  const messages = await listMessagesByClient(clientId);
  const guidance = messages.filter((message) => message.senderRole !== 'client');
  const last = guidance[guidance.length - 1];
  return last ? { body: last.body, createdAt: last.createdAt, senderName: last.senderName } : null;
}

/** Aceita 0/1 ou "a"/"b" (case-insensitive). Retorna undefined se omitido e null se inválido. */
function parseWeekValue(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '0' || normalized === 'a') return 0;
  if (normalized === '1' || normalized === 'b') return 1;
  return null;
}

/**
 * Alternância automática: a semana que contém o início do plano é a Semana A;
 * as semanas seguintes alternam A, B, A, B...
 */
function currentWeekFor(planRow, date = todayISO()) {
  return weekParityForDate(planRow.startDate, date);
}

/** Hidrata o plano do paciente resolvendo as opções pela escolha da semana solicitada. */
async function hydrateForClient(planRow, { week, date } = {}) {
  const currentWeek = currentWeekFor(planRow, date);
  const weekIndex = week === 0 || week === 1 ? week : currentWeek;
  const plan = await hydratePlan(planRow.id, { week: weekIndex });
  if (!plan) return null;
  return { ...plan, currentWeek, weekIndex };
}

router.get('/today', async (req, res) => {
  const date = req.query.date ? String(req.query.date) : todayISO();
  let parsedDate;
  try {
    parsedDate = parseISODate(date);
  } catch {
    return res.status(400).json({ error: 'Data inválida. Use o formato AAAA-MM-DD.' });
  }
  const weekday = isoWeekday(parsedDate.getDay());
  const clientRow = await getClientRow(req.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });
  const activeRow = await getActivePlanRow(req.clientId);
  const unreadMessages = await countUnreadMessages(req.clientId, req.user.id);
  const lastGuidance = await lastGuidanceFor(req.clientId);

  const base = {
    date,
    weekday,
    client: {
      id: clientRow.id,
      name: clientRow.name,
      goal: clientRow.goal || '',
      mealsPerDay: clientRow.mealsPerDay,
      avatarColor: clientRow.avatarColor || 'emerald',
    },
    unreadMessages,
    lastGuidance,
  };

  if (!activeRow) {
    return res.json({
      ...base,
      plan: null,
      meals: [],
      totals: emptyTotals(),
      targets: emptyTotals(),
      completedCount: 0,
      totalMeals: 0,
    });
  }

  const currentWeek = currentWeekFor(activeRow, date);
  const plan = await hydratePlan(activeRow.id, { week: currentWeek });
  const day = plan.week[weekday];
  const completedRows = (await listCompletionsForClient(req.clientId)).filter(
    (row) => row.date === date,
  );
  const completedSet = new Set(completedRows.map((row) => row.mealId));

  const meals = day.meals.map((meal) => ({ ...meal, completed: completedSet.has(meal.id) }));
  const completedCount = meals.filter((meal) => meal.completed).length;

  res.json({
    ...base,
    plan: {
      id: plan.id,
      name: plan.name,
      status: plan.status,
      mealsPerDay: plan.mealsPerDay,
      startDate: plan.startDate,
      avgTotals: plan.avgTotals,
      weekIndex: currentWeek,
      currentWeek,
      hasOptions: plan.hasOptions,
      optionsBySlot: plan.optionsBySlot,
    },
    meals,
    totals: day.totals,
    targets: plan.avgTotals,
    completedCount,
    totalMeals: meals.length,
  });
});

router.post('/completions', async (req, res) => {
  const schema = z.object({
    mealId: z.coerce.number().int('Refeição inválida.').positive(),
    date: ISODate,
    completed: z.boolean().optional().default(true),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const meal = await getMealRow(data.mealId);
  const plan = meal ? await getPlanRow(meal.planId) : null;
  if (!meal || !plan || plan.clientId !== req.clientId || plan.status !== 'active') {
    return res.status(404).json({ error: 'Refeição não encontrada no seu cardápio ativo.' });
  }

  await setCompletion({ id: req.clientId }, meal, data.date, data.completed);
  res.json({ ok: true, completed: data.completed });
});

router.get('/plan', async (req, res) => {
  const week = parseWeekValue(req.query.week);
  if (week === null) {
    return res.status(400).json({ error: 'Semana inválida. Use 0 (Semana A) ou 1 (Semana B).' });
  }
  const activeRow = await getActivePlanRow(req.clientId);
  if (!activeRow) return res.json({ plan: null });
  res.json({ plan: await hydrateForClient(activeRow, { week }) });
});

// ---------- Escolhas de opção por dia da semana / semana A-B ----------

router.post('/choices', async (req, res) => {
  const schema = z.object({
    weekday: z.coerce.number().int('Dia da semana inválido.').min(0).max(6),
    slot: z.enum(SLOT_KEYS, { message: 'Horário de refeição inválido.' }),
    week: z.coerce.number().int('Semana inválida.').min(0).max(1).optional().default(0),
    optionId: z.coerce.number().int('Opção inválida.').positive('Opção inválida.'),
    viewWeek: z.coerce.number().int('Semana inválida.').min(0).max(1).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const activeRow = await getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }
  if (!slotsFor(activeRow.mealsPerDay).includes(data.slot)) {
    return res.status(400).json({ error: 'Esta refeição não faz parte do seu cardápio.' });
  }
  const option = await getOptionRow(data.optionId);
  if (!option || option.planId !== activeRow.id || option.slot !== data.slot) {
    return res.status(404).json({ error: 'Opção não encontrada para esta refeição.' });
  }

  await upsertChoice(activeRow, req.clientId, {
    weekday: data.weekday,
    slot: data.slot,
    week: data.week,
    optionId: data.optionId,
  });

  res.json({
    plan: await hydrateForClient(activeRow, { week: data.viewWeek ?? data.week }),
    choice: {
      weekday: data.weekday,
      slot: data.slot,
      week: data.week,
      optionId: data.optionId,
    },
  });
});

/** Inverte as escolhas entre Semana A (0) e Semana B (1). */
router.post('/choices/swap', async (req, res) => {
  const schema = z.object({
    viewWeek: z.coerce.number().int('Semana inválida.').min(0).max(1).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const activeRow = await getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }

  await swapChoices(activeRow, req.clientId);
  res.json({ plan: await hydrateForClient(activeRow, { week: data.viewWeek }) });
});

/** Copia as escolhas de uma semana para a outra. */
router.post('/choices/copy', async (req, res) => {
  const schema = z
    .object({
      from: z.coerce.number().int('Semana inválida.').min(0).max(1),
      to: z.coerce.number().int('Semana inválida.').min(0).max(1),
      viewWeek: z.coerce.number().int('Semana inválida.').min(0).max(1).optional(),
    })
    .refine((data) => data.from !== data.to, {
      message: 'Escolha semanas diferentes para copiar as escolhas.',
    });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const activeRow = await getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }

  await copyChoices(activeRow, req.clientId, { from: data.from, to: data.to });
  res.json({ plan: await hydrateForClient(activeRow, { week: data.viewWeek ?? data.to }) });
});

router.get('/shopping', async (req, res) => {
  const activeRow = await getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }
  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });
  res.json(await buildPlanShopping(activeRow.id, { startDate: query.startDate, days: query.days }));
});

export default router;
