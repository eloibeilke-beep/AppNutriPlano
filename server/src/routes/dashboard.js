import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireStaff } from '../auth.js';
import { addDaysISO, parseISODate, round } from '../calc.js';
import { hydratePlan, listClientRows, summarizeClient, todayISO } from '../helpers.js';
import { isoWeekday } from '../mealSlots.js';
import { buildPlanShopping } from '../shoppingService.js';

const router = Router();
router.use(requireAuth, requireStaff);

router.get('/', (req, res) => {
  const includeAll = req.user.role === 'admin';
  const today = todayISO();
  const rows = listClientRows(req.user.id, includeAll);
  const clients = rows.map((row) => summarizeClient(row, req.user.id));

  // Hidrata os planos ativos uma única vez para enriquecer resumos e calcular compras.
  const activePlanRows = rows
    .map((row) => clients.find((client) => client.id === row.id)?.activePlan)
    .filter(Boolean);

  const hydratedActivePlans = [];
  for (const active of activePlanRows) {
    const plan = hydratePlan(active.id);
    if (!plan) continue;
    hydratedActivePlans.push(plan);
    const summary = clients.find((client) => client.id === plan.clientId);
    if (summary && summary.activePlan) {
      summary.activePlan.avgKcal = plan.avgTotals.kcal;
      summary.activePlan.avgProtein = plan.avgTotals.protein;
      summary.activePlan.activeDays = plan.activeDays;
    }
  }

  // Adesão dos últimos 7 dias (por dia) e adesão média do período.
  const adherenceByDay = [];
  let totalCompleted = 0;
  let totalExpected = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    let expected = 0;
    let completed = 0;
    for (const plan of hydratedActivePlans) {
      if (plan.startDate > date) continue;
      expected += plan.mealsPerDay;
      const row = db
        .prepare(
          `SELECT COUNT(*) AS total FROM meal_completions mc
           JOIN plan_meals pm ON pm.id = mc.meal_id
           WHERE mc.client_id = ? AND pm.plan_id = ? AND mc.date = ?`,
        )
        .get(plan.clientId, plan.id, date);
      completed += row?.total ?? 0;
    }
    totalCompleted += completed;
    totalExpected += expected;
    const parsedDate = parseISODate(date);
    adherenceByDay.push({
      date,
      weekday: isoWeekday(parsedDate.getDay()),
      completed,
      expected,
      rate: expected > 0 ? Math.min(100, Math.round((completed / expected) * 100)) : 0,
    });
  }
  const avgAdherence = totalExpected > 0 ? Math.round((totalCompleted / totalExpected) * 100) : 0;

  // Custo estimado de compras para os próximos 30 dias de cada plano ativo.
  let monthlyShoppingCost = 0;
  for (const plan of hydratedActivePlans) {
    const shopping = buildPlanShopping(plan.id, { startDate: today, days: 30 });
    monthlyShoppingCost += shopping?.summary?.totalCost ?? 0;
  }

  const mealsDistribution = [4, 5, 6].map((mealsPerDay) => ({
    mealsPerDay,
    clients: clients.filter((client) => client.mealsPerDay === mealsPerDay).length,
    activePlans: hydratedActivePlans.filter((plan) => plan.mealsPerDay === mealsPerDay).length,
  }));

  res.json({
    today,
    stats: {
      totalClients: clients.length,
      activeClients: clients.filter((client) => client.status === 'active').length,
      activePlans: hydratedActivePlans.length,
      avgAdherence,
      unreadMessages: clients.reduce((sum, client) => sum + client.unreadMessages, 0),
      monthlyShoppingCost: round(monthlyShoppingCost, 2),
      activePlansKcalAvg:
        hydratedActivePlans.length > 0
          ? Math.round(
              hydratedActivePlans.reduce((sum, plan) => sum + plan.avgTotals.kcal, 0) /
                hydratedActivePlans.length,
            )
          : 0,
    },
    adherenceByDay,
    mealsDistribution,
    clients,
  });
});

export default router;
