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
} from '../helpers.js';
import { isoWeekday } from '../mealSlots.js';
import { parseISODate } from '../calc.js';
import { ISODate, parseBody } from '../validate.js';
import { buildPlanShopping, parseShoppingQuery } from '../shoppingService.js';

const router = Router();
router.use(requireAuth);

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

  const plan = hydratePlan(activeRow.id);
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
  const activeRow = getActivePlanRow(req.clientId);
  if (!activeRow) return res.json({ plan: null });
  res.json({ plan: hydratePlan(activeRow.id) });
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
