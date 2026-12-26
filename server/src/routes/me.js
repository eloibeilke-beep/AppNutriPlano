import { Router } from 'express';
import { z } from 'zod';
import { db, nowISO } from '../db.js';
import { clientIdForUser, requireAuth } from '../auth.js';
import {
  countUnreadMessages,
  emptyTotals,
  getActivePlanRow,
  getClientRow,
  hydratePlan,
  todayISO,
  transferClientNutritionist,
} from '../helpers.js';
import { SLOT_META, isoWeekday, slotsFor } from '../mealSlots.js';
import { parseISODate, weekParityForDate } from '../calc.js';
import { ISODate, parseBody } from '../validate.js';
import { buildPlanShopping, parseShoppingQuery } from '../shoppingService.js';

const router = Router();
router.use(requireAuth);

const SLOT_KEYS = Object.keys(SLOT_META);

function requireClient(req, res, next) {
  if (req.user.role !== 'client') {
    return res.status(403).json({ error: 'Área exclusiva para pacientes.' });
  }
  const clientId = clientIdForUser(req.user);
  if (!clientId) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });
  req.clientId = clientId;
  return next();
}

router.use(requireClient);

// ---------- Troca de nutricionista pelo próprio paciente ----------

router.get('/nutritionists', (req, res) => {
  const clientRow = getClientRow(req.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });
  const nutritionists = db
    .prepare(
      `SELECT id, name, avatar_color AS avatarColor
       FROM users
       WHERE role = 'nutritionist' AND id != ?
       ORDER BY name COLLATE NOCASE, id`,
    )
    .all(clientRow.nutritionistId);
  res.json({ nutritionists });
});

router.put('/nutritionist', (req, res) => {
  const schema = z.object({
    nutritionistId: z.coerce
      .number()
      .int('Selecione uma nutricionista válida.')
      .positive('Selecione uma nutricionista válida.'),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const clientRow = getClientRow(req.clientId);
  if (!clientRow) return res.status(404).json({ error: 'Perfil de paciente não encontrado.' });

  const target = db
    .prepare(
      `SELECT id, name, avatar_color AS avatarColor
       FROM users WHERE id = ? AND role = 'nutritionist'`,
    )
    .get(data.nutritionistId);
  if (!target) return res.status(404).json({ error: 'Nutricionista não encontrada.' });
  if (target.id === clientRow.nutritionistId) {
    return res.status(409).json({ error: 'Você já está em acompanhamento com esta nutricionista.' });
  }

  // O cardápio não acompanha a troca: o ativo é arquivado e permanece com a
  // nutricionista anterior; a nova responsável começa sem plano ativo.
  transferClientNutritionist(clientRow.id, target.id);

  res.json({
    ok: true,
    nutritionist: {
      id: target.id,
      name: target.name,
      avatarColor: target.avatarColor || 'emerald',
    },
  });
});

function lastGuidanceFor(clientId) {
  return (
    db
      .prepare(
        `SELECT m.body, m.created_at AS createdAt, u.name AS senderName
         FROM messages m JOIN users u ON u.id = m.sender_id
         WHERE m.client_id = ? AND u.role != 'client'
         ORDER BY m.created_at DESC, m.id DESC LIMIT 1`,
      )
      .get(clientId) ?? null
  );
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
function hydrateForClient(planRow, { week, date } = {}) {
  const currentWeek = currentWeekFor(planRow, date);
  const weekIndex = week === 0 || week === 1 ? week : currentWeek;
  const plan = hydratePlan(planRow.id, { week: weekIndex });
  if (!plan) return null;
  return { ...plan, currentWeek, weekIndex };
}

router.get('/today', (req, res) => {
  const date = req.query.date ? String(req.query.date) : todayISO();
  let parsedDate;
  try {
    parsedDate = parseISODate(date);
  } catch {
    return res.status(400).json({ error: 'Data inválida. Use o formato AAAA-MM-DD.' });
  }
  const weekday = isoWeekday(parsedDate.getDay());
  const clientRow = getClientRow(req.clientId);
  const activeRow = getActivePlanRow(req.clientId);
  const unreadMessages = countUnreadMessages(req.clientId, req.user.id);
  const lastGuidance = lastGuidanceFor(req.clientId);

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
  const plan = hydratePlan(activeRow.id, { week: currentWeek });
  const day = plan.week[weekday];
  const completedRows = db
    .prepare('SELECT meal_id AS mealId FROM meal_completions WHERE client_id = ? AND date = ?')
    .all(req.clientId, date);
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

router.post('/completions', (req, res) => {
  const schema = z.object({
    mealId: z.coerce.number().int('Refeição inválida.').positive(),
    date: ISODate,
    completed: z.boolean().optional().default(true),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const meal = db
    .prepare(
      `SELECT pm.id, pm.plan_id AS planId
       FROM plan_meals pm JOIN plans p ON p.id = pm.plan_id
       WHERE pm.id = ? AND p.client_id = ? AND p.status = 'active'`,
    )
    .get(data.mealId, req.clientId);
  if (!meal) {
    return res.status(404).json({ error: 'Refeição não encontrada no seu cardápio ativo.' });
  }

  if (data.completed) {
    db.prepare(
      `INSERT INTO meal_completions (client_id, meal_id, date, completed_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(client_id, meal_id, date) DO UPDATE SET completed_at = excluded.completed_at`,
    ).run(req.clientId, data.mealId, data.date, nowISO());
  } else {
    db.prepare('DELETE FROM meal_completions WHERE client_id = ? AND meal_id = ? AND date = ?').run(
      req.clientId,
      data.mealId,
      data.date,
    );
  }
  res.json({ ok: true, completed: data.completed });
});

router.get('/plan', (req, res) => {
  const week = parseWeekValue(req.query.week);
  if (week === null) {
    return res.status(400).json({ error: 'Semana inválida. Use 0 (Semana A) ou 1 (Semana B).' });
  }
  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) return res.json({ plan: null });
  res.json({ plan: hydrateForClient(activeRow, { week }) });
});

// ---------- Escolhas de opção por dia da semana / semana A-B ----------

router.post('/choices', (req, res) => {
  const schema = z.object({
    weekday: z.coerce.number().int('Dia da semana inválido.').min(0).max(6),
    slot: z.enum(SLOT_KEYS, { message: 'Horário de refeição inválido.' }),
    week: z.coerce.number().int('Semana inválida.').min(0).max(1).optional().default(0),
    optionId: z.coerce.number().int('Opção inválida.').positive('Opção inválida.'),
    viewWeek: z.coerce.number().int('Semana inválida.').min(0).max(1).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }
  if (!slotsFor(activeRow.mealsPerDay).includes(data.slot)) {
    return res.status(400).json({ error: 'Esta refeição não faz parte do seu cardápio.' });
  }
  const option = db
    .prepare('SELECT id, slot FROM plan_meal_options WHERE id = ? AND plan_id = ?')
    .get(data.optionId, activeRow.id);
  if (!option || option.slot !== data.slot) {
    return res.status(404).json({ error: 'Opção não encontrada para esta refeição.' });
  }

  db.prepare(
    `INSERT INTO plan_meal_choices (plan_id, client_id, weekday, slot, week, option_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(plan_id, weekday, slot, week) DO UPDATE SET
       client_id = excluded.client_id,
       option_id = excluded.option_id,
       updated_at = excluded.updated_at`,
  ).run(activeRow.id, req.clientId, data.weekday, data.slot, data.week, data.optionId, nowISO());

  res.json({
    plan: hydrateForClient(activeRow, { week: data.viewWeek ?? data.week }),
    choice: {
      weekday: data.weekday,
      slot: data.slot,
      week: data.week,
      optionId: data.optionId,
    },
  });
});

/** Inverte as escolhas entre Semana A (0) e Semana B (1). */
router.post('/choices/swap', (req, res) => {
  const schema = z.object({
    viewWeek: z.coerce.number().int('Semana inválida.').min(0).max(1).optional(),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }

  const now = nowISO();
  db.transaction(() => {
    const rows = db
      .prepare(
        `SELECT weekday, slot, week, option_id AS optionId
         FROM plan_meal_choices WHERE plan_id = ?`,
      )
      .all(activeRow.id);
    if (rows.length === 0) return;
    db.prepare('DELETE FROM plan_meal_choices WHERE plan_id = ?').run(activeRow.id);
    const insert = db.prepare(
      `INSERT INTO plan_meal_choices (plan_id, client_id, weekday, slot, week, option_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const row of rows) {
      insert.run(
        activeRow.id,
        req.clientId,
        row.weekday,
        row.slot,
        row.week === 0 ? 1 : 0,
        row.optionId,
        now,
      );
    }
  })();

  res.json({ plan: hydrateForClient(activeRow, { week: data.viewWeek }) });
});

/** Copia as escolhas de uma semana para a outra. */
router.post('/choices/copy', (req, res) => {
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

  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }

  const now = nowISO();
  db.transaction(() => {
    db.prepare('DELETE FROM plan_meal_choices WHERE plan_id = ? AND week = ?').run(
      activeRow.id,
      data.to,
    );
    db.prepare(
      `INSERT INTO plan_meal_choices (plan_id, client_id, weekday, slot, week, option_id, updated_at)
       SELECT plan_id, client_id, weekday, slot, ?, option_id, ?
       FROM plan_meal_choices WHERE plan_id = ? AND week = ?`,
    ).run(data.to, now, activeRow.id, data.from);
  })();

  res.json({ plan: hydrateForClient(activeRow, { week: data.viewWeek ?? data.to }) });
});

router.get('/shopping', (req, res) => {
  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) {
    return res.status(404).json({ error: 'Você ainda não possui um cardápio ativo.' });
  }
  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });
  res.json(buildPlanShopping(activeRow.id, { startDate: query.startDate, days: query.days }));
});

export default router;
