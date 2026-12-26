import { Router } from 'express';
import { requireAuth, requireStaff } from '../auth.js';
import { addDaysISO, parseISODate, round } from '../calc.js';
import { todayISO } from '../helpers.js';
import { isoWeekday } from '../mealSlots.js';
import {
  hydratePlan,
  listClientRows,
  listCompletionsByPlan,
  summarizeClient,
} from '../repo.js';
import { buildPlanShopping } from '../shoppingService.js';

const router = Router();
router.use(requireAuth, requireStaff);

router.get('/', async (req, res) => {
  const includeAll = req.user.role === 'admin';
  const today = todayISO();
  const rows = await listClientRows(req.user.id, includeAll);
  const clients = await Promise.all(rows.map((row) => summarizeClient(row, req.user)));

  // Hidrata os planos ativos uma única vez para enriquecer resumos e calcular compras.
  const activePlanRows = rows
    .map((row) => clients.find((client) => client.id === row.id)?.activePlan)
    .filter(Boolean);

  const hydratedActivePlans = [];
  for (const active of activePlanRows) {
    const plan = await hydratePlan(active.id);
    if (!plan) continue;
    hydratedActivePlans.push(plan);
    const summary = clients.find((client) => client.id === plan.clientId);
    if (summary && summary.activePlan) {
      summary.activePlan.avgKcal = plan.avgTotals.kcal;
      summary.activePlan.avgProtein = plan.avgTotals.protein;
      summary.activePlan.activeDays = plan.activeDays;
    }
  }

  // Completions dos planos ativos agrupadas por plano/data.
  const completionsByPlan = new Map();
  for (const plan of hydratedActivePlans) {
    const completions = await listCompletionsByPlan(plan.id);
    const byDate = new Map();
    for (const completion of completions) {
      byDate.set(completion.date, (byDate.get(completion.date) || 0) + 1);
    }
    completionsByPlan.set(plan.id, byDate);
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
      completed += completionsByPlan.get(plan.id)?.get(date) ?? 0;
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
    const shopping = await buildPlanShopping(plan.id, { startDate: today, days: 30 });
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
